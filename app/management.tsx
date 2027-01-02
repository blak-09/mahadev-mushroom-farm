import { useEffect, useState, ReactNode } from "react";
import { useFarm } from "./context";
import { Row, today, fmt, money } from "../lib/farm";
import {
  categories,
  methods,
  bookValue,
  Management,
  Asset,
  budgetResult,
  taxSummary,
  TaxRecord,
} from "../lib/management";

function Field({
  label,
  name,
  type = "text",
  value,
  optional = false,
  options,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string;
  optional?: boolean;
  options?: readonly string[];
}) {
  return (
    <label>
      {label}
      {options ? (
        <select name={name} defaultValue={value} required={!optional}>
          {options.map((v) => (
            <option key={v} value={v}>
              {v || "Select"}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          name={name}
          required={!optional}
          min={type === "number" ? 0 : undefined}
          step={type === "number" ? "0.01" : undefined}
          defaultValue={value}
        />
      )}
    </label>
  );
}
function Form({
  kind,
  title,
  children,
  extra = {},
  done,
}: {
  kind: string;
  title: string;
  children: ReactNode;
  extra?: Row;
  done?: () => void;
}) {
  const { run, sheetDirty } = useFarm();
  const [busy, wait] = useState(false);
  useEffect(
    () => () => {
      sheetDirty.current = false;
    },
    [sheetDirty],
  );
  return (
    <form
      onChange={() => {
        sheetDirty.current = true;
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget,
          entry = { ...Object.fromEntries(new FormData(form)), ...extra };
        if (
          ["event", "budget", "tax", "profile"].includes(kind) &&
          !confirm(title + "? This change will be recorded in the audit log.")
        )
          return;
        wait(true);
        try {
          if (await run({ action: "manage", kind, entry })) {
            form.reset();
            sheetDirty.current = false;
            done?.();
          }
        } finally {
          wait(false);
        }
      }}
    >
      <div className="settings">{children}</div>
      <div className="actions bar">
        <button className="primary" disabled={busy}>
          {title}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.currentTarget.form?.reset();
            sheetDirty.current = false;
            done?.();
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="scroll">
      <table className="official">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function ManagementPanel() {
  const { state, page } = useFarm();
  const m: Management = state.management;
  return (
    <section className="panel">
      {page === "assets" ? (
        <Assets m={m} />
      ) : page === "budgets" ? (
        <Budgets m={m} />
      ) : (
        <Taxes m={m} />
      )}
    </section>
  );
}
function Assets({ m }: { m: Management }) {
  const { raw } = useFarm();
  const [id, select] = useState("");
  const [source, setSource] = useState("");
  const invoice = raw.expenses.find((r) => r.id === source);
  const active = m.assets.find((a) => a.id === id);
  const close = () => {
    select("");
    setSource("");
  };
  return (
    <>
      <div className="heading">
        <h3>Asset register · {m.assets.length}</h3>
        <button className="primary" disabled={!!id} onClick={() => select("+")}>
          Register asset
        </button>
      </div>
      <p>
        This register tracks book values. Record purchases, depreciation,
        maintenance costs and disposals in the accounts separately. Linking a
        capital expense protects it from changes.
      </p>
      {id === "+" && (
        <Form kind="asset" title="Save asset" done={close} extra={{ source }}>
          <label>
            Capital expense
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Existing asset without link</option>
              {raw.expenses
                .filter(
                  (r) =>
                    r.treatment === "Capital" &&
                    !["Pending", "Rejected"].includes(r.approval) &&
                    !m.assets.some((a) => a.source === r.id),
                )
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {fmt(r.date)} · {r.vendor} · {r.description} ·{" "}
                    {money(r.amount)}
                  </option>
                ))}
            </select>
          </label>
          <Field label="Asset ID" name="id" />
          <Field label="Asset name" name="name" />
          <Field label="Asset category" name="category" options={categories} />
          <Field
            key={"vendor" + source}
            label="Supplier"
            name="supplier"
            value={invoice?.vendor}
          />
          <Field
            key={"date" + source}
            label="Purchase date"
            name="date"
            value={invoice?.date}
            type="date"
          />
          <Field
            key={"cost" + source}
            label="Purchase cost"
            name="cost"
            value={invoice?.amount}
            type="number"
          />
          <Field label="Useful life in years" name="life" type="number" />
          <Field label="Depreciation method" name="method" options={methods} />
          <Field
            label="Annual reducing rate (%)"
            name="annual"
            type="number"
            value="0"
          />
          <Field
            label="Residual value"
            name="residual"
            type="number"
            value="0"
          />
          <Field
            label="Prior depreciation"
            name="accumulated"
            type="number"
            value="0"
          />
          <Field label="Next maintenance" name="next" type="date" optional />
        </Form>
      )}
      {active && <AssetHistory a={active} close={close} />}
      {!m.assets.length ? (
        <p>No assets registered.</p>
      ) : (
        <Table
          headers={[
            "ID",
            "Asset",
            "Category",
            "Purchased",
            "Supplier",
            "Cost",
            "Accumulated depreciation",
            "Book value",
            "Next service",
            "Status",
            "History",
          ]}
        >
          {m.assets.map((a) => {
            const v = bookValue(a);
            return (
              <tr key={a.id}>
                <td>{a.id}</td>
                <td>{a.name}</td>
                <td>{a.category}</td>
                <td>{fmt(a.date)}</td>
                <td>{a.supplier}</td>
                <td>{money(a.cost)}</td>
                <td>{money(v.accumulated)}</td>
                <td>{money(v.value)}</td>
                <td>{v.disposed ? "—" : fmt(a.next) || "—"}</td>
                <td>
                  {v.disposed
                    ? "Disposed"
                    : a.next && a.next <= today()
                      ? "Service due"
                      : "Active"}
                </td>
                <td>
                  <button disabled={!!id} onClick={() => select(a.id)}>
                    View asset
                  </button>
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
function AssetHistory({ a, close }: { a: Asset; close: () => void }) {
  const [kind, set] = useState("Maintenance");
  const value = bookValue(a);
  return (
    <>
      <h3>
        {a.name} · {a.id}
      </h3>
      <p>
        {a.method} · {a.life} years · Residual {money(a.residual)} · Next
        monthly depreciation {money(value.next)}
      </p>
      {a.events.map((e, i) => (
        <p key={i}>
          {fmt(e.date)} · {e.kind} · {money(e.amount)} · {e.note}
        </p>
      ))}
      {value.disposed ? (
        <button onClick={close}>Close history</button>
      ) : (
        <Form
          kind="event"
          title={"Record " + kind.toLowerCase()}
          extra={{ id: a.id, kind }}
          done={close}
        >
          <label>
            Event type
            <select value={kind} onChange={(e) => set(e.target.value)}>
              {["Maintenance", "Depreciation", "Disposal"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <Field label="Event date" name="date" value={today()} type="date" />
          <Field label="Reason or reference" name="note" />
          {kind === "Depreciation" ? (
            <input type="hidden" name="amount" value={value.next} />
          ) : (
            <Field
              key={kind}
              label={
                kind === "Maintenance" ? "Service cost" : "Disposal proceeds"
              }
              name="amount"
              type="number"
            />
          )}
          {kind === "Maintenance" ? (
            <Field label="Next maintenance" name="next" type="date" optional />
          ) : (
            <input type="hidden" name="next" value="" />
          )}
        </Form>
      )}
    </>
  );
}
function Budgets({ m }: { m: Management }) {
  const { raw, state, c } = useFarm();
  const [span, set] = useState("Monthly");
  const month = String(state.period.month).padStart(2, "0");
  const start =
    String(+today().slice(0, 4) - (today().slice(5, 7) < month ? 1 : 0)) +
    "-" +
    month;
  return (
    <>
      <h3>Spending plan</h3>
      <p>
        Choose a category, department or both. Matching periods and filters
        replace the previous plan. Annual plans start in month {month}.
      </p>
      <Form
        kind="budget"
        title="Approve budget"
        extra={{ span }}
        done={() => set("Monthly")}
      >
        <label>
          Budget period
          <select value={span} onChange={(e) => set(e.target.value)}>
            <option>Monthly</option>
            <option>Annual</option>
          </select>
        </label>
        <Field
          key={span}
          label="Starting month"
          name="month"
          type="month"
          value={span === "Monthly" ? today().slice(0, 7) : start}
        />
        <label>
          Category
          <input name="category" list="budgetCategories" />
          <datalist id="budgetCategories">
            {[
              ...new Set([
                ...c.category.split(","),
                ...raw.expenses.map((r) => r.category),
                "Salary",
              ]),
            ].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <label>
          Department
          <input name="department" list="budgetDepartments" />
          <datalist id="budgetDepartments">
            {[
              ...new Set(
                [...raw.expenses, ...m.pay]
                  .map((r) => r.department)
                  .filter(Boolean),
              ),
            ].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <Field label="Planned amount" name="planned" type="number" />
      </Form>
      <p>
        Actual spending includes posted expenses, purchases, returns and
        approved gross payroll. Variance is actual minus planned. Overlapping
        plans are evaluated independently.
      </p>
      {!m.budgets.length ? (
        <p>No approved budgets.</p>
      ) : (
        <Table
          headers={[
            "Period",
            "Category",
            "Department",
            "Planned",
            "Actual",
            "Remaining",
            "Used",
            "Variance",
            "Status",
            "Approved by",
          ]}
        >
          {m.budgets.map((b, i) => {
            const r = budgetResult(b, raw.expenses, m.pay);
            return (
              <tr key={i}>
                <td>
                  {b.span} · {fmt(b.from)} – {fmt(b.to)}
                </td>
                <td>{b.category || "All"}</td>
                <td>{b.department || "All"}</td>
                <td>{money(b.planned)}</td>
                <td>{money(r.actual)}</td>
                <td>{money(r.remaining)}</td>
                <td>{r.percent}</td>
                <td>{money(r.variance)}</td>
                <td>
                  {r.over ? (
                    <strong role="alert">Over budget</strong>
                  ) : (
                    "Within budget"
                  )}
                </td>
                <td>{b.author}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
function Taxes({ m }: { m: Management }) {
  const { state, raw, run, sheetDirty, refresh } = useFarm();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [side, setSide] = useState<TaxRecord["side"]>("Sales");
  const [source, choose] = useState("");
  const [treatment, change] = useState("Taxable");
  const [result, load] = useState<{ key: string; rows?: TaxRecord[] }>();
  const key = state.revision + ":" + month + ":" + state.user.id;
  useEffect(() => {
    let active = true;
    fetch("/api/farm?taxMonth=" + month + "&revision=" + state.revision, {
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const reply = await r.json();
        if (reply.actor !== state.user.id) throw Error();
        if (active) load({ key, rows: reply.rows });
      })
      .catch(() => {
        if (active) load({ key });
      });
    return () => {
      active = false;
    };
  }, [month, key, state.revision, state.user.id]);
  const rows = result?.key === key ? result.rows : undefined;
  const invoices = (side === "Sales" ? raw.sales : raw.expenses).filter(
    (r) =>
      r.date.startsWith(month) && !["Pending", "Rejected"].includes(r.approval),
  );
  const row = invoices.find((r) => r.id === source);
  const saved = rows?.find((r) => r.source === source && r.side === side);
  const close = () => {
    choose("");
    change("Taxable");
    sheetDirty.current = false;
  };
  return (
    <>
      <p>
        Verify GSTIN, applicable rates and TDS with your accountant before use.
        This register splits tax-inclusive amounts for review. It does not
        change invoices, post journals or file returns.
      </p>
      {!source && (
        <details open={!m.profile}>
          <summary>
            Tax configuration · {m.profile?.gstin || "GSTIN not supplied"}
          </summary>
          <Form kind="profile" title="Save reviewed tax settings">
            <Field
              label="Farm GSTIN"
              name="gstin"
              value={m.profile?.gstin}
              optional
            />
            <Field
              label="Reviewed GST rates (%) separated by commas"
              name="rates"
              value={m.profile?.rates}
              optional
            />
            <Field
              label="Reviewed by"
              name="reviewer"
              value={m.profile?.reviewer}
            />
          </Form>
        </details>
      )}
      <div className="actions bar">
        <label>
          Tax month
          <input
            type="month"
            value={month}
            disabled={!!source}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        <label>
          Register
          <select
            value={side}
            disabled={!!source}
            onChange={(e) => setSide(e.target.value as TaxRecord["side"])}
          >
            <option>Sales</option>
            <option>Purchases</option>
          </select>
        </label>
      </div>
      {!rows ? (
        result?.key === key ? (
          <button onClick={() => refresh()}>Retry tax register</button>
        ) : (
          <p>Loading tax register…</p>
        )
      ) : (
        <>
          <Table
            headers={[
              "Register",
              "Tracked lines",
              "Base",
              "GST",
              "TDS",
              "Total",
            ]}
          >
            {(["Sales", "Purchases"] as const).map((s) => {
              const t = taxSummary(rows, s);
              return (
                <tr key={s}>
                  <td>{s}</td>
                  <td>{rows.filter((x) => x.side === s).length}</td>
                  <td>{money(t.base)}</td>
                  <td>{money(t.tax)}</td>
                  <td>{money(t.tds)}</td>
                  <td>{money(t.total)}</td>
                </tr>
              );
            })}
          </Table>
          <p>
            {invoices.length} posted lines ·{" "}
            {invoices.length - rows.filter((r) => r.side === side).length}{" "}
            unclassified. Totals include classified lines only.
          </p>
          {m.profile && !!invoices.length && (
            <div className="actions">
              <label>
                Invoice line
                <select
                  value={source}
                  disabled={!!source}
                  onChange={(e) => {
                    choose(e.target.value);
                    change(
                      rows.find(
                        (r) => r.source === e.target.value && r.side === side,
                      )?.treatment || "Taxable",
                    );
                  }}
                >
                  <option value="">Select invoice</option>
                  {invoices.map((r) => (
                    <option key={r.id} value={r.id}>
                      {fmt(r.date)} ·{" "}
                      {r.bill || r.reference || r.id.slice(0, 8)} ·{" "}
                      {r.party || r.vendor} · {r.item || r.description} ·{" "}
                      {money(r.amount)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {row && m.profile && (
            <Form
              kind="tax"
              title="Save tax record"
              done={close}
              extra={{ side, source, treatment }}
            >
              <Field
                label="Invoice or credit note number"
                name="number"
                value={saved?.number || row.bill || row.reference}
              />
              <Field
                label="Counterparty GSTIN"
                name="gstin"
                value={saved?.gstin}
                optional
              />
              <label>
                Tax treatment
                <select
                  value={treatment}
                  onChange={(e) => change(e.target.value)}
                >
                  <option>Taxable</option>
                  <option>Exempt</option>
                  <option>Non-taxable</option>
                </select>
              </label>
              {treatment === "Taxable" ? (
                <Field
                  label="GST rate (%)"
                  name="rate"
                  options={["", ...m.profile.rates.split(",").filter(Boolean)]}
                  value={saved?.rate}
                />
              ) : (
                <input type="hidden" name="rate" value="0" />
              )}
              <Field
                label="TDS amount"
                name="tds"
                type="number"
                value={saved ? String(Math.abs(+saved.tds)) : "0"}
              />
              <Field
                label="TDS reference"
                name="reference"
                optional
                value={saved?.reference}
              />
            </Form>
          )}
          <Table
            headers={[
              "Date",
              "Invoice",
              "Party",
              "GSTIN",
              "Treatment",
              "Rate",
              "Base",
              "GST",
              "TDS",
              "TDS reference",
              "Action",
            ]}
          >
            {rows
              .filter((r) => r.side === side)
              .map((r) => (
                <tr key={r.source}>
                  <td>{fmt(r.date)}</td>
                  <td>{r.number}</td>
                  <td>{r.party}</td>
                  <td>{r.gstin || "—"}</td>
                  <td>{r.treatment}</td>
                  <td>{r.rate}%</td>
                  <td>{money(r.base)}</td>
                  <td>{money(r.tax)}</td>
                  <td>{money(r.tds)}</td>
                  <td>{r.reference || "—"}</td>
                  <td>
                    <button
                      disabled={!!source || r.date <= state.period.through}
                      onClick={() => {
                        const reason = prompt(
                          "Remove this tax classification only? Enter the reason. The invoice will remain.",
                        );
                        if (reason)
                          void run({
                            action: "manage",
                            kind: "unlink",
                            entry: { source: r.source, side, reason },
                          });
                      }}
                    >
                      Unlink
                    </button>
                  </td>
                </tr>
              ))}
          </Table>
        </>
      )}
    </>
  );
}
