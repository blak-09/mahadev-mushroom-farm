import test from "node:test";
import assert from "node:assert/strict";
import {
  Data,
  Row,
  models,
  clean,
  enrich,
  validate,
  inventory,
  NA,
  defaults,
} from "../lib/farm";
import { valuation } from "../lib/stock-cost";
import { report } from "../lib/reports";
import { pdf, excelTable } from "../lib/output";
import Excel from "exceljs";
import { countAdjustment } from "../lib/operations";
import { emptyBooks, synchronize, ledger, balanced } from "../lib/accounting";
import { purchase } from "../lib/transactions";
const start = "2027-01-01",
  mid = "2027-01-02",
  end = "2027-01-03",
  f = { from: start, to: end };
const id = () => crypto.randomUUID();
function fixture() {
  const d: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  d.batches.push({
    name: "B",
    room: "R",
    item: "Test crop",
    date: start,
    target: "20",
    bags: "6",
  });
  return d;
}
const stock = (over: Row = {}) =>
  clean("stock", {
    id: id(),
    item: "Test input",
    date: start,
    movement: "Opening",
    qty: "10",
    unit: "kg",
    unitCost: "5",
    ...over,
  });
test("moving average replays backdated costs, isolates units, protects negative dates, and refreshes journals", () => {
  const d = fixture(),
    b = emptyBooks();
  const use = stock({
    date: end,
    movement: "Used",
    qty: "4",
    unitCost: "",
    useBatch: "B",
  });
  d.stock = [use, stock(), stock({ unit: "bag", unitCost: "99" })];
  validate(d);
  synchronize(b, d, "Tester");
  const receipt = stock({
    date: mid,
    movement: "Received",
    unitCost: "15",
    unit: "KG",
  });
  d.stock.push(receipt);
  const changes = synchronize(b, d, "Tester", new Set(["stock:" + receipt.id]));
  assert.equal(changes.filter((j) => j.reverses).length, 1);
  const v = inventory(d).find((r) => r.unit.toLowerCase() === "kg")!;
  assert.equal(v.value, "160.00");
  assert.equal(v.average, "10.0000");
  assert.equal(ledger(b, "1210", start, end).summary.closing.toString(), "40");
  assert.equal(synchronize(b, d, "Tester").length, 0);
  use.useBatch = "";
  use.date = "2026-12-31";
  assert.throws(() => validate(d), /Insufficient/);
});
test("unknown receipt cost stays unknown until depletion, zero is explicit and expiry follows earliest remaining lot", () => {
  const d = fixture();
  d.stock = [
    stock({ unitCost: "", expiry: end }),
    stock({ movement: "Received", expiry: mid }),
  ];
  assert.equal(inventory(d)[0].value, NA);
  d.stock.push(stock({ movement: "Used", unitCost: "", date: mid }));
  assert.equal(inventory(d)[0].expiry, end);
  d.stock.push(
    stock({ movement: "Used", unitCost: "", date: mid }),
    stock({ movement: "Received", unitCost: "0", date: end }),
  );
  assert.equal(inventory(d)[0].value, "0.00");
  assert.equal(inventory(d)[0].balance, "10");
});
test("rejected harvest is excluded once, stock loss and cost of sales reconcile with original-cost returns", async () => {
  const d = fixture(),
    b = emptyBooks();
  const crop = { item: "Test crop", batch: "B", stage: "1st" };
  d.harvest = [
    clean("harvest", {
      ...crop,
      id: id(),
      date: start,
      gross: "12",
      waste: "2",
      unitCost: "10",
      grade: "A",
      quality: "Good",
      reason: "Quality Rejection",
    }),
  ];
  d.stock = [
    stock({
      ...crop,
      date: mid,
      movement: "Wastage",
      unitCost: "",
      reason: "Spoilage",
      qty: "1",
    }),
  ];
  const sale = {
    ...crop,
    id: id(),
    date: mid,
    qty: "4",
    initial: "0",
    amount: "100",
    status: "Unpaid",
  };
  d.sales = [
    sale,
    {
      ...sale,
      id: id(),
      date: end,
      returnOf: sale.id,
      qty: "-2",
      amount: "-50",
    },
  ];
  d.expenses = [
    {
      id: id(),
      date: start,
      costType: "Labour",
      amount: "100",
      initial: "0",
      treatment: "Operating",
      batch: "B",
      status: "Unpaid",
    },
  ];
  validate(d);
  synchronize(b, d, "Tester");
  const closing = (k: string) =>
    ledger(b, k, start, end).summary.closing.toString();
  assert.equal(closing("1200"), "70");
  assert.equal(closing("1210"), "0");
  assert.equal(closing("6200"), "10");
  assert.equal(closing("5000"), "20");
  for (const j of b.journals) balanced(j.lines);
  const full = enrich(d);
  assert.equal(inventory(full)[0].balance, "7");
  assert.equal(report(full, "wastage", f).rows.length, 2);
  assert.deepEqual(report(full, "batchCosts", f).rows[0].slice(-3), [
    "100.00",
    "50",
    "30",
  ]);
  for (const k of [
    "batchCosts",
    "inventory",
    "stockLedger",
    "wasteMonth",
    "wasteBatch",
    "wastage",
  ]) {
    const t = report(full, k, f);
    assert.ok(t.rows.length);
    const book = new Excel.Workbook();
    excelTable(book, t, defaults);
    assert.ok((await pdf(t, defaults)).buffer.length > 500);
  }
});
test("physical count computes the difference on server and requires an explanation", () => {
  const d = fixture();
  d.stock = [stock()];
  const entry = {
    id: id(),
    date: end,
    notes: "Recount",
    counted: "7.25",
    key: inventory(d)[0].key,
  };
  assert.throws(() => countAdjustment(d, { ...entry, notes: "" }, "Reviewer"));
  const a = countAdjustment(d, entry, "Reviewer");
  assert.equal(a.movement, "Adjustment -");
  assert.equal(a.qty, "2.75");
  d.stock.push(a);
  assert.equal(inventory(d)[0].balance, "7.25");
  assert.throws(() => countAdjustment(d, entry, "Reviewer"), /matches/);
  assert.throws(() => stock({ expiry: "2026-01-01" }));
  assert.throws(() => stock({ movement: "Wastage", unitCost: "" }));
});
test("purchase credit variance and stock book close to identical carrying value", () => {
  const d = fixture(),
    b = emptyBooks();
  d.suppliers = [{ name: "Vendor" }];
  const r = {
    id: id(),
    date: start,
    vendor: "Vendor",
    bill: "PO",
    description: "Test input",
    unit: "kg",
    qty: "10",
    rate: "15",
  };
  d.stock = [stock()];
  for (const x of [
    r,
    {
      id: id(),
      date: end,
      bill: "CR",
      qty: "2",
      returnOf: r.id,
      notes: "Return",
    },
  ])
    for (const l of purchase(d, x, {})) d[l.k].push(l.row);
  synchronize(b, d, "Test");
  assert.equal(valuation(d).pools[0].value, "180.00");
  assert.equal(ledger(b, "1200", start, end).summary.closing.toString(), "180");
  assert.equal(ledger(b, "8010", start, end).summary.closing.toString(), "-10");
});

