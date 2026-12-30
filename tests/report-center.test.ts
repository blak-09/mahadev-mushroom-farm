import test from "node:test";
import assert from "node:assert/strict";
import { findReports } from "../lib/report-center";
import { names, models, enrich, Data } from "../lib/farm";
import { report } from "../lib/reports";
import { csvBytes } from "../lib/report-center";
import { permittedEntry, entryData, profileOf } from "../lib/profiles";
import { notices } from "../lib/notices";
import { defaults } from "../lib/farm";
test("CSV quotes multiline names, protects formula prefixes and preserves negative numbers", () => {
  const body = new TextDecoder().decode(
    csvBytes({
      key: "sales",
      from: "",
      to: "",
      title: "",
      cols: ["item", "total"],
      rows: [
        ['a"b,\nc', "-12.50"],
        [" =SUM(1)", "+CMD"],
      ],
      totals: [],
    }),
  );
  assert.ok(body.includes('"a""b,\nc","-12.50"'));
  assert.ok(body.includes("' =SUM(1)") && body.includes("'+CMD"));
});
test("staff profiles enforce field permissions and remove confidential values", () => {
  const data: Data = Object.fromEntries(
    Object.keys(models).map((k) => [k, []]),
  );
  data.harvest = [{ id: "h", unitCost: "private", batch: "N" }];
  data.payments = [{ id: "p", direction: "Out", reference: "private" }];
  data.customers = [{ name: "A", creditLimit: "private" }];
  for (const profile of ["Sales Staff", "Production Manager"] as const)
    assert.ok(!JSON.stringify(entryData(profile, data)).includes("private"));
  assert.throws(() => profileOf("Viewer", "Owner"));
  assert.equal(
    permittedEntry("Sales Staff", "customers", { opening: "1" }),
    false,
  );
  assert.equal(
    permittedEntry("Sales Staff", "sales", { party: "A", rate: "10" }),
    true,
  );
  assert.equal(
    permittedEntry("Production Manager", "stock", { movement: "Adjustment +" }),
    false,
  );
  assert.equal(
    permittedEntry("Production Manager", "stock", { movement: "Wastage" }),
    true,
  );
});
test("notices flag overdue balances, harvest dates, bank review and payroll without inventing entries", () => {
  const d: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  const day = "2026-11-02";
  assert.deepEqual(notices(d, d, defaults, [], day), []);
  d.batches = [{ id: "b", name: "N", expected: "2026-11-03" }];
  d.expenses = [
    {
      id: "e",
      vendor: "A",
      due: "2026-11-01",
      date: "2026-11-01",
      pending: "10",
      amount: "10",
      initial: "0",
    },
  ];
  const list = notices(d, d, defaults, [], day, {
    budgets: [],
    assets: [],
    taxes: [],
    pay: [],
    pendingPay: 1,
    bank: { to: day, count: 2, at: day },
  });
  assert.equal(list[0].level, "Urgent");
  for (const key of [
    "payments",
    "batches",
    "payroll",
    "bankReview",
    "expenses",
  ])
    assert.ok(list.some((n) => n.page === key));
});

test("Reports Center includes each existing report exactly once and renders empty registers", () => {
  const entries = findReports("", "");
  assert.deepEqual(entries.map((i) => i.key).sort(), Object.keys(names).sort());
  const raw: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  const data = enrich(raw);
  for (const { key, title } of entries) {
    assert.equal(title, names[key]);
    const t = report(data, key, { from: "2026-11-01", to: "2026-11-30" });
    assert.equal(t.key, key);
    assert.ok(t.cols.length > 0, key);
  }
});
test("Reports Center narrows by group, normalizes query terms and excludes unmatched exports", () => {
  const keys = (group: string, query: string) =>
    findReports(group, query).map((r) => r.key);
  assert.deepEqual(keys("Spending", "PURCHASE"), ["purchases"]);
  assert.deepEqual(keys("", " sales  MONTHLY "), ["monthly"]);
  assert.deepEqual(keys("Farm operations", "daily production"), ["harvest"]);
  assert.deepEqual(keys("", "inventory valuation"), ["stockLedger"]);
  assert.deepEqual(keys("Spending", "monthly sales"), []);
  assert.deepEqual(keys("", "unmatched-query"), []);
});
