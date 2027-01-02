import { readSheet } from "../lib/read-sheet";
import { profiles } from "../lib/profiles";
import { findReports, reportGroups } from "../lib/report-center";
import { Masters } from "./masters";
import { masters, values, norm } from "../lib/masters";
import {
  isExpenseSheet,
  expenseHeaderIndex,
  reportFooter,
  templateRow,
} from "../lib/expense-sheet";
import { choices } from "../lib/farm";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  Plus,
  Download,
  Archive,
  FileSpreadsheet,
  Copy,
  Pencil,
  Maximize,
  Save,
  History,
  FileText,
  Upload,
  ArrowLeft,
  LockKeyhole,
} from "lucide-react";
import { useFarm, fileData, saveUrl } from "./context";
import {
  books,
  Row,
  Data,
  models,
  names,
  fields,
  label,
  clean,
  validate,
  parseDate,
  dateFields,
  fmt,
  known,
  dec,
  today,
  defaults,
} from "../lib/farm";
import { report } from "../lib/reports";
import { DataTable } from "./grid";
import { toSnapshot } from "../lib/convert";
import { Filters } from "./workspace";
const time = (s: string) =>
  new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
export function Books() {
  const { go, state, edit, run, download, refresh } = useFarm();
  const [book, set] = useState<any>(),
    [archived, archive] = useState(false);
  async function load(id: string) {
    return (await fetch("/api/farm?book&id=" + id)).json();
  }
  async function make(source?: any) {
    const name = prompt("Workbook name", source ? source.name + " copy" : "");
    if (!name) return;
    const id = crypto.randomUUID(),
      snapshot = source ? (await load(source.id)).snapshot : { name };
    snapshot.id = id;
    snapshot.name = name;
    if (await run({ action: "book", name, id, snapshot })) set(await load(id));
  }
  if (book)
    return (
      <Editor
        book={book}
        close={async () => {
          set(null);
          await refresh();
        }}
      />
    );
  return (
    <>
      <div className="actions bar">
        {edit && (
          <>
            <button className="primary" onClick={() => make()}>
              <Plus />
              New workbook
            </button>
            <button onClick={() => go("import")}>
              <Upload />
              Import Excel
            </button>
          </>
        )}
        <button onClick={() => archive(!archived)}>
          <Archive />
          {archived ? "Active workbooks" : "Archived"}
        </button>
      </div>
      <div className="bookcards">
        {!archived &&
          Object.entries(books).map(([title, keys]) => (
            <section className="panel" key={title}>
              <div className="heading">
                <h3>
                  <FileSpreadsheet />
                  {title}
                </h3>
                <button
                  title="Export workbook"
                  onClick={() =>
                    download(keys[0], {
                      collection: title,
                      filter: { from: "1900-01-01", to: today() },
                    })
                  }
                >
                  <Download />
                </button>
              </div>
              {keys.map((k) => (
                <button className="list" key={k} onClick={() => go(k)}>
                  {names[k]}
                </button>
              ))}
            </section>
          ))}
        {state.workbooks
          .filter((b: any) => b.archived === archived)
          .map((b: any) => (
            <section className="panel" key={b.id}>
              <h3>
                <FileSpreadsheet />
                {b.name}
              </h3>
              <p>{time(b.updatedAt)}</p>
              <div className="actions bar">
                {edit && (
                  <>
                    <button onClick={async () => set(await load(b.id))}>
                      Open
                    </button>
                    <button
                      title="Rename"
                      onClick={() => {
                        const name = prompt("New name", b.name);
                        if (name) run({ ...b, action: "book", name });
                      }}
                    >
                      <Pencil />
                    </button>
                    <button title="Duplicate" onClick={() => make(b)}>
                      <Copy />
                    </button>
                    <button
                      title={archived ? "Restore" : "Archive"}
                      onClick={() =>
                        run({ ...b, action: "book", archived: !archived })
                      }
                    >
                      <Archive />
                    </button>
                  </>
                )}
                {edit && (
                  <button
                    title="Download"
                    onClick={() => download("", { book: b.id })}
                  >
                    <Download />
                  </button>
                )}
              </div>
            </section>
          ))}
      </div>
    </>
  );
}
function Editor({ book, close }: { book: any; close: () => void }) {
  const { run, download } = useFarm(),
    host = useRef<HTMLIFrameElement>(null),
    api = useRef<any>(null),
    modified = useRef(book.updatedAt),
    last = useRef(""),
    busy = useRef(false);
  const [full, max] = useState(false),
    [status, set] = useState("Loading…"),
    [snapshot, change] = useState(book.snapshot);
  async function save(force = false) {
    if (!api.current || busy.current) return false;
    const data = api.current.save(),
      s = JSON.stringify(data);
    if (!force && last.current === s) return true;
    set("Saving…");
    busy.current = true;
    const res = await run(
      {
        action: "book",
        id: book.id,
        name: book.name,
        snapshot: data,
        updatedAt: modified.current,
        archived: book.archived,
      },
      true,
    );
    busy.current = false;
    if (res) {
      last.current = s;
      modified.current = res.updatedAt;
      set("Saved");
      return true;
    }
    set("Save failed");
    return false;
  }
  useEffect(() => {
    let alive = true;
    const frame = host.current!;
    frame.onload = () => {
      if (alive) {
        const win = frame.contentWindow as any;
        api.current = win.openFarmSheet(
          win.document.getElementById("sheet"),
          JSON.parse(JSON.stringify(snapshot)),
        );
        set("Ready");
      }
    };
    frame.srcdoc =
      '<!doctype html><html><head><link rel="stylesheet" href="/univer.css"><style>html,body,#sheet{width:100%;height:100%;margin:0;overflow:hidden}</style></head><body><div id="sheet"></div><script src="/univer.js"></script></body></html>';
    const timer = setInterval(() => save(), 5000);
    return () => {
      alive = false;
      clearInterval(timer);
      api.current?.dispose();
      api.current = null;
    };
  }, [snapshot]);
  return (
    <div className={full ? "full panel" : "panel"}>
      <div className="actions">
        <button
          onClick={async () => {
            if (await save()) close();
          }}
        >
          <ArrowLeft />
          Back
        </button>
        <b>{book.name}</b>
        <small>{status}</small>
        <span className="spacer" />
        <select
          value=""
          onChange={async (e) => {
            const id = e.target.value;
            if (id && confirm("Load this version as the current workbook?"))
              change(
                (await (await fetch("/api/farm?version&id=" + id)).json())
                  .snapshot,
              );
          }}
        >
          <option value="">Version history</option>
          {book.versions.map((v: any) => (
            <option value={v.id} key={v.id}>
              {time(v.createdAt)} · {v.author}
            </option>
          ))}
        </select>
        <button onClick={() => save(true)}>
          <Save />
          Save
        </button>
        <button
          onClick={async () => {
            if (await save(true)) download("", { book: book.id });
          }}
        >
          <Download />
          Excel
        </button>
        <button onClick={() => max(!full)}>
          <Maximize />
        </button>
      </div>
      <p className="hint">
        Custom workbook · This sheet is independent of posted farm transactions.
      </p>
      <iframe
        title="Workbook"
        className="univer"
        ref={host}
        style={{ width: "100%", height: full ? "86vh" : "70vh" }}
      />
    </div>
  );
}
export function Generator() {
  const { page, d, f, download, preview, c, go, admin } = useFarm();
  const [criteria, refine] = useState<Row>({});
  const [query, search] = useState("");
  const [group, filter] = useState("");
  const [selected, choose] = useState(
      page === "month" ? "monthly" : page === "year" ? "annual" : "sales",
    ),
    [settings, set] = useState<Row>({
      paper: c.paper,
      orientation: c.orientation,
      signature: c.signature,
      summary: "Yes",
    });
  const matches = findReports(group, query);
  const key = matches.some((m) => m.key === selected)
    ? selected
    : matches[0]?.key;
  const source = ["sales", "monthly", "annual"].includes(key)
    ? "sales"
    : [
          "expenses",
          "monthlyExpenses",
          "annualExpenses",
          "purchases",
          "category",
        ].includes(key)
      ? "expenses"
      : "";
  const options = useMemo(() => {
    if (!source) return [];
    const entries = d[source].filter(
      (r) => source === "sales" || (key === "purchases") === !!r.purchase,
    );
    const fields: Row = {
      paymentMode: "Payment mode at entry",
      paymentStatus: "Payment status",
    };
    if (source === "expenses")
      Object.assign(fields, {
        category: "Expense category",
        department: "Department",
      });
    return Object.entries(fields).map(([field, title]) => ({
      field,
      title,
      values: [
        ...new Set(
          entries
            .map((r) =>
              field === "paymentMode"
                ? r.method
                : field === "paymentStatus"
                  ? r.state || r.status
                  : r[field],
            )
            .filter(Boolean),
        ),
      ].sort(),
    }));
  }, [source, d, key]);
  const selection = useMemo(
    () => ({
      ...f,
      ...Object.fromEntries(
        options.map(({ field, values }) => [
          field,
          values.includes(criteria[field]) ? criteria[field] : "",
        ]),
      ),
    }),
    [options, criteria, f],
  );
  const table = useMemo(
    () => (key ? report(d, key, selection) : null),
    [d, key, selection],
  );
  return (
    <div className="panel">
      {page === "generate" && (
        <>
          <div className="heading">
            <div className="actions">
              <input
                type="search"
                aria-label="Search reports"
                placeholder="Search reports…"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Report group"
                value={group}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All report groups</option>
                {Object.keys(reportGroups).map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <small role="status">
                {matches.length} {matches.length === 1 ? "report" : "reports"}
              </small>
              {(group || query) && (
                <button
                  onClick={() => {
                    filter("");
                    search("");
                  }}
                >
                  Clear search
                </button>
              )}
            </div>
            <button onClick={() => go("history")}>
              <History />
              Report history
            </button>
          </div>
          <div className="actions bar">
            <strong>Posted statements</strong>
            <button onClick={() => go("earnings")}>Profit &amp; Loss</button>
            <button onClick={() => go("balanceSheet")}>Balance Sheet</button>
            <button onClick={() => go("cashFlow")}>Cash Flow</button>
            {admin && (
              <button onClick={() => go("payroll")}>Monthly payroll</button>
            )}
          </div>
        </>
      )}
      {!table ? (
        <p>
          No reports match your search. Try another term or clear the filters.
        </p>
      ) : (
        <>
          <div className="actions bar">
            <select
              value={key}
              aria-label="Report type"
              onChange={(e) => choose(e.target.value)}
            >
              {Object.keys(reportGroups).map((label) => {
                const items = matches.filter((m) => m.group === label);
                return items.length ? (
                  <optgroup key={label} label={label}>
                    {items.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.title}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
            {Object.entries({
              paper: ["A4", "A3", "LETTER"],
              orientation: ["Landscape", "Portrait"],
              signature: ["Yes", "No"],
              summary: ["Yes", "No"],
            }).map(([x, a]) => (
              <label key={x}>
                {x}
                <select
                  value={settings[x]}
                  onChange={(e) => set({ ...settings, [x]: e.target.value })}
                >
                  {a.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <Filters detail />
          {!!options.length && (
            <div className="actions bar">
              {options.map(({ field, title, values }) => (
                <select
                  key={field}
                  aria-label={title}
                  value={selection[field]}
                  onChange={(e) =>
                    refine({ ...criteria, [field]: e.target.value })
                  }
                >
                  <option value="">All · {title}</option>
                  {values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
              {options.some(({ field }) => selection[field]) && (
                <button onClick={() => refine({})}>
                  Clear transaction filters
                </button>
              )}
            </div>
          )}
          <div className="actions bar">
            <button
              onClick={() =>
                download(key, { action: "csv", filter: selection })
              }
            >
              CSV
            </button>
            <button
              onClick={() => preview(key, { ...settings, filter: selection })}
            >
              Print via PDF
            </button>
            <button onClick={() => download(key, { filter: selection })}>
              <Download />
              Excel
            </button>
            <button
              onClick={() =>
                download(key, {
                  ...settings,
                  filter: selection,
                  directPDF: true,
                })
              }
            >
              <Download /> Download PDF
            </button>
            <button
              className="primary"
              onClick={() => preview(key, { ...settings, filter: selection })}
            >
              <FileText />
              Preview PDF
            </button>
          </div>
          <DataTable t={table} />
        </>
      )}
    </div>
  );
}
function AuditDetails({ id }: { id: number }) {
  const [detail, set] = useState("");
  return detail ? (
    <pre>{detail}</pre>
  ) : (
    <button
      onClick={async () => {
        try {
          const res = await fetch("/api/farm?audit&id=" + id, {
            cache: "no-store",
          });
          set(JSON.stringify(await res.json(), null, 2));
        } catch {
          set("Unable to read activity");
        }
      }}
    >
      Show changes
    </button>
  );
}
function Activity({
  archives = false,
  version = 0,
}: {
  archives?: boolean;
  version?: number;
}) {
  const { state } = useFarm();
  const [term, search] = useState(""),
    [cursor, move] = useState<number[]>([]),
    [result, show] = useState<any>(),
    [error, fail] = useState(false);
  const after = cursor.at(-1) || 0;
  useEffect(() => {
    const control = new AbortController();
    const timeout = setTimeout(
      async () => {
        try {
          const params = new URLSearchParams({ activity: "", search: term });
          if (archives) params.set("archives", "");
          if (after) params.set("after", String(after));
          const response = await fetch("/api/farm?" + params, {
            cache: "no-store",
            signal: control.signal,
          });
          if (!response.ok) throw Error();
          const page = await response.json();
          if (page.actor !== state.user.id) throw Error();
          if (!control.signal.aborted) {
            show(page);
            fail(false);
          }
        } catch {
          if (!control.signal.aborted) fail(true);
        }
      },
      term ? 250 : 0,
    );
    return () => {
      clearTimeout(timeout);
      control.abort();
    };
  }, [term, archives, after, state.user.id, state.revision, version]);
  return (
    <section className="panel">
      <h3>{archives ? "Backup and restore history" : "Activity history"}</h3>
      {archives && (
        <p>
          Completed server exports and restores only. Verify downloaded files
          separately. Scheduled database snapshots are managed outside the app.
        </p>
      )}
      <input
        type="search"
        aria-label="Search activity"
        placeholder="User, action, target or event ID"
        value={term}
        maxLength={80}
        onChange={(e) => {
          search(e.target.value);
          move([]);
          show(null);
        }}
      />
      {error ? (
        <p role="alert">Could not load activity.</p>
      ) : !result ? (
        <p>Loading activity…</p>
      ) : !result.rows.length ? (
        <p>No matching activity.</p>
      ) : (
        result.rows.map((l: any) => (
          <details key={l.id}>
            <summary>
              #{l.id} · {time(l.createdAt)} · {l.user.name} · {l.action} ·{" "}
              {l.target}
            </summary>
            <AuditDetails id={l.id} />
            {["import", "book"].includes(l.action) &&
              l.target.includes(" · ") && (
                <a
                  href={
                    "/api/farm?attachment&id=" +
                    encodeURIComponent(l.target.split(" · ")[1])
                  }
                >
                  Original file
                </a>
              )}
          </details>
        ))
      )}
      <div className="actions bar">
        <button
          disabled={!cursor.length}
          onClick={() => {
            show(null);
            move(cursor.slice(0, -1));
          }}
        >
          Newer
        </button>
        <button
          disabled={!result?.next || error}
          onClick={() => {
            move([...cursor, result.next]);
            show(null);
          }}
        >
          Older
        </button>
      </div>
    </section>
  );
}
export function Admin() {
  const [version, bump] = useState(0),
    [backing, setBacking] = useState(false);
  const { page, state, run, admin, preview, download, c, notify } = useFarm();
  const [config, set] = useState<Row>(c);
  if (page === "history")
    return (
      <section className="panel">
        {state.history.length === 0 && "No reports yet."}
        {state.history.map((h: any) => (
          <div className="actions list" key={h.id}>
            {h.lockKey && <LockKeyhole />}
            <b>{h.title}</b>
            {h.author} · {time(h.createdAt)}
            <span className="spacer" />
            <button onClick={() => preview("", { id: h.id })}>PDF</button>
            <button onClick={() => download("", { id: h.id })}>Excel</button>
            {admin && h.lockKey && (
              <button
                onClick={() => {
                  if (confirm("Reopen?")) run({ action: "reopen", id: h.id });
                }}
              >
                Reopen
              </button>
            )}
          </div>
        ))}
      </section>
    );
  if (page === "logs" && admin) return <Activity key="logs" />;
  if (!admin) return null;
  if (page === "backup")
    return (
      <section className="panel">
        <h3>Farm records and workbooks</h3>
        <strong>
          {state.backupReady
            ? "Encrypted export available"
            : "Encrypted export unavailable"}{" "}
          ·{" "}
          {state.webRestore && state.backupReady
            ? "Local restore enabled"
            : "Web restore disabled"}
        </strong>
        <p>
          Store backups privately. Restore replaces farm data, reports and
          attachments. Accounts and audit history stay on this installation.
          Only encrypted backups from this installation are accepted.
          {!state.backupReady &&
            " Backup unavailable until a separate key is configured."}
          {!state.webRestore &&
            " Hosted recovery requires an offline administrator review."}
        </p>
        <div className="actions bar">
          <button
            className="primary"
            disabled={!state.backupReady || backing}
            onClick={async () => {
              setBacking(true);
              try {
                const r = await fetch("/api/farm?backup", {
                  cache: "no-store",
                });
                if (!r.ok) throw Error(await r.json());
                const url = URL.createObjectURL(await r.blob());
                saveUrl(url, "Mahadev-" + today() + ".json");
                bump((v) => v + 1);
                notify(
                  "Encrypted archive generated. Check Downloads and store it privately.",
                );
                setTimeout(() => URL.revokeObjectURL(url), 5000);
              } catch (e: any) {
                notify(e.message);
              } finally {
                setBacking(false);
              }
            }}
          >
            <Download />
            Download backup
          </button>
          {state.webRestore && state.backupReady && (
            <label>
              Restore
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  try {
                    const file = e.target.files![0];
                    if (file.size > 4000000) throw Error();
                    const a = JSON.parse(await file.text());
                    if (
                      prompt("Type RESTORE to replace farm data") === "RESTORE"
                    )
                      await run({
                        action: "restore",
                        backup: a,
                      });
                  } catch {
                    notify("Invalid backup");
                  }
                }}
              />
            </label>
          )}
        </div>
        <Activity archives version={version} />
      </section>
    );
  const roles = profiles;
  if (page === "users")
    return (
      <div className="panel">
        <form
          className="actions bar"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            if (
              await run({
                action: "user",
                ...Object.fromEntries(new FormData(form)),
              })
            )
              form.reset();
          }}
        >
          <input name="name" required placeholder="Username" />
          <input
            type="password"
            name="password"
            required
            minLength={12}
            placeholder="12+ character password"
          />
          <select name="role" defaultValue="Viewer">
            {roles.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button className="primary">Create user</button>
        </form>
        {state.users.map((u: any) => (
          <div className="list actions" key={u.id}>
            {u.name} · {u.role}
            {state.user.id !== u.id && (
              <>
                <select
                  value={u.role}
                  onChange={(e) => {
                    if (
                      confirm(
                        "Change " +
                          u.name +
                          " to " +
                          e.target.value +
                          "? This ends their current session.",
                      )
                    )
                      run({ ...u, action: "user", role: e.target.value });
                  }}
                >
                  {roles.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    run({ ...u, action: "user", active: !u.active })
                  }
                >
                  {u.active ? "Disable" : "Enable"}
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    );
  const template = [
    "heading",
    "header",
    "total",
    "font",
    "paper",
    "orientation",
    "signature",
  ];
  return (
    <div className="panel">
      <h3>
        {page === "templates" ? "Report defaults" : "Company preferences"}
      </h3>
      <p>
        INR · Asia/Kolkata · DD-MM-YYYY · kg · Financial year starts in{" "}
        {new Date(
          Date.UTC(2000, (state.period?.month || 4) - 1, 1),
        ).toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}{" "}
        · Moving weighted average
      </p>
      {page === "settings" && <Masters c={config} set={set} />}
      {page === "templates" && <LayoutEditor config={config} set={set} />}
      <div className="settings">
        {Object.keys(defaults)
          .filter(
            (x) =>
              !Object.hasOwn(masters, x) &&
              template.includes(x) === (page === "templates"),
          )
          .map((x) => {
            const opts: Record<string, string[]> = {
              orientation: ["Landscape", "Portrait"],
              paper: ["A4", "A3", "LETTER"],
              signature: ["Yes", "No"],
            };
            const props = {
              value: config[x],
              onChange: (e: any) => set({ ...config, [x]: e.target.value }),
            };
            return (
              <label key={x}>
                {label[x] || x}
                {opts[x] ? (
                  <select {...props}>
                    {opts[x].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...props}
                    type={template.slice(0, 3).includes(x) ? "color" : "text"}
                  />
                )}
              </label>
            );
          })}
      </div>
      <button
        className="primary"
        onClick={() => run({ action: "settings", value: config })}
      >
        Save changes
      </button>
    </div>
  );
}
function LayoutEditor({ config, set }: { config: Row; set: (r: Row) => void }) {
  const { d } = useFarm(),
    [k, choose] = useState("monthly");
  const key = "layout_" + k;
  const cols = report(d, k, { from: today(), to: today() }).cols;
  const layout: { index: number; name: string; width: string }[] = config[key]
    ? JSON.parse(config[key])
    : cols.map((name, index) => ({ index, name, width: "18" }));
  function update(a: typeof layout) {
    set({ ...config, [key]: JSON.stringify(a) });
  }
  return (
    <details>
      <summary>Report columns and widths</summary>
      <select
        className="bar"
        value={k}
        onChange={(e) => choose(e.target.value)}
      >
        {[
          "monthly",
          "monthlyExpenses",
          "expenses",
          "harvest",
          "summary",
          "customer",
          "supplier",
          "wastage",
        ].map((x) => (
          <option key={x} value={x}>
            {names[x]}
          </option>
        ))}
      </select>
      {layout.map((x, i) => (
        <div className="actions" key={x.index}>
          <button
            disabled={!i}
            onClick={() => {
              const a = [...layout];
              a.splice(i, 1);
              a.splice(i - 1, 0, x);
              update(a);
            }}
          >
            ↑
          </button>
          <span>{cols[x.index]}</span>
          <input
            value={x.name}
            onChange={(e) =>
              update(
                layout.map((y) =>
                  x === y ? { ...y, name: e.target.value } : y,
                ),
              )
            }
          />
          <input
            aria-label="Width"
            type="number"
            min="10"
            max="60"
            value={x.width}
            onChange={(e) =>
              update(
                layout.map((y) =>
                  x === y ? { ...y, width: e.target.value } : y,
                ),
              )
            }
          />
        </div>
      ))}
    </details>
  );
}
export function ImportSheet() {
  const { run, raw, notify, go, edit, admin, c } = useFarm();
  const source = useRef<any>(null);
  const [file, set] = useState<File>(),
    [sheet, choose] = useState(""),
    [sheets, load] = useState<Record<string, string[][]>>({}),
    [k, type] = useState("sales"),
    [mapping, map] = useState<Row>({}),
    [date, pick] = useState(today),
    [classification, classify] = useState(""),
    [warning, warn] = useState("");
  if (!edit) return <p>Import requires an accountant or administrator.</p>;
  async function open(f: File) {
    try {
      set(undefined);
      load({});
      classify("");
      if (f.size > 2500000 || !f.name.toLowerCase().endsWith(".xlsx"))
        throw Error("Select an XLSX under 2.5 MB");
      const bytes = await f.arrayBuffer();
      const { b, drawings } = await readSheet(bytes);
      const result: Record<string, string[][]> = Object.create(null),
        warnings = new Set<string>();
      if (drawings)
        warnings.add(
          "Drawing objects omitted from preview. The original attachment is retained.",
        );
      b.eachSheet((s) => {
        const a: string[][] = [];
        if (s.rowCount > 20000 || s.columnCount > 256)
          throw Error("Workbook too large");
        s.eachRow((row) => {
          const cells: string[] = [];
          row.eachCell((cell, j) => {
            let x: any = cell.value;
            if (cell.formula) {
              warnings.add(
                "Only cached formula results are read. Amounts are recalculated.",
              );
              x = cell.result;
            }
            cells[j - 1] =
              x instanceof Date
                ? x.toISOString().slice(0, 10)
                : typeof x === "object"
                  ? cell.text
                  : String(x ?? "").trim();
          });
          a[row.number - 1] = cells;
        });
        result[s.name] = a;
      });
      source.current = b;
      set(f);
      load(result);
      choose(b.worksheets[0].name);
      if (isExpenseSheet(result[b.worksheets[0].name])) type("expenses");
      else if (result[b.worksheets[0].name][1]?.includes("Party Name"))
        type("sales");
      map({});
      warn([...warnings].join(" "));
    } catch (e: any) {
      notify(e.message);
    }
  }
  const matrix = sheets[sheet] || [],
    templateStart = expenseHeaderIndex(matrix),
    template = templateStart >= 0,
    dailyTemplate = templateStart === 1,
    brandedSales =
      matrix[1]?.includes("Party Name") &&
      matrix[0]?.[0]?.includes("Sales Report"),
    cols = [
      ...(k === "sales" ? ["date"] : []),
      ...fields[k]
        .split(" ")
        .filter(
          (x) =>
            !["amount", "pending", "net", "attachment", "sourceRow"].includes(
              x,
            ),
        ),
    ];
  const keys = k === "sales" ? fields.sales.split(" ") : fields[k].split(" ");
  const header = matrix.find((r) =>
    r?.some((x) => /party name|expense category|gross wt/i.test(x)),
  );
  const index = (x: string) => {
    if (
      mapping[x] == null &&
      k === "sales" &&
      header?.some((v) => v === "Party Name")
    ) {
      if (!header.includes("Date") && x === "date") return -1;
      if (x === "batch" || x === "stage")
        return keys.indexOf(x) + (header[0] === "Date" ? 1 : 0);
    }
    if (mapping[x] != null) return +mapping[x];
    const found = header?.findIndex(
      (v) =>
        v?.toLowerCase() === label[x].toLowerCase() ||
        (x === "status" && v === "Payment Status") ||
        (x === "qty" && v === "Quantity"),
    );
    if (found != null && found >= 0) return found;
    if (header?.[0] === "Expense ID") return keys.indexOf(x) + 1;
    return keys.indexOf(x);
  };
  let current = date;
  const errors: string[] = [],
    rows: Row[] = [],
    d: Data = { ...raw, [k]: [...raw[k]] };
  if (matrix[0]?.[0]?.includes("DRAFT - NOT POSTED"))
    errors.push("Private draft export. Resume it in Daily Sales to post it.");
  if (brandedSales && k !== "sales")
    errors.push("Select Daily Sales for this report.");
  if (
    matrix[1]?.includes("Transactions") &&
    matrix[1]?.includes("Average Rate")
  )
    errors.push(
      "Summary totals cannot be imported as transactions. Use a daily sheet.",
    );
  matrix.forEach((a, i) => {
    if ((dailyTemplate || brandedSales) && reportFooter(a)) return;
    if (template) {
      if (i <= templateStart) return;
      if (dailyTemplate && a[0] === "Total" && !a[1]) return;
      if (!dailyTemplate && i >= 506) {
        if (a[1] && /^\d{4}-\d\d-\d\d$/.test(a[1]) && a[6])
          errors.push("Row " + (i + 1) + " · Split templates over 500 entries");
        return;
      }
      try {
        const r = templateRow(a, sheet, i + 1, classification);
        if (!r) return;
        if (k !== "expenses") throw Error("Select Expenses");
        if (
          !dailyTemplate &&
          r.vendor &&
          !raw.suppliers.some((s) => s.name === r.vendor)
        )
          throw Error("Match the firm in Suppliers first");
        const row = clean("expenses", r);
        if (
          d.expenses.some((y) =>
            [
              "date",
              "vendor",
              "bill",
              "category",
              "description",
              "qty",
              "rate",
            ].every((f) => (row[f] || "") === (y[f] || "")),
          )
        )
          throw Error("Duplicate expense");
        d.expenses.push(row);
        rows.push(r);
      } catch (e: any) {
        errors.push("Row " + (i + 1) + " · " + e.message);
      }
      return;
    }
    const first = a.filter(Boolean)[0] || "",
      heading = first.match(/(\d{2}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2})/);
    if (k === "sales" && !a.slice(0, 6).some(Boolean) && !a[8] && !a[10])
      return;
    if (
      (i === 0 || !brandedSales) &&
      /report|daily sales/i.test(first) &&
      heading
    ) {
      if (heading) current = parseDate(heading[1]);
      return;
    }
    if (
      !first ||
      a.some((x) =>
        /^(grand |sub[ -]?)?total\b|^party name$|^expense category$|^gross wt/i.test(
          x,
        ),
      )
    )
      return;
    const r: Row = {
      id: crypto.randomUUID(),
      sourceRow: sheet + "!" + (i + 1),
    };
    for (const x of cols) {
      let v = a[index(x)] || "";
      if (dateFields.includes(x) && known(v) && +v >= 1 && +v < 2958466)
        v = new Date((+v - 25569) * 86400000).toISOString().slice(0, 10);
      r[x] = v;
    }
    r.date ||= current;
    r.batch =
      raw.batches.find((b) => r.batch === b.name + " " + b.room)?.name ||
      r.batch;
    try {
      const x = clean(k, r);
      if (k === "sales") {
        if (!raw.customers.some((p) => p.name === x.party))
          throw Error("Match Party Name in Customers");
        const amount = a[index("amount")];
        if (amount && (!known(amount) || !dec(amount).eq(x.amount)))
          throw Error("Amount does not match quantity × rate");
      }
      if (
        d[k].some((y) =>
          [
            "date",
            "batch",
            "party",
            "stage",
            "qty",
            "rate",
            "vendor",
            "bill",
            "gross",
            "waste",
            "category",
          ].every((z) => x[z] === y[z]),
        )
      )
        throw Error("Duplicate");
      d[k].push(x);
      rows.push(r);
    } catch (e: any) {
      errors.push("Row " + (i + 1) + " · " + e.message);
    }
  });
  return (
    <section className="panel">
      <div className="actions">
        <input
          type="file"
          accept=".xlsx"
          onChange={(e) => e.target.files?.[0] && open(e.target.files[0])}
        />
        <select
          value={k}
          onChange={(e) => {
            type(e.target.value);
            map({});
          }}
        >
          {["sales", "expenses", "harvest"].map((x) => (
            <option key={x} value={x}>
              {names[x]}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => pick(e.target.value)}
        />
        <select
          value={sheet}
          onChange={(e) => {
            choose(e.target.value);
            const next = sheets[e.target.value];
            if (isExpenseSheet(next)) type("expenses");
            else if (next[1]?.includes("Party Name")) type("sales");
            classify("");
            map({});
          }}
        >
          {Object.keys(sheets).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <p>
        Only mapped values are posted. Formatting stays in the original file.{" "}
        {warning}
      </p>
      {file && (
        <>
          <div className="actions bar">
            <button
              onClick={async () => {
                try {
                  const id = crypto.randomUUID(),
                    name = prompt(
                      "Workbook name",
                      file.name.replace(/\.xlsx$/i, ""),
                    );
                  if (!name) return;
                  const snapshot = toSnapshot(source.current, name, id);
                  if (
                    await run({
                      action: "book",
                      id,
                      name,
                      snapshot,
                      file: await fileData(file),
                    })
                  )
                    go("books");
                } catch (e: any) {
                  notify(e.message);
                }
              }}
            >
              <FileSpreadsheet />
              Keep all sheets as a custom workbook
            </button>
            <small>
              Does not post transactions. Check formulas, dates, formatting and
              external references before relying on the copy.
            </small>
          </div>
          <h3>
            {dailyTemplate
              ? "Daily expense sheet · A:I"
              : template
                ? "Monthly expense template · B7:I506"
                : "Map columns to post entries"}
          </h3>
          {template ? (
            <>
              <p>
                Review every row before posting. Amount is recorded as 1 ×
                amount. Payment remains unknown until verified. Split mixed
                classifications into separate files.
              </p>
              <select
                value={classification}
                onChange={(e) => classify(e.target.value)}
              >
                <option value="">
                  Select classification for these entries
                </option>
                {choices("expenses").treatment.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              {admin && sheets["Dropdown Lists"] && (
                <button
                  onClick={() => {
                    const value = { ...c };
                    for (const [j, key] of [
                      "category",
                      "expenseType",
                      "method",
                    ].entries()) {
                      const names = values(c[key]),
                        used = new Set(
                          [...names, ...values(c["inactive_" + key])].map(norm),
                        );
                      for (const row of sheets["Dropdown Lists"]) {
                        const v = row?.[j]?.trim();
                        if (v && !used.has(norm(v))) {
                          if (v.includes(","))
                            return notify("Review commas in dropdown names");
                          names.push(v);
                          used.add(norm(v));
                        }
                      }
                      value[key] = names.join(",");
                    }
                    if (
                      confirm(
                        "Merge category, type and payment lists into company settings? No entries will be posted.",
                      )
                    )
                      run({ action: "settings", value });
                  }}
                >
                  Merge dropdown lists
                </button>
              )}
            </>
          ) : (
            <div className="settings mapping">
              {cols.map((x) => (
                <label key={x}>
                  {label[x]}
                  <select
                    value={index(x)}
                    onChange={(e) => map({ ...mapping, [x]: e.target.value })}
                  >
                    <option value="-1">Skip</option>
                    {Array.from(
                      {
                        length: Math.max(
                          22,
                          ...Array.from(matrix, (r) => r?.length || 0),
                        ),
                      },
                      (_, i) => (
                        <option key={i} value={i}>
                          {String.fromCharCode(65 + i)} · {header?.[i]}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              ))}
            </div>
          )}
          <div className="scroll">
            <table>
              <tbody>
                {(template
                  ? matrix
                      .slice(templateStart, dailyTemplate ? undefined : 506)
                      .filter(
                        (a, i) =>
                          i === 0 ||
                          (!reportFooter(a) && a.slice(1, 9).some(Boolean)),
                      )
                  : matrix.slice(0, 10)
                ).map((a, i) => (
                  <tr key={i}>
                    {Array.from(a, (x, j) => (
                      <td key={j}>{x}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions bar">
            {rows.length} valid · {errors.length} rejected
            {errors.length > 0 && (
              <button
                onClick={() =>
                  saveUrl(
                    URL.createObjectURL(new Blob([errors.join("\n")])),
                    "errors.txt",
                  )
                }
              >
                Error report
              </button>
            )}
            <button
              className="primary"
              disabled={
                !rows.length || !!errors.length || sheet === "Dropdown Lists"
              }
              onClick={async () => {
                if (
                  confirm("Post " + rows.length + " entries?") &&
                  (await run({
                    action: "import",
                    k,
                    rows,
                    file: await fileData(file),
                  }))
                )
                  go(k);
              }}
            >
              Confirm import
            </button>
          </div>
          <pre>{errors.slice(0, 10).join("\n")}</pre>
        </>
      )}
    </section>
  );
}
