import { Data, Row, known, fmt, sum, dec } from "./farm";
import type { Table } from "./reports";
export const buckets = [
  "Not yet due",
  "Due today",
  "1–30 days",
  "31–60 days",
  "61–90 days",
  "Over 90 days",
  "No due date",
  "Opening balance",
  "Unconfirmed",
  "Advance",
];
export function age(due: string, asOf: string) {
  if (!due) return "No due date";
  const days = (Date.parse(asOf) - Date.parse(due)) / 86400000;
  return buckets[
    days < 0
      ? 0
      : days === 0
        ? 1
        : days <= 30
          ? 2
          : days <= 60
            ? 3
            : days <= 90
              ? 4
              : 5
  ];
}
// Pass a snapshot enriched through the cutoff. Include unpaid earlier invoices even if outside a report's start date.
export function outstanding(d: Data, k: string, f: Row) {
  const sales = k === "receivables",
    key = sales ? "party" : "vendor",
    rows: Row[] = [];
  for (const r of d[sales ? "sales" : "expenses"]) {
    if (
      r.returnOf ||
      r.date > f.to ||
      (known(r.pending) && dec(r.pending).eq(0))
    )
      continue;
    const bucket = known(r.pending) ? age(r.due, f.to) : "Unconfirmed";
    rows.push({
      name: r[key] || "",
      id: r.id,
      ref: r.bill || r.id.slice(0, 8),
      date: r.date,
      due: r.due || "",
      amount: r.amount,
      paid: r.paid,
      credit: r.credited || "0",
      pending: r.pending,
      bucket,
    });
  }
  for (const h of d.accounts)
    if (h.side === (sales ? "In" : "Out") && +h.available > 0)
      rows.push({
        name: h.counterparty,
        id: "",
        ref: h.reference,
        date: h.date,
        due: "",
        amount: h.amount,
        paid: "",
        credit: h.available,
        pending: dec(h.available).negated().toString(),
        bucket: "Advance",
      });
  for (const p of d[sales ? "customers" : "suppliers"]) {
    if (known(p.opening) && !dec(p.opening).eq(0))
      rows.push({
        name: p.name,
        id: "",
        ref: "Opening",
        date: "",
        due: "",
        amount: p.opening,
        paid: "",
        credit: "",
        pending: p.opening,
        bucket: "Opening balance",
      });
  }
  return rows
    .filter(
      (r) =>
        (!f[key] || r.name === f[key]) && (!f.bucket || f.bucket === r.bucket),
    )
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        (a.due || "~").localeCompare(b.due || "~") ||
        a.ref.localeCompare(b.ref),
    );
}
export function agingReport(d: Data, k: string, f: Row): Table {
  const sales = k === "receivables",
    a = outstanding(d, k, f);
  const unknown = a.filter((r) => !known(r.pending)).length;
  return {
    key: k,
    title:
      (sales ? "Customer receivables" : "Supplier payables") +
      " as of " +
      fmt(f.to),
    from: f.to,
    to: f.to,
    cols: [
      sales ? "Customer" : "Supplier",
      "Reference",
      "Date",
      "Due date",
      "Amount",
      "Paid",
      "Credit applied",
      "Pending",
      "Age",
    ],
    rows: a.map((r) => [
      r.name || "Unassigned",
      r.ref,
      fmt(r.date),
      fmt(r.due),
      r.amount,
      r.paid,
      r.credit,
      known(r.pending) ? r.pending : "Unknown",
      r.bucket,
    ]),
    totals: [
      unknown ? "Known only" : "Total",
      "",
      "",
      "",
      "",
      "",
      "",
      sum(a, "pending"),
      unknown ? unknown + " unknown" : "",
    ],
  };
}
