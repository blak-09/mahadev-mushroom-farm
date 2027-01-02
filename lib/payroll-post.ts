import { z } from "zod";
import { check, dec, today } from "./farm";
import { post, Line } from "./accounting";
import { readBooks, append } from "./journal-store";
import { Period, requireOpen } from "./periods";
import { calculatePay, PayDraft } from "./payroll";
import { workforce } from "./workforce";

const request = z
  .object({
    id: z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,31}$/),
    month: z.string().regex(/^\d{4}-\d\d$/),
    date: z.string().date(),
    method: z.enum(["1000", "1010"]),
    amount: z
      .string()
      .regex(/^\d{1,12}(\.\d{1,2})?$/)
      .optional(),
  })
  .strict();
export async function payrollPost(
  t: any,
  action: string,
  input: unknown,
  period: Period,
  author: string,
) {
  const r = request.parse(input);
  const target = "hr:pay:" + r.month + ":" + r.id;
  const before: PayDraft = (
    await t.settings.findUnique({ where: { id: target } })
  )?.value;
  check(before, "Save the worksheet before approval");
  requireOpen(period, r.date);
  check(
    r.date <= today() && r.date >= r.month + "-01",
    "Check the posting date",
  );
  const books = await readBooks(t);
  const lines: Line[] = [];
  function add(code: string, value: string, debit = false) {
    if (dec(value).gt(0))
      lines.push({
        code,
        debit: debit ? value : "0",
        credit: debit ? "0" : value,
      });
  }
  const after = { ...before };
  const approval = action === "approvePay";
  if (approval) {
    requireOpen(period, r.month + "-01");
    check(!before.approval, "Payroll already approved");
    check(r.date.slice(0, 7) === r.month, "Approve within the payroll month");
    const data = await workforce(t, r.month);
    const calculated = calculatePay(data, before.values);
    check(
      Object.entries(calculated).every(
        ([key, v]) => key === "values" || v === before[key as keyof PayDraft],
      ),
      "Attendance or salary changed. Review and save the draft again.",
    );
    check(dec(before.gross).gt(0), "Gross pay must be positive");
    check(
      !data.attendance.some((a) => a.id === r.id && a.date > r.date),
      "Posting date precedes attendance",
    );
    add("HR-WAGE", before.gross, true);
    add("HR-PAY", before.pending);
    add("HR-ADV", before.values.advance);
    add("HR-DUE", before.values.deductions);
    add(r.method, before.values.paid);
  } else {
    check(
      before.approval &&
        r.amount &&
        dec(r.amount).gt(0) &&
        dec(r.amount).lte(before.pending),
      "Enter a payment within the approved balance",
    );
    check(
      r.date >= (before.payments?.at(-1)?.date || before.approval.date),
      "Payment predates payroll or an earlier payment",
    );
    add("HR-PAY", r.amount, true);
    add(r.method, r.amount);
    after.pending = dec(before.pending).minus(r.amount).toFixed(2);
  }
  const reference =
    "Payroll " + r.month + " / " + String(books.journals.length + 1);
  const journal = post(
    books,
    {
      date: r.date,
      reference,
      narration: approval ? "Payroll approval" : "Payroll settlement",
      source: "payroll:" + crypto.randomUUID(),
      lines,
    },
    author,
  );
  await append(t, [journal]);
  if (approval) {
    const employee = (
      await t.settings.findUnique({ where: { id: "hr:employee:" + r.id } })
    ).value;
    after.approval = {
      journal: journal.number,
      author,
      date: r.date,
      method: r.method,
      department: employee.department,
    };
  } else
    after.payments = [
      ...(before.payments || []),
      {
        journal: journal.number,
        date: r.date,
        amount: r.amount!,
        method: r.method,
      },
    ];
  await t.settings.update({ where: { id: target }, data: { value: after } });
  return { before, after, target };
}
