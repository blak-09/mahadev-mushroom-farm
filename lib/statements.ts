import { balances, Books, isControl, ledger } from "./accounting";
import { check, Data, dec } from "./farm";

type Amount = ReturnType<typeof dec>;
export type StatementRow = [string, Amount, boolean?];

export function statements(b: Books, data: Data, from: string, to: string) {
  check(!!from && !!to && from <= to, "Choose a valid period");
  const accounts = balances(b, from, to);
  const chart = new Map(accounts.map((a) => [a.code, a]));
  function root(code: string) {
    const seen = new Set<string>();
    while (chart.get(code)?.parent) {
      check(!seen.has(code), "Circular account hierarchy");
      seen.add(code);
      code = chart.get(code)!.parent;
    }
    return code;
  }
  const roots = new Map(accounts.map((a) => [a.code, root(a.code)]));
  const group = (code: string) => roots.get(code)!;
  const totals = new Map<string, Amount>();
  const add = (k: string, v: Amount) =>
    totals.set(k, (totals.get(k) ?? dec(0)).plus(v));
  const get = (k: string) => totals.get(k) ?? dec(0);
  const fixed = (c: string) => c === "1500" || c === "1510";
  const cash = (c: string) => c === "1000" || c === "1010";
  const review = new Set<string>();
  for (const a of accounts) {
    const c = group(a.code);
    if (a.group === "Assets" || a.group === "Liabilities") {
      const asset = a.group === "Assets";
      const term = chart.get(c)?.term;
      const bucket = term
        ? term + (asset ? " assets" : " liabilities")
        : !isControl(c)
          ? "Unclassified " + a.group
          : fixed(c)
            ? "Non-current assets"
            : asset
              ? "Current assets"
              : "Current liabilities";
      if (!term && !isControl(c) && !a.closing.eq(0))
        review.add(a.code + " · " + a.name);
      add(bucket, asset ? a.closing : a.closing.negated());
      if (cash(c)) {
        add("open", a.opening);
        add("close", a.closing);
      }
    } else if (a.group === "Equity") {
      add(c === "3100" ? "adjustments" : "equity", a.closing.negated());
    } else {
      add("prior", a.opening.negated());
      add(c === "4100" ? "returns" : a.group, a.credit.minus(a.debit));
    }
  }
  const netRevenue = get("Revenue").plus(get("returns"));
  const gross = netRevenue.plus(get("Cost of Goods Sold"));
  const net = gross
    .plus(get("Operating Expenses"))
    .plus(get("Other Income"))
    .plus(get("Other Expenses"));
  const assets = get("Current assets")
    .plus(get("Non-current assets"))
    .plus(get("Unclassified Assets"));
  const liabilities = get("Current liabilities")
    .plus(get("Non-current liabilities"))
    .plus(get("Unclassified Liabilities"));
  const equity = get("equity")
    .plus(get("adjustments"))
    .plus(get("prior"))
    .plus(net);
  const difference = assets.minus(liabilities).minus(equity);
  const earnings: StatementRow[] = [
    ["Sales revenue", get("Revenue")],
    ["Sales returns", get("returns")],
    ["Net revenue", netRevenue, true],
    ["Cost of goods sold", get("Cost of Goods Sold")],
    ["Gross profit", gross, true],
    ["Operating expenses", get("Operating Expenses")],
    ["Other income", get("Other Income")],
    ["Other expenses", get("Other Expenses")],
    ["Net profit / loss", net, true],
  ];
  const balanceSheet: StatementRow[] = [
    ["Current assets", get("Current assets")],
    ["Non-current assets", get("Non-current assets")],
    ["Assets awaiting classification", get("Unclassified Assets")],
    ["Total assets", assets, true],
    ["Current liabilities", get("Current liabilities")],
    ["Non-current liabilities", get("Non-current liabilities")],
    [
      "Liabilities awaiting maturity classification",
      get("Unclassified Liabilities"),
    ],
    ["Total liabilities", liabilities, true],
    ["Owner’s equity", get("equity")],
    ["Adjustments pending review", get("adjustments")],
    ["Retained earnings before period", get("prior")],
    ["Period profit / loss", net],
    ["Total equity", equity, true],
    ["Liabilities + equity", liabilities.plus(equity), true],
    ["Balance difference", difference, true],
  ];

  // Settlement allocations may be separate from the payment. Never count both.
  const capital = new Set(
    data.expenses.filter((r) => r.treatment === "Capital").map((r) => r.id),
  );
  const payments = new Map(data.payments.map((r) => [r.id, r]));
  const allocations = new Map<string, Set<string>>();
  const allocated = new Map<string, Amount>();
  for (const r of data.payments) {
    if (!r.settlementId || r.date > to) continue;
    allocated.set(
      r.settlementId,
      (allocated.get(r.settlementId) ?? dec(0)).plus(r.amount),
    );
    const types = allocations.get(r.settlementId) ?? new Set<string>();
    types.add(capital.has(r.invoice) ? "investing" : "operating");
    allocations.set(r.settlementId, types);
  }
  const flowReview: string[] = [];
  for (const j of b.journals) {
    if (j.date < from || j.date > to) continue;
    let change = dec(0);
    const types = new Set<string>();
    for (const l of j.lines) {
      const c = group(l.code);
      if (cash(c)) change = change.plus(l.debit).minus(l.credit);
      else if (c === "3000")
        types.add(j.source.startsWith("accounts:") ? "opening" : "financing");
      else if (chart.get(c)?.term === "Non-current")
        types.add(
          chart.get(c)?.group === "Liabilities" ? "financing" : "investing",
        );
      else if (c === "3100" || c === "1020" || !isControl(c))
        types.add("review");
      else if (fixed(c)) types.add("investing");
      else if (c !== "2000" && c !== "2050") types.add("operating");
    }
    if (change.eq(0)) continue;
    const id = j.source.slice(j.source.indexOf(":") + 1);
    if (j.source.startsWith("payments:")) {
      const payment = payments.get(id);
      types.add(
        !payment
          ? "review"
          : capital.has(payment.invoice)
            ? "investing"
            : "operating",
      );
    }
    if (
      j.source.startsWith("accounts:") &&
      j.lines.some((l) => l.code === "1300")
    ) {
      types.clear();
      if (!allocated.get(id)?.eq(change.abs())) types.add("review");
      else for (const type of allocations.get(id)!) types.add(type);
    }
    const kind = types.size === 1 ? [...types][0] : "review";
    if (kind === "review") flowReview.push(j.number);
    add(kind, change);
  }
  const movement = get("operating")
    .plus(get("investing"))
    .plus(get("financing"))
    .plus(get("review"));
  const cashDifference = get("open")
    .plus(get("opening"))
    .plus(movement)
    .minus(get("close"));
  const cashFlow: StatementRow[] = [
    ["Opening cash and bank", get("open")],
    ["Opening entries in period", get("opening")],
    ["Operating activities", get("operating")],
    ["Investing activities", get("investing")],
    ["Financing activities", get("financing")],
    ["Movement awaiting review", get("review")],
    ["Net movement", movement, true],
    ["Closing cash and bank", get("close"), true],
    ["Cash difference", cashDifference, true],
  ];
  return {
    earnings,
    balanceSheet,
    cashFlow,
    difference,
    cashDifference,
    review: [...review],
    flowReview,
  };
}

