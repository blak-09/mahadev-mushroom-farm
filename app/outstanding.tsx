import { useState } from "react";
import { useFarm } from "./context";
import { DataTable } from "./grid";
import { enrich, fmt, known, money, Row, sum, today } from "../lib/farm";
import { agingReport, buckets, outstanding } from "../lib/outstanding";
import { available } from "../lib/masters";
export default function Outstanding() {
  const { raw, download, preview, run, c, edit } = useFarm();
  const [k, select] = useState("receivables"),
    [date, setDate] = useState(today),
    [name, party] = useState(""),
    [bucket, group] = useState(""),
    [input, update] = useState<Row>({}),
    [busy, wait] = useState(false);
  const sales = k === "receivables",
    key = sales ? "party" : "vendor",
    d = enrich(raw, date),
    filter = { from: date, to: date, [key]: name, bucket };
  const all = outstanding(d, k, { ...filter, bucket: "" }),
    rows = outstanding(d, k, filter);
  const open = rows.filter((r) => r.id && known(r.pending) && +r.pending > 0);
  const current = open.find((r) => r.id === input.invoice);
  const overdue = all.filter((r) => r.due && r.due < date && known(r.pending));
  const unknown = all.filter((r) => !known(r.pending)).length;
  async function post() {
    if (!current || busy) return;
    wait(true);
    try {
      const saved = await run({
        action: "save",
        k: "payments",
        rows: [{ ...input, date, id: crypto.randomUUID() }],
      });
      if (saved) update({});
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel">
      <div className="actions bar">
        {["receivables", "payables"].map((x) => (
          <button
            key={x}
            className={x === k ? "primary" : ""}
            onClick={() => {
              select(x);
              party("");
              group("");
              update({});
            }}
          >
            {x === "receivables" ? "Customer receivables" : "Supplier payables"}
          </button>
        ))}
        <label>
          As of{" "}
          <input
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                update({});
              }
            }}
          />
        </label>
        <select
          aria-label="Party"
          value={name}
          onChange={(e) => {
            party(e.target.value);
            update({});
          }}
        >
          <option value="">All {sales ? "customers" : "suppliers"}</option>
          {raw[sales ? "customers" : "suppliers"].map((p) => (
            <option key={p.id}>{p.name}</option>
          ))}
        </select>
        <button onClick={() => download(k, { filter })}>Excel</button>
        <button onClick={() => preview(k, { filter })}>Preview PDF</button>
      </div>
      <div className="actions bar">
        <b>Known balance {money(sum(all, "pending"))}</b>
        <b>Overdue {money(sum(overdue, "pending"))}</b>
        <span>{unknown} unconfirmed</span>
      </div>
      <p>
        Includes opening balances and all earlier open invoices. Missing payment
        information is excluded from totals.
      </p>
      <div className="actions bar">
        <button
          className={!bucket ? "primary" : ""}
          onClick={() => {
            group("");
            update({});
          }}
        >
          All ages
        </button>
        {buckets.map((x) => {
          const a = all.filter((r) => r.bucket === x);
          return (
            <button
              key={x}
              className={bucket === x ? "primary" : ""}
              onClick={() => {
                group(x);
                update({});
              }}
            >
              {x} · {x === "Unconfirmed" ? a.length : money(sum(a, "pending"))}
            </button>
          );
        })}
      </div>
      <DataTable key={k + date + name + bucket} t={agingReport(d, k, filter)} />
      {open.length > 0 && (
        <div className="actions bar">
          <select
            aria-label="Open invoice"
            value={input.invoice || ""}
            onChange={(e) => update({ invoice: e.target.value })}
          >
            <option value="">Choose open invoice</option>
            {open.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name || "Unassigned"} · {r.ref} · {fmt(r.date)} ·{" "}
                {money(r.pending)}
              </option>
            ))}
          </select>
          {current && sales && (
            <button onClick={() => preview("sales", { invoice: current.id })}>
              Current invoice PDF
            </button>
          )}
        </div>
      )}
      {current && (
        <>
          <p>
            {sales ? "Collection reminder" : "Payment reminder"} ·{" "}
            {current.name || "Unassigned"} · {current.ref} ·{" "}
            {money(current.pending)} ·{" "}
            {current.due ? "Due " + fmt(current.due) : "Due date missing"}
          </p>
          {edit && date === today() ? (
            <form
              className="actions"
              onSubmit={(e) => {
                e.preventDefault();
                post();
              }}
            >
              {["amount", "method", "reference", "notes"].map((x) => (
                <label key={x}>
                  {x === "amount"
                    ? "Amount (INR)"
                    : x === "method"
                      ? "Payment mode"
                      : x === "reference"
                        ? "Reference"
                        : "Notes"}
                  <input
                    required={x !== "notes"}
                    list={x === "method" ? "settlement-methods" : undefined}
                    value={input[x] || ""}
                    onChange={(e) => update({ ...input, [x]: e.target.value })}
                  />
                </label>
              ))}
              <datalist id="settlement-methods">
                {available(c, "method").map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <button className="primary" disabled={busy}>
                {sales ? "Record receipt" : "Record payment"}
              </button>
            </form>
          ) : (
            <small>Use today’s date to record a settlement.</small>
          )}
        </>
      )}
    </section>
  );
}
