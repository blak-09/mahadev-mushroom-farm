import { useState, useEffect } from "react";
import { useFarm } from "./context";
import { calculatePay, PayDraft } from "../lib/payroll";
import { approvedPayroll } from "../lib/payroll-report";
import { fmt, today, money, dec } from "../lib/farm";
import {
  types,
  bases,
  statuses,
  Employee,
  Workforce,
  monthlyAttendance,
} from "../lib/workforce";

export function WorkforcePanel() {
  const { state, page, refresh, sheetDirty } = useFarm();
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState(false);
  const [result, load] = useState<{
    key: string;
    data?: Workforce & { drafts: PayDraft[] };
  }>();
  const [attempt, retry] = useState(0);
  const month = day.slice(0, 7),
    actor = state.user.id,
    revision = state.revision;
  const key = actor + ":" + revision + ":" + month;
  useEffect(() => {
    let active = true;
    fetch("/api/farm?workforce=" + month + "&revision=" + revision, {
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (data.actor !== actor) throw Error();
        if (active) load({ key, data });
      })
      .catch(() => {
        if (active) load({ key });
      });
    return () => {
      active = false;
    };
  }, [key, month, revision, actor, attempt]);
  useEffect(() => {
    sheetDirty.current = editing;
    return () => {
      sheetDirty.current = false;
    };
  }, [sheetDirty, editing]);
  const data = result?.key === key ? result.data : undefined;
  return (
    <section className="panel">
      {page === "payroll" && (
        <div className="actions">
          <label>
            Payroll month
            <input
              type="month"
              min="1900-01"
              max={today().slice(0, 7)}
              value={month}
              disabled={editing}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  setDay(e.target.value + "-01");
              }}
            />
          </label>
        </div>
      )}
      {page === "attendance" && (
        <div className="actions">
          <label>
            Attendance date
            <input
              type="date"
              value={day}
              disabled={editing}
              min="1900-01-01"
              max={today()}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  setDay(e.target.value);
              }}
            />
          </label>
          <span>
            {fmt(day)} ·{" "}
            {day <= state.period.through ? "Period locked" : "Daily register"}
          </span>
        </div>
      )}
      {result?.key !== key ? (
        <p>Loading employee records…</p>
      ) : !data ? (
        <p role="alert">
          Employee records unavailable.{" "}
          <button
            onClick={() => {
              void refresh().catch(() => {});
              retry((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : page === "employees" ? (
        <Profiles data={data} edit={setEditing} />
      ) : page === "payroll" ? (
        <Payroll
          key={month}
          data={data}
          edit={setEditing}
          month={month}
          drafts={data.drafts}
        />
      ) : (
        <Register
          key={day}
          data={data}
          day={day}
          edit={setEditing}
          drafts={data.drafts}
        />
      )}
    </section>
  );
}
type Props = { data: Workforce; edit: (editing: boolean) => void };
function Payroll({
  data,
  edit,
  month,
  drafts,
}: Props & { month: string; drafts: PayDraft[] }) {
  const [id, select] = useState("");
  const { state, preview, download } = useFarm();
  const summary = approvedPayroll(month, drafts);
  const options = { month, revision: state.revision };
  const choices = data.employees.filter((e) => e.joined.slice(0, 7) <= month);
  const person = choices.find((e) => e.id === id);
  const locked = month + "-01" <= state.period.through;
  return (
    <>
      <h3>Payroll worksheet · {month}</h3>
      {!id && !!summary.rows.length && (
        <div className="actions bar">
          <strong>
            {summary.rows.length} approved · Net {money(summary.totals[9])} ·
            Paid {money(summary.totals[10])} · Pending{" "}
            {money(summary.totals[11])}
          </strong>
          <button onClick={() => preview("payroll", options)}>
            Preview payroll
          </button>
          <button
            onClick={() => download("payroll", { ...options, directPDF: true })}
          >
            Payroll PDF
          </button>
          <button onClick={() => download("payroll", options)}>
            Payroll Excel
          </button>
          <button
            onClick={() => download("payroll", { ...options, action: "csv" })}
          >
            Payroll CSV
          </button>
        </div>
      )}
      <p>
        Saving a draft leaves the books unchanged. Approval records wages and
        the amount already paid. Check for duplicate salary expenses before
        posting. No money is transferred.
      </p>
      {locked && <p>Period locked through {fmt(state.period.through)}.</p>}
      {person ? (
        <Worksheet
          data={data}
          person={person}
          month={month}
          locked={locked}
          saved={drafts.find((r) => r.values.id === id)}
          close={() => {
            select("");
            edit(false);
          }}
        />
      ) : (
        <div className="scroll">
          <table className="official">
            <thead>
              <tr>
                {[
                  "Employee",
                  "Rate",
                  "Saved net",
                  "Saved pending",
                  "Review",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {choices.map((e) => {
                const draft = drafts.find((r) => r.values.id === e.id);
                return (
                  <tr key={e.id}>
                    <td>
                      {e.id} · {e.name}
                    </td>
                    <td>
                      {money(e.rate)} · {e.basis}
                    </td>
                    <td>{draft ? money(draft.net) : "—"}</td>
                    <td>{draft ? money(draft.pending) : "—"}</td>
                    <td>
                      <button
                        onClick={() => {
                          select(e.id);
                          edit(true);
                        }}
                      >
                        {draft?.approval
                          ? "View approved pay"
                          : draft
                            ? "Review draft"
                            : "Calculate pay"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!choices.length && <p>No employees for this month.</p>}
        </div>
      )}
    </>
  );
}
function Worksheet({
  data,
  person,
  month,
  saved,
  locked,
  close,
}: {
  data: Workforce;
  person: Employee;
  month: string;
  saved?: PayDraft;
  locked: boolean;
  close: () => void;
}) {
  const { run } = useFarm();
  const [busy, wait] = useState(false);
  const [values, change] = useState(
    saved?.values ?? {
      id: person.id,
      month,
      basic: person.basis === "Monthly" ? person.rate : "",
      bonus: "0",
      advance: "0",
      paid: "0",
      deductions: "0",
      overtimeRate: "0",
    },
  );
  const fields = {
    basic: "Basic salary for this month",
    overtimeRate: "Overtime rate per hour",
    bonus: "Bonus",
    advance: "Advance recovered",
    deductions: "Other deductions",
    paid: "Amount paid",
  };
  if (saved?.approval)
    return (
      <>
        <PayPosting saved={saved} />
        <button onClick={close}>Close worksheet</button>
      </>
    );
  let result: PayDraft | undefined,
    problem = "";
  try {
    result = calculatePay(data, values);
  } catch (e) {
    problem =
      e instanceof Error && e.name === "FarmValidation"
        ? e.message
        : "Enter non-negative amounts with up to two decimal places.";
  }
  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!result || locked || busy) return;
          wait(true);
          try {
            if (await run({ action: "payDraft", entry: values })) close();
          } finally {
            wait(false);
          }
        }}
      >
        <h3>
          {person.id} · {person.name} · {money(person.rate)} {person.basis}
        </h3>
        <p>
          {person.basis === "Daily"
            ? "Present counts as one day and Half Day as 0.5. Leave and absences are excluded."
            : person.basis === "Hourly"
              ? "Base pay uses recorded regular hours."
              : "Enter the applicable monthly basic salary after any proration."}{" "}
          Overtime uses the rate entered below.
        </p>
        {saved && (
          <p>
            Last saved net {money(saved.net)} · Last saved pending{" "}
            {money(saved.pending)}
          </p>
        )}
        <div className="settings">
          {(Object.keys(fields) as (keyof typeof fields)[]).map((k) =>
            k === "basic" && person.basis !== "Monthly" ? null : (
              <label key={k}>
                {fields[k]}
                <input
                  required
                  disabled={locked || busy}
                  type="number"
                  min="0"
                  step="0.01"
                  value={values[k]}
                  onChange={(e) => change({ ...values, [k]: e.target.value })}
                />
              </label>
            ),
          )}
        </div>
        {result ? (
          <>
            <p>
              {result.days} days worked · {result.hours} regular hours ·{" "}
              {result.extra} overtime hours
            </p>
            <p>
              Basic {money(result.basic)} · Overtime {money(result.overtime)} ·
              Gross {money(result.gross)}
            </p>
            <h3>
              Net pay {money(result.net)} · Pending {money(result.pending)}
            </h3>
          </>
        ) : (
          <p role="alert">{problem}</p>
        )}
        <div className="actions bar">
          <button className="primary" disabled={busy || locked || !result}>
            Save payroll draft
          </button>
          <button type="button" onClick={close} disabled={busy}>
            Close worksheet
          </button>
        </div>
      </form>
      {saved &&
        !locked &&
        (result &&
        Object.entries(values).every(
          ([k, v]) => saved.values[k as keyof typeof values] === v,
        ) &&
        result.net === saved.net &&
        result.gross === saved.gross ? (
          <PayPosting saved={saved} />
        ) : (
          <p>Save your changes before approval.</p>
        ))}
    </>
  );
}
function PayPosting({ saved }: { saved: PayDraft }) {
  const { run, state } = useFarm();
  const [busy, wait] = useState(false);
  const { month, id } = saved.values;
  const approved = saved.approval;
  const last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
    .toISOString()
    .slice(0, 10);
  const max = approved || last > today() ? today() : last;
  const min = saved.payments?.at(-1)?.date || approved?.date || month + "-01";
  return (
    <section>
      <h3>
        {approved ? "Approved · " + approved.journal : "Post saved payroll"}
      </h3>
      {approved && (
        <>
          <p>
            {approved.author} · {fmt(approved.date)} · Gross{" "}
            {money(saved.gross)} · Net {money(saved.net)} · Paid{" "}
            {money(dec(saved.net).minus(saved.pending).toFixed(2))} · Pending{" "}
            {money(saved.pending)}
          </p>
          {saved.payments?.map((p) => (
            <p key={p.journal}>
              {p.journal} · {fmt(p.date)} · {money(p.amount)}
            </p>
          ))}
        </>
      )}
      {(!approved || +saved.pending > 0) && max > state.period.through && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const entry = {
              id,
              month,
              ...Object.fromEntries(new FormData(e.currentTarget)),
            };
            if (
              !confirm(
                approved
                  ? "Record this payment in the ledger? No transfer will be sent."
                  : "Approve this saved payroll and lock attendance for this employee and month? This posts a journal.",
              )
            )
              return;
            wait(true);
            try {
              await run({
                action: approved ? "payBalance" : "approvePay",
                entry,
              });
            } finally {
              wait(false);
            }
          }}
        >
          <div className="settings">
            <label>
              Posting date
              <input
                name="date"
                type="date"
                min={min}
                max={max}
                defaultValue={max}
                required
              />
            </label>
            <label>
              Payment account
              <select name="method" required>
                <option value="">Select account</option>
                <option value="1000">Cash</option>
                <option value="1010">Bank / UPI</option>
              </select>
            </label>
            {approved && (
              <label>
                Payment amount
                <input
                  name="amount"
                  type="number"
                  step=".01"
                  min=".01"
                  max={saved.pending}
                  required
                />
              </label>
            )}
          </div>
          <button className="primary" disabled={busy}>
            {approved ? "Record payroll payment" : "Approve payroll"}
          </button>
        </form>
      )}
    </section>
  );
}
function Profiles({ data, edit }: Props) {
  const { run } = useFarm();
  const [person, choose] = useState<Employee | null>();
  const [busy, wait] = useState(false);
  function close() {
    choose(undefined);
    edit(false);
  }
  return (
    <>
      <div className="heading">
        <h3>Employee register · {data.employees.length}</h3>
        {person === undefined && (
          <button
            className="primary"
            onClick={() => {
              choose(null);
              edit(true);
            }}
          >
            Add employee
          </button>
        )}
      </div>
      {person !== undefined && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const entry = Object.fromEntries(new FormData(e.currentTarget));
            wait(true);
            try {
              if (await run({ action: "employee", entry, editing: !!person }))
                close();
            } finally {
              wait(false);
            }
          }}
        >
          <div className="settings">
            <label>
              Employee ID
              <input
                required
                readOnly={!!person}
                name="id"
                maxLength={32}
                pattern="[A-Za-z0-9][A-Za-z0-9_\-]*"
                defaultValue={person?.id}
              />
            </label>
            <label>
              Employee name
              <input
                required
                name="name"
                maxLength={120}
                defaultValue={person?.name}
              />
            </label>
            <label>
              Contact details
              <input
                name="contact"
                maxLength={120}
                defaultValue={person?.contact}
              />
            </label>
            <label>
              Department
              <input
                required
                name="department"
                maxLength={120}
                defaultValue={person?.department}
              />
            </label>
            <label>
              Designation
              <input
                required
                name="designation"
                maxLength={120}
                defaultValue={person?.designation}
              />
            </label>
            <label>
              Joining date
              <input
                required
                type="date"
                min="1900-01-01"
                name="joined"
                defaultValue={person?.joined || today()}
              />
            </label>
            <label>
              Employment type
              <select name="type" defaultValue={person?.type}>
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Salary type
              <select name="basis" defaultValue={person?.basis}>
                {bases.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Salary or rate (INR)
              <input
                required
                type="number"
                step="0.01"
                min="0"
                name="rate"
                defaultValue={person?.rate}
              />
            </label>
            <label>
              Employment status
              <select name="status" defaultValue={person?.status}>
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </label>
          </div>
          <div className="actions bar">
            <button className="primary" disabled={busy}>
              Save employee
            </button>
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {data.employees.length === 0 ? (
        <p>No employees registered.</p>
      ) : (
        <div className="scroll">
          <table className="official">
            <thead>
              <tr>
                {[
                  "ID",
                  "Name",
                  "Contact",
                  "Department",
                  "Designation",
                  "Joined",
                  "Type",
                  "Salary / rate",
                  "Status",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.employees.map((e) => (
                <tr key={e.id}>
                  <td>{e.id}</td>
                  <td>{e.name}</td>
                  <td>{e.contact || "—"}</td>
                  <td>{e.department}</td>
                  <td>{e.designation}</td>
                  <td>{fmt(e.joined)}</td>
                  <td>{e.type}</td>
                  <td>
                    {money(e.rate)} · {e.basis}
                  </td>
                  <td>{e.status}</td>
                  <td>
                    <button
                      disabled={person !== undefined}
                      onClick={() => {
                        choose(e);
                        edit(true);
                      }}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
function Register({
  data,
  day,
  edit,
  drafts,
}: Props & { day: string; drafts: PayDraft[] }) {
  const approvedIds = new Set(
    drafts.filter((r) => r.approval).map((r) => r.values.id),
  );
  const { state, run, go } = useFarm();
  const [id, choose] = useState("");
  const [busy, wait] = useState(false);
  const daily = new Map(
    data.attendance.filter((r) => r.date === day).map((r) => [r.id, r]),
  );
  const people = data.employees.filter(
    (e) => daily.has(e.id) || (e.status === "Active" && e.joined <= day),
  );
  const previous = daily.get(id);
  const [status, setStatus] = useState("Present");
  const off = status === "Absent" || status === "Leave";
  function close() {
    choose("");
    edit(false);
  }
  return (
    <>
      <div className="heading">
        <h3>
          {daily.size} of {people.length} marked
        </h3>
        <button disabled={!!id} onClick={() => go("employees")}>
          Employee register
        </button>
      </div>
      {id && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const values = Object.fromEntries(new FormData(e.currentTarget));
            wait(true);
            try {
              if (
                await run({
                  action: "attendance",
                  entry: {
                    id,
                    date: day,
                    status,
                    hours: off ? "0" : values.hours,
                    overtime: off ? "0" : values.overtime,
                  },
                })
              )
                close();
            } finally {
              wait(false);
            }
          }}
        >
          <h3>
            {data.employees.find((e) => e.id === id)?.name} · {id}
          </h3>
          <div className="settings">
            <label>
              Attendance status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {statuses.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            {!off && (
              <>
                <label>
                  Working hours
                  <input
                    required
                    type="number"
                    min="0.01"
                    max="24"
                    step="0.01"
                    name="hours"
                    defaultValue={previous?.hours}
                  />
                </label>
                <label>
                  Overtime hours
                  <input
                    required
                    type="number"
                    min="0"
                    max="24"
                    step="0.01"
                    name="overtime"
                    defaultValue={previous?.overtime || "0"}
                  />
                </label>
              </>
            )}
          </div>
          <div className="actions bar">
            <button disabled={busy} className="primary">
              Save attendance
            </button>
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {!people.length ? (
        <p>No eligible employees on this date.</p>
      ) : (
        <div className="scroll">
          <table className="official">
            <thead>
              <tr>
                {[
                  "ID",
                  "Employee",
                  "Department",
                  "Attendance",
                  "Hours",
                  "Overtime",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((e) => {
                const r = daily.get(e.id);
                return (
                  <tr key={e.id}>
                    <td>{e.id}</td>
                    <td>{e.name}</td>
                    <td>{e.department}</td>
                    <td>{r?.status || "Unmarked"}</td>
                    <td>{r?.hours || "—"}</td>
                    <td>{r?.overtime || "—"}</td>
                    <td>
                      {approvedIds.has(e.id) ? (
                        "Payroll approved"
                      ) : day <= state.period.through ||
                        e.status !== "Active" ? (
                        "Read only"
                      ) : (
                        <button
                          disabled={!!id}
                          onClick={() => {
                            choose(e.id);
                            edit(true);
                            setStatus(r?.status || "Present");
                          }}
                        >
                          {r ? "Edit" : "Mark attendance"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <h3>Monthly attendance · {day.slice(0, 7)}</h3>
      <p>Only marked days count. Unmarked days are excluded.</p>
      {!data.attendance.length ? (
        <p>No attendance recorded this month.</p>
      ) : (
        <div className="scroll">
          <table className="official" aria-label="Monthly attendance">
            <thead>
              <tr>
                {[
                  "ID",
                  "Employee",
                  ...statuses,
                  "Working hours",
                  "Overtime",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthlyAttendance(data).map(
                ({ employee: e, summary: s }) =>
                  s && (
                    <tr key={e.id}>
                      <td>{e.id}</td>
                      <td>{e.name}</td>
                      {statuses.map((k) => (
                        <td key={k}>{s[k]}</td>
                      ))}
                      <td>{s.hours.toFixed(2)}</td>
                      <td>{s.overtime.toFixed(2)}</td>
                    </tr>
                  ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
