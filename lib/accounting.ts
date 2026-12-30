import { check, Data, dec, Row, shift, today } from "./farm";
import { valuation } from "./stock-cost";
import { z } from "zod";

export const groups = [
  "Assets",
  "Liabilities",
  "Equity",
  "Revenue",
  "Cost of Goods Sold",
  "Operating Expenses",
  "Other Income",
  "Other Expenses",
] as const;
export type Account = {
  code: string;
  name: string;
  group: (typeof groups)[number];
  active: boolean;
  parent: string;
  term?: "Current" | "Non-current";
};
export type Line = { code: string; debit: string; credit: string };
export type Entry = {
  date: string;
  reference: string;
  narration: string;
  source: string;
  lines: Line[];
};
export type Journal = Entry & {
  number: string;
  author: string;
  reverses: string;
  status: "Posted";
};
export type Books = { chart: Account[]; journals: Journal[] };
const controls: [string, string, number][] = [
  ["HR-WAGE", "Payroll expense", 5],
  ["HR-PAY", "Payroll payable", 1],
  ["HR-ADV", "Staff advances", 0],
  ["HR-DUE", "Payroll deductions payable", 1],
  ["1000", "Cash", 0],
  ["1010", "Bank including UPI", 0],
  ["1020", "Other payment clearing", 0],
  ["1100", "Customer receivables", 0],
  ["1150", "Unconfirmed sales balances", 0],
  ["1200", "Inventory", 0],
  ["1210", "Production in progress", 0],
  ["1220", "Stock receipts clearing", 0],
  ["6200", "Stock losses", 5],
  ["8010", "Purchase return variance", 7],
  ["1300", "Supplier advances", 0],
  ["1500", "Fixed assets", 0],
  ["1510", "Accumulated depreciation", 0],
  ["2000", "Supplier payables", 1],
  ["2050", "Unconfirmed expense balances", 1],
  ["2100", "Customer advances", 1],
  ["3000", "Opening equity", 2],
  ["3100", "Adjustments pending review", 2],
  ["4000", "Sales", 3],
  ["4100", "Sales returns", 3],
  ["5000", "Cost of goods sold", 4],
  ["6000", "Operating expenses", 5],
  ["6100", "Depreciation expense", 5],
  ["7000", "Other income", 6],
  ["8000", "Other expenses", 7],
];
export function emptyBooks(): Books {
  return {
    chart: controls.map(([code, name, i]) => ({
      code,
      name,
      group: groups[i],
      parent: "",
      active: true,
    })),
    journals: [],
  };
}
export const isControl = (code: string) => controls.some((x) => x[0] === code);
const text = z.string().trim().min(1).max(160);
export function changeAccount(b: Books, input: unknown) {
  const a = z
    .object({
      code: z.string().regex(/^[1-9]\d{3,7}$/),
      name: text,
      group: z.enum(groups),
      parent: z.string(),
      term: z.enum(["Current", "Non-current"]).optional(),
      active: z.boolean(),
    })
    .parse(input);
  check(!isControl(a.code), "System accounts are protected");
  check(
    !a.term || ["Assets", "Liabilities"].includes(a.group),
    "Only assets and liabilities have a term",
  );
  const existing = b.chart.find((v) => v.code === a.code);
  check(
    !existing ||
      (existing.group === a.group &&
        existing.parent === a.parent &&
        existing.name === a.name),
    "Account code already in use",
  );
  check(
    !b.chart.some(
      (v) => v.code !== a.code && v.name.toLowerCase() === a.name.toLowerCase(),
    ),
    "Duplicate account name",
  );
  check(
    !a.parent ||
      b.chart.some(
        (v) => v.code === a.parent && v.active && v.group === a.group,
      ),
    "Choose an active parent in this group",
  );
  check(
    a.active || !b.chart.some((v) => v.parent === a.code && v.active),
    "Deactivate child accounts first",
  );
  if (existing) {
    check(
      existing.term === a.term,
      "Account classification cannot be changed after creation",
    );
    existing.active = a.active;
  } else b.chart.push(a);
  return a;
}
const date = z
  .string()
  .regex(/^\d{4}-\d\d-\d\d$/)
  .refine(
    (x) =>
      x >= "1900-01-01" && Number.isFinite(Date.parse(x)) && shift(x, 0) === x,
  );
