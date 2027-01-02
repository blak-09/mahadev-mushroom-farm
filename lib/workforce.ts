import { z } from "zod";
import { check, dec, today } from "./farm";
import { Period, requireOpen } from "./periods";

export const types = ["Permanent", "Temporary", "Daily wage"] as const;
export const bases = ["Monthly", "Daily", "Hourly"] as const;
export const statuses = ["Present", "Absent", "Half Day", "Leave"] as const;
const id = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,31}$/);
const date = z
  .string()
  .date()
  .refine((v) => v >= "1900-01-01");
const text = z.string().trim().min(1).max(120);
const profile = z
  .object({
    id,
    name: text,
    contact: z.string().trim().max(120),
    department: text,
    designation: text,
    joined: date,
    type: z.enum(types),
    basis: z.enum(bases),
    rate: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
    status: z.enum(["Active", "Inactive"]),
  })
  .strict();
const hours = z.string().regex(/^\d{1,2}(\.\d{1,2})?$/);
const attendance = z
  .object({ id, date, status: z.enum(statuses), hours, overtime: hours })
  .strict();
export type Employee = z.infer<typeof profile>;
export type Attendance = z.infer<typeof attendance>;
export type Workforce = { employees: Employee[]; attendance: Attendance[] };
export async function workforce(t: any, month: string): Promise<Workforce> {
  date.parse(month + "-01");
  const rows = await t.settings.findMany({
    where: {
      OR: [
        { id: { startsWith: "hr:employee:" } },
        { id: { startsWith: "hr:day:" + month + "-" } },
      ],
    },
    orderBy: { id: "asc" },
  });
  const data: Workforce = { employees: [], attendance: [] };
  for (const r of rows) {
    if (r.id.startsWith("hr:employee:"))
      data.employees.push(profile.parse(r.value));
    else data.attendance.push(attendance.parse(r.value));
  }
  return data;
}
export async function changeWorkforce(
  t: any,
  action: string,
  input: unknown,
  p: Period,
  editing = false,
) {
  const employee = action === "employee";
  const row = employee ? profile.parse(input) : attendance.parse(input);
  const personKey = "hr:employee:" + row.id;
  const person = (await t.settings.findUnique({ where: { id: personKey } }))
    ?.value;
  let key = personKey;
  if ("joined" in row) {
    check(
      editing ? !!person : !person,
      editing
        ? "Employee no longer exists"
        : "Employee ID already exists. Use Edit to update the profile.",
    );
    if (person && row.joined !== person.joined) {
      check(
        !(
          await t.settings.findMany({
            where: { id: { startsWith: "hr:pay:", endsWith: ":" + row.id } },
            take: 1,
          })
        ).length,
        "Joining date is linked to payroll",
      );
      requireOpen(p, person.joined, row.joined);
      const first = await t.settings.findFirst({
        where: { id: { startsWith: "hr:day:", endsWith: ":" + row.id } },
        orderBy: { id: "asc" },
      });
      check(
        !first || first.value.date >= row.joined,
        "Joining date must precede or match the first attendance date",
      );
    }
    row.rate = dec(row.rate).toFixed(2);
  } else {
    requireOpen(p, row.date);
    const pay = await t.settings.findUnique({
      where: { id: "hr:pay:" + row.date.slice(0, 7) + ":" + row.id },
    });
    check(!pay?.value.approval, "Attendance is linked to approved payroll");
    check(person?.status === "Active", "Select an active employee");
    check(
      row.date >= person.joined && row.date <= today(),
      "Attendance must be between joining and today",
    );
    const total = dec(row.hours).plus(row.overtime);
    check(total.lte(24), "Working hours plus overtime cannot exceed 24 hours");
    if (row.status === "Absent" || row.status === "Leave")
      check(total.eq(0), "Absence and leave require zero hours");
    else check(dec(row.hours).gt(0), "Enter regular working hours");
    key = "hr:day:" + row.date + ":" + row.id;
  }
  const before = employee
    ? person
    : (await t.settings.findUnique({ where: { id: key } }))?.value;
  await t.settings.upsert({
    where: { id: key },
    create: { id: key, value: row },
    update: { value: row },
  });
  return { before, after: row, target: key };
}
export function monthlyAttendance(data: Workforce) {
  const totals = new Map<
    string,
    {
      Present: number;
      Absent: number;
      "Half Day": number;
      Leave: number;
      hours: ReturnType<typeof dec>;
      overtime: ReturnType<typeof dec>;
    }
  >();
  for (const r of data.attendance) {
    const item = totals.get(r.id) ?? {
      Present: 0,
      Absent: 0,
      "Half Day": 0,
      Leave: 0,
      hours: dec(0),
      overtime: dec(0),
    };
    item[r.status]++;
    item.hours = item.hours.plus(r.hours);
    item.overtime = item.overtime.plus(r.overtime);
    totals.set(r.id, item);
  }
  return data.employees.map((e) => ({
    employee: e,
    summary: totals.get(e.id),
  }));
}
