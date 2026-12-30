import { z } from "zod";
import { check, dec, today } from "./farm";
import { Period, requireOpen } from "./periods";
import { Workforce, monthlyAttendance, workforce } from "./workforce";

const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);
const schema = z
  .object({
    id: z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,31}$/),
    month: z.string().regex(/^\d{4}-\d\d$/),
    overtimeRate: amount,
    bonus: amount,
    advance: amount,
    deductions: amount,
    paid: amount,
    basic: z.union([amount, z.literal("")]),
  })
  .strict();
export type PayInput = z.infer<typeof schema>;
export function calculatePay(data: Workforce, input: unknown) {
  const values = schema.parse(input);
  const { month, id } = values;
  z.string()
    .date()
    .parse(month + "-01");
  check(month <= today().slice(0, 7), "Choose the current or an earlier month");
  const employee = data.employees.find((e) => e.id === id);
  check(
    employee && employee.joined.slice(0, 7) <= month,
    "Employee had not joined in this month",
  );
  const { summary: s } = monthlyAttendance({
    employees: [employee],
    attendance: data.attendance.filter(
      (r) => r.date.startsWith(month + "-") && r.id === id,
    ),
  })[0];
  const days = (s?.Present ?? 0) + (s?.["Half Day"] ?? 0) / 2;
  const hours = s?.hours ?? dec(0),
    extra = s?.overtime ?? dec(0);
  const base =
    employee.basis === "Monthly"
      ? dec(amount.parse(values.basic))
      : dec(employee.rate).times(employee.basis === "Daily" ? days : hours);
  const basic = base.toFixed(2),
    overtime = extra.times(values.overtimeRate).toFixed(2);
  const gross = dec(basic).plus(overtime).plus(values.bonus);
  const net = gross.minus(values.advance).minus(values.deductions);
  check(net.gte(0), "Advances and deductions exceed gross pay");
  const pending = net.minus(values.paid);
  check(pending.gte(0), "Paid amount exceeds net pay");
  return {
    values,
    basis: employee.basis,
    rate: employee.rate,
    days,
    hours: hours.toFixed(2),
    extra: extra.toFixed(2),
    basic,
    overtime,
    gross: gross.toFixed(2),
    net: net.toFixed(2),
    pending: pending.toFixed(2),
  };
}
export type PayDraft = ReturnType<typeof calculatePay> & {
  approval?: {
    journal: string;
    author: string;
    date: string;
    department: string;
    method: string;
  };
  payments?: {
    journal: string;
    date: string;
    method: string;
    amount: string;
  }[];
};
export async function savePayDraft(t: any, input: unknown, p: Period) {
  const values = schema.parse(input);
  requireOpen(p, values.month + "-01");
  const data = await workforce(t, values.month);
  const after = calculatePay(data, values);
  const target = "hr:pay:" + values.month + ":" + values.id;
  const before = (await t.settings.findUnique({ where: { id: target } }))
    ?.value;
  check(!before?.approval, "Approved payroll cannot be edited");
  await t.settings.upsert({
    where: { id: target },
    create: { id: target, value: after },
    update: { value: after },
  });
  return { before, after, target };
}
