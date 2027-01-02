import { z } from "zod";
import { check, fmt, today } from "./farm";
import { Books } from "./accounting";
import { bankCheck } from "./statements";

const date = z
  .string()
  .date()
  .refine((d) => d >= "1900-01-01");
const periodSchema = z.object({
  month: z.number().int().min(1).max(12),
  through: z.union([date, z.literal("")]),
});
export type Period = z.infer<typeof periodSchema>;
export const periodKey = "finance:period";
export async function readPeriod(t: any): Promise<Period> {
  const rows = await t.settings.findMany({ where: { id: periodKey } });
  return rows.length
    ? periodSchema.parse(rows[0].value)
    : { month: 4, through: "" };
}
export function requireOpen(p: Period, ...dates: (string | undefined)[]) {
  if (p.through)
    for (const d of dates)
      if (d)
        check(
          date.parse(d) > p.through,
          "Period locked through " +
            fmt(p.through) +
            ". Ask an administrator to review the lock.",
        );
}
export function periodChange(input: unknown) {
  const { month, through, reason } = periodSchema
    .extend({ reason: z.string().trim().min(3).max(250) })
    .parse(input);
  check(through <= today(), "Cannot lock future dates");
  return { value: { month, through }, reason };
}

const request = z.object({
  from: date,
  to: date,
  statement: z.string().regex(/^-?\d{1,24}(\.\d{1,2})?$/),
  cleared: z.array(z.string().regex(/^JV-\d{8}-\d+$/)).max(50000),
});
export type Review = z.infer<typeof request> & {
  author: string;
  at: string;
  closing: string;
  outstanding: string;
  cursor: number;
  uncleared: string[];
  priorAt: string;
};
export function reconcileBank(
  b: Books,
  input: unknown,
  author: string,
  period: Period,
  history: Review[] = [],
): Review {
  const r = request.parse(input);
  check(r.from <= r.to, "Choose a valid date range");
  requireOpen(period, r.from);
  const keys = new Set(r.cleared);
  const result = bankCheck(b, r.from, r.to, keys, r.statement, history);
  check(result.items.length > 0, "No bank entries to reconcile");
  check(
    keys.size === r.cleared.length &&
      result.items.filter((i) => keys.has(i.key)).length === keys.size,
    "Review bank lines again",
  );
  check(result.difference?.eq(0), "Bank balance does not match");
  return {
    ...r,
    author,
    at: new Date().toISOString(),
    closing: result.summary.closing.toFixed(2),
    outstanding: result.outstanding.toFixed(2),
    cursor: b.journals.length,
    uncleared: result.items.filter((i) => !keys.has(i.key)).map((i) => i.key),
    priorAt: result.prior?.at || "",
  };
}
export function staleReview(b: Books, r: Review, history: Review[] = []) {
  const prior = history
    .filter((h) => h.to < r.from)
    .sort((a, b) => b.to.localeCompare(a.to) || b.at.localeCompare(a.at))[0];
  return (
    (prior?.at || "") !== r.priorAt ||
    b.journals.length < r.cursor ||
    b.journals
      .slice(r.cursor)
      .some((j) => j.date <= r.to && j.lines.some((l) => l.code === "1010"))
  );
}