test("as-of balances exclude future movements, preserve prior opening and support an explicit zero", () => {
  const d = fixture();
  d.stock = [
    stock(),
    stock({ movement: "Used", unitCost: "", qty: "2", date: mid }),
    stock({ movement: "Received", unitCost: "0", date: end }),
  ];
  const t = report(enrich(d), "inventory", { from: mid, to: mid });
  assert.deepEqual(t.rows[0].slice(5, 11), [
    "10",
    "0",
    "2",
    "8",
    "5.0000",
    "40.00",
  ]);
});
test("sales return cost uses cumulative pennies and a depleted pool starts fresh", () => {
  const d = fixture();
  d.stock = [stock({ qty: "3", unitCost: "" })];
  d.expenses = [{ id: d.stock[0].id, purchase: "Purchase", amount: "1.00" }];
  const sale = { id: id(), date: mid, item: "Test input", qty: "3" };
  d.sales = [
    sale,
    ...Array.from({ length: 3 }, () => ({
      ...sale,
      id: id(),
      date: end,
      qty: "-1",
      returnOf: sale.id,
    })),
  ];
  const v = valuation(d);
  assert.deepEqual(
    v.rows.slice(-3).map((r) => r.cost),
    ["0.33", "0.34", "0.33"],
  );
  assert.equal(v.pools[0].value, "1.00");
});
