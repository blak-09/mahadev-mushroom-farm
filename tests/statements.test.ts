import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyBooks, manual, undo, changeAccount } from "../lib/accounting";
import { range } from "../lib/farm";
import {
  periodChange,
  requireOpen,
  reconcileBank,
  staleReview,
} from "../lib/periods";
import { bankCheck, statements } from "../lib/statements";
import { Data } from "../lib/farm";
const from = "2027-01-01",
  to = "2027-01-31";
test("fiscal filters, inclusive closed periods and reopening validation", () => {
  assert.deepEqual(range("This Financial Year", "2027-03-31"), [
    "2026-04-01",
    "2027-03-31",
  ]);
  assert.deepEqual(range("This Financial Year", "2027-03-31", 1), [
    "2027-01-01",
    "2027-03-31",
  ]);
  assert.deepEqual(range("This Financial Year", "2027-07-01", 7), [
    "2027-07-01",
    "2027-07-01",
  ]);
  const input = { month: 1, through: "2020-03-31", reason: "Checked" };
  for (const bad of [
    { month: 13 },
    { through: "9999-01-01" },
    { through: "2020-02-31" },
    { reason: " " },
  ])
    assert.throws(() => periodChange({ ...input, ...bad }));
  const { value } = periodChange(input);
  assert.throws(() => requireOpen(value, "2020-04-01", input.through));
  assert.doesNotThrow(() => requireOpen(value, "2020-04-01"));
});
test("carry uncleared cheque into next month, reject duplicate, mismatched, forged and locked matches", () => {
  const { b, post } = setup();
  const p = { month: 4, through: "" };
  post("1010", "3000", "100");
  post("6000", "1010", "25");
  const input = { from, to, cleared: ["JV-00000001-0"], statement: "100" };
  const first = reconcileBank(b, input, "Test", p);
  assert.equal(first.outstanding, "-25.00");
  assert.equal(staleReview(b, first), false);
  for (const bad of [
    { statement: "0" },
    { cleared: ["JV-00000001-0", "JV-00000001-0"] },
    { cleared: ["JV-00000001-0", "JV-00000999-0"] },
  ])
    assert.throws(() => reconcileBank(b, { ...input, ...bad }, "Test", p));
  assert.throws(() => reconcileBank(b, input, "Test", { ...p, through: to }));
  const next = reconcileBank(
    b,
    {
      from: "2027-02-01",
      to: "2027-02-28",
      statement: "75",
      cleared: first.uncleared,
    },
    "Test",
    { ...p, through: to },
    [first],
  );
  assert.equal(next.uncleared.length, 0);
  post("1010", "4000", "9", to);
  assert.ok(staleReview(b, first));
  assert.ok(staleReview(b, next, [first]));
});
test("long term loan and asset use separate balance sheet and cash flow categories", () => {
  const { b, report, post } = setup();
  for (const [code, group] of [
    ["2541", "Liabilities"],
    ["1541", "Assets"],
  ])
    changeAccount(b, {
      code,
      name: "Test " + code,
      group,
      parent: "",
      active: true,
      term: "Non-current",
    });
  post("1010", "2541", "120");
  post("1541", "1010", "80");
  const r = report();
  assert.ok(
    r.balanceSheet.find((x) => x[0] === "Non-current liabilities")![1].eq(120),
  );
  assert.ok(
    r.balanceSheet.find((x) => x[0] === "Non-current assets")![1].eq(80),
  );
  assert.ok(
    r.cashFlow.find((x) => x[0] === "Financing activities")![1].eq(120),
  );
  assert.ok(r.difference.eq(0) && r.cashDifference.eq(0));
});
test("later allocations cannot change a prior period supplier advance", () => {
  const { post, data, report } = setup();
  data.expenses.push({ id: "machine", treatment: "Capital" });
  post("1300", "1010", "80").source = "accounts:advance";
  data.payments.push(
    { invoice: "machine", date: from, amount: "60", settlementId: "advance" },
    {
      invoice: "machine",
      date: "2027-02-01",
      amount: "20",
      settlementId: "advance",
    },
  );
  assert.equal(report().flowReview.length, 1);
  data.payments[1].date = to;
  assert.equal(report().flowReview.length, 0);
  assert.ok(
    report()
      .cashFlow.find((row) => row[0] === "Investing activities")![1]
      .eq(-80),
  );
});
function setup() {
  const b = emptyBooks();
  const data: Data = { expenses: [], payments: [] };
  const post = (dr: string, cr: string, value: string, date = from) =>
    manual(
      b,
      {
        date,
        reference: "J" + b.journals.length,
        narration: "Synthetic",
        lines: [
          { code: dr, debit: value, credit: "0" },
          { code: cr, debit: "0", credit: value },
        ],
      },
      "Test",
    );
  return { b, post, data, report: () => statements(b, data, from, to) };
}
test("posted income, prior earnings, returns, asset depreciation and period cutoffs", () => {
  const { post, report } = setup();
  post("1000", "4000", "90", "2026-12-31");
  post("1100", "4000", "300.55");
  post("4100", "1100", "50.15");
  post("5000", "1200", "100");
  post("6100", "1510", "20");
  post("6000", "2000", "10");
  post("1000", "7000", "4");
  post("8000", "1000", "5");
  post("1000", "4000", "1000", "2027-02-01");
  const r = report();
  assert.deepEqual(
    r.earnings.map((row) => row[1].toFixed(2)),
    [
      "300.55",
      "-50.15",
      "250.40",
      "-100.00",
      "150.40",
      "-30.00",
      "4.00",
      "-5.00",
      "119.40",
    ],
  );
  assert.equal(
    r.balanceSheet.find((row) => row[0].startsWith("Retained"))![1].toString(),
    "90",
  );
  assert.ok(r.difference.eq(0));
});
test("transfers, financing, noncash items and reversals reconcile to cash", () => {
  const { b, post, report } = setup();
  post("1000", "3000", "500");
  post("1010", "1000", "200");
  post("1500", "1010", "90");
  post("1100", "4000", "15");
  post("1010", "1100", "10");
  const j = post("6000", "1000", "100");
  undo(b, { number: j.number, reason: "Correction", date: to }, "Test");
  const r = report();
  assert.deepEqual(
    r.cashFlow.map((row) => row[1].toNumber()),
    [0, 0, 10, -90, 500, 0, 420, 420, 0],
  );
  assert.ok(r.earnings.at(-1)![1].eq(15));
  assert.ok(r.difference.eq(0));
});
test("bank comparison handles uncleared withdrawals and opening balances without writing", () => {
  const { b, post } = setup();
  post("1010", "3000", "50", "2026-12-31");
  post("1010", "4000", "0.22");
  post("6000", "1010", "10");
  const before = JSON.stringify(b);
  const r = bankCheck(b, from, to, new Set(), "");
  assert.equal(r.difference, null);
  const c = bankCheck(b, from, to, new Set([r.items[0].key]), "50.22");
  assert.ok(c.difference?.eq(0));
  assert.ok(c.outstanding.eq(-10));
  assert.equal(JSON.stringify(b), before);
});
test("mixed capital and operating payouts require review, never double count", () => {
  const { data, post, report } = setup();
  data.expenses.push({ id: "asset", treatment: "Capital" });
  data.payments.push(
    { invoice: "asset", settlementId: "p", amount: "20", date: from },
    { invoice: "cost", settlementId: "p", amount: "20", date: from },
  );
  post("1300", "1010", "40").source = "accounts:p";
  post("2000", "1300", "40").source = "payments:a";
  const r = report();
  assert.equal(r.flowReview.length, 1);
  assert.ok(r.cashDifference.eq(0));
  assert.ok(
    r.cashFlow.find((x) => x[0] === "Movement awaiting review")![1].eq(-40),
  );
});
