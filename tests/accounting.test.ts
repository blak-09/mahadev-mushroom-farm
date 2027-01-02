import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balances,
  ledger,
  emptyBooks,
  synchronize,
  manual,
  undo,
  changeAccount,
  differences,
  balanced,
} from "../lib/accounting";
import { Data, models, dec } from "../lib/farm";
import {
  tables,
  validateTables,
  encryptArchive,
  decryptArchive,
} from "../lib/backup";
const date = "2027-01-01",
  later = "2027-01-02",
  actor = "Synthetic staff";
const fixture = (): Data =>
  Object.fromEntries(Object.keys(models).map((k) => [k, []]));
const sample = {
  date,
  reference: "test",
  narration: "Synthetic",
  lines: [
    { code: "1000", debit: "0.30", credit: "0" },
    { code: "3000", debit: "0", credit: "0.1" },
    { code: "3000", debit: "0", credit: "0.2" },
  ],
};
test("journals enforce exact paise, valid dates, unique references and non-destructive reversals", () => {
  const b = emptyBooks();
  for (const debit of ["0.31", "0.3001", "-1", "NaN", "1e2"])
    assert.throws(() =>
      manual(
        b,
        {
          ...sample,
          lines: [{ ...sample.lines[0], debit }, ...sample.lines.slice(1)],
        },
        actor,
      ),
    );
  assert.throws(() => manual(b, { ...sample, date: "2027-02-29" }, actor));
  assert.equal(b.journals.length, 0);
  const j = manual(b, sample, actor);
  assert.throws(() => manual(b, { ...sample, reference: " TEST " }, actor));
  assert.throws(() =>
    undo(b, { number: j.number, reason: "fix", date: "2026-12-31" }, actor),
  );
  const reversal = { number: j.number, reason: "fix", date: later };
  undo(b, reversal, actor);
  assert.throws(() => undo(b, reversal, actor));
  const book = ledger(b, "1000", later, later);
  assert.equal(book.summary.opening.toFixed(2), "0.30");
  assert.equal(book.rows[0].running.toString(), "0");
  assert.equal(j.lines[0].debit, "0.30");
});
test("account activation, group, parent and protected controls", () => {
  const b = emptyBooks(),
    a = {
      code: "1099",
      parent: "1000",
      active: true,
      group: "Assets",
      name: "Test cash",
    };
  changeAccount(b, a);
  assert.throws(() => changeAccount(b, { ...a, code: "1000" }));
  assert.throws(() =>
    changeAccount(b, { ...a, code: "1098", name: "Invalid", group: "Revenue" }),
  );
  changeAccount(b, { ...a, active: false });
  assert.throws(() =>
    manual(
      b,
      {
        ...sample,
        lines: [{ ...sample.lines[0], code: a.code }, ...sample.lines.slice(1)],
      },
      actor,
    ),
  );
});
test("sale, refund, advance, allocation, purchases, stock return and transfer reconcile without duplicate revenue", () => {
  const b = emptyBooks(),
    d = fixture();
  d.sales = [
    {
      id: "s",
      date,
      amount: "100",
      initial: "20",
      method: "Cash",
      status: "Partially Paid",
    },
    {
      id: "r",
      date: later,
      returnOf: "s",
      status: "Returned",
      amount: "-50",
      initial: "-10",
      method: "Cash",
    },
  ];
  d.accounts = [
    { id: "a", date, side: "In", method: "Cash", amount: "55" },
    {
      id: "t",
      date,
      method: "Cash",
      destination: "UPI",
      amount: "15",
      movement: "Transfer",
    },
  ];
  d.payments = [
    { id: "p", invoice: "s", date, settlementId: "a", amount: "40" },
  ];
  d.expenses = [
    { id: "e", date, amount: "35.2", treatment: "Inventory", status: "Unpaid" },
    {
      id: "c",
      date: later,
      amount: "-15.2",
      status: "Returned",
      treatment: "Inventory",
      returnOf: "e",
    },
    { id: "pending", date, approval: "Pending", amount: "10" },
  ];
  assert.equal(synchronize(b, d, actor).length, 7);
  assert.equal(synchronize(b, d, actor).length, 0);
  const totals = balances(b, date, later),
    v = (code: string) =>
      totals.find((a) => a.code === code)!.closing.toString();
  for (const [code, n] of Object.entries({
    "1000": "50",
    "1010": "15",
    "1100": "0",
    "1200": "20",
    "2000": "-20",
    "2100": "-15",
    "4000": "-100",
    "4100": "50",
    "6000": "0",
  }))
    assert.equal(v(code), n, code);
  assert.equal(
    totals.reduce((x, v) => x.plus(v.dr).minus(v.cr), dec(0)).toString(),
    "0",
  );
  for (const j of b.journals) balanced(j.lines);
});
test("historical review is explicit, source edits reverse and replace, deletion reverses once", () => {
  const b = emptyBooks(),
    d = fixture();
  d.customers.push({ id: "c", opening: "22" });
  d.expenses.push({ id: "old", amount: "5", date, status: "Unknown" });
  synchronize(b, d, actor, new Set(["customers:c"]), date);
  assert.equal(differences(b, d, later).length, 1);
  assert.equal(synchronize(b, d, actor).length, 1);
  d.expenses[0].amount = "5.01";
  const [reversal, replacement] = synchronize(b, d, actor);
  assert.equal(reversal.reverses, b.journals[1].number);
  assert.equal(replacement.lines[1].code, "2050");
  assert.throws(() =>
    undo(b, { number: replacement.number, date, reason: "incorrect" }, actor),
  );
  d.expenses = [];
  assert.equal(synchronize(b, d, actor).length, 1);
  assert.equal(synchronize(b, d, actor).length, 0);
  assert.equal(ledger(b, "6000", date, later).summary.closing.toString(), "0");
});
test("period and reconciliation history survive encrypted backup alongside journals", () => {
  const data: any = Object.fromEntries(tables.map((k) => [k, []]));
  data.settings = [
    { id: "finance:period", value: { month: 7, through: "2026-12-31" } },
    {
      id: "finance:bank:" + crypto.randomUUID(),
      value: { statement: "11.50", cleared: ["JV-00000001-0"] },
    },
  ];
  const key = new Uint8Array(32).fill(13);
  assert.deepEqual(
    decryptArchive(encryptArchive(JSON.stringify(data), key), key),
    data,
  );
  data.settings.push({ id: "finance:bank:invalid" });
  assert.throws(() => validateTables(data));
});
test("backup allowlist only admits chart and numbered journal keys under ledger", () => {
  const data: any = Object.fromEntries(tables.map((k) => [k, []]));
  data.settings = [{ id: "ledger:chart" }, { id: "ledger:JV-00000001" }];
  validateTables(data);
  data.settings.push({ id: "ledger:any" });
  assert.throws(() => validateTables(data));
});

