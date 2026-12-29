import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clean,
  Data,
  models,
  enrich,
  inventory,
  register,
  validate,
  defaults,
} from "../lib/farm";
import {
  invoiceTable,
  reviewExpense,
  returnRow,
  dueExpenses,
} from "../lib/workflows";
import { report, metrics } from "../lib/reports";
import { excelTable, pdf } from "../lib/output";
import Excel from "exceljs";
const date = "2027-01-31";
const id = () => crypto.randomUUID();
function fixture() {
  const d: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  const lot = { batch: "Lot", item: "Crop", stage: "Spring", date };
  d.batches.push({ ...lot, name: lot.batch, room: "Room" });
  d.harvest.push({ ...lot, gross: "50", waste: "0" });
  d.sales.push(
    clean("sales", {
      id: id(),
      ...lot,
      party: "Test",
      qty: "50",
      rate: "160",
      discount: "100",
      initial: "5000",
      method: "Cash",
      status: "Partially Paid",
    }),
  );
  return d;
}
test("discount, partial return, stock, refund and net invoice reconcile", async () => {
  const d = fixture(),
    sale = d.sales[0];
  assert.equal(sale.amount, "7900.00");
  assert.throws(
    () => clean("sales", { ...sale, discount: "8001" }),
    /Discount/,
  );
  const input = {
    id: id(),
    date: "2027-02-01",
    qty: "10",
    returnOf: sale.id,
    notes: "fixture",
  };
  d.sales.push(returnRow(d, input));
  validate(d);
  const after = enrich(d);
  assert.equal(after.sales[0].pending, "1320");
  assert.equal(enrich(d, date).sales[0].pending, "2900");
  assert.equal(inventory(after)[0].balance, "10");
  assert.equal(metrics(after).revenue, "6320");
  const invoice = invoiceTable(after, sale.id);
  assert.equal(invoice.totals[1], "1320");
  assert.ok((await pdf(invoice, defaults)).buffer.length > 500);
  assert.throws(() => returnRow(d, { ...input, qty: "41" }), /remaining/);
  assert.throws(() => returnRow(d, { ...input, qty: "40" }), /Refund/);
  d.sales.push(
    returnRow(d, {
      ...input,
      id: id(),
      qty: "40",
      method: "Cash",
      reference: "refund one",
    }),
  );
  validate(d);
  const final = enrich(d);
  assert.equal(metrics(final).revenue, "0");
  assert.equal(metrics(final).receipts, "0");
  assert.equal(final.sales[0].pending, "0");
  assert.equal(register(final).at(-1)?.credit, "5000");
  assert.equal(inventory(final)[0].balance, "50");
});
test("spreadsheet export keeps discounted amount when Excel recalculates", () => {
  const d = enrich(fixture());
  const t = report(d, "sales", { from: date, to: date });
  const book = new Excel.Workbook();
  excelTable(book, t, defaults, "Test");
  assert.equal(book.worksheets[0].getCell("J3").value, 7900);
});
test("month-end recurrence, admin-only approval and pending payment guard", () => {
  const d = fixture();
  const r = clean("expenses", {
    id: id(),
    date,
    qty: "1",
    rate: "20",
    category: "Test",
    treatment: "Operating",
    approval: "Pending",
    repeat: "Monthly",
  });
  d.expenses = [r];
  assert.equal(metrics(enrich(d)).expenses, "0");
  assert.throws(
    () => reviewExpense(d, r, r, false, "Approved", "Operator"),
    /Administrator/,
  );
  assert.throws(
    () =>
      reviewExpense(
        d,
        { ...r, approval: "Approved" },
        undefined,
        false,
        undefined,
        "Operator",
      ),
    /approval/,
  );
  d.payments.push({ invoice: r.id, date, amount: "10" });
  assert.throws(() => validate(d), /invoice/);
  d.payments = [];
  const approved = reviewExpense(d, r, r, true, "Approved", "Admin");
  d.expenses = [approved];
  assert.equal(metrics(enrich(d)).expenses, "20");
  assert.throws(
    () => reviewExpense(d, r, approved, true, undefined, "Admin"),
    /locked/,
  );
  const day = "2027-02-28";
  assert.equal(dueExpenses(d.expenses, day).length, 1);
  d.expenses.push({ ...r, date: day, id: id(), repeat: "", repeatOf: r.id });
  assert.equal(dueExpenses(d.expenses, day).length, 0);
  assert.equal(dueExpenses(d.expenses, "2027-03-31").length, 1);
});