const amount = z.string().regex(/^\d{1,24}(\.\d{1,2})?$/);
export function balanced(lines: Line[]) {
  let balance = dec(0);
  check(
    lines.length >= 2 && new Set(lines.map((v) => v.code)).size >= 2,
    "Choose at least two accounts",
  );
  for (const l of lines) {
    const dr = dec(amount.parse(l.debit)),
      cr = dec(amount.parse(l.credit));
    check(dr.gt(0) !== cr.gt(0), "Enter a debit or a credit on each line");
    balance = balance.plus(dr).minus(cr);
  }
  check(balance.eq(0), "Debits and credits must match");
}
export function post(b: Books, e: Entry, author: string, reverses = "") {
  date.parse(e.date);
  balanced(e.lines);
  for (const l of e.lines)
    check(
      b.chart.some((a) => a.code === l.code && (a.active || reverses)),
      "Unknown or inactive account",
    );
  const j: Journal = {
    ...e,
    author,
    reverses,
    status: "Posted",
    number: "JV-" + String(b.journals.length + 1).padStart(8, "0"),
  };
  b.journals.push(j);
  return j;
}
export function manual(b: Books, input: unknown, author: string) {
  const e = z
    .object({
      date,
      reference: text,
      narration: z.string().trim().min(1).max(500),
      lines: z
        .array(z.object({ code: z.string(), debit: amount, credit: amount }))
        .min(2)
        .max(100),
    })
    .parse(input);
  const source = "manual:" + e.reference.toLowerCase();
  check(
    !b.journals.some((j) => j.source === source),
    "Journal reference already posted",
  );
  return post(b, { ...e, source }, author);
}
function reverse(
  b: Books,
  j: Journal,
  author: string,
  reason: string,
  when = j.date,
) {
  return post(
    b,
    {
      date: when,
      source: j.source,
      reference: j.reference,
      narration: reason,
      lines: j.lines.map(({ code, debit, credit }) => ({
        code,
        debit: credit,
        credit: debit,
      })),
    },
    author,
    j.number,
  );
}
export function undo(b: Books, input: unknown, author: string) {
  const x = z.object({ number: text, reason: text, date }).parse(input);
  const j = b.journals.find((j) => j.number === x.number);
  check(
    j &&
      j.source.startsWith("manual:") &&
      !j.reverses &&
      x.date >= j.date &&
      !b.journals.some((v) => v.reverses === x.number),
    "Only unreversed manual journals can be reversed on or after posting",
  );
  return reverse(b, j, author, x.reason, x.date);
}
const funds = (s: string) =>
  s === "Cash"
    ? "1000"
    : ["UPI", "Bank Transfer", "Cheque"].includes(s)
      ? "1010"
      : "1020";
