"use client";
import { useState } from "react";
import {
  LayoutDashboard,
  PanelLeft,
  Search,
  CalendarDays,
  Sun,
  Moon,
  Bell,
  RefreshCw,
  Plus,
  FileText,
  ChevronDown,
} from "lucide-react";
import {
  fields,
  models,
  names as reportNames,
  label,
  range,
  fmt,
  today,
  Data,
  books,
} from "../lib/farm";
import { report } from "../lib/reports";
import { Context } from "./context";
import Dashboard from "./dashboard";
import { groups, titles } from "./navigation";
const empty: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
function Register({ kind }: { kind: string }) {
  const columns =
    fields[kind]?.split(" ") ||
    report(empty, kind, { from: today(), to: today() }).cols;
  if (kind === "sales") columns.unshift("date");
  return (
    <section className="panel" style={{ overflowX: "auto", marginBottom: 16 }}>
      <h2>{titles[kind]}</h2>
      <table className="official" aria-label={titles[kind]}>
        <thead>
          <tr>
            {columns.map((k) => (
              <th scope="col" key={k}>
                {label[k] || k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody />
      </table>
    </section>
  );
}

// Presentation only. There is no data source or persistence in this component.
export default function LocalShell() {
  const [page, select] = useState("home");
  const [closed, collapse] = useState(false);
  const [dark, theme] = useState(true),
    [open, expand] = useState([0, 1]),
    [period, setPeriod] = useState("This Month"),
    [q, query] = useState("");
  const [from, to] = range(period);
  function go(key: string) {
    query("");
    select(key);
    if (innerWidth < 900) collapse(true);
  }
  return (
    <div
      className={"shell " + (dark ? "dark " : "") + (closed ? "closed" : "")}
    >
      <aside>
        <div className="brand">
          <img src="/logo.png" alt="Mahadev Mushroom Farm" />
          <div>
            Mahadev<span>Mushroom Farm</span>
          </div>
        </div>
        <nav>
          <small>OVERVIEW</small>
          <button
            className={page === "home" ? "active" : ""}
            onClick={() => go("home")}
          >
            <LayoutDashboard />
            Dashboard
          </button>
          {groups.map(([title, Icon, keys], idx) => (
            <div key={title}>
              <button
                className="groupTitle"
                aria-expanded={open.includes(idx)}
                onClick={() =>
                  expand(
                    open.includes(idx)
                      ? open.filter((x) => x !== idx)
                      : [...open, idx],
                  )
                }
              >
                <Icon />
                {title}
                <ChevronDown />
              </button>
              <div
                className="navlist"
                hidden={!open.includes(idx)}
                style={open.includes(idx) ? undefined : { display: "none" }}
              >
                {keys.map((k) => (
                  <button
                    className={page === k ? "active" : ""}
                    key={k}
                    onClick={() => go(k)}
                  >
                    {titles[k]}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="profile">
          <b>M</b>
          <div>
            Mahadev Mushroom Farm<small>Frontend only</small>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <button aria-label="Menu" onClick={() => collapse(!closed)}>
            <PanelLeft />
          </button>
          <div className="search">
            <Search />
            <input
              placeholder="Search records, workbooks…"
              aria-label="Search navigation"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
            {q && (
              <div className="results">
                {Object.entries(titles)
                  .filter(([, v]) => v.toLowerCase().includes(q.toLowerCase()))
                  .slice(0, 8)
                  .map(([k, v]) => (
                    <button key={k} onClick={() => go(k)}>
                      {v}
                    </button>
                  ))}
              </div>
            )}
          </div>
          <span className="spacer" />
          <span className="date">
            <CalendarDays />
            {fmt(today())}
          </span>
          <button disabled aria-label="Refresh">
            <RefreshCw />
          </button>
          <button aria-label="Change theme" onClick={() => theme(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button disabled aria-label="Notifications">
            <Bell />
          </button>
        </header>
        <article>
          <div className="heading">
            <div>
              <h1>{page === "home" ? "Dashboard" : titles[page]}</h1>
              <p role="status">Backend unavailable · Registers are empty.</p>
            </div>
            {page === "home" && (
              <div className="actions">
                <div className="selectIcon">
                  <CalendarDays />
                  <select
                    aria-label="Date range"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                  >
                    {[
                      "Today",
                      "Last 7 Days",
                      "This Month",
                      "Last Month",
                      "This Financial Year",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <button disabled>
                  <FileText />
                  Generate Report
                </button>
                <button disabled className="primary">
                  <Plus />
                  Add Transaction
                </button>
              </div>
            )}
          </div>
          {page === "home" ? (
            <Context.Provider
              value={{
                d: empty,
                raw: empty,
                go,
                f: { from, to },
                state: { history: [], logs: [] },
              }}
            >
              <Dashboard />
            </Context.Provider>
          ) : page === "books" ? (
            <div className="bookcards">
              {Object.entries(books).map(([title, keys]) => (
                <section className="panel" key={title}>
                  <h3>{title}</h3>
                  {keys.map((k) => (
                    <button className="list" key={k} onClick={() => go(k)}>
                      {titles[k]}
                    </button>
                  ))}
                </section>
              ))}
            </div>
          ) : page in models || page in reportNames ? (
            <Register kind={page} />
          ) : (
            <section className="panel">
              This section requires a connected backend.
            </section>
          )}
        </article>
      </main>
    </div>
  );
}