test("journal pages retain the exact sequence and reject skipped rows", async () => {
  const { bookPage } = await import("../lib/journal-store");
  const b = emptyBooks();
  for (let i = 0; i < 101; i++)
    manual(b, { ...sample, reference: "round-" + i }, actor);
  const db = {
    settings: {
      findMany: async ({ where }: any) =>
        where.id === "ledger:chart"
          ? []
          : b.journals
              .map((value) => ({ id: "ledger:" + value.number, value }))
              .filter((r) => r.id > where.id.gt),
    },
  };
  const first = await bookPage(db, "");
  assert.equal(first.journals.length, 100);
  const last = await bookPage(db, first.next);
  assert.equal(last.journals.length, 1);
  assert.equal(last.next, "");
  assert.equal(last.journals[0].number, "JV-00000101");
  b.journals.shift();
  await assert.rejects(bookPage(db, ""), /order/);
});
test("a financial write cannot silently post unrelated historical balances", () => {
  const b = emptyBooks(),
    d = fixture();
  d.expenses = [
    {
      id: "unreviewed",
      amount: "125",
      initial: "125",
      treatment: "Depreciation",
      date,
    },
  ];
  d.accounts = [
    {
      id: "new",
      amount: "2.19",
      method: "Cash",
      movement: "Other Income",
      date,
    },
  ];
  assert.equal(synchronize(b, d, actor, new Set(["accounts:new"])).length, 1);
  assert.throws(() => synchronize(b, d, actor), /non-cash/);
});