const expense: Row = {
  Inventory: "1200",
  Capital: "1500",
  Operating: "6000",
  "Cost of Goods Sold": "5000",
  Depreciation: "6100",
  "Other Expense": "8000",
};
export const financial = [
  "sales",
  "expenses",
  "customers",
  "suppliers",
  "payments",
  "accounts",
];
export function sources(d: Data, openingDate = today(), only?: Set<string>) {
  const result = new Map<string, Entry>();
  const sales = new Map(d.sales.map((r) => [r.id, r])),
    costs = new Map(d.expenses.map((r) => [r.id, r]));
  for (const k of financial)
    for (const r of d[k]) {
      if (only && !only.has(k + ":" + r.id)) continue;
      if (["Pending", "Rejected"].includes(r.approval)) continue;
      const lines: Line[] = [];
      function pair(debit: string, credit: string, value: string) {
        const n = dec(value || 0);
        if (n.eq(0)) return;
        if (n.lt(0)) [debit, credit] = [credit, debit];
        const v = n.abs().toFixed(2);
        lines.push(
          { code: debit, debit: v, credit: "0" },
          { code: credit, debit: "0", credit: v },
        );
      }
      const cash = funds(r.method);
      const unknown = !r.status || r.status === "Unknown";
      let label = r.description || r.item || r.movement || r.name;
      if (k === "customers") pair("1100", "3000", r.opening);
      if (k === "suppliers") pair("3000", "2000", r.opening);
      if (k === "sales") {
        const ar = unknown ? "1150" : "1100";
        pair(ar, r.returnOf ? "4100" : "4000", r.amount);
        pair(cash, ar, r.initial);
      } else if (k === "expenses") {
        const ap = unknown ? "2050" : "2000";
        if (r.treatment === "Depreciation") {
          check(!+r.initial, "Depreciation must be non-cash");
          pair("6100", "1510", r.amount);
        } else {
          pair(
            r.costType ? "1210" : expense[r.treatment] || "6000",
            ap,
            r.amount,
          );
          pair(ap, cash, r.initial);
        }
      } else if (k === "payments") {
        const sale = sales.get(r.invoice),
          inv = sale || costs.get(r.invoice);
        check(
          inv && inv.treatment !== "Depreciation",
          "Payment requires a monetary invoice",
        );
        label = "Allocation · " + (inv.party || inv.vendor || r.invoice);
        const unconfirmed = !inv.status || inv.status === "Unknown";
        if (sale)
          pair(
            r.settlementId ? "2100" : cash,
            unconfirmed ? "1150" : "1100",
            r.amount,
          );
        else
          pair(
            unconfirmed ? "2050" : "2000",
            r.settlementId ? "1300" : cash,
            r.amount,
          );
      } else if (k === "accounts") {
        if (r.side === "In") pair(cash, "2100", r.amount);
        else if (r.side === "Out") pair("1300", cash, r.amount);
        else if (r.movement === "Transfer") {
          const to = funds(r.destination);
          if (to !== cash) pair(to, cash, r.amount);
        } else if (r.movement === "Opening") pair(cash, "3000", r.amount);
        else if (r.movement === "Other Income") pair(cash, "7000", r.amount);
        else if (r.movement === "Other Expense") pair("8000", cash, r.amount);
        else if (r.movement === "Adjustment +") pair(cash, "3100", r.amount);
        else if (r.movement === "Adjustment -") pair("3100", cash, r.amount);
        else check(false, "Unknown cash movement");
      }
      const source = k + ":" + r.id;
      if (lines.length)
        result.set(source, {
          source,
          date: r.date || openingDate,
          reference: r.bill || r.reference || r.id,
          narration: [
            r.purchase || k,
            r.party || r.vendor || r.counterparty,
            label,
            r.notes,
          ]
            .filter(Boolean)
            .join(" · "),
          lines,
        });
    }
  if (!only || [...only].some((s) => s.startsWith("cost:"))) {
    for (const m of valuation(d).rows) {
      const source = "cost:" + m.source;
      if ((only && !only.has(source)) || !/^\d/.test(m.cost)) continue;
      const accounts: Record<string, string[]> = {
        Opening: ["1200", "3000"],
        Received: ["1200", "1220"],
        "Adjustment +": ["1200", "3100"],
        "Adjustment -": ["3100", "1200"],
        Used: [m.useBatch ? "1210" : "6000", "1200"],
        Harvest: ["1200", "1210"],
        Sale: ["5000", "1200"],
        "Sales return": ["1200", "5000"],
        Wastage: ["6200", "1200"],
        "Purchase return": ["8010", "1200"],
      };
      const codes = accounts[m.kind];
      if (!codes) continue;
      const value = m.credit ? dec(m.cost).minus(m.credit) : dec(m.cost);
      if (value.eq(0)) continue;
      const [dr, cr] = value.lt(0) ? codes.reverse() : codes,
        v = value.abs().toFixed(2);
      result.set(source, {
        source,
        date: m.date,
        reference: m.reference,
        narration: [m.kind, m.item, m.batch, m.useBatch, m.reason]
          .filter(Boolean)
          .join(" · "),
        lines: [
          { code: dr, debit: v, credit: "0" },
          { code: cr, debit: "0", credit: v },
        ],
      });
    }
  }
  return result;
}
function active(b: Books) {
  const map = new Map<string, Journal>();
  for (const j of b.journals)
    if (!j.source.startsWith("manual:") && !j.source.startsWith("payroll:")) {
      if (j.reverses) map.delete(j.source);
      else map.set(j.source, j);
    }
  return map;
}
export function differences(
  b: Books,
  d: Data,
  openingDate = today(),
  only?: Set<string>,
) {
  const current = active(b),
    expected = sources(d, openingDate, only);
  const changes: { source: string; prior?: Journal; next?: Entry }[] = [];
  for (const source of new Set([...current.keys(), ...expected.keys()])) {
    if (only && !only.has(source)) continue;
    const prior = current.get(source),
      next = expected.get(source);
    if (prior && next) {
      if (/^(customers|suppliers):/.test(source)) next.date = prior.date;
      if (
        next.date === prior.date &&
        next.reference === prior.reference &&
        next.narration === prior.narration &&
        next.lines.length === prior.lines.length &&
        next.lines.every((x, i) => {
          const y = prior.lines[i];
          return (
            x.code === y.code && x.credit === y.credit && x.debit === y.debit
          );
        })
      )
        continue;
    }
    changes.push({ source, prior, next });
  }
  return changes;
}
export function synchronize(
  b: Books,
  d: Data,
  author: string,
  touched?: Set<string>,
  openingDate = today(),
) {
  const start = b.journals.length;
  if (touched) {
    const existing = active(b);
    const moves = [...touched].filter((s) => /^(stock|sales|harvest):/.test(s));
    if (moves.length) {
      for (const key of moves) touched.add("cost:" + key);
      for (const key of existing.keys())
        if (key.startsWith("cost:") || key.startsWith("sales:"))
          touched.add(key.startsWith("cost:") ? key : "cost:" + key);
    }
    for (const p of d.payments)
      if (
        (touched.has("sales:" + p.invoice) ||
          touched.has("expenses:" + p.invoice)) &&
        existing.has("payments:" + p.id)
      )
        touched.add("payments:" + p.id);
  }
  for (const { prior, next } of differences(b, d, openingDate, touched)) {
    if (prior) reverse(b, prior, author, "Source correction · " + prior.number);
    if (next) post(b, next, author);
  }
  return b.journals.slice(start);
}

