import { check, dec, shift } from "./farm";
import type { PayDraft } from "./payroll";
import type { Table } from "./reports";

// The month identifies the wage period. Settlements can be posted later.
export function approvedPayroll(month: string, drafts: PayDraft[]): Table {
  check(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month), "Select a payroll month");
  const from = month + "-01",
    to = shift(shift(from, 31).slice(0, 7) + "-01", -1);
  const approved = drafts
    .filter((p) => p.approval && p.values.month === month)
    .sort((a, b) => a.values.id.localeCompare(b.values.id));
  const rows = approved.map((p) => {
    const paid = (p.payments || []).reduce(
      (a, r) => a.plus(r.amount),
      dec(p.values.paid),
    );
    check(paid.plus(p.pending).eq(p.net), "Payroll payments do not reconcile");
    return [
      p.values.id,
      p.approval!.department,
      p.approval!.journal,
      p.basic,
      p.overtime,
      p.values.bonus,
      p.gross,
      p.values.advance,
      p.values.deductions,
      p.net,
      paid.toFixed(2),
      p.pending,
    ];
  });
  const cols = [
    "Employee ID",
    "Department",
    "Journal",
    "Basic",
    "Overtime",
    "Bonus",
    "Gross",
    "Advance",
    "Deductions",
    "Net",
    "Paid",
    "Pending",
  ];
  const totals = cols.map((_, i) =>
    i === 0
      ? "Total"
      : i < 3
        ? ""
        : rows.reduce((n, r) => n.plus(r[i]), dec(0)).toFixed(2),
  );
  return {
    key: "payroll",
    title:
      "Approved payroll · " +
      month +
      " · Payments through latest settlement (INR)",
    from,
    to,
    cols,
    rows,
    totals,
    widths: [17, 20, 16, 14, 14, 14, 15, 14, 15, 15, 15, 15],
  };
}
