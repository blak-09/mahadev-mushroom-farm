import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Data,
  models,
  Row,
  inventory,
  enrich,
  register,
  sum,
  clean,
  validate,
} from "../lib/farm";
import { cashDocuments, metrics, report } from "../lib/reports";
import { purchase, settlement } from "../lib/transactions";
import { outstanding } from "../lib/outstanding";
import { pdf, excelTable } from "../lib/output";
import { defaults } from "../lib/farm";
import Excel from "exceljs";
const id = () => crypto.randomUUID(),
  date = "2027-01-01",
  next = "2027-01-02",
  f = { from: date, to: next };
const bill = () => ({
  id: id(),
  date,
  description: "Fixture input",
  unit: "bag",
  qty: "10",
  rate: "100",
  discount: "50",
  tax: "25",
  vendor: "Test vendor",
  bill: "TEST-01",
});
function fixture() {
  const d: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  d.suppliers.push({ name: "Test vendor", opening: "0" });
  d.customers.push({ name: "Test buyer", opening: "0" });
  return d;
}
function post(d: Data, lines: { k: string; row: Row }[]) {
  for (const { k, row } of lines) d[k].push(row);
}
test("purchase creates one inventory receipt and a supplier balance, excludes costs from operating expenses", async () => {
  const d = fixture(),
    b = bill();
  post(d, purchase(d, b, {}));
  const full = enrich(d);
  assert.equal(inventory(full)[0].balance, "10");
  assert.equal(metrics(full).operating, "0");
  assert.equal(full.expenses[0].pending, "975");
  assert.equal(report(full, "supplier", f).rows.at(-1)?.[6], "975");
  assert.throws(
    () => purchase(d, { ...b, id: id(), bill: " test-01 " }, {}),
    /already posted/,
  );
  const table = report(full, "purchases", f);
  assert.equal(table.totals[10], "975");
  const book = new Excel.Workbook();
  excelTable(book, table, defaults);
  assert.equal(book.worksheets[0].getCell("K3").value, 975);
  assert.ok((await pdf(table, defaults)).buffer.length > 500);
});
test("purchase returns prorate discount and tax, cap at actual stock and refund the paid excess once", () => {
  const d = fixture(),
    b = { ...bill(), initial: "900", method: "Cash", reference: "PAY1" };
  post(d, purchase(d, b, {}));
  const ret = {
    id: id(),
    date: next,
    returnOf: b.id,
    bill: "RET",
    notes: "Defect",
    qty: "4",
    reference: "REF1",
    method: "Cash",
  };
  assert.throws(() => purchase(d, { ...ret, qty: "11" }, {}), /exceeds/);
  assert.throws(() => purchase(d, { ...ret, method: "" }, {}), /mode/);
  d.stock.push(
    clean("stock", {
      id: id(),
      date,
      item: b.description,
      qty: "7",
      unit: "bag",
      movement: "Used",
    }),
  );
  assert.throws(() => purchase(d, ret, {}), /Insufficient/);
  d.stock.pop();
  post(d, purchase(d, ret, {}));
  const full = enrich(d);
  assert.equal(full.expenses[1].amount, "-390.00");
  assert.equal(full.expenses[1].tax, "-10.00");
  assert.equal(full.expenses[0].pending, "0");
  assert.equal(inventory(full)[0].balance, "6");
  assert.equal(register(full)[1].debit, "315");
  assert.equal(sum(cashDocuments(full, "In"), "amount"), "315");
  assert.equal(sum(cashDocuments(full, "Out"), "amount"), "900");
  assert.equal(enrich(d, date).expenses[0].pending, "75");
});
test("split supplier payment and later advance allocation reconcile without repeating cash", () => {
  const d = fixture(),
    a = bill(),
    b = { ...bill(), bill: "TEST-02" };
  for (const r of [a, b]) post(d, purchase(d, r, {}));
  const h = {
    id: id(),
    method: "Cash",
    side: "Out",
    counterparty: a.vendor,
    amount: "900",
    date,
    reference: "P1",
  };
  const parts = [
    { invoice: a.id, amount: "300" },
    { invoice: b.id, amount: "100" },
  ];
  post(d, settlement(d, h, parts, {}));
  assert.equal(enrich(d).accounts[0].available, "500");
  assert.throws(
    () =>
      settlement(
        d,
        { advance: h.id, date: next },
        [{ invoice: b.id, amount: "501" }],
        {},
      ),
    /available/,
  );
  post(
    d,
    settlement(
      d,
      { advance: h.id, date: next },
      [{ invoice: b.id, amount: "500" }],
      {},
    ),
  );
  const full = enrich(d);
  assert.equal(full.accounts[0].available, "0");
  assert.equal(enrich(d, date).accounts[0].available, "500");
  assert.equal(sum(register(full), "credit"), "900");
  assert.equal(sum(cashDocuments(full, "Out"), "amount"), "900");
  assert.equal(report(full, "supplier", f).rows.at(-1)?.[6], "1050");
  assert.equal(sum(outstanding(full, "payables", f), "pending"), "1050");
  assert.equal(metrics(full).operating, "0");
});
test("customer advance and split receipts are not revenue; invalid allocations fail atomically", () => {
  const d = fixture(),
    batch = "A",
    item = "Synthetic";
  d.batches.push({ name: batch, date, item, room: "Test" });
  d.harvest.push({ batch, item, date, gross: "10", waste: "0" });
  for (const qty of ["3", "4"])
    d.sales.push(
      clean("sales", {
        id: id(),
        date,
        batch,
        item,
        qty,
        stage: "1",
        party: "Test buyer",
        rate: "100",
        status: "Unpaid",
      }),
    );
  const h = {
    id: id(),
    method: "Cash",
    side: "In",
    counterparty: "Test buyer",
    amount: "500",
    date,
    reference: "R1",
  };
  post(d, settlement(d, h, [], {}));
  assert.equal(sum(outstanding(enrich(d), "receivables", f), "pending"), "200");
  const p = { invoice: d.sales[0].id, amount: "200" },
    advance = { advance: h.id, date: next };
  assert.throws(() => settlement(d, advance, [p, p], {}), /Duplicate/);
  assert.throws(
    () => settlement(d, advance, [p, { invoice: id(), amount: "100" }], {}),
    /party/,
  );
  assert.throws(
    () => settlement(d, { ...h, id: id() }, [], {}),
    /already used/,
  );
  assert.equal(d.payments.length, 0);
  post(
    d,
    settlement(d, advance, [p, { invoice: d.sales[1].id, amount: "300" }], {}),
  );
  const full = enrich(d);
  assert.equal(metrics(full).revenue, "700");
  assert.equal(metrics(full).receipts, "500");
  assert.equal(register(full).length, 1);
  assert.equal(report(full, "customer", f).rows.at(-1)?.[6], "200");
  d.sales[0].party = "other";
  assert.throws(() => validate(d), /mismatch/);
});
test("multi-item invoice applies configured tax after discounts, allocates once and rejects partial failures", () => {
  const d = fixture(),
    x = {
      ...bill(),
      tax: "",
      taxRate: "5",
      initial: "1000",
      method: "Cash",
      reference: "PAY",
    },
    c = { taxRate: "5" };
  const second = { description: "Second", qty: "3", unit: "kg", rate: "10" };
  assert.throws(() => purchase(d, x, {}, [second]), /active tax/);
  assert.throws(() => purchase(d, x, c, [{ ...second, qty: "0" }]));
  assert.equal(d.expenses.length, 0);
  post(d, purchase(d, x, c, [second]));
  assert.deepEqual(
    d.expenses.map((r) => r.purchaseId),
    [x.id, x.id],
  );
  assert.equal(d.stock.length, 2);
  assert.equal(d.expenses[0].tax, "47.50");
  assert.equal(sum(d.expenses, "initial"), "1000");
  assert.equal(enrich(d).expenses[1].pending, "27.5");
  assert.throws(() => purchase(d, x, c, [second]), /already posted/);
});
