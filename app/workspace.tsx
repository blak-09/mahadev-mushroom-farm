"use client";
import { useEffect, useRef, useState } from "react";
import { completePages } from "./load-pages";
import { EntryDesk } from "./entry-desk";
import { restrictedProfile } from "../lib/profiles";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard,
  PanelLeft,
  Search,
  Sun,
  Moon,
  Bell,
  LogOut,
  FileSpreadsheet,
  Sprout,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  ChevronDown,
  Plus,
  FileText,
  CalendarDays,
  Download,
  Printer,
  X,
  RefreshCw,
  Check,
  ArrowRight,
  Table2,
} from "lucide-react";
import { Row, names, models, range, fmt, today } from "../lib/farm";
import { Inbox, useInbox } from "./inbox";
import { Context, post, saveUrl, useFarm } from "./context";
import { Accounting } from "./accounting";
import { WorkforcePanel } from "./workforce";
import { ManagementPanel } from "./management";
import { Transactions } from "./transactions";
import Outstanding from "./outstanding";
import { Analytics, Health } from "./insights";
import Dashboard from "./dashboard";
import { Grid, TableView } from "./grid";
import { Books, ImportSheet, Admin, Generator } from "./tools";
import { groups, titles } from "./navigation";
const initial = () => {
  const [from, to] = range("This Month");
  return { from, to };
};
function calendarMonth(day: string) {
  const month = day.slice(0, 7);
  return {
    from: month + "-01",
    to: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
      .toISOString()
      .slice(0, 10),
  };
}
export function Filters({ detail = false }: { detail?: boolean }) {
  const { f, setF, raw, c, page, setDay, state } = useFarm();
  const selectedRange = (key: string) =>
    range(key, undefined, state.period?.month);
  const showMonths = [
    "monthly",
    "monthlyExpenses",
    "month",
    "analytics",
    "earnings",
    "balanceSheet",
    "cashFlow",
    "bankReview",
    "generate",
    "home",
  ].includes(page);
  const months = showMonths
    ? [
        ...new Set(
          (page === "monthly"
            ? raw.sales
            : page === "monthlyExpenses"
              ? raw.expenses.filter(
                  (r) =>
                    !r.purchase &&
                    !["Pending", "Rejected"].includes(r.approval),
                )
              : [...raw.sales, ...raw.expenses]
          ).map((r) => r.date.slice(0, 7)),
        ),
      ]
        .sort()
        .reverse()
    : [];
  const [custom, toggle] = useState(false);
  const opts = [
    "Today",
    "Yesterday",
    "Last 7 Days",
    "Last 30 Days",
    "This Month",
    "Last Month",
    "This Quarter",
    "This Financial Year",
    "All Dates",
  ];
  const value =
    opts.find((x) => selectedRange(x).join() === [f.from, f.to].join()) ||
    "Custom";
  return (
    <div className="actions">
      <div className="selectIcon">
        <CalendarDays />
        <select
          aria-label="Date range"
          value={custom ? "Custom" : value}
          onChange={(e) => {
            const v = e.target.value;
            toggle(v === "Custom");
            if (v !== "Custom") {
              const [from, to] = selectedRange(v);
              setF({ ...f, from, to });
            }
          }}
        >
          {[...opts, "Custom"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {months.length > 0 && (
        <select
          aria-label="Months with entries"
          value=""
          onChange={(e) => {
            if (!e.target.value) return;
            const date = e.target.value + "-01";
            setF(calendarMonth(date));
            toggle(false);
            const source =
              page === "monthly"
                ? raw.sales
                : page === "monthlyExpenses"
                  ? raw.expenses.filter(
                      (r) =>
                        !r.purchase &&
                        !["Pending", "Rejected"].includes(r.approval),
                    )
                  : raw.sales.concat(raw.expenses);
            setDay(
              source
                .filter((r) => r.date.startsWith(e.target.value))
                .map((r) => r.date)
                .sort()
                .at(-1) || date,
            );
          }}
        >
          <option value="">Months with entries</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {new Date(m + "-01T00:00:00Z").toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
            </option>
          ))}
        </select>
      )}
      {(custom || value === "Custom" || detail) &&
        ["from", "to"].map((x) => (
          <input
            aria-label={x}
            key={x}
            type="date"
            value={f[x]}
            onChange={(e) => setF({ ...f, [x]: e.target.value })}
          />
        ))}
      {detail &&
        Object.entries({
          batch: raw.batches.map((r) => r.name),
          room: raw.rooms.map((r) => r.name),
          stage: c.stage.split(","),
          party: raw.customers.map((r) => r.name),
          vendor: [
            ...new Set([
              ...raw.suppliers.map((r) => r.name),
              ...raw.expenses.map((r) => r.vendor).filter(Boolean),
            ]),
          ],
          item: [
            ...new Set(
              [
                ...c.item.split(","),
                ...raw.stock.map((r) => r.item),
                ...raw.sales.map((r) => r.item),
              ].filter(Boolean),
            ),
          ],
        }).map(([x, a]) => (
          <select
            key={x}
            aria-label={x}
            value={f[x] || ""}
            onChange={(e) => setF({ ...f, [x]: e.target.value })}
          >
            <option value="">All · {x}</option>
            {a.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        ))}
    </div>
  );
}
export default function Workspace() {
  const [state, set] = useState<any>(),
    [page, goto] = useState("home"),
    [day, setDay] = useState(today),
    [f, setF] = useState<Row>(initial),
    [dark, theme] = useState(false),
    [collapsed, collapse] = useState(false),
    [open, expand] = useState([0, 1]),
    [q, query] = useState(""),
    [dialog, modal] = useState(""),
    [message, notify] = useState(""),
    [file, show] = useState<any>(),
    [busy, loading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const inbox = useInbox(state, f.to);
  const sheetDirty = useRef(false);
  const rev = useRef(0);
  const sequence = useRef(0);
  const changes = useRef<BroadcastChannel | null>(null);
  const writing = useRef(0);
  const checking = useRef(false);
  async function snapshot() {
    async function get(url: string) {
      const r = await fetch(url, { cache: "no-store" });
      if (r.status === 401) {
        location.reload();
        throw Error("Session expired");
      }
      if (r.status === 409) throw Error("Records changed. Reload to continue.");
      if (!r.ok) throw Error("Could not load all farm records");
      return r.json();
    }
    async function load() {
      return completePages(await get("/api/farm"), get);
    }
    try {
      return await load();
    } catch (e: any) {
      if (
        !/Records changed|Could not load|Failed to fetch|permissions changed/.test(
          e.message,
        )
      )
        throw e;
      return load();
    }
  }
  async function refresh(background = false) {
    const ticket = ++sequence.current;
    try {
      const a = await snapshot();
      if (ticket !== sequence.current) return;
      if (
        state &&
        (a.user.id !== state.user.id ||
          a.user.role !== state.user.role ||
          a.user.profile !== state.user.profile)
      ) {
        location.reload();
        return;
      }
      if (background && (sheetDirty.current || writing.current)) return;
      rev.current = a.revision;
      setLoadError(false);
      set(a);
    } catch (e: any) {
      if (ticket === sequence.current) {
        setLoadError(true);
      }
      throw e;
    }
  }
  useEffect(() => {
    refresh().catch((e) => notify(e.message));
    theme(localStorage.theme === "dark");
    collapse(innerWidth < 900);
  }, []);
  useEffect(() => {
    if (!state || state.user.role === "Viewer") return;
    let active = true;
    async function sync() {
      if (
        !active ||
        document.hidden ||
        checking.current ||
        writing.current ||
        sheetDirty.current
      )
        return;
      checking.current = true;
      try {
        const r = await fetch("/api/farm?sync", { cache: "no-store" });
        if (!active) return;
        if (r.status === 401 || r.status === 403) {
          location.reload();
          return;
        }
        if (!r.ok) return;
        const a = await r.json();
        if (!active || sheetDirty.current || writing.current) return;
        if (a.actor !== state.user.id || a.role !== state.user.role) {
          location.reload();
          return;
        }
        if (a.revision !== rev.current || loadError) await refresh(true);
      } catch {
        if (active)
          notify("Could not sync. Your current view may be outdated.");
      } finally {
        checking.current = false;
      }
    }
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("farm-changes")
        : null;
    changes.current = channel;
    if (channel) channel.onmessage = sync;
    window.addEventListener("focus", sync);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    const timer = setInterval(sync, 90000);
    return () => {
      active = false;
      clearInterval(timer);
      channel?.close();
      changes.current = null;
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [state?.user?.id, state?.user?.role, loadError]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => notify(""), 6000);
      return () => clearTimeout(timer);
    }
  }, [message]);
  function go(k: string, selectedDate?: string) {
    if (
      sheetDirty.current &&
      !confirm("Leave this sheet? Unposted changes may be lost.")
    )
      return;
    if (selectedDate) setDay(selectedDate);
    else if (
      ["sales", "expenses"].includes(k) &&
      ["home", "monthly", "monthlyExpenses"].includes(page) &&
      f.from &&
      f.to &&
      !(page === "home" && day === today() && f.to === today())
    ) {
      const candidates = state.data[k].filter(
        (r: Row) =>
          !r.purchase &&
          !["Pending", "Rejected"].includes(r.approval) &&
          r.date >= f.from &&
          r.date <= f.to,
      );
      if (!candidates.some((r: Row) => r.date === day))
        setDay(
          candidates
            .map((r: Row) => r.date)
            .sort()
            .at(-1) || (day >= f.from && day <= f.to ? day : f.to),
        );
    }
    goto(k);
    if (["purchases", "receipts", "payouts"].includes(k))
      setF(
        page === "home" || page === "analytics"
          ? { from: f.from, to: f.to }
          : initial(),
      );
    modal("");
    query("");
    if (innerWidth < 900) collapse(true);
    const daily = ["sales", "expenses", "harvest"].includes(page);
    if (
      (k === "monthly" && page === "analytics") ||
      (["monthly", "monthlyExpenses"].includes(k) &&
        ["home", "monthly", "monthlyExpenses"].includes(page) &&
        f.from &&
        f.to &&
        f.from.slice(0, 7) === f.to.slice(0, 7)) ||
      (["home", "analytics", "month", "generate"].includes(k) &&
        ["monthly", "monthlyExpenses", "month", "analytics"].includes(page))
    )
      setF({ from: f.from, to: f.to });
    else if (["daily", "generate"].includes(k) && daily)
      setF({ from: day, to: day });
    else if (
      ["monthly", "monthlyExpenses"].includes(k) ||
      (["home", "analytics", "month"].includes(k) && daily)
    )
      setF(calendarMonth(day));
    else if (["annual", "annualExpenses"].includes(k))
      setF({
        from: day.slice(0, 4) + "-01-01",
        to: day.slice(0, 4) + "-12-31",
      });
    else if (k === "home") setF(initial());
    else if (["weekly", "daily", "month", "year"].includes(k)) {
      const [from, to] = range(
        (
          {
            weekly: "Last 7 Days",
            daily: "Today",
            month: "This Month",
            year: "This Financial Year",
          } as Row
        )[k],
        undefined,
        state.period?.month,
      );
      setF({ from, to });
    }
  }
  async function run(
    b: any,
    quiet = false,
    onFailure?: (reason: string) => void,
  ) {
    try {
      writing.current++;
      const base = rev.current;
      let r: Response;
      try {
        r = await post({ ...b, revision: base });
      } catch (error: any) {
        if (
          error.message !== "Records changed. Refresh before saving." ||
          !(
            (b.action === "save" && b.draftKey) ||
            (b.action === "delete" &&
              ["sales", "expenses"].includes(b.k) &&
              b.id)
          )
        )
          throw error;
        const latest = await snapshot();
        if (
          latest.user.id !== state.user.id ||
          latest.user.role !== state.user.role ||
          latest.user.profile !== state.user.profile
        ) {
          location.reload();
          throw Error("Session changed");
        }
        const prior = new Map(state.data[b.k].map((row: Row) => [row.id, row]));
        const now = new Map(latest.data[b.k].map((row: Row) => [row.id, row]));
        if (
          (b.action === "delete" ? [{ id: b.id }] : b.rows).some(
            (row: Row) =>
              JSON.stringify(prior.get(row.id)) !==
              JSON.stringify(now.get(row.id)),
          )
        )
          throw Error(
            "Another session changed this row. Copy your edits and reopen this register before saving.",
          );
        r = await post({ ...b, revision: latest.revision });
      }
      const a = await r.json();
      if (b.action !== "draft") rev.current = a.revision;
      else
        set((current: any) => {
          if (!current || a.revision !== rev.current) return current;
          const key = b.key.slice(("draft:" + current.user.id + ":").length);
          const days = new Set<string>(current.draftDays);
          if (b.rows.length) days.add(key);
          else days.delete(key);
          return { ...current, draftDays: [...days] };
        });
      if (b.action !== "draft") changes.current?.postMessage("changed");
      if (!quiet) {
        try {
          await refresh();
          notify(
            b.action === "delete"
              ? "Deleted successfully"
              : "Saved successfully",
          );
        } catch {
          set(undefined);
          notify("Change committed. Refresh failed. Use Retry to sync.");
        }
      }
      return a;
    } catch (e: any) {
      if (state?.data) inbox.failed(page, e.message);
      onFailure?.(e.message);
      notify(e.message);
      return null;
    } finally {
      writing.current--;
    }
  }
  async function output(k: string, x: any = {}, pdf = false) {
    loading(true);
    try {
      const { directPDF, ...options } = x;
      const res = await post({
        action: pdf || directPDF ? "pdf" : "excel",
        filter: f,
        k,
        ...options,
      });
      const url = URL.createObjectURL(await res.blob()),
        name = res.headers.get("content-disposition")!.split('"')[1];
      if (pdf) {
        show({
          url,
          name,
          pages: res.headers.get("x-pages"),
          orientation: x.orientation || state.config.orientation,
        });
        modal("pdf");
        await refresh();
      } else {
        saveUrl(url, name);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (e: any) {
      notify(e.message);
    } finally {
      loading(false);
    }
  }
  if (!state)
    return (
      <div className="loading">
        <img src="/logo.png" />
        {loadError ? (
          <>
            <p>
              Farm records are unavailable. Check your connection and try again.
            </p>
            {message && <p role="status">{message}</p>}
            <button onClick={() => refresh().catch(() => {})}>Retry</button>
          </>
        ) : (
          "Opening farm records…"
        )}
      </div>
    );
  if (restrictedProfile(state.user.profile))
    return (
      <EntryDesk
        key={state.user.id}
        state={state}
        run={run}
        refresh={refresh}
        message={message}
      />
    );
  if (state.user.role === "Viewer")
    return (
      <main className="mx-auto max-w-4xl p-6">
        <section className="panel">
          <div className="heading">
            <h1>Finalized reports</h1>
            <button onClick={() => signOut()}>Sign out</button>
          </div>
          <p>
            Signed in as {state.user.name}. Only finalized daily reports are
            available.
          </p>
          {!state.history.length && <p>No finalized reports available.</p>}
          {state.history.map((h: any) => (
            <div className="actions list" key={h.id}>
              <b>{h.title}</b>
              <span className="spacer" />
              {["pdf", "excel"].map((action) => (
                <button
                  key={action}
                  onClick={async () => {
                    try {
                      const result = await post({ action, id: h.id });
                      const url = URL.createObjectURL(await result.blob());
                      saveUrl(
                        url,
                        result.headers
                          .get("content-disposition")!
                          .split('"')[1],
                      );
                      setTimeout(() => URL.revokeObjectURL(url), 5000);
                    } catch (e: any) {
                      notify(e.message);
                    }
                  }}
                >
                  {action === "pdf" ? "PDF" : "Excel"}
                </button>
              ))}
            </div>
          ))}
          {message && <p role="alert">{message}</p>}
        </section>
      </main>
    );
  const { user, config: c, data: raw } = state,
    admin = user.role === "Administrator",
    edit = user.role !== "Viewer",
    d = inbox.d;
  const options = Object.keys(titles)
    .filter((x) => !["receivables", "payables"].includes(x))
    .filter(
      (k) =>
        admin ||
        ![
          "health",
          "employees",
          "attendance",
          "payroll",
          "assets",
          "budgets",
          "taxes",
          "users",
          "backup",
          "settings",
          "templates",
          "logs",
        ].includes(k),
    );
  const matches: string[][] = [];
  if (q) {
    const needle = q.toLowerCase();
    for (const k of options)
      if (titles[k].toLowerCase().includes(needle) && matches.length < 10)
        matches.push([titles[k], k]);
    outer: for (const k of Object.keys(models))
      for (const r of raw[k]) {
        if (matches.length >= 10) break outer;
        const s =
          names[k] +
          " · " +
          (r.name || r.party || r.vendor || r.item || r.reference || r.id) +
          " " +
          fmt(r.date);
        if (s.toLowerCase().includes(needle)) matches.push([s, k, r.date]);
      }
  }
  return (
    <Context.Provider
      value={{
        state,
        d,
        raw,
        c,
        f,
        setF,
        sheetDirty,
        go,
        run,
        download: output,
        preview: (k: string, x: any) => output(k, x, true),
        notify,
        modal,
        edit,
        admin,
        day,
        setDay,
        refresh,
        page,
      }}
    >
      <div
        className={
          "shell " + (dark ? "dark " : "") + (collapsed ? "closed" : "")
        }
      >
        <aside>
          <div className="brand">
            <img src="/logo.png" alt={c.company} />
            <div>
              {c.company === "MAHADEV MUSHROOM FARM" ? (
                <>
                  Mahadev<span>Mushroom Farm</span>
                </>
              ) : (
                c.company
              )}
            </div>
          </div>
          <nav>
            <small>OVERVIEW</small>
            <button
              className={page === "home" ? "active" : ""}
              onClick={() => go("home")}
            >
              <LayoutDashboard /> Dashboard
            </button>
            <button
              className={page === "analytics" ? "active" : ""}
              onClick={() => go("analytics")}
            >
              <ChartNoAxesCombined /> Business Analytics
            </button>
            {groups.map(([title, Icon, keys], i) =>
              !keys.some((k) => options.includes(k)) ? null : (
                <div key={i}>
                  <button
                    className="groupTitle"
                    onClick={() =>
                      expand(
                        open.includes(i)
                          ? open.filter((x) => x !== i)
                          : [...open, i],
                      )
                    }
                  >
                    <Icon />
                    {title}
                    <ChevronDown
                      style={{
                        transform: open.includes(i) ? "" : "rotate(-90deg)",
                      }}
                    />
                  </button>
                  {open.includes(i) && (
                    <div className="navlist">
                      {keys
                        .filter((k) => options.includes(k))
                        .map((k) => (
                          <button
                            key={k}
                            className={page === k ? "active" : ""}
                            onClick={() => go(k)}
                          >
                            {titles[k]}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              ),
            )}
          </nav>
          <div className="profile">
            <b>{user.name[0].toUpperCase()}</b>
            <div>
              {user.name}
              <small>{user.profile || user.role}</small>
            </div>
            <button title="Sign out" onClick={() => signOut()}>
              <LogOut />
            </button>
          </div>
        </aside>
        <main>
          <header>
            <button aria-label="Menu" onClick={() => collapse(!collapsed)}>
              <PanelLeft />
            </button>
            <div className="search">
              <Search />
              <input
                placeholder="Search records, workbooks…"
                value={q}
                onChange={(e) => query(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") query("");
                }}
              />
              {q && (
                <div className="results">
                  {matches.length
                    ? matches.map(([s, k, date], i) => (
                        <button
                          key={i}
                          onClick={() => {
                            go(k, date);
                          }}
                        >
                          {s}
                        </button>
                      ))
                    : "No results"}
                </div>
              )}
            </div>
            <span className="spacer" />
            <span className="date">
              <CalendarDays />
              {fmt(today())}
            </span>
            <button
              title="Refresh"
              onClick={() =>
                sheetDirty.current
                  ? notify("Save or discard edits before refreshing.")
                  : refresh().catch(() =>
                      notify("Refresh failed. Please retry."),
                    )
              }
            >
              <RefreshCw />
            </button>
            <button
              title="Change theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                theme(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="bell"
              title="Notifications"
              onClick={() => go("alerts")}
            >
              <Bell />
              {inbox.unread > 0 && <i />}
            </button>
          </header>
          <article>
            <div className="heading">
              <div>
                <h1>{titles[page]}</h1>
                {page === "home" && (
                  <p>Welcome back, {user.name}. Here’s your farm overview.</p>
                )}
              </div>
              {page === "home" && (
                <div className="actions">
                  <Filters />
                  <button onClick={() => go("generate")}>
                    <FileText />
                    Generate Report
                  </button>
                  {edit && (
                    <button className="primary" onClick={() => modal("add")}>
                      <Plus />
                      Add Transaction
                    </button>
                  )}
                </div>
              )}
            </div>
            {loadError && (
              <p className="save-issue" role="alert">
                Showing the last loaded records.{" "}
                <button
                  onClick={() =>
                    refresh(true).catch(() =>
                      notify("Still offline. Try again."),
                    )
                  }
                >
                  Retry sync
                </button>
              </p>
            )}
            {page === "home" ? (
              <Dashboard />
            ) : page === "analytics" ? (
              <Analytics />
            ) : page === "health" && admin ? (
              <Health />
            ) : admin &&
              ["employees", "attendance", "payroll"].includes(page) ? (
              <WorkforcePanel key={page} />
            ) : admin && ["assets", "budgets", "taxes"].includes(page) ? (
              <ManagementPanel key={page} />
            ) : [
                "chart",
                "journals",
                "cashLedger",
                "bankLedger",
                "ledger",
                "trial",
                "earnings",
                "balanceSheet",
                "cashFlow",
                "bankReview",
                "periods",
              ].includes(page) ? (
              <Accounting key={page} />
            ) : ["purchases", "receipts", "payouts"].includes(page) ? (
              <Transactions key={page} />
            ) : page === "outstanding" ? (
              <Outstanding />
            ) : models[page] ? (
              <Grid key={page} />
            ) : page === "books" ? (
              <Books />
            ) : page === "import" ? (
              <ImportSheet />
            ) : page === "alerts" ? (
              <Inbox box={inbox} />
            ) : [
                "daily",
                "weekly",
                "month",
                "year",
                "custom",
                "generate",
                "export",
              ].includes(page) ? (
              <Generator key={page} />
            ) : names[page] ? (
              <TableView key={page} />
            ) : (
              <Admin key={page} />
            )}
          </article>
        </main>
        {dialog && (
          <div className="overlay">
            <div className={"panel dialog " + dialog}>
              <div className="heading">
                <h2>
                  {dialog === "pdf" ? "Report preview" : "Add transaction"}
                </h2>
                <button
                  onClick={() => {
                    if (dialog === "pdf") URL.revokeObjectURL(file.url);
                    modal("");
                  }}
                >
                  <X />
                </button>
              </div>
              {dialog === "pdf" ? (
                <>
                  <div className="actions">
                    <span>
                      {file.name} · {file.pages} pages · {file.orientation}
                    </span>
                    <button onClick={() => window.frames[0]?.print()}>
                      <Printer />
                      Print
                    </button>
                    <button
                      className="primary"
                      onClick={() => saveUrl(file.url, file.name)}
                    >
                      <Download />
                      Download PDF
                    </button>
                  </div>
                  <iframe title="Report" src={file.url} />
                </>
              ) : (
                [
                  "sales",
                  "expenses",
                  "harvest",
                  "payments",
                  "stock",
                  "accounts",
                ].map((k) => (
                  <button
                    className="list"
                    key={k}
                    onClick={() => {
                      go(k, today());
                    }}
                  >
                    <Table2 />
                    {names[k]}
                    <ArrowRight />
                  </button>
                ))
              )}
            </div>
          </div>
        )}
        {(message || busy) && (
          <button className="toast" onClick={() => notify("")}>
            {busy ? "Preparing file…" : message}
          </button>
        )}
      </div>
    </Context.Provider>
  );
}
