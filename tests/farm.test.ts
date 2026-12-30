import test from "node:test";
import assert from "node:assert/strict";
import {
  clean,
  models,
  Data,
  enrich,
  csr,
  validate,
  sum,
  NA,
  inventory,
  Row,
  defaults,
} from "../lib/farm";
import { report, metrics } from "../lib/reports";
import { excelTable, pdf } from "../lib/output";
import Excel from "exceljs";
const date = "2026-12-25",
  f = { from: date, to: date };
const row = (k: string, v: Row) =>
  clean(k, { id: crypto.randomUUID(), date, ...v });
function fixture() {
  const d: Data = Object.fromEntries(Object.keys(models).map((x) => [x, []]));
  for (const [batch, room] of [
    ["B26", "R6"],
    ["B27", "R5"],
  ]) {
    const item = "Button Mushroom",
      stage = batch === "B26" ? "2nd" : "1st";
    d.batches.push(
      row("batches", { name: batch, room, item, status: "Active" }),
    );
    d.harvest.push(
      row("harvest", { batch, stage, item, gross: "155", waste: "5" }),
    );
  }
  for (const [party, qty, rate, b] of [
    ["Demo Customer A", "81", "160", 0],
    ["Demo Customer B", "47", "160", 0],
    ["Demo Customer C", "30", "160", 1],
    ["Demo Customer D", "8", "175", 1],
  ] as const) {
    const { batch, item, stage } = d.harvest[b];
    d.sales.push(
      row("sales", { party, qty, rate, batch, item, stage, status: "Unpaid" }),
    );
  }
  return d;
}
test("operating ratios handle missing denominators and exclude capital expenses", () => {
  const d = fixture();
  d.sales = [];
  d.expenses = [{ amount: "900", treatment: "Operating" }, { amount: "500", treatment: "Capital" }];
  d.harvest = [{ net: "300", gross: "310", waste: "10" }];
  assert.equal(metrics(d).surplusRate, NA);
  assert.equal(metrics(d).operatingPerKg, "3.00");
  d.sales = [{ amount: "1200", qty: "10", initial: "0" }];
  d.harvest = [];
  assert.equal(metrics(d).surplusRate, "25.00");
  assert.equal(metrics(d).operatingPerKg, NA);
});
test("ledger, monthly, CSR and dashboard agree without conflating harvest and sales", () => {
  const d = fixture();
  validate(d);
  const a = enrich(d),
    m = metrics(a);
  assert.equal(m.revenue, "26680");
  assert.equal(m.qty, "166");
  assert.equal(m.production, "300");
  assert.equal(sum(csr(a), "amount"), "26680");
  assert.equal(report(a, "monthly", f).totals[2], "26680");
  assert.equal(report(a, "sales", f).totals[7], "166");
  // Same-day movements use UUIDs to break ties. Match balances by batch.
  const balances = new Map(inventory(a).map((r) => [r.batch, r.balance]));
  assert.equal(balances.get("B26"), "22");
  assert.equal(balances.get("B27"), "112");
  d.payments.push(
    row("payments", {
      invoice: d.sales[0].id,
      reference: "A",
      amount: "1000",
      method: "Cash",
    }),
  );
  assert.equal(enrich(d).sales[0].pending, "11960");
  assert.equal(metrics(enrich(d)).revenue, "26680");
  d.sales.pop();
  assert.equal(sum(csr(enrich(d)), "amount"), "25280");
});
test("unknown, Nil, decimal amounts, over-selling", () => {
  const d = fixture();
  d.harvest[0].waste = "";
  assert.equal(csr(enrich(d))[0].net, NA);
  d.harvest[0].waste = "50";
  assert.throws(() => validate(d));
  assert.equal(
    row("sales", { ...d.sales[0], rate: "0.10", qty: "0.15" }).amount,
    "0.02",
  );
  assert.equal(
    row("harvest", { ...d.harvest[0], gross: "Nil", waste: "Nil" }).grossState,
    "Nil",
  );
});
test("PDF pagination and XLSX round trip", async () => {
  const t = report(enrich(fixture()), "sales", f);
  const b = new Excel.Workbook();
  excelTable(b, t, defaults);
  const saved = new Excel.Workbook();
  await saved.xlsx.load(await b.xlsx.writeBuffer());
  const s = saved.worksheets[0];
  assert.equal(s.getCell("J7").result, 26680);
  assert.equal(s.getCell("H7").result, 166);
  const out = await pdf(
    { ...t, rows: Array(10).fill(t.rows).flat() },
    defaults,
  );
  assert(out.pages > 1);
  assert.equal(out.buffer.subarray(0, 4).toString(), "%PDF");
});
