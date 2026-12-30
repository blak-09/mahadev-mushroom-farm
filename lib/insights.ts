import {
  Data,
  Row,
  dec,
  sum,
  ratio,
  net,
  shift,
  known,
  NA,
  group,
  enrich,
  register,
} from "./farm";
import { valuation } from "./stock-cost";
import { outstanding, buckets } from "./outstanding";

const strict = (rows: Row[], key: string) =>
  rows.length ? sum(rows, key, true) : "0";
const pct = (value: string, base: string) =>
  known(base) && +base > 0 ? ratio(value, base, 100) : NA;
export function insights(
  raw: Data,
  from: string,
  to: string,
  monthly: boolean,
) {
  const d = enrich(raw, to);
  const within = (r: Row) => r.date >= from && r.date <= to;
  const n = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const compare =
    n > 0 && n < 100000 && from > "1900-01-01" ? shift(from, -n) : "";
  const previous = d.sales.filter(
    (r) => compare && r.date >= compare && r.date < from,
  );
  const prior = sum(previous, "amount");
  const moves = valuation(d).rows.filter(within);
  const costs = new Map(
    moves
      .filter((m) => m.kind === "Sale" || m.kind === "Sales return")
      .map((m) => [
        m.id,
        m.kind === "Sales return" ? net("0", m.cost) : m.cost,
      ]),
  );
  const sales: Row[] = d.sales
    .filter(within)
    .map((r) => ({ ...r, cost: costs.get(r.id) ?? NA }));
  const revenue = sum(sales, "amount"),
    qty = sum(sales, "qty");
  const growth = compare && sales.length ? pct(net(revenue, prior), prior) : NA;
  const purchases = d.expenses.filter((r) => within(r) && !!r.purchase);
  const expenses: Row[] = [
    ...d.expenses.filter(
      (r) =>
        within(r) &&
        !r.purchase &&
        !r.costType &&
        !["Inventory", "Capital"].includes(r.treatment),
    ),
    ...d.accounts.filter((r) => within(r) && r.movement === "Other Expense"),
    ...moves
      .filter(
        (m) =>
          m.kind === "Wastage" ||
          (m.kind === "Used" && !m.useBatch) ||
          m.kind === "Purchase return",
      )
      .map((r) => ({
        ...r,
        amount: r.credit ? net(r.cost, r.credit) : r.cost,
      })),
  ];
  const spending = strict(expenses, "amount");
  const income = sum(
    d.accounts.filter((r) => within(r) && r.movement === "Other Income"),
    "amount",
  );
  const gross = net(revenue, strict(sales, "cost"));
  const estimated = net(net(gross, spending), net("0", income));
  const harvested = d.harvest.filter(within),
    accepted = sum(harvested, "net", true);
  const harvestedNames = new Set(harvested.map((h) => h.batch));
  const targets = d.batches.filter((b) => harvestedNames.has(b.name));
  const targetNames = new Set(targets.map((b) => b.name));
  const yieldPct = targets.length
    ? pct(
        sum(
          d.harvest.filter((h) => targetNames.has(h.batch)),
          "net",
          true,
        ),
        sum(targets, "target", true),
      )
    : NA;
  const harvestCost = strict(
    moves.filter((m) => m.kind === "Harvest"),
    "cost",
  );
  const harvestRate = ratio(harvestCost, accepted);
  const rejection = pct(
    sum(harvested, "waste", true),
    sum(harvested, "gross", true),
  );
  const cash = register(d).filter(
    (r) =>
      within(r) &&
      !["Transfer", "Opening", "Adjustment +", "Adjustment -"].includes(
        r.movement,
      ),
  );
  const dates = new Map<string, Row>();
  function add(r: Row, key: string, v: string) {
    const date = r.date.slice(0, monthly ? 7 : 10);
    const point: Row = dates.get(date) || {
      date,
      Sales: "0",
      Expenses: "0",
      Receipts: "0",
      Payments: "0",
    };
    point[key] =
      known(point[key]) && known(v) ? dec(point[key]).plus(v).toString() : NA;
    dates.set(date, point);
  }
  sales.forEach((r) => add(r, "Sales", r.amount));
  expenses.forEach((r) => add(r, "Expenses", r.amount));
  cash.forEach((r) => {
    add(r, "Receipts", r.debit);
    add(r, "Payments", r.credit);
  });
  const trend = [...dates.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const rank = (rows: Row[], key: string) =>
    group(rows, key)
      .map(([name, entries]) => {
        const amount = sum(entries, "amount"),
          profit = net(amount, strict(entries, "cost"));
        return {
          name,
          entries,
          amount,
          profit,
          margin: pct(profit, amount),
          qty: sum(entries, "qty"),
        };
      })
      .sort((a, b) => dec(b.amount).cmp(a.amount));
  const ar = outstanding(d, "receivables", { to }),
    ap = outstanding(d, "payables", { to });
  const aging = buckets
    .map((bucket) => {
      const incoming = ar.filter((r) => r.bucket === bucket),
        outgoing = ap.filter((r) => r.bucket === bucket);
      return {
        bucket,
        customers: strict(incoming, "pending"),
        suppliers: strict(outgoing, "pending"),
        count: incoming.length + outgoing.length,
      };
    })
    .filter((x) => x.count);
  return {
    trend,
    aging,
    compare,
    prior,
    revenue,
    spending,
    growth,
    gross,
    estimated,
    netMargin: pct(estimated, revenue),
    grossMargin: pct(gross, revenue),
    average: ratio(revenue, qty),
    accepted,
    harvestRate,
    yieldPct,
    rejection,
    flow: net(sum(cash, "debit"), sum(cash, "credit")),
    ranked: {
      Customers: rank(sales, "party"),
      Products: rank(sales, "item"),
      Batches: rank(sales, "batch"),
      Suppliers: rank(purchases, "vendor"),
    },
  };
}
