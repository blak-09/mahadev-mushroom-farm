import { readSheet } from "../lib/read-sheet";
import { Masters } from "./masters";
import { masters, values, norm } from "../lib/masters";
import { isExpenseSheet, templateRow } from "../lib/expense-sheet";
import { choices } from "../lib/farm";
import { useEffect, useRef, useState } from "react";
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
  const { page, d, f, download, preview, c } = useFarm();
  const [key, choose] = useState(
      page === "month" ? "monthly" : page === "year" ? "annual" : "sales",
    ),
    [settings, set] = useState<Row>({
      paper: c.paper,
      orientation: c.orientation,
      signature: c.signature,
      summary: "Yes",
    });
  const table = report(d, key, f);
  return (
    <div className="panel">
      <div className="actions bar">
        <select
          value={key}
          aria-label="Report type"
          onChange={(e) => choose(e.target.value)}
        >
          {Object.entries(names).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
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
      <div className="actions bar">
        <button onClick={() => download(key)}>
          <Download />
          Excel
        </button>
        <button onClick={() => download(key, { ...settings, directPDF: true })}>
          <Download /> Download PDF
        </button>
        <button className="primary" onClick={() => preview(key, settings)}>
          <FileText />
          Preview PDF
        </button>
      </div>
      <DataTable t={table} />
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
export function Admin() {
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
  if (page === "logs")
    return (
      <div className="panel">
        {state.logs.length === 0 && "No activity yet."}
        {state.logs.map((l: any) => (
          <details key={l.id}>
            <summary>
              {time(l.createdAt)} · {l.user.name} · {l.action} · {l.target}
            </summary>
            <AuditDetails id={l.id} />
            {(l.action === "import" ||
              (l.action === "book" && l.target.includes(" · "))) && (
              <a href={"/api/farm?attachment&id=" + l.target.split(" · ")[1]}>
                Original file
              </a>
            )}
          </details>
        ))}
      </div>
    );
  if (!admin) return null;
  if (page === "backup")
    return (
      <section className="panel">
        <h3>Farm records and workbooks</h3>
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
            disabled={!state.backupReady}
            onClick={async () => {
              try {
                const r = await fetch("/api/farm?backup", {
                  cache: "no-store",
                });
                if (!r.ok) throw Error(await r.json());
                const url = URL.createObjectURL(await r.blob());
                saveUrl(url, "Mahadev-" + today() + ".json");
                setTimeout(() => URL.revokeObjectURL(url), 5000);
              } catch (e: any) {
                notify(e.message);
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
      </section>
    );
  const roles = ["Administrator", "Accountant", "Viewer"];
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
          <select name="role">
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
                  onChange={(e) =>
                    run({ ...u, action: "user", role: e.target.value })
                  }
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
      <p>INR · Asia/Kolkata · DD-MM-YYYY · kg · April–March</p>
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
      map({});
      warn([...warnings].join(" "));
    } catch (e: any) {
      notify(e.message);
    }
  }
  const matrix = sheets[sheet] || [],
    template = isExpenseSheet(matrix),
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
  matrix.forEach((a, i) => {
    if (template) {
      if (i < 6) return;
      if (i >= 506) {
        if (a[1] && /^\d{4}-\d\d-\d\d$/.test(a[1]) && a[6])
          errors.push("Row " + (i + 1) + " · Split templates over 500 entries");
        return;
      }
      try {
        const r = templateRow(a, sheet, i + 1, classification);
        if (!r) return;
        if (k !== "expenses") throw Error("Select Expenses");
        if (r.vendor && !raw.suppliers.some((s) => s.name === r.vendor))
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
    if (/report|daily sales/i.test(first)) {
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
        if (amount && (!known(amount) || Number(amount) !== Number(x.amount)))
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
            {template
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
                      .slice(5, 506)
                      .filter((a, i) => i === 0 || a.slice(1, 9).some(Boolean))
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
