import test from "node:test";
import assert from "node:assert/strict";
import { age, outstanding } from "../lib/outstanding";
import { Data, models, shift, enrich, validate } from "../lib/farm";
import { report } from "../lib/reports";
const to = "2027-04-01";
test("due dates and exact overdue boundaries use the snapshot date", () => {
  assert.deepEqual(
    [-1, 0, 1, 30, 31, 60, 61, 90, 91].map((n) => age(shift(to, -n), to)),
    [
      "Not yet due",
      "Due today",
      "1–30 days",
      "1–30 days",
      "31–60 days",
      "31–60 days",
      "61–90 days",
      "61–90 days",
      "Over 90 days",
    ],
  );
  assert.equal(age("", to), "No due date");
});
test("earlier open bills, opening balances and unknown payment states remain separate", () => {
  const d: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  const r = {
    id: "a",
    vendor: "Supplier A",
    date: "2027-01-01",
    due: "2027-02-01",
    amount: "100",
    initial: "25",
    status: "Partially Paid",
  };
  d.suppliers = [{ name: r.vendor, opening: "10" }];
  d.expenses = [
    r,
    { ...r, id: "b", status: "Unknown", initial: "0" },
    { ...r, id: "c", approval: "Pending" },
    { ...r, id: "d", vendor: "Other" },
  ];
  d.payments = [
    { invoice: "a", date: to, amount: "15" },
    { invoice: "a", date: shift(to, 1), amount: "60" },
  ];
  validate(d);
  const f = { from: to, to, vendor: r.vendor };
  const snap = enrich(d, to);
  const t = report(snap, "payables", f);
  assert.equal(t.rows.length, 3);
  assert.equal(t.totals[7], "70");
  assert.equal(t.totals[8], "1 unknown");
  assert.equal(
    outstanding(snap, "payables", { ...f, bucket: "31–60 days" })[0].pending,
    "60",
  );
  assert.equal(
    report(enrich(d), "payables", { ...f, to: shift(to, 1) }).totals[7],
    "10",
  );
  assert.equal(report(snap, "receivables", f).rows.length, 0);
});
