import test from "node:test";
import assert from "node:assert/strict";
import Excel from "exceljs";
import { adminTarget, plan } from "../scripts/admin-policy";
import { prismaConnection, validSupabaseTarget } from "../lib/supabase";
import { configured as runtimeConfigured } from "../lib/security";
import { farmEndpoint } from "../lib/neon";
import { monitor } from "../lib/monitor";
test("monitoring never records credentials, URLs, cookies or errors", async t => {
  const errors = t.mock.method(console, "error", () => {});
  const failure = new Error("synthetic confidential detail");
  const wrapped = monitor("auth", async () => { throw failure; });
  await assert.rejects(wrapped(new Request("https://example.invalid/private", {
    method: "POST", headers: { cookie: "synthetic" }, body: "synthetic sensitive body",
  })), failure);
  const [event] = errors.mock.calls[0].arguments;
  assert.deepEqual(Object.keys(event).sort(), ["ms", "route", "slow", "status"]);
  assert.equal(event.status, 500);
  assert.equal(event.route, "auth");
  assert.equal(typeof event.ms, "number");
});
test("Netlify accepts only a production build with the exact Farm Neon endpoint and limited role", () => {
  const previous = process.env.FARM_BUILD_TARGET;
  const url = new URL("postgresql://" + farmEndpoint + ":5432/neondb");
  url.username = "farm_app";
  url.password = "synthetic";
  url.search = "schema=farm&sslmode=require&sslaccept=strict&connection_limit=2&connect_timeout=15";
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production", AUTH_URL: "https://farm.example.invalid",
    AUTH_SECRET: "x".repeat(32), DATABASE_URL: url.href,
  };
  try {
    process.env.FARM_BUILD_TARGET = "blocked";
    assert.equal(runtimeConfigured(env), false);
    process.env.FARM_BUILD_TARGET = "netlify-production";
    assert.equal(runtimeConfigured(env), true);
    for (const change of [
      { CONTEXT: "deploy-preview" }, { CONTEXT: "branch-deploy" },
      { FARM_LOCAL: "1" }, { FARM_ALLOW_ISOLATED_PREVIEW: "yes" }, { VERCEL_ENV: "production" },
      { AUTH_URL: "http://127.0.0.1:3000" }, { AUTH_SECRET: "" },
      { DATABASE_URL: undefined }, { DATABASE_URL: url.href.replace("farm_app", "postgres") },
      { DATABASE_URL: url.href.replace(farmEndpoint, "unrelated.neon.tech") },
      { DATABASE_URL: url.href.replace("neondb", "other") },
      { DATABASE_URL: url.href + "&schema=farm" },
      { DATABASE_URL: url.href.replace("5432", "6543") },
      { DATABASE_URL: url.href.replace("schema=farm", "schema=public") },
      { DATABASE_URL: url.href.replace("strict", "accept_invalid_certs") },
      { DATABASE_URL: url.href.replace("farm_app", "neondb_owner") },
      { DATABASE_URL: url.href + "&options=unsafe" },
    ]) assert.equal(runtimeConfigured({ ...env, ...change }), false);
  } finally {
    if (previous === undefined) delete process.env.FARM_BUILD_TARGET;
    else process.env.FARM_BUILD_TARGET = previous;
  }
});
test("Supabase app configuration refuses database owner credentials", () => {
  const check = (role: string) => runtimeConfigured({
    NODE_ENV: "test",
    FARM_LOCAL: "1",
    AUTH_SECRET: "x".repeat(32),
    DATABASE_URL: "postgresql://" + role +
      ":synthetic@example.pooler.supabase.com:5432/postgres?schema=farm&sslmode=require&sslaccept=strict",
  });
  assert.equal(check("postgres.example"), false);
  assert.equal(check("postgres%2Eexample"), false);
  assert.equal(check("supabase_admin"), false);
  assert.equal(check("other.example"), false);
  assert.equal(check("farm_app.example"), true);
});
test("hosted login requires complete production settings and a verified session URL", () => {
  const settings: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    VERCEL: "1",
    VERCEL_ENV: "production",
    AUTH_URL: "https://farm.example.invalid",
    AUTH_SECRET: "x".repeat(32),
    DATABASE_URL: "postgresql://farm_app.example:" + "fixture" +
      "@example.pooler.supabase.com:5432/postgres?schema=farm&sslmode=require&sslaccept=strict",
  };
  assert.equal(runtimeConfigured(settings), true);
  for (const key of ["AUTH_SECRET", "AUTH_URL", "DATABASE_URL", "VERCEL_ENV"])
    assert.equal(runtimeConfigured({ ...settings, [key]: undefined }), false);
  for (const change of [
    { VERCEL_ENV: "preview" }, { AUTH_URL: "http://localhost:3000", FARM_LOCAL: "1" },
    { AUTH_SECRET: "short" }, { DATABASE_URL: "invalid" },
    { DATABASE_URL: settings.DATABASE_URL!.replace("5432", "6543") },
    { DATABASE_URL: settings.DATABASE_URL!.replace("strict", "accept_invalid_certs") },
  ]) assert.equal(runtimeConfigured({ ...settings, ...change }), false);
});
test("Supabase session targets require strict TLS and a dedicated farm schema", () => {
  const uri =
    "postgresql://example.pooler.supabase.com:5432/postgres?schema=farm&sslmode=require&sslaccept=strict";
  assert.equal(adminTarget(uri).schema, "farm");
  const runtime = new URL(prismaConnection(uri)!);
  assert.match(
    runtime.searchParams.get("sslcert")!,
    /prisma\/supabase-ca\.crt$/,
  );
  assert.equal(runtime.searchParams.get("sslaccept"), "strict");
  assert.equal(
    prismaConnection("postgresql://localhost/test"),
    "postgresql://localhost/test",
  );
  for (const invalid of [
    uri.replace("farm", "public"),
    uri.replace("5432", "6543"),
    uri.replace("strict", "accept_invalid_certs"),
    uri + "&schema=public",
  ]) {
    assert.equal(validSupabaseTarget(new URL(invalid)), false);
    assert.throws(() => prismaConnection(invalid));
    assert.throws(() => adminTarget(invalid));
  }
});
import { authenticate } from "../lib/login";
import {
  encryptArchive,
  decryptArchive,
  replaceArchive,
  tables,
} from "../lib/backup";
import { inspectXlsx } from "../lib/xlsx-safety";
import { completePages } from "../app/load-pages";
import { farmHandlers } from "../lib/handlers";
import { models, sum } from "../lib/farm";
import { page } from "../lib/pages";
import { excelTable } from "../lib/output";
import { defaults } from "../lib/farm";
test("offline policy requires empty bootstrap and only recovers an active administrator", () => {
  const existing = {
    id: "fixture",
    active: true,
    role: "Administrator",
    updatedAt: new Date(0),
  };
  assert.equal(plan("bootstrap", "Fixture", 0, null).kind, "bootstrap");
  assert.throws(() => plan("bootstrap", "Fixture", 1, null));
  assert.throws(() => plan("bootstrap", "Fixture", 1, existing));
  assert.throws(() => plan("recover", "Fixture", 0, null));
  assert.throws(() =>
    plan("recover", "Fixture", 1, { ...existing, role: "Viewer" }),
  );
  assert.throws(() =>
    plan("recover", "Fixture", 1, { ...existing, active: false }),
  );
  assert.equal(plan("recover", "Fixture", 1, existing).kind, "recover");
  assert.throws(() => adminTarget("postgresql://example.invalid/farm"));
  assert.deepEqual(adminTarget("postgresql://localhost/synthetic"), {
    database: "synthetic",
    schema: "public",
    host: "localhost",
  });
});
test("authentication adapter rejects disabled, missing, setup and throttled requests before issuing any session", async () => {
  let allowed = true;
  const record = {
    id: "fixture",
    name: "Sample",
    active: true,
    updatedAt: new Date(0),
  };
  let row: typeof record | null = record;
  const db: any = {
    $executeRaw: async () => (allowed ? 1 : 0),
    user: { findUnique: async () => row, findMany: async () => [] },
  };
  // The verifier is stubbed. No password hash, account, session token or grant is produced.
  const request = { name: record.name, password: "[redacted input]" };
  assert.equal(
    await authenticate(db, { ...request, setup: "yes" }, () => true),
    null,
  );
  assert.equal(await authenticate(db, request, () => false), null);
  assert.equal((await authenticate(db, request, () => true))?.id, record.id);
  row = { ...record, active: false };
  assert.equal(await authenticate(db, request, () => true), null);
  row = null;
  assert.equal(await authenticate(db, request, () => true), null);
  const upper = { ...request, name: record.name.toUpperCase() };
  db.user.findMany = async () => [record];
  assert.equal((await authenticate(db, upper, () => true))?.name, record.name);
  db.user.findMany = async () => [record, { ...record, name: "sample" }];
  assert.equal(await authenticate(db, upper, () => true), null);
  db.user.findMany = async () => [{ ...record, name: "Other" }];
  assert.equal(await authenticate(db, upper, () => true), null);
  row = record;
  allowed = false;
  assert.equal(await authenticate(db, request, () => true), null);
});
test("encrypted archive round-trip, tamper rejection and restore against synthetic table doubles", async () => {
  // Public all-zero algorithm test vector, never supplied to the runtime or stored as a credential.
  const vector = Buffer.alloc(32);
  const data: Record<string, any[]> = Object.fromEntries(
    tables.map((t) => [t, []]),
  );
  data.settings = [
    { id: "farm", value: { company: "SYNTHETIC ONLY" } },
      ...["stock","harvest","batch","payment","account","supplier","customer","sale"].map(k=>({id:k+"-detail:"+crypto.randomUUID(),value:{notes:"Fixture"}})),
    {
      id: "expense-detail:" + crypto.randomUUID(),
      value: { payer: "Synthetic payer" },
    },
  ];
  data.attachment = [
    { id: "fixture", data: Buffer.from("Example bill").toString("base64") },
  ];
  data.salesTransaction = [{ id: "fixture", amount: "26680", qty: "166" }];
  const sealed = encryptArchive(JSON.stringify(data), vector);
  assert(!JSON.stringify(sealed).includes("SYNTHETIC ONLY"));
  assert.throws(() => decryptArchive({ ...sealed, version: 0 }, vector));
  assert.throws(() =>
    decryptArchive({ ...sealed, tag: sealed.tag.slice(4) }, vector),
  );
  assert.throws(() =>
    decryptArchive(
      {
        ...sealed,
        data: (sealed.data.startsWith("A") ? "B" : "A") + sealed.data.slice(1),
      },
      vector,
    ),
  );
  assert.throws(() => decryptArchive(sealed, Buffer.alloc(32, 255)));
  const recovered = decryptArchive(JSON.parse(JSON.stringify(sealed)), vector);
  assert.deepEqual(recovered, data);
  const memory: any = {},
    deleted: string[] = [];
  const db: any = Object.fromEntries(
    tables.map((m) => [
      m,
      {
        deleteMany: async () => deleted.push(m),
        createMany: async ({ data }: any) => (memory[m] = data),
      },
    ]),
  );
  await assert.rejects(replaceArchive(db, { ...data, user: [] }));
  assert.equal(deleted.length, 0);
  await replaceArchive(db, recovered);
  assert.deepEqual(deleted, [...tables].reverse());
  assert.equal(memory.attachment[0].data.toString(), "Example bill");
  assert.equal(memory.salesTransaction[0].amount, "26680");
  assert.equal(memory.salesTransaction[0].qty, "166");
});
test("workbook gate accepts ordinary formula exports and rejects invalid ZIP or excessive worksheet scope", async () => {
  const book = new Excel.Workbook();
  excelTable(
    book,
    {
      key: "sales",
      title: "Sample",
      cols: ["Item", "Qty. (Kg)", "Rate (Rs)", "Amount (Rs)"],
      rows: [["Synthetic", "10", "2", "20"]],
      totals: ["Total", "10", "", "20"],
      from: "2026-01-01",
      to: "2026-01-01",
    },
    defaults,
  );
  const file = new Uint8Array(await book.xlsx.writeBuffer());
  assert.equal((await inspectXlsx(file)).worksheets, 1);
  await assert.rejects(inspectXlsx(file.subarray(0, 64)));
  const large = new Excel.Workbook();
  large.addWorksheet("Out of range").getCell("A20001").value = "Sample";
  await assert.rejects(
    inspectXlsx(new Uint8Array(await large.xlsx.writeBuffer())),
  );
  const zipped = new Excel.Workbook();
  const s = zipped.addWorksheet("Synthetic");
  for (let i = 0; i < 150; i++) s.addRow(["A".repeat(10000) + i]);
  await assert.rejects(
    inspectXlsx(new Uint8Array(await zipped.xlsx.writeBuffer())),
  );
});
test("cursor reads reassemble over 4 MB of synthetic sales with no missing or repeated rows", async () => {
  const records = Array.from({ length: 1201 }, (_, i) => ({
    id: String(i),
    createdAt: new Date(0),
    amount: "3",
    qty: "1",
    notes: "a".repeat(3600),
  }));
  const actor = { id: "sample", role: "Accountant" as const, name: "Sample" };
  let rev = 4;
  const db: any = {
    $transaction: async (fn: any) => fn(db),
    settings: { findUnique: async () => null, findMany: async () => [] },
    workbook: { findMany: async () => [] },
    report: { findMany: async () => [] },
    auditLog: { findFirst: async () => ({ id: rev }) },
  };
  for (const m of Object.values(models)) db[m] = { findMany: async () => [] };
  db.salesTransaction.findMany = async ({ cursor, take, skip }: any) => {
    const start = cursor ? Number(cursor.id) + skip : 0;
    return records.slice(start, start + take);
  };
  const handler = farmHandlers(
    db,
    async () => actor,
    () => {
      throw Error();
    },
  );
  const get = async (path: string) =>
    handler(
      new Request("http://127.0.0.1:3000" + path, {
        headers: { host: "127.0.0.1:3000" },
      }),
    );
  const a = await (await get("/api/farm")).json();
  assert.equal(a.data.sales.length, 10);
  let calls = 0;
  const all = await completePages(a, async (url) => {
    calls++;
    const response = await get(url);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert(Buffer.byteLength(body) < 4000000);
    return JSON.parse(body);
  });
  assert.equal(calls, 12);
  assert.equal(all.data.sales.length, records.length);
  assert.equal(
    new Set(all.data.sales.map((r: any) => r.id)).size,
    records.length,
  );
  assert.equal(sum(all.data.sales, "amount"), "3603");
  rev++;
  assert.equal(
    (await get("/api/farm?page=sales&revision=4&after=9")).status,
    409,
  );
  assert.equal((await get("/api/farm?page=users&revision=5")).status, 403);
  await assert.rejects(page(db, { ...actor, role: "Viewer" }, "sales"));
  await assert.rejects(
    completePages(
      { revision: 4, user: actor, data: { sales: [] }, next: { sales: "9" } },
      async () => ({ revision: 5 }),
    ),
  );
});
