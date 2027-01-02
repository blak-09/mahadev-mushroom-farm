import test from "node:test";
import assert from "node:assert/strict";
import { farmHandlers } from "../lib/handlers";
import {
  activeActor,
  Actor,
  guardAdjustment,
  configured,
  origin,
  trusted,
  maxBytes,
} from "../lib/security";
import { validateTables, tables } from "../lib/backup";
import { models, defaults } from "../lib/farm";
import { readFileSync } from "node:fs";
import Excel from "exceljs";

// In-memory principals only. No account, login, token, db.mjs or network.
const base = "http://127.0.0.1:3000";
const principal = (role: Actor["role"]): Actor => ({
  id: "synthetic-" + role,
  name: "Test " + role,
  role,
});
const viewer = principal("Viewer"),
  staff = principal("Accountant"),
  admin = principal("Administrator");
const sample = {
  key: "sales",
  title: "Synthetic sales",
  from: "2026-01-02",
  to: "2026-01-02",
  cols: ["Item", "Qty. (Kg)"],
  rows: [["Synthetic item", "3"]],
  totals: ["Total", "3"],
};
function fixture(who: Actor | null) {
  const writes: string[] = [];
  const published = {
    id: "approved",
    title: sample.title,
    createdAt: new Date(0),
  };
  const fake: any = {
    $transaction: async (fn: any) => fn(fake),
    $queryRaw: async () => [],
    settings: {
      createMany: async () => ({ count: 1 }),
      findMany: async () => [],
      deleteMany: async () => ({ count: 0 }),
      findUnique: async ({ where }: any) =>
        where.id === "farm" ? null : { value: { rows: ["private draft"] } },
      upsert: async () => writes.push("draft"),
    },
    auditLog: {
      findFirst: async () => null,
      findMany: async () => [{ action: "synthetic audit" }],
      create: async ({ data }: any) => {
        writes.push(data.action);
        return { id: 1 };
      },
    },
    user: {
      findUnique: async () => ({ ...who, active: true }),
      findMany: async () => [{ name: "synthetic user" }],
    },
    workbook: {
      findMany: async () => [],
      findUniqueOrThrow: async () => ({ name: "synthetic workbook" }),
    },
    attachment: {
      findUniqueOrThrow: async () => ({
        name: "synthetic.txt",
        data: Buffer.from("fixture"),
      }),
    },
    report: {
      findMany: async ({ where }: any) =>
        where?.lockKey ? [published] : [published, { title: "private draft" }],
      findUnique: async ({ where }: any) => ({
        lockKey: where.id === "approved" ? "sales:2026-01-02" : null,
        content: { table: sample, style: defaults },
      }),
    },
  };
  for (const m of Object.values(models))
    fake[m] = { findMany: async () => [], upsert: async () => writes.push(m) };
  const call = farmHandlers(
    fake,
    async () => who,
    () => {
      throw Error("Password creation forbidden in tests");
    },
  );
  async function send(query = "", body?: any, site = base) {
    const headers = {
      host: "127.0.0.1:3000",
      origin: site,
      "content-type": "application/json",
    };
    return call(
      new Request(base + "/api/farm" + query, {
        headers,
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
  }
  return { send, writes, fake };
}
test("restricted profiles cannot fetch published reports or escape through other selectors", async () => {
  for (const profile of ["Production Manager", "Sales Staff"] as const) {
    const { send, writes } = fixture({ ...viewer, profile });
    const snapshot = await (await send()).json();
    assert.ok(snapshot.entries && !snapshot.data && !snapshot.history);
    for (const q of [
      "?activity",
      "?audit&id=1",
      "?backup",
      "?ledger",
      "?page=history",
      "?sync",
      "?book",
      "?workforce=2026-12",
    ])
      assert.equal((await send(q)).status, 403);
    for (const body of [
      { action: "excel", id: "approved" },
      { action: "csv", k: "sales" },
      { action: "user" },
      { action: "delete" },
      { action: "save", k: "accounts", rows: [{}] },
    ])
      assert.equal((await send("", body)).status, 403);
    assert.deepEqual(writes, []);
  }
});
test("audit search and backup history require administration", async () => {
  for (const who of [viewer, staff])
    assert.equal((await fixture(who).send("?activity&archives")).status, 403);
  const { send } = fixture(admin);
  assert.equal((await send("?activity&after=-1")).status, 400);
  assert.equal((await send("?activity&search=login")).status, 200);
});
test("employee and attendance data require administrator access and current revision", async () => {
  for (const who of [null, staff, viewer]) {
    const { send, writes } = fixture(who);
    const expected = who ? 403 : 401;
    assert.equal(
      (await send("?workforce=2020-01&revision=0")).status,
      expected,
    );
    assert.equal((await send("?taxMonth=2020-01&revision=0")).status, expected);
    for (const action of [
      "attendance",
      "employee",
      "payDraft",
      "approvePay",
      "payBalance",
      "manage",
    ])
      assert.equal((await send("", { action, revision: 0 })).status, expected);
    assert.equal(writes.length, 0);
  }
  const { send } = fixture(admin);
  assert.equal((await send("?workforce=2020-01&revision=0")).status, 200);
  assert.equal((await send("?workforce=2020-01&revision=1")).status, 409);
  assert.equal((await send("?workforce=2020-13&revision=0")).status, 400);
  assert.equal(
    (await send("", { action: "employee", revision: 1 })).status,
    409,
  );
});
test("period, bank and statement endpoints enforce roles and snapshot revisions", async () => {
  const entry = { month: 1, through: "", reason: "Synthetic fiscal year" };
  const filter = { from: "2027-01-01", to: "2027-01-31" };
  const pdf = { action: "pdf", k: "earnings", revision: 0, filter };
  for (const who of [null, viewer, staff]) {
    const { send, writes } = fixture(who);
    assert.equal(
      (await send("", { action: "period", revision: 0, entry })).status,
      who ? 403 : 401,
    );
    if (who !== staff) {
      assert.equal(
        (await send("", { action: "bankMatch", revision: 0, entry })).status,
        who ? 403 : 401,
      );
      assert.equal(
        (await send("", { ...pdf, id: "approved" })).status,
        who ? 403 : 401,
      );
    }
    assert.equal(writes.length, 0);
  }
  const { send } = fixture(staff);
  assert.equal((await send("", { ...pdf, revision: 9 })).status, 409);
  assert.equal(
    (await send("", { ...pdf, filter: { ...filter, to: "2026-01-01" } }))
      .status,
    400,
  );
  assert.equal((await send("", pdf)).status, 200);
  assert.equal(
    (await fixture(admin).send("", { action: "period", revision: 0, entry }))
      .status,
    200,
  );
});
test("new master restrictions also apply to direct writes and import cannot overwrite", async () => {
  const { send, fake, writes } = fixture(staff);
  fake.settings.findUnique = async () => ({
    value: { inactive_category: "Retired" },
  });
  const r = {
    id: crypto.randomUUID(),
    date: "2027-01-05",
    category: "retired",
    treatment: "Operating",
    qty: "1",
    rate: "12",
  };
  for (const action of ["save", "import"]) {
    const response = await send("", {
      action,
      revision: 0,
      k: "expenses",
      rows: [r],
    });
    assert.equal(response.status, 400);
    assert.match(await response.text(), /Inactive/);
  }
  fake.expenseTransaction.findMany = async () => [r];
  const overwrite = await send("", {
    action: "import",
    revision: 0,
    k: "expenses",
    rows: [{ ...r, category: "Test" }],
  });
  assert.equal(overwrite.status, 400);
  assert.match(await overwrite.text(), /cannot replace/);
  assert.deepEqual(writes, []);
});
test("viewer cannot use monthly export to get other expense records", async () => {
  const { send, writes } = fixture(viewer);
  assert.equal(
    (
      await send("", {
        action: "excel",
        id: "approved",
        k: "expenses",
        expenseMonth: "2027-01",
      })
    ).status,
    400,
  );
  assert.deepEqual(writes, []);
});
test("master retirement, duplicate names, approval and invoice boundaries hold on the API", async () => {
  const { send, fake, writes } = fixture(staff);
  const expense = {
    id: crypto.randomUUID(),
    date: "2027-03-01",
    category: "Example",
    qty: "1",
    rate: "10",
    approval: "Pending",
    treatment: "Operating",
    vendor: "Sample",
  };
  fake.settings.findUnique = async () => ({
    value: { retired_vendor: '["Sample"]' },
  });
  const save = (k: string, r: any, decision?: string) =>
    send("", { action: "save", k, revision: 0, rows: [r], decision });
  assert.match(await (await save("expenses", expense)).text(), /Inactive/);
  fake.expenseTransaction.findMany = async () => [expense];
  assert.match(
    await (await save("expenses", expense, "Approved")).text(),
    /Administrator/,
  );
  fake.customer.findMany = async () => [
    { id: crypto.randomUUID(), name: "Example Buyer" },
  ];
  assert.match(
    await (
      await save("customers", {
        id: crypto.randomUUID(),
        name: "example   buyer",
      })
    ).text(),
    /Duplicate master/,
  );
  const blocked = await fixture(viewer).send("", {
    action: "pdf",
    k: "sales",
    id: "approved",
    invoice: expense.id,
  });
  assert.equal(blocked.status, 400);
  assert.deepEqual(writes, []);
});
test("only authorized staff post purchases or settlements; finalized days reject the whole purchase", async () => {
  for (const action of ["purchase", "settle"]) {
    for (const who of [null, viewer]) {
      const { send, writes } = fixture(who);
      assert.equal(
        (await send("", { action, revision: 0 })).status,
        who ? 403 : 401,
      );
      assert.deepEqual(writes, []);
    }
  }
  const { send, fake, writes } = fixture(staff);
  fake.supplier.findMany = async () => [{ id: "s", name: "Test" }];
  fake.report.findFirst = async () => ({ lockKey: "expenses:2027-01-02" });
  const entry = {
    id: crypto.randomUUID(),
    date: "2027-01-02",
    vendor: "Test",
    bill: "1",
    description: "Test material",
    unit: "bag",
    qty: "1",
    rate: "5",
  };
  const body = { action: "purchase", revision: 0, entry };
  assert.match(await (await send("", body)).text(), /finalized/);
  assert.deepEqual(writes, []);
  fake.report.findFirst = async () => null;
  assert.equal((await send("", body)).status, 200);
  assert.deepEqual(writes, [
    "draft",
    "expenseTransaction",
    "inventoryTransaction",
    "purchase",
  ]);
});
test("missing configuration and anonymous access fail closed", async () => {
  assert.equal(configured({} as any), false);
  assert.equal(origin({ VERCEL: "1" } as any), null);
  assert.equal(origin({ VERCEL: "1", AUTH_URL: base } as any), null);
  const { send, writes } = fixture(null);
  for (const q of [
    "",
    "?backup",
    "?book&id=x",
    "?attachment&id=x",
    "?version&id=x",
    "?draft=x",
  ])
    assert.equal((await send(q)).status, 401);
  for (const action of ["user", "restore", "save", "pdf", "excel"])
    assert.equal((await send("", { action })).status, 401);
  assert.deepEqual(writes, []);
});
test("no automatic administrator bootstrap in authentication or UI", () => {
  const auth = readFileSync("auth.ts", "utf8");
  assert.doesNotMatch(auth, /user\s*\.\s*(create|upsert|count)\s*\(/);
  assert.match(auth, /["']setup["'] in c/);
  assert.doesNotMatch(
    readFileSync("app/login.tsx", "utf8"),
    /setup|Create administrator/,
  );
});
test("disabled, changed, missing and unrecognized principals rejected", () => {
  const updatedAt = new Date(0),
    v = updatedAt.toISOString(),
    r = { ...staff, active: true, updatedAt };
  assert.deepEqual(activeActor(staff.id, v, r), staff);
  for (const item of [
    null,
    { ...r, active: false },
    { ...r, role: "Other" },
    { ...r, updatedAt: new Date(1) },
  ])
    assert.equal(activeActor(staff.id, v, item), null);
  assert.equal(activeActor("other", v, r), null);
  assert.equal(activeActor(staff.id, undefined, r), null);
});
test("sales draft exports stay private, date-bound and outside published history", async () => {
  const date = "2027-01-02";
  const request = {
    action: "pdf",
    k: "sales",
    filter: { from: date, to: date },
    salesDraft: true,
    key: "draft:someone-else:sales:" + date,
  };
  assert.equal((await fixture(null).send("", request)).status, 401);
  assert.equal((await fixture(viewer).send("", request)).status, 403);
  const { send, writes, fake } = fixture(staff);
  const row = {
    id: "00000000-0000-4000-8000-000000000001",
    date,
    batch: "Unlisted",
    party: "Test buyer",
    item: "Test crop",
    stage: "First",
    qty: "2",
    rate: "12",
  };
  fake.settings.findUnique = async ({ where }: any) =>
    where.id === "draft:" + staff.id + ":sales:" + date
      ? { value: { rows: [row] } }
      : null;
  const response = await send("", request);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition") || "", /DRAFT_/);
  row.date = "2027-01-03";
  assert.equal((await send("", request)).status, 400);
  assert.deepEqual(writes, ["pdf"]);
});
test("payroll exports require administrator, valid month and fresh snapshot; posted profit requires ledger access", async () => {
  for(const action of ["pdf","excel","csv"]){
    const request={action,k:"payroll",month:"2026-01",revision:0};
    for(const actor of [null,viewer,staff]){
      const {send,writes}=fixture(actor);
      assert.equal((await send("",request)).status,actor?403:401);
      assert.deepEqual(writes,[]);
    }
    const {send,writes}=fixture(admin);
    assert.equal((await send("",{...request,revision:1})).status,409);
    assert.equal((await send("",{...request,month:"2026-13"})).status,400);
    assert.equal((await send("",request)).status,400);
    assert.deepEqual(writes,[]);
  }
  assert.equal((await fixture(viewer).send("?profitSummary=1&revision=0")).status,403);
  assert.equal((await fixture(staff).send("?profitSummary=1&revision=2")).status,409);
});
test("viewer sees finalized metadata only and can download a finalized spreadsheet", async () => {
  const { send, writes } = fixture(viewer);
  const index = await send();
  assert.equal(index.status, 200);
  assert.match(index.headers.get("cache-control")!, /no-store/);
  const a = await index.json();
  assert.deepEqual(Object.keys(a).sort(), ["history", "user"]);
  assert.equal(a.history.length, 1);
  const excel = await send("", { action: "excel", id: "approved" });
  assert.equal(excel.status, 200);
  const book = new Excel.Workbook();
  await book.xlsx.load(Buffer.from(await excel.arrayBuffer()) as any);
  assert.equal(book.worksheets[0].getCell("A3").value, "Synthetic item");
  assert.deepEqual(writes, ["excel"]);
});
test("viewer cannot access raw, unapproved or privileged resources", async () => {
  const { send, writes } = fixture(viewer);
  for (const q of [
    "?audit&id=1",
    "?backup",
    "?book&id=x",
    "?attachment&id=x",
    "?version&id=x",
    "?draft=draft:synthetic-Viewer:x",
  ])
    assert.equal((await send(q)).status, 403);
  for (const action of [
    "save",
    "user",
    "restore",
    "settings",
    "draft",
    "finalize",
    "reopen",
    "attachment",
    "book",
    "import",
    "delete",
    "pdf",
    "excel",
  ])
    assert.equal((await send("", { action })).status, 403);
  for (const x of [
    { id: "not-approved" },
    { id: "approved", book: "other" },
    { id: "approved", collection: "Sales" },
  ])
    assert.equal((await send("", { action: "excel", ...x })).status, 403);
  assert.deepEqual(writes, []);
});
test("accountant can read and save operational rows, cannot administer, read other drafts or restore", async () => {
  const { send, writes } = fixture(staff);
  const a = await (await send()).json();
  assert.ok(a.data.sales);
  assert.deepEqual(await (await send("?sync")).json(), {
    revision: 0,
    actor: staff.id,
    role: staff.role,
  });
  assert.deepEqual(a.users, []);
  assert.deepEqual(a.logs, []);
  assert.equal((await send("?attachment&id=sample")).status, 200);
  assert.equal((await send("?draft=draft:someone:rooms")).status, 403);
  assert.equal((await send("?audit&id=1")).status, 403);
  assert.equal((await send("?backup")).status, 403);
  for (const action of ["settings", "user", "restore", "reopen"])
    assert.equal((await send("", { action })).status, 403);
  assert.equal(
    (await send("", { action: "draft", key: "draft:someone:rooms" })).status,
    403,
  );
  const body = {
    action: "save",
    revision: 0,
    k: "rooms",
    rows: [
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Synthetic",
        status: "Available",
      },
    ],
  };
  assert.equal((await send("", body)).status, 200);
  assert.deepEqual(writes, ["room", "save"]);
});
test("administrator can read audit and user metadata, save preferences, and cannot alter own role", async () => {
  const { send, writes } = fixture(admin);
  const a = await (await send()).json();
  assert.equal(a.users.length, 1);
  assert.equal(a.logs.length, 1);
  assert.equal(
    (await send("", { action: "settings", revision: 0, value: defaults }))
      .status,
    200,
  );
  assert.equal(
    (
      await send("", {
        action: "user",
        id: admin.id,
        role: "Viewer",
        revision: 0,
      })
    ).status,
    400,
  );
  assert.deepEqual(writes, ["draft", "settings"]);
});
test("origin, host, media type and streamed payload limits enforced before writing", async () => {
  const { send, writes } = fixture(staff);
  for (const site of [
    "https://127.0.0.1:3000",
    "https://example.invalid",
    "null",
  ])
    assert.equal((await send("", { action: "save" }, site)).status, 403);
  assert.equal(
    trusted(new Request(base, { headers: { host: "other.invalid" } })),
    false,
  );
  const response = await send("", {
    action: "save",
    value: "x".repeat(maxBytes),
  });
  assert.equal(response.status, 413);
  const bare = farmHandlers(
    {} as any,
    async () => staff,
    () => {
      throw Error();
    },
  );
  assert.equal(
    (
      await bare(
        new Request(base, {
          method: "POST",
          headers: { host: "127.0.0.1:3000", origin: base },
          body: "x",
        }),
      )
    ).status,
    415,
  );
  assert.deepEqual(writes, []);
});
test("stock and account corrections protected on create, edit and deletion", () => {
  const adj = { movement: "Adjustment +", notes: "Synthetic" };
  for (const k of ["stock", "accounts"]) {
    assert.throws(() => guardAdjustment(staff, k, null, adj, false));
    assert.throws(() =>
      guardAdjustment(staff, k, adj, { movement: "Opening" }, false),
    );
    assert.throws(() => guardAdjustment(staff, k, adj, {}, true));
    assert.doesNotThrow(() => guardAdjustment(admin, k, null, adj, false));
  }
});
test("backup table allowlist, key absence and denied restore leave data intact", async () => {
  const blank = Object.fromEntries(tables.map((x) => [x, []]));
  assert.doesNotThrow(() => validateTables(blank));
  assert.throws(() => validateTables({ ...blank, user: [] }));
  assert.throws(() =>
    validateTables({ ...blank, settings: [{ id: "auth:global" }] }),
  );
  assert.throws(() => validateTables({}));
  const { send, writes } = fixture(admin);
  assert.equal((await send("?backup")).status, 503);
  const restore = () =>
    send("", { action: "restore", revision: 0, backup: {} });
  const previous = process.env.DATABASE_URL;
  try {
    delete process.env.DATABASE_URL;
    assert.equal((await restore()).status, 403);
    process.env.DATABASE_URL =
      "postgresql://example.pooler.supabase.com/postgres";
    assert.equal((await restore()).status, 403);
    process.env.DATABASE_URL = "postgresql://127.0.0.1/test";
    assert.equal((await restore()).status, 503);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
  assert.deepEqual(writes, []);
});
test("actual route modules deny unconfigured requests without a database connection", async () => {
  const farm = await import("../app/api/farm/route");
  const login = await import("../app/api/auth/[...nextauth]/route");
  const req = new Request(base + "/api/farm", {
    headers: { host: "127.0.0.1:3000" },
  });
  assert.equal((await farm.GET(req)).status, 401);
  assert.equal((await login.GET(req as any)).status, 503);
});
test("revocation between a request and its transaction prevents writes", async () => {
  const { send, fake, writes } = fixture(staff);
  fake.user.findUnique = async () => ({ ...staff, active: false });
  assert.equal(
    (await send("", { action: "save", k: "rooms", revision: 0, rows: [] }))
      .status,
    403,
  );
  assert.deepEqual(writes, []);
});
test("draft autosave rechecks account and revision before replacing a draft", async () => {
  const { send, fake, writes } = fixture(staff);
  const draft = {
    action: "draft",
    key: "draft:" + staff.id + ":rooms",
    rows: [{ name: "Synthetic room" }],
    revision: 0,
  };
  fake.auditLog.findFirst = async () => ({ id: 2 });
  assert.equal((await send("", draft)).status, 409);
  fake.user.findUnique = async () => ({ ...staff, active: false });
  assert.equal((await send("", { ...draft, revision: 2 })).status, 403);
  assert.deepEqual(writes, []);
  fake.user.findUnique = async () => ({ ...staff, active: true });
  assert.deepEqual(await (await send("", { ...draft, revision: 2 })).json(), {
    revision: 2,
  });
  assert.deepEqual(writes, ["draft"]);
});
test("attachment type mismatch and oversized result are rejected", async () => {
  const { send, fake, writes } = fixture(staff);
  assert.equal(
    (
      await send("", {
        action: "attachment",
        file: { name: "example.pdf", content: "iVBORw0KGgo=" },
      })
    ).status,
    400,
  );
  assert.deepEqual(writes, []);
  fake.attachment.findUniqueOrThrow = async () => ({
    name: "synthetic.pdf",
    data: Buffer.alloc(maxBytes + 1),
  });
  assert.equal((await send("?attachment&id=sample")).status, 413);
});
test("hosted restore is denied before opening a transaction", async () => {
  const previous = process.env.VERCEL;
  try {
    process.env.VERCEL = "1";
    const db: any = {};
    const handler = farmHandlers(
      db,
      async () => admin,
      () => {
        throw Error();
      },
    );
    const saved = process.env.AUTH_URL;
    try {
      process.env.AUTH_URL = "https://synthetic.invalid";
      const r = await handler(
        new Request("https://synthetic.invalid/api/farm", {
          method: "POST",
          headers: {
            host: "synthetic.invalid",
            origin: "https://synthetic.invalid",
            "content-type": "application/json",
          },
          body: JSON.stringify({ action: "restore" }),
        }),
      );
      assert.equal(r.status, 403);
      assert.match(await r.text(), /offline review/);
    } finally {
      if (saved === undefined) delete process.env.AUTH_URL;
      else process.env.AUTH_URL = saved;
    }
  } finally {
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous;
  }
});

test("repeated register IDs reject the full batch before any write", async () => {
  const { send, writes } = fixture(staff);
  const row = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Test room",
    status: "Available",
  };
  for (const action of ["save", "import"]) {
    const response = await send("", {
      action,
      revision: 0,
      k: "rooms",
      rows: [row, { ...row, name: "Renamed room" }],
    });
    assert.equal(response.status, 400);
    assert.match(await response.text(), /Repeated row ID/);
  }
  assert.deepEqual(writes, []);
});
test("equal raw material amounts allow different materials but reject duplicate selections", async () => {
  const { send, writes } = fixture(staff);
  const first = {
    id: "00000000-0000-4000-8000-000000000001",
    date: "2026-01-02",
    category: "Raw Materials",
    subcategory: "Urea",
    treatment: "Operating",
    qty: "1",
    rate: "10",
  };
  const save = (subcategory: string) =>
    send("", {
      action: "save",
      k: "expenses",
      revision: 0,
      rows: [first, { ...first, id: "00000000-0000-4000-8000-000000000002", subcategory }],
    });
  assert.match(await (await save("urea")).text(), /Duplicate transaction/);
  assert.deepEqual(writes, []);
  assert.equal((await save("Gypsum")).status, 200);
});
test("expense batch distinguishes an edit from a duplicate and respects finalized dates", async () => {
  const { send, writes, fake } = fixture(staff);
  fake.supplier.findMany = async () => [{ id: "s", name: "Fixture" }];
  const row = {
    id: "00000000-0000-4000-8000-000000000001",
    date: "2026-01-02",
    category: "Packaging",
    vendor: "Fixture",
    bill: "B1",
    description: "Boxes",
    qty: "1",
    rate: "3",
    treatment: "Operating",
  };
  const other = { ...row, id: "00000000-0000-4000-8000-000000000002" };
  const save = (rows: any[]) =>
    send("", { action: "save", k: "expenses", revision: 0, rows });
  let response = await save([row, other]);
  assert.match(await response.text(), /Duplicate transaction/);
  fake.expenseTransaction.findMany = async () => [row];
  response = await save([other]);
  assert.equal(response.status, 400);
  assert.match(await response.text(), /Duplicate transaction/);
  fake.report.findMany = async () => [{ lockKey: "expenses:" + row.date }];
  assert.match(
    await (await save([{ ...row, date: "2026-01-03" }])).text(),
    /Report finalized/,
  );
  assert.deepEqual(writes, []);
  fake.report.findMany = async () => [];
  assert.equal((await save([row, { ...other, bill: "B2" }])).status, 200);
  assert.deepEqual(writes, [
    "expenseTransaction",
    "expenseTransaction",
    "save",
  ]);
});

test("one-off daily payee uses expense details without creating a supplier", async () => {
  const { send, fake } = fixture(staff);
  const id = "00000000-0000-4000-8000-000000000001";
  let saved, details;
  fake.settings.upsert = async ({ create }: any) => {
    details = create;
  };
  fake.expenseTransaction.upsert = async ({ create }: any) => {
    saved = create.vendor;
  };
  const response = await send("", {
    action: "save",
    k: "expenses",
    revision: 0,
    rows: [
      {
        id,
        date: "2026-01-02",
        category: "Packaging",
        vendor: "One-off test firm",
        qty: "1",
        rate: "3",
        treatment: "Operating",
      },
    ],
  });
  assert.equal(response.status, 200);
  assert.equal(saved, null);
  assert.deepEqual(details, {
    id: "expense-detail:" + id,
    value: { vendorLabel: "One-off test firm" },
  });
});

test("ledger and journal role boundaries are enforced at the API", async () => {
  for (const who of [viewer, staff, admin]) {
    const { send } = fixture(who);
    assert.equal(
      (await send("?ledger&revision=0")).status,
      who === viewer ? 403 : 200,
    );
    for (const action of [
      "chart",
      "countStock",
      "reverse",
      "reconcile",
      "journal",
    ]) {
      if (who === viewer || (who === staff && action !== "journal"))
        assert.equal((await send("", { action, revision: 0 })).status, 403);
    }
  }
  assert.equal((await fixture(staff).send("?ledger&revision=1")).status, 409);
  assert.equal((await fixture(null).send("?ledger&revision=0")).status, 401);
});

test("only admins can run health probes and failed checks never include driver details", async () => {
  for (const who of [null, viewer, staff])
    assert.equal((await fixture(who).send("?health")).status, who ? 403 : 401);
  const { send, fake, writes } = fixture(admin);
  const r = await send("?health");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control")!, /no-store/);
  assert.equal(typeof (await r.json()).databaseMs, "number");
  fake.$queryRaw = async () => {
    throw Error("fixture private detail");
  };
  const failed = await send("?health");
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /fixture private detail/);
  assert.deepEqual(writes, []);
});
