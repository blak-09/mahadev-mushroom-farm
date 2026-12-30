import test from "node:test";
import assert from "node:assert/strict";
import {
  assetEvent,
  registerAsset,
  bookValue,
  budgetResult,
  makeBudget,
  managementAlerts,
  taxRecord,
  taxSettings,
  taxSummary,
} from "../lib/management";
import { manage } from "../lib/management-store";
import { models, Data } from "../lib/farm";
import { tables, decryptArchive, encryptArchive } from "../lib/backup";
import { savePayDraft } from "../lib/payroll";
import { payrollPost } from "../lib/payroll-post";
import { readBooks } from "../lib/journal-store";
import { balances, differences } from "../lib/accounting";
import { changeWorkforce } from "../lib/workforce";
const open = { month: 4, through: "" },
  closed = { month: 4, through: "2021-04-30" };
const fixture = (): Data =>
  Object.fromEntries(Object.keys(models).map((k) => [k, []]));
const asset = {
  id: "eq-12",
  category: "Machinery",
  name: "Test equipment",
  supplier: "Fixture",
  date: "2021-04-01",
  life: "1",
  annual: "0",
  cost: "1240",
  residual: "40",
  accumulated: "0",
  method: "Straight line",
  source: "",
  next: "2021-04-12",
};
const event = {
  id: "EQ-12",
  date: "2021-04-10",
  kind: "Depreciation",
  amount: "9999",
  note: "Synthetic",
  next: "",
};
test("asset costs, duplicate months, residual floor, maintenance, disposal and locks", () => {
  const d = fixture();
  const a = registerAsset(asset, d, open);
  assert.throws(() => registerAsset(asset, d, closed));
  assert.throws(() =>
    registerAsset({ ...asset, source: "not-found" }, d, open),
  );
  assert.throws(() => registerAsset({ ...asset, residual: "1300" }, d, open));
  assert.throws(() => assetEvent(a, event, closed));
  const first = assetEvent(a, event, open);
  assert.equal(bookValue(first).value, "1140.00");
  assert.throws(() => assetEvent(first, event, open));
  const service = assetEvent(
    first,
    { ...event, kind: "Maintenance", amount: "12", next: "2021-12-01" },
    open,
  );
  assert.equal(service.next, "2021-12-01");
  assert.equal(bookValue(service).value, "1140.00");
  assert.equal(
    managementAlerts({ assets: [service], budgets: [], taxes: [], pay: [] }, d)
      .length,
    1,
  );
  const disposed = assetEvent(service, { ...event, kind: "Disposal" }, open);
  assert.equal(bookValue(disposed).value, "0.00");
  assert.throws(() => assetEvent(disposed, event, open));
  const end = registerAsset({ ...asset, accumulated: "1199" }, d, open);
  assert.equal(bookValue(assetEvent(end, event, open)).value, "40.00");
  const reducing = registerAsset(
    { ...asset, method: "Reducing balance", annual: "12" },
    d,
    open,
  );
  assert.equal(bookValue(reducing).next, "12.40");
});
const plan = {
  span: "Annual",
  month: "2021-04",
  category: "Salary",
  department: "Packing",
  planned: "100",
};
test("annual and monthly plans separate returns, rejected expenses, departments and payroll", () => {
  const b = makeBudget(plan, open, "Admin");
  assert.equal(b.to, "2022-03-31");
  assert.throws(() => makeBudget({ ...plan, month: "2021-05" }, open, "Admin"));
  assert.throws(() => makeBudget(plan, closed, "Admin"));
  const r = {
    category: "salary",
    department: "Packing",
    amount: "100",
    date: "2021-04-01",
  };
  const expenses = [
    r,
    { ...r, amount: "-20" },
    { ...r, department: "Other" },
    { ...r, approval: "Rejected" },
    { ...r, approval: "Pending" },
    { ...r, date: "2022-04-01" },
  ];
  const pay = [{ ...r, amount: "50", date: "2022-03-31" }];
  assert.deepEqual(budgetResult(b, expenses, pay), {
    actual: "130.00",
    remaining: "-30.00",
    variance: "30.00",
    over: true,
    percent: "130.00%",
  });
  const month = makeBudget({ ...plan, span: "Monthly" }, open, "Admin");
  assert.equal(month.to, "2021-04-30");
  assert.equal(budgetResult(month, expenses, pay).actual, "80.00");
});
const settings = taxSettings({
  gstin: "",
  rates: "5,12",
  reviewer: "Synthetic",
});
const invoice = {
  source: "s",
  side: "Sales",
  number: "TEST-01",
  gstin: "",
  treatment: "Taxable",
  rate: "5",
  tds: "1",
  reference: "Test",
};
test("tax-inclusive register respects configured rates, exemptions, returns, TDS and posted purchase amounts", () => {
  const d = fixture();
  const row = { date: "2021-04-01", amount: "105", id: "s" };
  d.sales.push(row);
  const sale = taxRecord(invoice, settings, d, open);
  assert.equal(sale.base, "100.00");
  assert.equal(sale.tax, "5.00");
  assert.throws(() => taxRecord(invoice, settings, d, closed));
  for (const change of [
    { rate: "18" },
    { treatment: "Exempt" },
    { reference: "" },
    { tds: "200" },
    { gstin: "bad" },
  ])
    assert.throws(() =>
      taxRecord({ ...invoice, ...change }, settings, d, open),
    );
  assert.equal(
    taxRecord(
      { ...invoice, treatment: "Non-taxable", rate: "0" },
      settings,
      d,
      open,
    ).base,
    "105.00",
  );
  d.expenses.push({ ...row, purchase: "Purchase", tax: "7" });
  assert.throws(() =>
    taxRecord({ ...invoice, side: "Purchases" }, settings, d, open),
  );
  d.sales.push({ ...row, id: "s2", amount: "-105" });
  const credit = taxRecord({ ...invoice, source: "s2" }, settings, d, open);
  assert.deepEqual(taxSummary([sale, credit], "Sales"), {
    base: "0.00",
    tds: "0.00",
    tax: "0.00",
    total: "0.00",
  });
});
function store() {
  const rows = new Map<string, any>();
  const settings = {
    findUnique: async ({ where }: any) => rows.get(where.id),
    findMany: async ({ where }: any) =>
      [...rows.values()].filter((r) =>
        where.OR
          ? where.OR.some((k: any) => r.id.startsWith(k.id.startsWith))
          : typeof where.id === "string"
            ? r.id === where.id
            : r.id.startsWith(where.id.startsWith),
      ),
    createMany: async ({ data }: any) =>
      data.forEach((r: any) => rows.set(r.id, r)),
    update: async ({ where, data }: any) =>
      rows.set(where.id, { ...where, ...data }),
    upsert: async ({ create }: any) => rows.set(create.id, create),
  };
  return { rows, settings };
}
test("approval freezes inputs, rejects repeats and stale totals, settles payable without reconciliation reversal", async () => {
  const t = store(),
    id = "ABC",
    month = "2021-04",
    date = "2021-04-30";
  await changeWorkforce(
    t,
    "employee",
    {
      id,
      name: "Test",
      department: "Pack",
      designation: "Worker",
      contact: "",
      joined: "2021-04-01",
      basis: "Daily",
      rate: "100",
      type: "Daily wage",
      status: "Active",
    },
    open,
  );
  const mark = { id, date, hours: "8", overtime: "0", status: "Present" };
  await changeWorkforce(t, "attendance", mark, open);
  const draft = {
    id,
    month,
    bonus: "0",
    advance: "10",
    deductions: "5",
    paid: "20",
    overtimeRate: "0",
    basic: "",
  };
  const req = { id, month, date, method: "1000" };
  const approve = () => payrollPost(t, "approvePay", req, open, "Test");
  await savePayDraft(t, draft, open);
  await changeWorkforce(t, "attendance", { ...mark, status: "Half Day" }, open);
  await assert.rejects(approve(), /changed/);
  await changeWorkforce(t, "attendance", mark, open);
  await assert.rejects(payrollPost(t, "approvePay", req, closed, "Test"));
  const r = await approve();
  assert.equal(r.after.pending, "65.00");
  await assert.rejects(approve());
  await assert.rejects(savePayDraft(t, draft, open));
  await assert.rejects(changeWorkforce(t, "attendance", mark, open));
  const pay = (amount: string) =>
    payrollPost(t, "payBalance", { ...req, amount }, open, "Test");
  await assert.rejects(pay("66"));
  await pay("60");
  await pay("5");
  await assert.rejects(pay("1"));
  const books = await readBooks(t);
  assert.equal(books.journals.length, 3);
  assert.equal(differences(books, fixture()).length, 0);
  const sums = balances(books, date, date);
  assert.ok(sums.find((a) => a.code === "HR-PAY")!.closing.eq(0));
  assert.ok(sums.find((a) => a.code === "1000")!.closing.eq(-85));
  assert.ok(sums.find((a) => a.code === "HR-WAGE")!.closing.eq(100));
  const data = fixture();
  data.sales.push({ id: "s", date, amount: "105" });
  for (const [kind, input] of [
    ["asset", asset],
    ["event", event],
    ["budget", plan],
    ["profile", settings],
    ["tax", invoice],
  ] as const)
    await manage(t, kind, input, open, "Test", data);
  const archive: any = Object.fromEntries(tables.map((k) => [k, []]));
  archive.settings = [...t.rows.values()];
  const key = new Uint8Array(32).fill(8);
  assert.deepEqual(
    decryptArchive(encryptArchive(JSON.stringify(archive), key), key),
    archive,
  );
});
