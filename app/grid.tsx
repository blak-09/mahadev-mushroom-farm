import { useEffect, useState, useRef } from "react";
import {
  Save,
  Plus,
  Trash2,
  FileText,
  Download,
  LockKeyhole,
  Maximize,
  Copy,
  Undo2,
  Redo2,
  Upload,
  FolderOpen,
} from "lucide-react";
import { useFarm, fileData } from "./context";
import {
  fields,
  label,
  names,
  Row,
  fmt,
  today,
  shift,
  dec,
  sum,
  net,
  known,
  choices,
  dateFields,
  parseDate,
  ratio,
  money,
  NA,
  books,
  models,
  enrich,
} from "../lib/farm";
import { report, Table, filterData, metrics } from "../lib/reports";
import { salesSummary, packs } from "../lib/summary";
import { Filters } from "./workspace";
const daily = ["sales", "expenses", "harvest"];
function usePager(count: number, reset: string) {
  const [index, set] = useState(0),
    size = 50,
    last = Math.max(0, Math.ceil(count / size) - 1),
    at = Math.min(index, last);
  useEffect(() => set(0), [reset]);
  const pager =
    last > 0 ? (
      <div className="actions bar">
        <button disabled={!at} onClick={() => set(at - 1)}>
          Previous
        </button>
        <span>
          Rows {at * size + 1}–{Math.min((at + 1) * size, count)} of {count} ·
          Totals include all pages
        </span>
        <button disabled={at === last} onClick={() => set(at + 1)}>
          Next
        </button>
      </div>
    ) : null;
  return { pager, start: at * size, size, setPage: set };
}
export function DataTable({ t }: { t: Table }) {
  const { pager, start, size } = usePager(
    t.rows.length,
    t.title + t.from + t.to,
  );
  return (
    <div className="scroll">
      {pager}
      <table className={"official " + t.key}>
        <thead>
          <tr>
            <th colSpan={t.cols.length}>{t.title}</th>
          </tr>
          <tr>
            {t.cols.map((x, i) => (
              <th key={i}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.slice(start, start + size).map((r, i) => (
            <tr
              key={i}
              className={
                t.key === "csr" &&
                ["Nil", "0"].includes(r[t.cols.indexOf("Gross Wt.")])
                  ? "nil"
                  : ""
              }
            >
              {r.map((x, j) => (
                <td className={known(x) ? "right" : ""} key={j}>
                  {x}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {t.totals.length > 0 && (
          <tfoot>
            <tr>
              {t.totals.map((x, i) => (
                <td key={i}>{x}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {!t.rows.length && <p className="blank">No matching records</p>}
    </div>
  );
}
function Tabs() {
  const { page, go, raw, f, setF } = useFarm();
  const items = Object.values(books).find((a) => a.includes(page));
  return (
    <div className="sheetTabs">
      {items?.map((x) => (
        <button
          className={page === x && !f.batch ? "active" : ""}
          key={x}
          onClick={() => (x === "csr" ? setF({ ...f, batch: "" }) : go(x))}
        >
          {x === "csr" ? "Combined CSR" : names[x]}
        </button>
      ))}
      {page === "csr" &&
        raw.batches.map((b) => (
          <button
            key={b.id}
            className={f.batch === b.name ? "active" : ""}
            onClick={() => setF({ ...f, batch: b.name })}
          >
            CSR {b.name} {b.room}
          </button>
        ))}
    </div>
  );
}
export function TableView() {
  const { page: k, d, f, go, download, preview } = useFarm(),
    t = report(d, k, f),
    m = metrics(filterData(d, f)),
    a = salesSummary(filterData(d, f).sales);
  return (
    <div className="panel">
      <Filters detail />
      <div className="actions bar">
        {k === "monthly" && (
          <span>
            Average rate {money(m.average)} / kg · Sales {money(m.revenue)}
          </span>
        )}
        <span className="spacer" />
        {k === "inventory" && (
          <button onClick={() => go("stock")}>
            <Plus />
            Stock movement
          </button>
        )}
        <button onClick={() => download(k)}>
          <Download />
          Excel
        </button>
        <button className="primary" onClick={() => preview(k)}>
          <FileText />
          Preview PDF
        </button>
      </div>
      {k === "monthly" && a.best && (
        <div className="actions bar">
          <b>Highest</b>
          {fmt(a.best.name)} · {money(a.best.total)} <b>Lowest</b>
          {fmt(a.low!.name)} · {money(a.low!.total)} <b>Top customer</b>
          {a.party.name} <b>Top batch</b>
          {a.batch.name}
        </div>
      )}
      <DataTable t={t} />
      <Tabs />
      {["batch", "room", "stage"].includes(k) && f[k] && (
        <>
          <div className="actions bar">
            <h3>{f[k]} · History</h3>
            <button onClick={() => go("csr")}>Open CSR</button>
          </div>
          {["harvest", "sales", ...(k === "stage" ? [] : ["expenses"])].map(
            (x) => (
              <details key={x}>
                <summary>{names[x]}</summary>
                <DataTable t={report(d, x, f)} />
              </details>
            ),
          )}
        </>
      )}
    </div>
  );
}
export function Grid() {
  const {
    page: k,
    day,
    setDay,
    raw,
    c,
    run,
    download,
    preview,
    notify,
    admin,
    edit,
    state,
    go,
    setF,
    f,
  } = useFarm();
  const isDay = daily.includes(k),
    invoice = ["sales", "expenses"].includes(k),
    cols = fields[k].split(" "),
    lock = state.history.find((h: any) => h.lockKey === k + ":" + day),
    locked = !edit || (!!lock && isDay);
  const list = raw[k].filter((r) => !isDay || r.date === day);
  function blank(): Row {
    const r: Row = { id: crypto.randomUUID() };
    if (isDay || cols.includes("date")) r.date = day;
    return r;
  }
  function original() {
    return [
      ...list.map((r) => {
        const a = { ...r };
        if (k === "harvest")
          for (const x of ["gross", "waste"])
            if (a[x + "State"] !== "Number") a[x] = a[x + "State"];
        return a;
      }),
      ...Array.from({ length: locked ? 0 : isDay ? 8 : 4 }, blank),
    ];
  }
  const baseline = new Map(list.map((r) => [r.id, r]));
  function changed(r: Row) {
    const old = baseline.get(r.id);
    return (
      !old ||
      cols.some((x) => {
        if (auto(x)) return false;
        const prev =
          k === "harvest" &&
          ["gross", "waste"].includes(x) &&
          old[x + "State"] !== "Number"
            ? old[x + "State"]
            : old[x];
        return (prev || "") !== (r[x] || "");
      })
    );
  }
  const [extra, toggle] = useState(false),
    [rows, set] = useState<Row[]>(original),
    [dirty, mark] = useState(false),
    [active, focus] = useState([0, 0]),
    [busy, loading] = useState(false),
    [saved, status] = useState(""),
    [full, max] = useState(false);
  const undo = useRef<Row[][]>([]),
    redo = useRef<Row[][]>([]),
    container = useRef<HTMLDivElement>(null);
  const filter = { from: day, to: day };
  const draftKey =
    "draft:" + state.user.id + ":" + k + ":" + (isDay ? day : "all");
  useEffect(() => {
    set(original());
    mark(false);
    status("");
    undo.current = [];
    redo.current = [];
    focus([0, 0]);
    let alive = true;
    if (!locked)
      fetch("/api/farm?draft=" + encodeURIComponent(draftKey))
        .then((r) => r.json())
        .then((a) => {
          if (alive && a?.rows && a?.revision === state.revision) {
            status("Draft available");
            if (confirm("Restore your saved draft?")) {
              if (a.partial) {
                const changes = new Map<string, Row>(
                  a.rows.map((r: Row) => [r.id, r]),
                );
                const base = original();
                set([
                  ...base
                    .slice(0, list.length)
                    .map((r) => changes.get(r.id) || r),
                  ...a.rows.filter((r: Row) => !baseline.has(r.id)),
                  ...base.slice(list.length),
                ]);
              } else set(a.rows);
              mark(true);
            }
          }
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [day, lock?.id]);
  useEffect(() => {
    if (!dirty || busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    const id = setTimeout(async () => {
      const pending = rows.filter(
        (r) => changed(r) && (baseline.has(r.id) || filled(r)),
      );
      const ok = await run(
        { action: "draft", key: draftKey, rows: pending, partial: true },
        true,
      );
      status(ok ? "Draft saved" : "Draft not saved");
    }, 600);
    return () => {
      clearTimeout(id);
      window.removeEventListener("beforeunload", warn);
    };
  }, [rows, dirty, busy]);
  function update(a: Row[]) {
    undo.current.push(rows);
    if (undo.current.length > 80) undo.current.shift();
    redo.current = [];
    set(a);
    mark(true);
    status("Editing…");
  }
  function back(revert = true) {
    const from = revert ? undo : redo,
      to = revert ? redo : undo;
    if (from.current.length) {
      to.current.push(rows);
      set(from.current.pop()!);
      mark(true);
    }
  }
  const auto = (x: string) =>
    x === "net" || x === "pending" || (x === "amount" && invoice);
  function write(a: Row[], i: number, x: string, v: string) {
    if (!x || auto(x)) return;
    while (!a[i]) a.push(blank());
    const r = { ...a[i], [x]: v };
    if (x === "party")
      r.address = raw.customers.find((y) => y.name === v)?.address || "";
    if (x === "batch") {
      const b = raw.batches.find(
        (y) => y.name === v || y.name + " " + y.room === v,
      );
      if (b) {
        r.batch = b.name;
        if (cols.includes("item")) r.item = b.item;
        if (cols.includes("stage")) r.stage = b.stage;
        if (cols.includes("room")) r.room = b.room;
      }
    }
    if (x === "status" && ["Paid", "Unpaid", "Unknown"].includes(v))
      r.initial = "";
    if (x === "status" && ["Paid", "Partially Paid"].includes(v)) toggle(true);
    a[i] = r;
  }
  function change(i: number, x: string, v: string) {
    const a = rows.slice();
    write(a, i, x, v);
    update(a);
  }
  const enriched = enrich(raw),
    invoices = [...enriched.sales, ...enriched.expenses];
  const choicesFor: Record<string, string[]> = {
    ...choices(k),
    party: raw.customers.map((x) => x.name),
    vendor: raw.suppliers.map((x) => x.name),
    batch: raw.batches.map((x) => x.name),
    room: raw.rooms.map((x) => x.name),
    invoice: invoices.map((x) => x.id),
  };
  for (const x of [
    "category",
    "method",
    "packing",
    "item",
    "stage",
    "destination",
  ])
    choicesFor[x] = c[x === "destination" ? "method" : x]
      .split(",")
      .map((s) => s.trim());
  const filled = (r: Row) =>
    cols.some((x) => !auto(x) && x !== "date" && !!r[x]);
  const receipts = Map.groupBy(raw.payments, (p) => p.invoice);
  const calc = rows.map((r) => {
    const a = { ...r };
    if (invoice) {
      a.amount =
        known(r.qty) && known(r.rate) ? dec(r.qty).mul(r.rate).toFixed(2) : "";
      const later = sum(receipts.get(r.id) || [], "amount");
      if (r.status === "Paid") a.initial = a.amount;
      a.pending =
        (r.status && r.status !== "Unknown") || +later
          ? net(net(a.amount, a.initial || "0"), later)
          : "";
    }
    if (k === "harvest")
      a.net = filled(r)
        ? net(
            r.gross === "Nil" ? "0" : r.gross,
            r.waste === "Nil" ? "0" : r.waste,
          )
        : "";
    return a;
  });
  const valid = calc.filter(filled);
  const { pager, start, size, setPage } = usePager(calc.length, k + day);
  async function save() {
    if (!valid.length) return notify("Enter at least one row");
    const ids = new Set(valid.map((r) => r.id));
    if (list.some((x) => !ids.has(x.id)))
      return notify("Use the trash icon to delete saved rows.");
    const edits = rows.filter((r) => ids.has(r.id) && changed(r));
    if (edits.length > 4000)
      return notify("Save a maximum of 4,000 changed rows at once.");
    if (!edits.length) {
      mark(false);
      status("Up to date");
      return;
    }
    loading(true);
    const a = await run({ action: "save", k, rows: edits, draftKey });
    if (a) {
      mark(false);
      status("Saved");
      undo.current = [];
      redo.current = [];
    }
    loading(false);
  }
  useEffect(() => {
    focus([start, 0]);
  }, [start]);
  const [i, j] = active,
    x = cols[j],
    selectId = String.fromCharCode(65 + j) + (i + 3);
  const title =
    k === "sales"
      ? "Sales Report :- " + fmt(day)
      : names[k] + (isDay ? " · " + fmt(day) : "");
  return (
    <section className={"panel sheet " + (full ? "full" : "")} ref={container}>
      <div className="actions">
        {isDay && (
          <input
            type="date"
            aria-label="Report date"
            value={day}
            onChange={(e) => {
              if (
                e.target.value &&
                (!dirty || confirm("Leave this sheet and switch dates?"))
              )
                setDay(e.target.value);
            }}
          />
        )}
        {!locked && (
          <>
            <button
              title="Undo"
              disabled={!undo.current.length}
              onClick={() => back()}
            >
              <Undo2 />
            </button>
            <button
              title="Redo"
              disabled={!redo.current.length}
              onClick={() => back(false)}
            >
              <Redo2 />
            </button>
            <button
              onClick={() => {
                update([...rows, blank()]);
                setPage(Math.floor(rows.length / size));
                focus([rows.length, 0]);
              }}
            >
              <Plus />
              Row
            </button>
            {isDay && (
              <button
                title="Copy yesterday’s structure"
                onClick={() => {
                  const a = raw[k]
                    .filter((r) => r.date === shift(day, -1))
                    .map((r) => ({
                      ...blank(),
                      ...Object.fromEntries(
                        [
                          "batch",
                          "item",
                          "room",
                          "stage",
                          "party",
                          "vendor",
                          "category",
                          "address",
                          "packing",
                          "unit",
                          "treatment",
                        ].map((x) => [x, r[x] || ""]),
                      ),
                    }));
                  if (a.length)
                    update([
                      ...rows.filter(filled),
                      ...a,
                      ...rows.filter((r) => !filled(r)),
                    ]);
                  else notify("No rows yesterday");
                }}
              >
                <Copy />
              </button>
            )}
            <button
              className="primary"
              disabled={busy || !dirty}
              onClick={save}
            >
              <Save />
              Save
            </button>
          </>
        )}
        <small>
          {locked
            ? "Read only"
            : dirty
              ? saved || "Editing…"
              : saved || "Up to date"}
        </small>
        <span className="spacer" />
        {isDay && edit && (!lock || admin) && (
          <button
            disabled={dirty}
            onClick={async () => {
              if (
                confirm(
                  lock
                    ? "Reopen this finalized report?"
                    : "Finalize and lock this date?",
                )
              )
                await run(
                  lock
                    ? { action: "reopen", id: lock.id }
                    : { action: "finalize", k, date: day },
                );
            }}
          >
            <LockKeyhole />
            {lock ? "Reopen" : "Finalize"}
          </button>
        )}
        <button
          disabled={dirty}
          onClick={() => download(k, isDay ? { filter, id: lock?.id } : {})}
        >
          <Download />
          Excel
        </button>
        <button
          disabled={dirty}
          onClick={() => preview(k, isDay ? { filter, id: lock?.id } : {})}
        >
          <FileText />
          PDF
        </button>
        <button onClick={() => max(!full)} title="Full screen">
          <Maximize />
        </button>
      </div>
      {k === "sales" && (
        <div className="actions bar">
          <b>{sum(valid, "qty")} kg</b>
          <b>{money(sum(valid, "amount"))}</b>
          <span>{packs(valid)}</span>
          <span className="spacer" />
          <button onClick={() => toggle(!extra)}>
            {extra ? "Hide" : "Show"} payment details
          </button>
        </div>
      )}
      {pager}
      <div className="formula">
        <span>{selectId}</span>
        <em>fx</em>
        <input
          aria-label="Formula bar"
          disabled={locked || auto(x)}
          value={
            x === "amount" && invoice
              ? "=ROUND(" +
                (k === "sales" ? "H" + (i + 3) + "*I" : "G" + (i + 3) + "*I") +
                (i + 3) +
                ",2)"
              : calc[i]?.[x] || ""
          }
          onChange={(e) => change(i, x, e.target.value)}
        />
      </div>
      <div className="scroll gridbox">
        <table
          className={"gridTable " + k + (extra ? " expanded" : "")}
          onKeyDown={(e) => {
            if (e.ctrlKey && ["z", "y"].includes(e.key)) {
              e.preventDefault();
              back(e.key === "z");
            }
            const move: Record<string, number[]> = {
              Enter: [1, 0],
              ArrowDown: [1, 0],
              ArrowUp: [-1, 0],
              ArrowLeft: [0, -1],
              ArrowRight: [0, 1],
            };
            if (
              move[e.key] &&
              !e.altKey &&
              (e.target as HTMLElement).tagName !== "SELECT"
            ) {
              e.preventDefault();
              const [di, dj] = move[e.key];
              container.current
                ?.querySelector<HTMLElement>(
                  '[data-pos="' + (i + di) + "-" + (j + dj) + '"]',
                )
                ?.focus();
            }
          }}
          onPaste={(e) => {
            if (locked) return;
            const s = e.clipboardData.getData("text/plain");
            if (!/[\t\n]/.test(s)) return;
            e.preventDefault();
            const a = rows.slice();
            s.replace(/\r/g, "")
              .trimEnd()
              .split("\n")
              .forEach((line, n) =>
                line
                  .split("\t")
                  .forEach((v, m) =>
                    write(a, i + n, cols[j + m], parseDate(v.trim())),
                  ),
              );
            update(a);
          }}
        >
          <thead>
            <tr>
              <th />
              {cols.map((x, j) => (
                <th key={x}>{String.fromCharCode(65 + j)}</th>
              ))}
              <th />
            </tr>
            <tr>
              <th>1</th>
              <th colSpan={k === "sales" && !extra ? 11 : cols.length}>
                {title}
              </th>
              <th />
            </tr>
            <tr>
              <th>2</th>
              {cols.map((x) => (
                <th key={x}>
                  {x === "status" && invoice
                    ? "Payment Status"
                    : x === "qty" && k !== "sales"
                      ? "Quantity"
                      : label[x]}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {calc.slice(start, start + size).map((r, offset) => {
              const i = start + offset;
              return (
                <tr key={r.id}>
                  <th title={r.id}>{i + 3}</th>
                  {cols.map((x, j) => {
                    const v = r[x] || "",
                      props = {
                        "aria-label": label[x] + " " + (i + 3),
                        "data-pos": i + "-" + j,
                        onFocus: () => focus([i, j]),
                        value: v,
                        disabled: locked || auto(x),
                        onChange: (e: any) => change(i, x, e.target.value),
                      };
                    return (
                      <td key={x} className={auto(x) ? "computed" : ""}>
                        {x === "attachment" ? (
                          <div className="actions">
                            {v && (
                              <a href={"/api/farm?attachment&id=" + v}>Bill</a>
                            )}
                            {!locked && (
                              <label>
                                <Upload size={16} />
                                <input
                                  hidden
                                  type="file"
                                  accept=".png,.jpg,.jpeg,.pdf"
                                  onChange={async (e) => {
                                    try {
                                      const a = await run(
                                        {
                                          action: "attachment",
                                          file: await fileData(
                                            e.target.files![0],
                                          ),
                                        },
                                        true,
                                      );
                                      if (a) change(i, x, a.id);
                                    } catch (e: any) {
                                      notify(e.message);
                                    }
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        ) : choicesFor[x] &&
                          !["packing", "item", "category", "stage"].includes(
                            x,
                          ) ? (
                          <select {...props}>
                            <option value="">—</option>
                            {choicesFor[x].map((y) => {
                              const b = raw.batches.find((b) => b.name === y),
                                p = invoices.find((r) => r.id === y);
                              return (
                                <option key={y} value={y}>
                                  {x === "batch"
                                    ? y + " " + b?.room
                                    : x === "invoice"
                                      ? y.slice(0, 8) +
                                        " · " +
                                        (p?.party || p?.vendor || "Expense") +
                                        " · " +
                                        money(p?.amount)
                                      : y}
                                </option>
                              );
                            })}
                          </select>
                        ) : (
                          <input
                            {...props}
                            type={dateFields.includes(x) ? "date" : "text"}
                            list={choicesFor[x] ? "options" + x : undefined}
                            style={{ textAlign: known(v) ? "right" : "left" }}
                          />
                        )}
                      </td>
                    );
                  })}
                  <td>
                    {!locked && (
                      <button
                        title="Delete row"
                        onClick={async () => {
                          if (raw[k].some((x) => x.id === r.id)) {
                            if (
                              !confirm("Remove this saved record?") ||
                              !(await run({ action: "delete", k, id: r.id }))
                            )
                              return;
                          }
                          const a = rows.filter((x) => x.id !== r.id);
                          set(a);
                          undo.current = [];
                          focus([0, 0]);
                        }}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th>Σ</th>
              {cols.map((x, i) => (
                <td key={x} className={x}>
                  {i === 0
                    ? "Total"
                    : x === "boxes" &&
                        valid.some(
                          (r) => r.boxes && !known(r.boxes) && r.boxes !== "NA",
                        )
                      ? "Mixed"
                      : valid.length &&
                          [
                            "boxes",
                            "qty",
                            "amount",
                            "gross",
                            "waste",
                            "net",
                            "pending",
                          ].includes(x)
                        ? sum(
                            valid.map((r) => ({
                              ...r,
                              [x]: r[x] === "Nil" ? "0" : r[x],
                            })),
                            x,
                            ["gross", "waste", "net", "pending"].includes(x),
                          )
                        : ""}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {Object.entries(choicesFor).map(([x, a]) => (
        <datalist key={x} id={"options" + x}>
          {a.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ))}
      <Tabs />
      <p className="hint">
        {k === "sales"
          ? "Average rate " +
            money(ratio(sum(valid, "amount"), sum(valid, "qty"))) +
            " / kg · "
          : ""}
        {locked
          ? "This sheet is read only."
          : "Paste from Excel or type in a cell. Save posts all filled rows. Drafts are excluded from totals outside this sheet."}
      </p>
      {["rooms", "batches", "flush", "customers", "suppliers"].includes(k) && (
        <div className="actions bar">
          {list.map((r) => {
            const [report, x] = (
              {
                rooms: ["room", "room"],
                batches: ["batch", "batch"],
                flush: ["stage", "stage"],
                customers: ["customer", "party"],
                suppliers: ["supplier", "vendor"],
              } as Record<string, string[]>
            )[k];
            return (
              <button
                key={r.id}
                onClick={() => {
                  setF({
                    from: "1900-01-01",
                    to: today(),
                    [x]: r.name || r.stage,
                  });
                  go(report);
                }}
              >
                {r.name || r.stage} · View report
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
