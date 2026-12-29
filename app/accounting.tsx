import { valuation } from "../lib/stock-cost";
import { useState, useEffect } from "react";
import {
  Books,
  groups,
  balances,
  differences,
  ledger,
  isControl,
  Account,
  Line,
} from "../lib/accounting";
import { known, dec, today, fmt, money } from "../lib/farm";
import { useFarm } from "./context";
import { Filters } from "./workspace";

const blank = (): Line => ({ code: "", debit: "", credit: "" });
const currency = (n: ReturnType<typeof dec>) => money(n.toFixed(2));
function Table({
  head,
  children,
}: {
  head: string[];
  children: React.ReactNode;
}) {
  return (
    <div className="scroll">
      <table className="official">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Accounting() {
  const { state } = useFarm();
  const [loaded, set] = useState<{ revision: number; books?: Books }>();
  const revision = state.revision;
  useEffect(() => {
    let stale = false;
    async function load() {
      let after = "";
      const books: Books = { chart: [], journals: [] };
      do {
        const r = await fetch(
          "/api/farm?ledger&revision=" +
            revision +
            "&after=" +
            encodeURIComponent(after),
          { cache: "no-store" },
        );
        if (!r.ok) throw Error();
        const part = await r.json();
        if (
          part.actor !== state.user.id ||
          part.role !== state.user.role ||
          (part.next && part.next <= after)
        )
          throw Error();
        if (!after) books.chart = part.chart;
        books.journals.push(...part.journals);
        after = part.next;
      } while (after && !stale);
      return books;
    }
    load()
      .then((books) => {
        if (!stale) set({ revision, books });
      })
      .catch(() => {
        if (!stale) set({ revision });
      });
    return () => {
      stale = true;
    };
  }, [revision, state.user.id, state.user.role]);
  if (!loaded || loaded.revision !== revision)
    return <p>Loading posted journals…</p>;
  if (!loaded.books)
    return (
      <button onClick={() => location.reload()}>
        Accounts unavailable · Reload
      </button>
    );
  return <BooksPanel b={loaded.books} />;
}
function BooksPanel({ b }: { b: Books }) {
  const { raw, page, f, admin, run } = useFarm();
  const [busy, wait] = useState(false),
    [selected, choose] = useState("1000"),
    [lines, setLines] = useState([blank(), blank()]),
    [group, setGroup] = useState<Account["group"]>("Assets"),
    [opening, setOpening] = useState(today());
  let pending: ReturnType<typeof differences>;
  try {
    pending = differences(b, raw, opening);
  } catch {
    return (
      <p role="alert">
        Source review failed. Check for payments against depreciation or missing
        invoices before posting. No balances are shown.
      </p>
    );
  }
  const incomplete = valuation(raw).rows.filter((r) => !known(r.cost)).length;
  const names = new Map(b.chart.map((a) => [a.code, a.code + " · " + a.name]));
  const reversed = new Set(b.journals.map((j) => j.reverses));
  const sums = balances(b, f.from, f.to);
  const total = (k: "debit" | "credit" | "dr" | "cr") =>
    currency(sums.reduce((a, v) => a.plus(v[k]), dec(0)));
  const code =
    page === "cashLedger" ? "1000" : page === "bankLedger" ? "1010" : selected;
  const { summary, rows } = ledger(b, code, f.from, f.to);
  async function submit(action: string, entry: unknown) {
    if (busy) return;
    wait(true);
    try {
      await run({
        action,
        entry,
        ...(action === "reconcile" ? { confirm: true, date: opening } : {}),
      });
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel">
      {!!incomplete && (
        <p role="alert">
          {incomplete} stock movements have unknown costs. Check Stock Ledger
          before using inventory or cost of sales totals.
        </p>
      )}
      {pending.length > 0 && (
        <details>
          <summary role="alert">
            {pending.length} source changes awaiting review · Posted totals are
            incomplete
          </summary>
          <p>
            Includes all dates. Check against existing journals before posting.
            Unknown balances go to separate review accounts.
          </p>
          {admin && (
            <label>
              Opening date for existing party balances
              <input
                type="date"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
              />
            </label>
          )}
          {pending.map(({ source, prior, next }) => (
            <p key={source}>
              {prior && "Reverse " + prior.number + " "}
              {next && (
                <>
                  {fmt(next.date)} · {next.reference} · {next.narration}{" "}
                  {next.lines.map((l, i) => (
                    <span key={i}>
                      {" "}
                      · {names.get(l.code)}{" "}
                      {+l.debit
                        ? "Dr " + money(l.debit)
                        : "Cr " + money(l.credit)}
                    </span>
                  ))}
                </>
              )}
            </p>
          ))}
          {admin && (
            <button
              disabled={busy || !opening}
              onClick={() =>
                confirm("Post all reviewed changes across all dates?") &&
                submit("reconcile", {})
              }
            >
              Post reviewed sources
            </button>
          )}
        </details>
      )}
      {page !== "chart" && <Filters />}
      {page === "chart" ? (
        <>
          {admin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit("chart", {
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                  active: true,
                });
              }}
            >
              <div className="settings">
                <label>
                  Account code
                  <input required name="code" pattern="[1-9][0-9]{3,7}" />
                </label>
                <label>
                  Account name
                  <input required name="name" maxLength={160} />
                </label>
                <label>
                  Group
                  <select
                    name="group"
                    value={group}
                    onChange={(e) =>
                      setGroup(e.target.value as Account["group"])
                    }
                  >
                    {groups.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Parent
                  <select name="parent" key={group}>
                    <option value="">None</option>
                    {b.chart
                      .filter((a) => a.active && a.group === group)
                      .map((a) => (
                        <option key={a.code} value={a.code}>
                          {names.get(a.code)}
                        </option>
                      ))}
                  </select>
                </label>
                <button className="primary" disabled={busy}>
                  Create account
                </button>
              </div>
            </form>
          )}
          <p>
            Enter opening balances through a balanced journal dated before the
            reporting period. Use 3000 for opening equity.
          </p>
          <Table head={["Account", "Group", "Parent", "Status"]}>
            {b.chart.map((a) => (
              <tr key={a.code}>
                <td>{names.get(a.code)}</td>
                <td>{a.group}</td>
                <td>{names.get(a.parent) || "—"}</td>
                <td>
                  {isControl(a.code) ? (
                    "System"
                  ) : admin ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        submit("chart", { ...a, active: !a.active })
                      }
                    >
                      {a.active ? "Deactivate" : "Activate"}
                    </button>
                  ) : a.active ? (
                    "Active"
                  ) : (
                    "Inactive"
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </>
      ) : page === "journals" ? (
        <>
          <details>
            <summary>New journal</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit("journal", {
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                  lines: lines.map((l) => ({
                    ...l,
                    debit: l.debit || "0",
                    credit: l.credit || "0",
                  })),
                });
              }}
            >
              <div className="settings">
                <label>
                  Posting date
                  <input
                    type="date"
                    name="date"
                    defaultValue={today()}
                    required
                  />
                </label>
                <label>
                  Reference
                  <input name="reference" required />
                </label>
                <label>
                  Narration
                  <input name="narration" required />
                </label>
              </div>
              {lines.map((l, i) => {
                const update = (key: string, value: string) =>
                  setLines(
                    lines.map((v, j) => (i === j ? { ...v, [key]: value } : v)),
                  );
                return (
                  <div className="settings" key={i}>
                    <label>
                      Account
                      <select
                        value={l.code}
                        required
                        onChange={(e) => update("code", e.target.value)}
                      >
                        <option value="">Choose account</option>
                        {b.chart
                          .filter((a) => a.active)
                          .map((a) => (
                            <option key={a.code} value={a.code}>
                              {names.get(a.code)}
                            </option>
                          ))}
                      </select>
                    </label>
                    {(["debit", "credit"] as const).map((k) => (
                      <label key={k}>
                        {k === "debit" ? "Debit" : "Credit"}
                        <input
                          inputMode="decimal"
                          pattern="[0-9]+([.][0-9]{1,2})?"
                          value={l[k]}
                          onChange={(e) => update(k, e.target.value)}
                        />
                      </label>
                    ))}
                    <button
                      type="button"
                      disabled={lines.length <= 2}
                      onClick={() => setLines(lines.filter((_, j) => i !== j))}
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
              <div className="actions bar">
                <button
                  type="button"
                  disabled={lines.length >= 100}
                  onClick={() => setLines([...lines, blank()])}
                >
                  Add line
                </button>
                <button disabled={busy} className="primary">
                  Post journal
                </button>
              </div>
            </form>
          </details>
          <Table
            head={[
              "Journal",
              "Date",
              "Reference",
              "Narration / source",
              "Account",
              "Debit",
              "Credit",
              "Created by",
              "Status",
            ]}
          >
            {b.journals
              .filter((j) => j.date >= f.from && j.date <= f.to)
              .reverse()
              .flatMap((j) =>
                j.lines.map((l, i) => (
                  <tr key={j.number + i}>
                    <td>{j.number}</td>
                    <td>{fmt(j.date)}</td>
                    <td>{j.reference}</td>
                    <td>
                      {j.narration}
                      <br />
                      <small>{j.source}</small>
                    </td>
                    <td>{names.get(l.code)}</td>
                    <td>{money(l.debit)}</td>
                    <td>{money(l.credit)}</td>
                    <td>{j.author}</td>
                    <td>
                      {j.reverses
                        ? "Reverses " + j.reverses
                        : reversed.has(j.number)
                          ? "Reversed"
                          : j.status}
                      {admin &&
                        !i &&
                        !j.reverses &&
                        !reversed.has(j.number) &&
                        j.source.startsWith("manual:") && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              const reason = prompt(
                                "Reason for reversing " + j.number,
                              );
                              if (reason) {
                                const date = prompt(
                                  "Reversal date (YYYY-MM-DD)",
                                  today(),
                                );
                                if (date)
                                  submit("reverse", {
                                    number: j.number,
                                    date,
                                    reason,
                                  });
                              }
                            }}
                          >
                            Reverse
                          </button>
                        )}
                    </td>
                  </tr>
                )),
              )}
          </Table>
        </>
      ) : page === "trial" ? (
        <>
          <h3>
            Closing debits {total("dr")} · Closing credits {total("cr")}
          </h3>
          <Table
            head={[
              "Account",
              "Opening (Dr − Cr)",
              "Period debit",
              "Period credit",
              "Closing debit",
              "Closing credit",
            ]}
          >
            {sums.map((a) => (
              <tr key={a.code}>
                <td>{names.get(a.code)}</td>
                <td>{currency(a.opening)}</td>
                <td>{currency(a.debit)}</td>
                <td>{currency(a.credit)}</td>
                <td>{currency(a.dr)}</td>
                <td>{currency(a.cr)}</td>
              </tr>
            ))}
            <tr>
              <th>Total</th>
              <td />
              <td>{total("debit")}</td>
              <td>{total("credit")}</td>
              <td>{total("dr")}</td>
              <td>{total("cr")}</td>
            </tr>
          </Table>
        </>
      ) : (
        <>
          {page === "ledger" && (
            <label>
              Ledger account
              <select value={selected} onChange={(e) => choose(e.target.value)}>
                {b.chart.map((a) => (
                  <option key={a.code} value={a.code}>
                    {names.get(a.code)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <h3>{names.get(code)}</h3>
          <p>
            Opening {currency(summary.opening)} · Debit{" "}
            {currency(summary.debit)} · Credit {currency(summary.credit)} ·
            Closing {currency(summary.closing)}
          </p>
          <Table
            head={[
              "Date",
              "Journal",
              "Reference",
              "Narration",
              "Debit",
              "Credit",
              "Running (Dr − Cr)",
            ]}
          >
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{fmt(r.date)}</td>
                <td>{r.number}</td>
                <td>{r.reference}</td>
                <td>{r.narration}</td>
                <td>{money(r.debit)}</td>
                <td>{money(r.credit)}</td>
                <td>{currency(r.running)}</td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </section>
  );
}
