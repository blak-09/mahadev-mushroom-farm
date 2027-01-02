import test from "node:test";
import assert from "node:assert/strict";
import Excel from "exceljs";
import { defaults, clean, range } from "../lib/farm";
import { checkActive, available, checkMasters, rateFor, isRawMaterial } from "../lib/masters";
import { packTotal } from "../lib/summary";
import {
  monthlySheet,
  templateRow,
  expenseHeaders,
  isExpenseSheet,
  expenseHeaderIndex,
  reportFooter,
} from "../lib/expense-sheet";
import { readSheet } from "../lib/read-sheet";
import { saveDetails, withDetails } from "../lib/details";
import JSZip from "jszip";
test("raw material choices are scoped, editable and preserve historical values", () => {
  assert.ok(isRawMaterial("Raw Material"));
  assert.ok(isRawMaterial(" RAW  MATERIALS "));
  assert.ok(!isRawMaterial("Packaging"));
  const items = available(defaults, "rawMaterial");
  assert.equal(items.length, 25);
  assert.equal(items[0], "Wheat Straw (Bhusha)");
  assert.deepEqual(items.slice(-4), ["PP plastic", "Thermacol Packing Box", "Packing Tape", "Blade"]);
  assert.equal(available(defaults,"subcategory").includes("Urea"),false);
  const c = {...defaults,rawMaterial:"Gypsum", inactive_rawMaterial:"Urea"};
  checkMasters(c);
  const row = {category:"Raw Materials",subcategory:"Urea"};
  assert.throws(()=>checkActive(c,row),/Inactive/);
  checkActive(c,row,row);
  checkActive(c,{...row,category:"Other Expenses"});
});
test("daily sheet import detects the nine-column header and excludes signature lines",()=>{
  const daily=[["Daily Expenses"],expenseHeaders];
  assert.equal(expenseHeaderIndex(daily),1);
  assert.equal(isExpenseSheet(daily),true);
  assert.equal(expenseHeaderIndex([[],[],[],[],[],expenseHeaders]),5);
  assert.equal(reportFooter(["Prepared by","","Owner’s signature"]),true);
  assert.equal(reportFooter(["Prepared by","2026-01-01","Test firm"]),false);
  assert.throws(()=>checkMasters({...defaults,invoicePrefix:"unsafe/"}));
  assert.throws(()=>checkMasters({...defaults,companyEmail:"invalid"}));
});
test("deactivation blocks new entries, retains old records and recent options are unique", () => {
  const c = {
    ...defaults,
    item: "Synthetic",
    inactive_item: "Prior",
    saleRates: '[["Synthetic","8.25"]]',
  };
  checkMasters(c);
  assert.deepEqual(available(c, "item", ["Prior", "synthetic", "Synthetic"]), [
    "synthetic",
  ]);
  assert.throws(
    () => checkMasters({ ...c, item: "Synthetic, SYNTHETIC " }),
    /Duplicate/,
  );
  assert.throws(() => checkActive(c, { item: "prior" }), /Inactive/);
  checkActive(c, { item: "Prior" }, { item: "Prior" });
  const row = {
    item: "Synthetic",
    party: "Fixture",
    date: "2027-02-01",
    id: "new",
  };
  assert.equal(rateFor(c, [], row)?.rate, "8.25");
  assert.equal(
    rateFor(
      c,
      [
        { ...row, id: "1", date: "2027-01-01", rate: "20" },
        { ...row, id: "2", date: "2027-02-02", rate: "30" },
      ],
      row,
    )?.rate,
    "20",
  );
  assert.deepEqual(range("Last 30 Days", row.date), [
    "2027-01-03",
    "2027-02-01",
  ]);
});
test("packing units remain separate from sales kg", () => {
  assert.equal(
    packTotal([
      { packing: "Peti (15 Kg) + 1 Plastic (30 PB)", boxes: "5" },
      { packing: "Peti", boxes: "5" },
      { packing: "Plastic", boxes: "1 Plastic (40 PB)" },
    ]),
    "10 + 2P",
  );
  assert.equal(
    packTotal([{ boxes: "10 + 2P" }, { packing: "PB", boxes: "10" }]),
    "10 + 2P + 10 PB",
  );
  assert.equal(packTotal([{ packing: "Custom", boxes: "unknown" }]), "?");
});
test("expense template skips formula-only blanks and requires explicit classification", () => {
  assert.equal(templateRow(["1"], "Jan 2027", 7, ""), null);
  const cells = [
    "1",
    "03-01-2027",
    "",
    "Fixture",
    "Synthetic cost",
    "Type",
    "12.35",
    "Cash",
    "Worker",
  ];
  assert.throws(() => templateRow(cells, "Jan 2027", 7, ""), /classification/);
  const r = clean("expenses", templateRow(cells, "Jan 2027", 7, "Operating")!);
  assert.equal(r.date, "2027-01-03");
  assert.equal(r.amount, "12.35");
  assert.equal(r.status, "Unknown");
  assert.equal(r.sourceRow, "Jan 2027!7");
  assert.equal(r.payer, "Worker");
});
test("expense detail records stay separate from Prisma fields and reload only for the right row", async () => {
  const saved: any[] = [];
  const t = {
    settings: {
      upsert: async ({ create }: any) => saved.push(create),
      findMany: async () => saved,
    },
  };
  const row = {
    id: crypto.randomUUID(),
    payer: "Synthetic",
    department: "Test",
    amount: "10",
  };
  await saveDetails(t, row);
  assert.equal(row.payer, undefined);
  const result = await withDetails(t, [row, { id: crypto.randomUUID() }]);
  assert.equal(result[0].payer, "Synthetic");
  assert.equal(result[1].payer, undefined);
});
test("monthly XLSX has nine headers, correct period totals, date formulas and safe drawing handling", async () => {
  const book = new Excel.Workbook();
  monthlySheet(
    book,
    { ...defaults, category: "Fixture" },
    [
      {
        date: "2027-01-03",
        category: "Fixture",
        amount: "12.35",
        payer: "Synthetic",
      },
      { date: "2027-02-01", amount: "99", category: "Fixture" },
    ],
    "2027-01",
  );
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  zip.file("xl/drawings/drawing1.xml", "<drawing/>");
  const path = "xl/worksheets/sheet1.xml";
  zip.file(
    path,
    (await zip.file(path)!.async("string")).replace(
      "</worksheet>",
      '<drawing r:id="rId1"/></worksheet>',
    ),
  );
  const { b, drawings } = await readSheet(
    await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" }),
  );
  assert.equal(drawings, true);
  const s = b.worksheets[0];
  const header = Array.from({ length: 9 }, (_, i) => s.getCell(6, i + 1).text);
  assert.deepEqual(header, expenseHeaders);
  assert(isExpenseSheet([[], [], [], [], [], header]));
  assert.equal(s.getCell("I7").text, "Synthetic");
  assert.equal(s.getCell("G8").value, null);
  assert.equal(s.getCell("C509").result, 12.35);
  assert.equal(s.getCell("C514").result, 12.35);
  assert.equal(s.getCell("F512").result, 12.35);
  assert.equal(b.worksheets[1].state, "hidden");
});
