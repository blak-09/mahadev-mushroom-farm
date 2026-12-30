import { useState, useEffect, useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight, RefreshCw, Activity } from "lucide-react";
import {
  fmt,
  sum,
  money,
  num,
  known,
  net,
  shift,
  today,
  enrich,
  NA,
} from "../lib/farm";
import { insights } from "../lib/insights";
import { valuation } from "../lib/stock-cost";
import { outstanding } from "../lib/outstanding";
import type { snapshot } from "../lib/monitor";
import { Filters } from "./workspace";
import { useFarm } from "./context";

const percent = (x: string) => (known(x) ? num(x) + "%" : NA);
const time = (at: number) =>
  new Date(at).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
function Cards({ items }: { items: string[][] }) {
  const { go } = useFarm();
  return (
    <div className="cards insight-cards">
      {items.map(([title, value, note, target]) => (
        <button
          key={title}
          className="panel kpi"
          disabled={!target}
          onClick={() => target && go(target)}
        >
          <span>
            {title}
            {target && <ArrowUpRight />}
          </span>
          <strong className={value === NA ? "muted" : ""}>{value}</strong>
          <small>{note}</small>
        </button>
      ))}
    </div>
  );
}
function Plot({
  data,
  series,
}: {
  data: Record<string, string | number | null>[];
  series: string[];
}) {
  return data.length ? (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data}>
        <CartesianGrid
          vertical={false}
          stroke="var(--line)"
          strokeDasharray="3 4"
        />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          minTickGap={24}
          tick={{ fill: "var(--muted)", fontSize: 11 }}
        />
        <YAxis
          width={65}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) =>
            Intl.NumberFormat("en-IN", { notation: "compact" }).format(v)
          }
          tick={{ fill: "var(--muted)", fontSize: 11 }}
        />
        <Tooltip
          cursor={{ fill: "var(--soft)" }}
          contentStyle={{
            background: "var(--card)",
            borderColor: "var(--line)",
            borderRadius: 10,
          }}
        />
        {series.map((name, i) => (
          <Bar
            key={name}
            dataKey={name}
            fill={i ? "#d79540" : "#299365"}
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  ) : (
    <div className="empty graph">No activity in this period</div>
  );
}
import { budgetResult, type Budget } from "../lib/management";
export function Analytics() {
  const { f, raw, go, download, state } = useFarm();
  const sales = raw.sales.filter((r) => r.date >= f.from && r.date <= f.to);
  const draftDays = ((state.draftDays as string[]) || []).filter(
    (d) => d.startsWith("sales:") && d.slice(6) >= f.from && d.slice(6) <= f.to,
  );
  const [monthly, setMonth] = useState(false),
    [flow, setFlow] = useState(false),
    [budget, plan] = useState("");
  useEffect(() => plan(""), [f.from, f.to]);
  const valid = f.from && f.to && f.from <= f.to && f.from >= "1900-01-01";
  const data = useMemo(
    () => (valid ? insights(raw, f.from, f.to, monthly) : null),
    [valid, raw, f.from, f.to, monthly],
  );
  const series = flow ? ["Receipts", "Payments"] : ["Sales", "Expenses"];
  return (
    <div className="insights">
      <div className="heading">
        <Filters />
        <div className="tabs">
          {["Daily", "Monthly"].map((x, i) => (
            <button
              key={x}
              className={monthly === !!i ? "active" : ""}
              onClick={() => setMonth(!!i)}
            >
              {x}
            </button>
          ))}
        </div>
      </div>
      {!data ? (
        <p role="alert">Choose a valid start and end date.</p>
      ) : (
        <>
          <div className="actions panel">
            <strong>
              {sales.length} posted sales entries ·{" "}
              {new Set(sales.map((r) => r.date)).size} trading days ·{" "}
              {sum(sales, "qty")} kg
            </strong>
            <span>
              {fmt(f.from)} – {fmt(f.to)}
            </span>
            {draftDays.length > 0 && (
              <small>
                Unposted edits on {draftDays.length} sales dates are excluded.
              </small>
            )}
            {!sales.length && (
              <small>
                Check Months with entries or review drafts in Daily Sales.
              </small>
            )}
            <button onClick={() => go("monthly")}>Monthly Sales report</button>
            <button
              disabled={!sales.length}
              onClick={() =>
                download("monthly", { filter: { from: f.from, to: f.to } })
              }
            >
              Sales Excel
            </button>
            <button
              disabled={!sales.length}
              onClick={() =>
                download("monthly", {
                  filter: { from: f.from, to: f.to },
                  directPDF: true,
                })
              }
            >
              Sales PDF
            </button>
          </div>
          <Cards
            items={[
              [
                "Net sales",
                money(data.revenue),
                known(data.growth)
                  ? (Number(data.growth) > 0 ? "+" : "") +
                    percent(data.growth) +
                    " vs previous period"
                  : "No comparable sales baseline",
                "monthly",
              ],
              [
                "Recognized expenses",
                money(data.spending),
                "Excludes stock purchases and capital",
              ],
              [
                "Est. gross margin",
                percent(data.grossMargin),
                "Gross profit · " + money(data.gross),
                "stockLedger",
              ],
              [
                "Est. net margin",
                percent(data.netMargin),
                "Net result · " + money(data.estimated),
                "trial",
              ],
            ]}
          />
          <div className="charts">
            <section className="panel">
              <div className="heading">
                <select
                  className="chartTitle"
                  aria-label="Trend"
                  value={flow ? "flow" : "sales"}
                  onChange={(e) => setFlow(e.target.value === "flow")}
                >
                  <option value="sales">Sales and expenses</option>
                  <option value="flow">Cash flow</option>
                </select>
                <small>INR</small>
              </div>
              <div className="legend">
                {series.map((name, i) => (
                  <span key={name}>
                    <i style={{ background: i ? "#d79540" : "#299365" }} />
                    {name}
                  </span>
                ))}
              </div>
              <Plot
                series={series}
                data={data.trend
                  .filter((r) => series.some((s) => r[s] !== "0"))
                  .map((r) => ({
                    label: fmt(r.date),
                    ...Object.fromEntries(
                      series.map((s) => [s, known(r[s]) ? +r[s] : null]),
                    ),
                  }))}
              />
              <small>
                {flow
                  ? "Net cash movement · " +
                    money(data.flow) +
                    " · Excludes transfers, openings and adjustments"
                  : data.compare
                    ? "Prior sales · " +
                      money(data.prior) +
                      " · " +
                      fmt(data.compare) +
                      " – " +
                      fmt(shift(f.from, -1))
                    : "All recorded dates"}
              </small>
            </section>
            <section className="panel">
              <h3>Production and pricing</h3>
              {[
                [
                  "Accepted harvest",
                  known(data.accepted) ? num(data.accepted) + " kg" : NA,
                ],
                ["Harvest rejection", percent(data.rejection)],
                ["Yield vs target", percent(data.yieldPct)],
                ["Harvest cost / kg", money(data.harvestRate)],
                ["Selling price / kg", money(data.average)],
              ].map(([k, v]) => (
                <div className="insight-row" key={k}>
                  <span>{k}</span>
                  <b>{v}</b>
                </div>
              ))}
              <small>
                Yield covers the lifetime of batches harvested in this period
                through {fmt(f.to)}.
              </small>
              <button className="list" onClick={() => go("batchCosts")}>
                Batch costs and yield <ArrowUpRight />
              </button>
            </section>
          </div>
          <Rankings key={f.from + f.to} ranked={data.ranked} />
          <div className="charts">
            <section className="panel">
              <div className="heading">
                <h3>Outstanding balances</h3>
                <button onClick={() => go("outstanding")}>
                  View invoices <ArrowUpRight />
                </button>
              </div>
              {data.aging.length ? (
                <div className="scroll">
                  <table className="official">
                    <thead>
                      <tr>
                        <th>Age at {fmt(f.to)}</th>
                        <th>Entries</th>
                        <th>Receivable</th>
                        <th>Payable</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.aging.map((a) => (
                        <tr key={a.bucket}>
                          <td>{a.bucket}</td>
                          <td>{a.count}</td>
                          <td>{money(a.customers)}</td>
                          <td>{money(a.suppliers)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No outstanding entries at this cutoff.</p>
              )}
            </section>
            <section className="panel">
              <h3>Expense budget comparison</h3>
              {state.management?.budgets
                .filter((b: Budget) => b.from <= f.to && b.to >= f.from)
                .map((b: Budget) => {
                  const result = budgetResult(
                    b,
                    raw.expenses,
                    state.management.pay,
                  );
                  return (
                    <button
                      className="list"
                      key={JSON.stringify([
                        b.from,
                        b.span,
                        b.department,
                        b.category,
                      ])}
                      onClick={() => go("budgets")}
                    >
                      <span>
                        {[b.department, b.category].filter(Boolean).join(" · ")}
                        <br />
                        <small>
                          Full budget period · {b.from} – {b.to}
                        </small>
                      </span>
                      <span>
                        {money(result.actual)} of {money(b.planned)}
                        <br />
                        <b>
                          {result.over ? "Over budget" : "Remaining"} ·{" "}
                          {money(
                            result.over ? result.variance : result.remaining,
                          )}
                        </b>
                      </span>
                    </button>
                  );
                })}
              <label>
                Period budget (INR)
                <input
                  inputMode="decimal"
                  value={budget}
                  onChange={(e) => plan(e.target.value)}
                />
              </label>
              <div className="insight-row">
                Actual <b>{money(data.spending)}</b>
              </div>
              {budget && (
                <div className="insight-row">
                  Remaining{" "}
                  <b>
                    {/^\d{1,12}(\.\d{1,2})?$/.test(budget)
                      ? money(net(budget, data.spending))
                      : "Enter a valid budget"}
                  </b>
                </div>
              )}
              <small>
                Temporary comparison only. This amount is not saved.
              </small>
            </section>
          </div>
          <p>
            Estimates use recorded transactions and moving weighted-average
            costs. Missing costs leave affected margins unavailable. Manual
            journals and period-end adjustments are excluded.
          </p>
        </>
      )}
    </div>
  );
}
type Ranking = ReturnType<typeof insights>["ranked"];
function Rankings({ ranked }: { ranked: Ranking }) {
  const [tab, select] = useState<keyof Ranking>("Customers"),
    [query, search] = useState(""),
    [focus, open] = useState(""),
    [limit, more] = useState(10);
  const rows = ranked[tab].filter((x) =>
    x.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = rows.find((r) => r.name === focus);
  const supplier = tab === "Suppliers";
  return (
    <section className="panel rankings">
      <div className="heading">
        <div className="tabs">
          {(Object.keys(ranked) as (keyof Ranking)[]).map((x) => (
            <button
              key={x}
              className={x === tab ? "active" : ""}
              onClick={() => {
                select(x);
                open("");
                search("");
                more(10);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        <input
          aria-label="Filter rankings"
          placeholder={"Find " + tab.toLowerCase()}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {rows.length ? (
        <div className="scroll">
          <table className="official">
            <thead>
              <tr>
                <th>Rank</th>
                <th>{tab}</th>
                <th>Entries</th>
                <th>{supplier ? "Net purchases" : "Net sales"}</th>
                {!supplier && (
                  <>
                    <th>Sold kg</th>
                    <th>Est. gross profit</th>
                    <th>Margin</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((r, i) => (
                <tr key={r.name}>
                  <td>{i + 1}</td>
                  <td>
                    <button
                      aria-expanded={focus === r.name}
                      onClick={() => open(focus === r.name ? "" : r.name)}
                    >
                      {r.name}
                      <ArrowUpRight />
                    </button>
                  </td>
                  <td>{r.entries.length}</td>
                  <td>{money(r.amount)}</td>
                  {!supplier && (
                    <>
                      <td>{num(r.qty)}</td>
                      <td>{money(r.profit)}</td>
                      <td>{percent(r.margin)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No matching transactions.</p>
      )}
      {rows.length > limit && (
        <button onClick={() => more(limit + 20)}>Show more</button>
      )}
      {selected && (
        <>
          <h3>Transactions · {selected.name}</h3>
          <div className="scroll">
            <table className="official">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Item</th>
                  <th>Quantity</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {selected.entries.map((r) => (
                  <tr key={r.id}>
                    <td>{fmt(r.date)}</td>
                    <td>{r.bill || r.reference || r.id.slice(0, 8)}</td>
                    <td>{r.item || r.description}</td>
                    <td>
                      {r.qty} {r.unit || "kg"}
                    </td>
                    <td>{money(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

type Status = ReturnType<typeof snapshot> & { databaseMs: number };
export function Health() {
  const { raw, c, admin, go, state, setDay } = useFarm();
  const [tick, check] = useState(0),
    [status, set] = useState<Status>(),
    [error, fail] = useState("");
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let disposed = false;
    fail("");
    set(undefined);
    fetch("/api/farm?health", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok)
          throw Error(
            r.status === 401 || r.status === 403
              ? "Administrator sign-in required."
              : "Health check unavailable. Refresh the workspace and try again.",
          );
        const s = await r.json();
        if (!disposed) set(s);
      })
      .catch((e) => {
        if (!disposed)
          fail(
            e.message === "Administrator sign-in required."
              ? e.message
              : "Health check unavailable. Refresh the workspace and try again.",
          );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tick, admin, state.revision]);
  if (!admin) return null;
  const day = today(),
    d = enrich(raw, day),
    stock = valuation(d);
  const issues: [string, number, string][] = [
    [
      "Expired or expiring within 3 days",
      stock.pools.filter((p) => p.expiry && p.expiry <= shift(day, 3)).length,
      "inventory",
    ],
    [
      "Low stock balances",
      stock.pools.filter((p) => known(p.balance) && +p.balance <= +c.low)
        .length,
      "inventory",
    ],
    [
      "Stock movements missing costs",
      stock.rows.filter((r) => !known(r.cost)).length,
      "stockLedger",
    ],
    [
      "Overdue invoices",
      ["receivables", "payables"]
        .flatMap((k) => outstanding(d, k, { to: day }))
        .filter((r) => r.due && r.due < day && +r.pending > 0).length,
      "outstanding",
    ],
    [
      "Expenses awaiting approval",
      raw.expenses.filter((r) => r.approval === "Pending").length,
      "expenses",
    ],
  ];
  return (
    <div className="insights">
      <div className="heading">
        <span>
          Server check {status ? "· " + time(status.at) + " IST" : ""}
        </span>
        <button disabled={!status && !error} onClick={() => check(tick + 1)}>
          <RefreshCw />
          Check again
        </button>
      </div>
      <section className="panel">
        <h3>Sales posting</h3>
        <p>
          {raw.sales.length} posted entries · Latest sale date{" "}
          {fmt(
            raw.sales
              .map((r) => r.date)
              .sort()
              .at(-1) || "",
          ) || "—"}
        </p>
        <p>
          Your unposted sales drafts ·{" "}
          {state.draftDays.filter((d: string) => d.startsWith("sales:")).length}
        </p>
        <div className="actions">
          {(state.draftDays as string[])
            .filter((d) => d.startsWith("sales:"))
            .sort()
            .reverse()
            .map((d) => (
              <button
                key={d}
                onClick={() => {
                  setDay(d.slice(6));
                  go("sales");
                }}
              >
                Review {fmt(d.slice(6))}
              </button>
            ))}
        </div>
      </section>
      {error ? (
        <p className="panel" role="alert">
          {error}
        </p>
      ) : !status ? (
        <p role="status">Checking API and database…</p>
      ) : (
        <>
          <Cards
            items={[
              [
                "Database",
                "Connected",
                status.databaseMs + " ms · read-only check",
              ],
              [
                "Requests",
                String(status.count),
                "Last " + status.minutes + " minutes",
              ],
              [
                "95th percentile",
                status.p95 == null ? "No samples" : status.p95 + " ms",
                status.slow + " requests ≥ 2 seconds",
              ],
              ["Server errors", String(status.failures), "HTTP 5xx responses"],
            ]}
          />
          <div className="charts">
            <section className="panel">
              <h3>Request activity</h3>
              <div className="legend">
                <span>
                  <i style={{ background: "#299365" }} />
                  Requests
                </span>
                <span>
                  <i style={{ background: "#d79540" }} />
                  Server errors
                </span>
              </div>
              <Plot
                series={["Requests", "Server errors"]}
                data={
                  status.count
                    ? status.timeline.map((r) => ({
                        label: time(r.end).slice(0, 5),
                        Requests: r.count,
                        "Server errors": r.failures,
                      }))
                    : []
                }
              />
              <div className="insight-row">
                Access denied (401 / 403)<b>{status.denied}</b>
              </div>
              <div className="insight-row">
                Conflicts (409)<b>{status.conflicts}</b>
              </div>
              <small>
                Up to {status.limit} recent requests on this server instance.
                Counts reset on restart and exclude other instances. Refreshing
                this check makes a new request.
              </small>
            </section>
            <section className="panel">
              <h3>Farm checks</h3>
              <small>From the loaded workspace · {fmt(day)}</small>
              {issues
                .sort((a, b) => b[1] - a[1])
                .map(([label, n, page]) => (
                  <button className="list" key={label} onClick={() => go(page)}>
                    <span>{label}</span>
                    <b>{n}</b>
                    <ArrowUpRight />
                  </button>
                ))}
              <button className="list" onClick={() => go("logs")}>
                <Activity />
                Activity logs
                <ArrowUpRight />
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
