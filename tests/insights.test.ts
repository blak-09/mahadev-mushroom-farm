import test from "node:test";
import assert from "node:assert/strict";
import { insights } from "../lib/insights";
import { summarize, snapshot } from "../lib/monitor";
import { models, Data, NA } from "../lib/farm";
const from = "2027-02-01",
  to = "2027-02-02";
function fixture() {
  const d: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
  const crop = { item: "Synthetic crop", batch: "Test batch" };
  d.batches = [{ name: crop.batch, target: "20", room: "Room" }];
  d.harvest = [
    {
      ...crop,
      id: "h",
      date: "2027-01-30",
      gross: "10",
      waste: "0",
      unitCost: "2",
    },
    { ...crop, id: "h2", date: from, gross: "12", waste: "2", unitCost: "2" },
  ];
  const sale = {
    ...crop,
    id: "new",
    date: from,
    qty: "5",
    amount: "50",
    initial: "10",
    status: "Partially Paid",
    party: "Opening",
    due: from,
    method: "Cash",
  };
  d.sales = [
    { ...sale, id: "prev", qty: "1", amount: "20", date: "2027-01-31" },
    sale,
    {
      ...sale,
      id: "r",
      date: to,
      qty: "-1",
      amount: "-10",
      returnOf: "new",
      initial: "0",
    },
    { ...sale, id: "future", date: "2027-02-03", amount: "700" },
  ];
  const cost = {
    date: from,
    initial: "0",
    status: "Unpaid",
    vendor: "Source",
    amount: "4",
    treatment: "Operating",
  };
  d.expenses = [
    { ...cost, id: "e" },
    { ...cost, id: "unapproved", approval: "Pending" },
    { ...cost, id: "allocated", costType: "Labour" },
    {
      ...cost,
      id: "purchase",
      purchase: "Purchase",
      treatment: "Inventory",
      amount: "100",
    },
  ];
  d.accounts = [
    { id: "income", date: to, movement: "Other Income", amount: "2" },
    {
      id: "transfer",
      date: to,
      movement: "Transfer",
      amount: "500",
      method: "Cash",
      destination: "UPI",
    },
    { id: "advance", side: "In", date: from, amount: "8" },
  ];
  d.payments = [
    { id: "p", invoice: "new", date: to, settlementId: "advance", amount: "8" },
  ];
  return d;
}
test("analytics compares equal windows, respects returns, eligibility, cutoff and moving cost", () => {
  const a = insights(fixture(), from, to, false);
  assert.equal(a.revenue, "40");
  assert.equal(a.growth, "100.00");
  assert.equal(a.spending, "4");
  assert.equal(a.gross, "32");
  assert.equal(a.netMargin, "75.00");
  assert.equal(a.average, "10.00");
  assert.equal(a.yieldPct, "100.00");
  assert.equal(a.harvestRate, "2.00");
  assert.equal(a.rejection, "16.67");
  assert.equal(a.ranked.Products[0].profit, "32");
  assert.equal(a.ranked.Suppliers[0].amount, "100");
  assert.equal(a.ranked.Customers[0].entries.length, 2);
  assert.equal(a.aging.find((x) => x.bucket === "1–30 days")?.customers, "32");
});
test("cash flow counts advances once and uses movement type even for a customer named Opening", () => {
  const a = insights(fixture(), from, to, false);
  assert.equal(a.flow, "20");
  assert.deepEqual(
    a.trend.map((r) => [r.Sales, r.Receipts, r.Payments]),
    [
      ["50", "18", "0"],
      ["-10", "2", "0"],
    ],
  );
  const m = insights(fixture(), from, to, true);
  assert.equal(m.trend.length, 1);
  assert.equal(m.trend[0].Receipts, "20");
});
test("unknown stock costs suppress estimated margins and no baseline means no growth", () => {
  const d = fixture();
  d.harvest[0].unitCost = "";
  const a = insights(d, "2027-01-01", to, false);
  assert.equal(a.growth, NA);
  assert.equal(a.grossMargin, NA);
  assert.equal(a.netMargin, NA);
  assert.equal(a.ranked.Batches[0].margin, NA);
});
test("monitor bounds samples and computes p95, error and denial counts without exposing requests", () => {
  const now = 1000000;
  const events = Array.from({ length: 501 }, (_, i) => ({
    at: now,
    ms: i,
    status: i === 500 ? 500 : i === 499 ? 401 : i === 498 ? 409 : 200,
    route: "farm" as const,
    slow: false,
  }));
  const a = summarize(events, now);
  assert.equal(a.count, 500);
  assert.equal(a.p95, 475);
  assert.equal(a.failures, 1);
  assert.equal(a.denied, 1);
  assert.equal(a.conflicts, 1);
  assert.equal(summarize(events, now + 900000).p95, null);
  assert.equal(snapshot(now).timeline.length, 15);
});
