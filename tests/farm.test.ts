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
import { excelTable, pdf, sheetLayout } from "../lib/output";
import { expenseHeaders } from "../lib/expense-sheet";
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
test("report payment mode, derived status, category and department combine for monthly and daily reports",()=>{
  const data=fixture();
  const base={date,category:"Packaging",method:"Cash",department:"Packing",status:"Unpaid",amount:"15.50",qty:"1",initial:"0"};
  data.expenses=[base,{...base,department:"Farm"},{...base,method:"UPI"},{...base,initial:"15.50"},{...base,category:"Fuel"}].map((r,i)=>({...r,id:String(i)}));
  const filters={...f,paymentStatus:"Unpaid",paymentMode:"Cash",category:"Packaging",department:"Packing"};
  const d=enrich(data);
  assert.equal(report(d,"expenses",filters).rows.length,1);
  assert.equal(report(d,"monthlyExpenses",filters).totals[2],"15.5");
  assert.equal(report(d,"monthlyExpenses",f).totals[2],"77.5");
});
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
test("daily and monthly downloads contain one branded sheet matching the register", async () => {
  const d = fixture();
  d.expenses.push(
    row("expenses", {
      category: "Packaging",
      description: "Cartons",
      vendor: "Test firm",
      qty: "1",
      rate: "23.75",
      treatment: "Operating",
      notes: "excluded note",
      payer: "Test payer",
      method: "Cash",
    }),
  );
  for (const key of ["expenses", "sales", "monthly", "monthlyExpenses"]) {
    const monthly = key.startsWith("monthly");
    const source = report(
      enrich(d),
      key,
      monthly ? { from: "2026-12-01", to: "2026-12-31" } : f,
    );
    const t = sheetLayout(source);
    assert.equal(sheetLayout(t), t);
    assert.equal(t.cols.length, monthly ? 7 : key === "sales" ? 11 : 9);
    if (key === "expenses") {
      assert.deepEqual(t.cols, expenseHeaders);
      assert.deepEqual(t.rows[0].slice(0, 5), [
        "1",
        "25-12-2026",
        "Test firm",
        "Packaging",
        "Cartons",
      ]);
      assert.equal(t.rows[0][8], "Test payer");
      assert.equal(t.totals[6], "23.75");
      assert.ok(!JSON.stringify(t).includes("excluded note"));
    } else assert.deepEqual(t.rows, source.rows);
    const book = new Excel.Workbook();
    excelTable(book, t, defaults);
    const copy = new Excel.Workbook();
    await copy.xlsx.load(await book.xlsx.writeBuffer());
    assert.equal(copy.worksheets.length, 1);
    const sheet = copy.worksheets[0];
    assert.equal(sheet.getImages().length, 1);
    assert.equal(sheet.getCell("A1").text, [defaults.company, defaults.address, t.title].join("\n"));
    assert.equal(sheet.getCell("A1").alignment.horizontal, "center");
    assert.equal(sheet.getRow(sheet.rowCount).getCell(1).text, "Prepared by");
    assert.equal(sheet.getRow(sheet.rowCount).getCell(sheet.columnCount).text, "Owner’s signature");
    assert.ok(
      t.title.includes(monthly ? "01-12-2026 to 31-12-2026" : "25-12-2026"),
    );
    assert.equal(sheet.columnCount, t.cols.length);
    assert.equal(sheet.rowCount, t.rows.length + 5);
    const out = await pdf(t, defaults);
    assert.equal(out.pages, 1);
    assert.equal(out.buffer.subarray(0, 5).toString(), "%PDF-");
  }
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