export function bankCheck(
  b: Books,
  from: string,
  to: string,
  cleared: Set<string>,
  statement: string,
  history: {
    to: string;
    uncleared: string[];
    cursor: number;
    at: string;
  }[] = [],
) {
  const prior = history
    .filter((h) => h.to < from)
    .sort((a, b) => b.to.localeCompare(a.to) || b.at.localeCompare(a.at))[0];
  const carry = new Set(prior?.uncleared);
  const { summary, rows } = ledger(b, "1010", prior ? "1900-01-01" : from, to);
  const occurrences = new Map<string, number>();
  const items = rows
    .map((r) => {
      const i = occurrences.get(r.number) ?? 0;
      occurrences.set(r.number, i + 1);
      return {
        ...r,
        key: r.number + "-" + i,
        amount: dec(r.debit).minus(r.credit),
      };
    })
    .filter(
      (r) =>
        !prior ||
        r.date > prior.to ||
        carry.has(r.key) ||
        Number(r.number.slice(3)) > prior.cursor,
    );
  const outstanding = items
    .filter((r) => !cleared.has(r.key))
    .reduce((s, r) => s.plus(r.amount), dec(0));
  const expected = summary.closing.minus(outstanding);
  const difference = /^-?\d{1,24}(\.\d{1,2})?$/.test(statement)
    ? expected.minus(statement)
    : null;
  return { summary, items, outstanding, expected, difference, prior };
}
