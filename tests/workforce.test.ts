import { test } from "node:test";
import { calculatePay, savePayDraft } from "../lib/payroll";
import { approvedPayroll } from "../lib/payroll-report";
import assert from "node:assert/strict";
import {
  changeWorkforce,
  workforce,
  monthlyAttendance,
} from "../lib/workforce";
import { encryptArchive, decryptArchive, tables } from "../lib/backup";

const person = {
  id: "hr-01",
  name: "Synthetic worker",
  department: "Packing",
  designation: "Assistant",
  contact: "",
  type: "Daily wage",
  basis: "Daily",
  rate: "100.5",
  joined: "2020-01-01",
  status: "Active",
};
const day = {
  id: "HR-01",
  date: "2020-01-15",
  status: "Present",
  hours: "7.50",
  overtime: "0.10",
};
test("payroll totals include later settlements once and omit drafts and other months",()=>{
  const values={id:"HR-01",month:"2020-02",basic:"101.75",bonus:"0.10",deductions:"0.15",advance:"1",overtimeRate:"0",paid:"3.20"};
  const draft=calculatePay({employees:[{...person,id:values.id,basis:"Monthly",type:"Permanent",status:"Active"}],attendance:[]},values);
  const approved={...draft,approval:{journal:"JV-1",author:"Test",department:"Packing",date:"2020-02-29",method:"1000"},payments:[{journal:"JV-2",amount:"90.25",method:"1010",date:"2020-03-01"}],pending:"7.25"};
  const table=approvedPayroll("2020-02",[draft,approved,{...approved,values:{...values,month:"2020-03"}}]);
  assert.equal(table.to,"2020-02-29");
  assert.equal(table.rows.length,1);
  assert.deepEqual(table.totals.slice(-3),["100.70","93.45","7.25"]);
  assert.throws(()=>approvedPayroll("2020-02",[{...approved,pending:"0"}]),/reconcile/);
});
function fixture() {
  const rows = new Map<string, any>();
  const settings = {
    findUnique: async ({ where }: any) => rows.get(where.id),
    findFirst: async ({ where }: any) =>
      [...rows.values()]
        .filter(
          (r) =>
            r.id.startsWith(where.id.startsWith) &&
            r.id.endsWith(where.id.endsWith),
        )
        .sort((a, b) => a.id.localeCompare(b.id))[0],
    upsert: async ({ create }: any) => rows.set(create.id, create),
    findMany: async ({ where }: any) =>
      [...rows.values()].filter((row) =>
        where.id
          ? row.id.startsWith(where.id.startsWith) &&
            row.id.endsWith(where.id.endsWith)
          : where.OR.some((o: any) => row.id.startsWith(o.id.startsWith)),
      ),
  };
  const write = (
    action: string,
    input: unknown,
    editing = false,
    through = "",
  ) =>
    changeWorkforce(
      { settings },
      action,
      input,
      { month: 4, through },
      editing,
    );
  return {
    settings,
    write,
    rows,
    read: (month: string) => workforce({ settings }, month),
  };
}
const pay = {
  month: "2020-01",
  id: "HR-01",
  basic: "",
  overtimeRate: "100",
  bonus: "12.35",
  advance: "10",
  deductions: "2.35",
  paid: "100",
};
test("server recomputes daily wages, bonus, overtime, advance and net pending without posting journals", async () => {
  const { write, settings, rows } = fixture();
  await write("employee", { ...person, rate: "500.25" });
  await write("attendance", {
    ...day,
    status: "Half Day",
    hours: "3.75",
    overtime: "1.25",
  });
  const period = { month: 4, through: "" };
  const { after } = await savePayDraft({ settings }, pay, period);
  assert.deepEqual(
    [after.basic, after.overtime, after.gross, after.net, after.pending],
    ["250.13", "125.00", "387.48", "375.13", "275.13"],
  );
  for (const bad of [
    { paid: "400" },
    { deductions: "400" },
    { bonus: "-1" },
    { net: "900" },
    { month: "2020-13" },
  ])
    await assert.rejects(
      savePayDraft({ settings }, { ...pay, ...bad }, period),
    );
  await assert.rejects(
    savePayDraft({ settings }, pay, { ...period, through: "2020-01-31" }),
    /Period locked/,
  );
  assert.equal(rows.size, 3);
  assert.ok([...rows.keys()].every((k) => k.startsWith("hr:")));
  const archive: any = Object.fromEntries(tables.map((t) => [t, []]));
  archive.settings = [...rows.values()];
  const key = new Uint8Array(32).fill(4);
  assert.deepEqual(
    decryptArchive(encryptArchive(JSON.stringify(archive), key), key),
    archive,
  );
});
test("hourly pay separates overtime, monthly pay uses explicit basic and excludes other months", async () => {
  const { write, read } = fixture();
  await write("employee", { ...person, basis: "Hourly" });
  await write("attendance", day);
  await write("attendance", { ...day, date: "2020-02-02" });
  const data = await read("2020-01");
  assert.equal(calculatePay(data, pay).basic, "753.75");
  data.employees[0].basis = "Monthly";
  assert.throws(() => calculatePay(data, pay));
  assert.equal(calculatePay(data, { ...pay, basic: "1400" }).net, "1410.00");
});
test("employee IDs normalize, reject duplicate or invalid input and preserve prior history", async () => {
  const { write, read } = fixture();
  await write("employee", person);
  await assert.rejects(
    write("employee", { ...person, id: "HR-01" }),
    /already exists/,
  );
  for (const bad of [
    { id: "a:b" },
    { rate: "-1" },
    { rate: "1.234" },
    { name: "  " },
    { role: "Administrator" },
  ])
    await assert.rejects(write("employee", { ...person, ...bad }, true));
  await write("attendance", day);
  await assert.rejects(
    write("employee", { ...person, joined: "2020-01-20" }, true),
    /Joining date/,
  );
  await write("employee", { ...person, status: "Inactive" }, true);
  await assert.rejects(write("attendance", day), /active employee/);
  const data = await read("2020-01");
  assert.equal(data.employees[0].rate, "100.50");
  assert.equal(data.attendance.length, 1);
});
test("attendance rejects unregistered, pre-joining, future, invalid hours and locked days", async () => {
  const { write, rows } = fixture();
  await assert.rejects(write("attendance", day));
  await write("employee", person);
  for (const bad of [
    { date: "2019-12-31" },
    { date: "9999-12-31" },
    { date: "2020-02-30" },
    { hours: "0" },
    { overtime: "18" },
    { hours: "-2" },
    { status: "Leave" },
    { status: "Absent" },
  ])
    await assert.rejects(write("attendance", { ...day, ...bad }));
  await assert.rejects(
    write("attendance", day, false, day.date),
    /Period locked/,
  );
  assert.equal(rows.size, 1);
});
test("attendance edits replace a single day and months stay independent through backup", async () => {
  const { write, read, rows } = fixture();
  await write("employee", person);
  await write("attendance", day);
  const change = await write("attendance", {
    ...day,
    status: "Half Day",
    hours: "3.75",
  });
  assert.equal(change.before.status, "Present");
  await write("attendance", { ...day, date: "2020-01-16", overtime: "0.20" });
  await write("attendance", {
    ...day,
    date: "2020-01-17",
    hours: "0",
    overtime: "0",
    status: "Leave",
  });
  await write("attendance", {
    ...day,
    date: "2020-02-01",
    hours: "0",
    overtime: "0",
    status: "Absent",
  });
  const summary = monthlyAttendance(await read("2020-01"))[0].summary!;
  assert.equal(summary.hours.toFixed(2), "11.25");
  assert.equal(summary.overtime.toFixed(2), "0.30");
  assert.deepEqual(
    [summary.Present, summary.Absent, summary["Half Day"], summary.Leave],
    [1, 0, 1, 1],
  );
  assert.equal((await read("2020-02")).attendance.length, 1);
  const backup: any = Object.fromEntries(tables.map((t) => [t, []]));
  backup.settings = [...rows.values()];
  const key = new Uint8Array(32).fill(9);
  assert.deepEqual(
    decryptArchive(encryptArchive(JSON.stringify(backup), key), key),
    backup,
  );
});
