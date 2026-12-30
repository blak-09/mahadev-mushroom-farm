import { z } from "zod";
import { check, dec, Data, Row, today, shift } from "./farm";
import { Period, requireOpen } from "./periods";

const text = z.string().trim().min(1).max(120);
const date = z
  .string()
  .date()
  .refine((x) => x >= "1900-01-01");
const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);
const rate = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,3})?$/)
  .refine((x) => +x <= 100);
const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z0-9]{15})?$/);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,31}$/);
export const categories = [
  "Machinery",
  "Refrigerators",
  "Production equipment",
  "Vehicles",
  "Furniture",
  "Computers",
  "Other equipment",
];
export const methods = ["Straight line", "Reducing balance", "None"] as const;
const assetSchema = z.object({
  id: code,
  name: text,
  category: text,
  supplier: text,
  date,
  cost: amount,
  life: z.string().regex(/^[1-9]\d?$/),
  method: z.enum(methods),
  residual: amount,
  annual: rate,
  accumulated: amount,
  next: z.union([date, z.literal("")]),
  source: z.string().max(100),
});
const eventSchema = z.object({
  id: code,
  date,
  kind: z.enum(["Maintenance", "Depreciation", "Disposal"]),
  note: text,
  amount,
  next: z.union([date, z.literal("")]),
});
type EventRecord = z.infer<typeof eventSchema>;
export type Asset = z.infer<typeof assetSchema> & { events: EventRecord[] };
const budgetSchema = z.object({
  span: z.enum(["Monthly", "Annual"]),
  month: z.string(),
  category: z.string().trim().max(120),
  department: z.string().trim().max(120),
  planned: amount,
});
export type Budget = z.infer<typeof budgetSchema> & {
  from: string;
  to: string;
  author: string;
};
const profileSchema = z.object({
  gstin,
  rates: z.string().max(300),
  reviewer: text,
});
export type TaxSettings = z.infer<typeof profileSchema>;
const invoiceSchema = z.object({
  source: z.string().min(1).max(100),
  side: z.enum(["Sales", "Purchases"]),
  number: text,
  gstin,
  treatment: z.enum(["Taxable", "Exempt", "Non-taxable"]),
  rate,
  tds: amount,
  reference: z.string().trim().max(120),
});
export type TaxRecord = z.infer<typeof invoiceSchema> & {
  party: string;
  date: string;
  total: string;
  tax: string;
  base: string;
  company: string;
};
export type Management = {
  pendingPay?: number;
  bank?: { to: string; at: string; count: number };
  assets: Asset[];
  budgets: Budget[];
  taxes: TaxRecord[];
  profile?: TaxSettings;
  pay: Row[];
};
export function bookValue(a: Asset) {
  const cost = dec(a.cost),
    residual = dec(a.residual);
  const postings = a.events.filter((e) => e.kind === "Depreciation");
  const accumulated = postings.reduce(
    (sum, e) => sum.plus(e.amount),
    dec(a.accumulated),
  );
  const value = cost.minus(accumulated),
    remaining = value.minus(residual);
  const monthly =
    a.method === "Straight line"
      ? cost.minus(residual).div(+a.life * 12)
      : a.method === "Reducing balance"
        ? value.times(a.annual).div(1200)
        : dec(0);
  const disposed = a.events.some((e) => e.kind === "Disposal");
  const next =
    disposed || a.method === "None"
      ? dec(0)
      : postings.length + 1 >= +a.life * 12 || monthly.gt(remaining)
        ? remaining
        : monthly;
  return {
    disposed,
    accumulated: accumulated.toFixed(2),
    value: disposed ? "0.00" : value.toFixed(2),
    next: next.toFixed(2),
  };
}
export function registerAsset(input: unknown, d: Data, p: Period) {
  const a = assetSchema.parse(input);
  requireOpen(p, a.date);
  check(
    a.date <= today() && (!a.next || a.next >= a.date),
    "Check purchase and maintenance dates",
  );
  check(
    dec(a.cost).gt(0) && dec(a.cost).gte(dec(a.residual).plus(a.accumulated)),
    "Check purchase cost, residual and accumulated depreciation",
  );
  check(
    a.method !== "Reducing balance" || +a.annual > 0,
    "Enter the annual reducing balance rate",
  );
  if (a.source) {
    const source = d.expenses.find((x) => x.id === a.source);
    check(
      source &&
        source.treatment === "Capital" &&
        !["Pending", "Rejected"].includes(source.approval) &&
        source.date === a.date &&
        dec(source.amount).eq(a.cost) &&
        source.vendor === a.supplier,
      "Match the approved capital expense date, supplier and cost",
    );
  }
  return { ...a, events: [] as EventRecord[] };
}
export function assetEvent(a: Asset, input: unknown, p: Period): Asset {
  const e = eventSchema.parse(input);
  requireOpen(p, e.date);
  const v = bookValue(a);
  check(a.id === e.id && !v.disposed, "Choose an active asset");
  check(
    e.date >= (a.events.at(-1)?.date || a.date) && e.date <= today(),
    "Events must be chronological and no later than today",
  );
  if (e.kind === "Depreciation") {
    check(
      +v.next > 0 &&
        !a.events.some(
          (x) =>
            x.kind === "Depreciation" &&
            x.date.slice(0, 7) === e.date.slice(0, 7),
        ),
      "No depreciation due or month already recorded",
    );
    e.amount = v.next;
  }
  if (e.kind === "Maintenance")
    check(!e.next || e.next > e.date, "Next service must follow this service");
  return {
    ...a,
    next: e.kind === "Maintenance" ? e.next : a.next,
    events: [...a.events, e],
  };
}
export function makeBudget(input: unknown, p: Period, author: string): Budget {
  const b = budgetSchema.parse(input);
  const from = date.parse(b.month + "-01");
  requireOpen(p, from);
  check(b.category || b.department, "Select a category or department");
  if (b.span === "Annual")
    check(
      +from.slice(5, 7) === p.month,
      "Annual budgets must start in the first month of the financial year",
    );
  const end = new Date(from);
  end.setUTCMonth(end.getUTCMonth() + (b.span === "Annual" ? 12 : 1));
  check(end.getUTCFullYear() <= 9999, "Choose an earlier budget");
  return { ...b, from, to: shift(end.toISOString().slice(0, 10), -1), author };
}
export function budgetResult(b: Budget, expenses: Row[], pay: Row[]) {
  let actual = dec(0);
  const same = (a: string, b: string) =>
    !a || a.toLowerCase() === (b || "").trim().toLowerCase();
  for (const r of [expenses, pay])
    for (const row of r) {
      if (
        row.date >= b.from &&
        row.date <= b.to &&
        !["Rejected", "Pending"].includes(row.approval) &&
        same(b.category, row.category) &&
        same(b.department, row.department)
      )
        actual = actual.plus(row.amount);
    }
  const remaining = dec(b.planned).minus(actual);
  return {
    actual: actual.toFixed(2),
    remaining: remaining.toFixed(2),
    variance: remaining.negated().toFixed(2),
    percent: +b.planned
      ? actual.times(100).div(b.planned).toFixed(2) + "%"
      : "—",
    over: remaining.lt(0),
  };
}
export function managementAlerts(m: Management, d: Data) {
  const alerts: string[][] = [];
  for (const a of m.assets)
    if (!bookValue(a).disposed && a.next && a.next <= shift(today(), 7))
      alerts.push(["Maintenance due · " + a.name + " · " + a.next, "assets"]);
  for (const b of m.budgets)
    if (budgetResult(b, d.expenses, m.pay).over)
      alerts.push([
        "Over budget · " +
          [b.category, b.department, b.month].filter(Boolean).join(" · "),
        "budgets",
      ]);
  return alerts;
}
export function taxSettings(input: unknown) {
  const s = profileSchema.parse(input);
  const rates = s.rates
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => rate.parse(v));
  return { ...s, rates: [...new Set(rates)].join(",") };
}
export function taxRecord(
  input: unknown,
  profile: TaxSettings,
  d: Data,
  p: Period,
): TaxRecord {
  const r = invoiceSchema.parse(input);
  const row = (r.side === "Sales" ? d.sales : d.expenses).find(
    (x) => x.id === r.source,
  );
  check(
    row && !["Pending", "Rejected"].includes(row.approval),
    "Choose a posted transaction",
  );
  requireOpen(p, row.date);
  const total = dec(row.amount);
  check(total.isFinite() && !total.eq(0), "Choose a nonzero invoice");
  if (r.treatment === "Taxable")
    check(
      profile.rates.split(",").includes(r.rate),
      "Select an accountant-reviewed rate",
    );
  else
    check(+r.rate === 0, "Exempt and non-taxable records cannot include GST");
  const tax = total.times(r.rate).div(dec(100).plus(r.rate)).toFixed(2);
  const booked = row.purchase && row.tax ? dec(row.tax) : null;
  if (booked)
    check(
      booked.minus(tax).abs().lte("0.01") &&
        (!booked.abs().gt(0) || r.treatment === "Taxable"),
      "GST differs from the posted purchase tax. Review the source.",
    );
  const applied = booked || dec(tax);
  check(
    dec(r.tds).lte(total.abs()) && (!+r.tds || r.reference),
    "Check withholding amount and enter a TDS reference",
  );
  return {
    ...r,
    party: row.party || row.vendor || "",
    date: row.date,
    total: total.toFixed(2),
    base: total.minus(applied).toFixed(2),
    tax: applied.toFixed(2),
    company: profile.gstin,
    tds: dec(r.tds)
      .times(total.lt(0) ? -1 : 1)
      .toFixed(2),
  };
}
export function taxSummary(rows: TaxRecord[], side: TaxRecord["side"]) {
  const selected = rows.filter((r) => r.side === side);
  const sum = (f: "tax" | "tds" | "base" | "total") =>
    selected.reduce((v, r) => v.plus(r[f]), dec(0)).toFixed(2);
  return {
    base: sum("base"),
    tax: sum("tax"),
    tds: sum("tds"),
    total: sum("total"),
  };
}