export function balances(b: Books, from: string, to: string) {
  const activity = new Map(
    b.chart.map((a) => [
      a.code,
      { ...a, opening: dec(0), debit: dec(0), credit: dec(0) },
    ]),
  );
  for (const j of b.journals)
    if (j.date <= to)
      for (const l of j.lines) {
        const a = activity.get(l.code)!;
        if (j.date < from) a.opening = a.opening.plus(l.debit).minus(l.credit);
        else {
          a.debit = a.debit.plus(l.debit);
          a.credit = a.credit.plus(l.credit);
        }
      }
  return [...activity.values()].map((a) => {
    const closing = a.opening.plus(a.debit).minus(a.credit);
    return {
      ...a,
      closing,
      dr: closing.gt(0) ? closing : dec(0),
      cr: closing.lt(0) ? closing.negated() : dec(0),
    };
  });
}
export function ledger(b: Books, code: string, from: string, to: string) {
  const summary = balances(b, from, to).find((x) => x.code === code)!;
  let running = summary.opening;
  const rows = b.journals
    .filter((j) => j.date >= from && j.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((j) =>
      j.lines
        .filter((l) => l.code === code)
        .map((l) => {
          running = running.plus(l.debit).minus(l.credit);
          return { ...j, ...l, running };
        }),
    );
  return { summary, rows };
}
