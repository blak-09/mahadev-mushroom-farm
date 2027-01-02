import { Books, differences } from "./accounting";
import { Data, fmt, known } from "./farm";
import { valuation } from "./stock-cost";
import { statements } from "./statements";
import type { Table } from "./reports";
import { z } from "zod";

export const statementNames = {
  earnings: "Profit & Loss",
  balanceSheet: "Balance Sheet",
  cashFlow: "Cash Flow",
};
export function statementTable(
  b: Books,
  d: Data,
  key: keyof typeof statementNames,
  filter: unknown,
): Table {
  const { from, to } = z
    .object({ from: z.string().date(), to: z.string().date() })
    .parse(filter);
  const report = statements(b, d, from, to);
  const notes: string[] = [];
  const changes = differences(b, d).length;
  const incomplete = valuation(d).rows.filter((r) => !known(r.cost)).length;
  if (changes)
    notes.push(changes + " source changes pending review (all dates)");
  if (incomplete)
    notes.push(incomplete + " stock movements missing costs (all dates)");
  if (key === "balanceSheet") {
    if (!report.difference.eq(0))
      notes.push("Balance sheet does not reconcile");
    notes.push(...report.review.map((i) => "Check classification: " + i));
  }
  if (key === "cashFlow") {
    if (!report.cashDifference.eq(0))
      notes.push("Cash totals do not reconcile");
    notes.push(
      ...report.flowReview.map((i) => "Check cash classification: " + i),
    );
  }
  return {
    key,
    from,
    to,
    title:
      (notes.length ? "Provisional - " : "") +
      statementNames[key] +
      " | " +
      fmt(from) +
      " to " +
      fmt(to),
    widths: [55, 26],
    cols: ["Posted journals", "Amount (INR)"],
    rows: [
      ...report[key].map(([label, n]) => [label, n.toFixed(2)]),
      ...notes.map((note) => [note, ""]),
    ],
    totals: [],
  };
}
