import { InlineMasters } from "./inline-masters";
import { isRetired, isRawMaterial, norm } from "../lib/masters";
import { SaleActions, ExpenseReview } from "./row-actions";
import { posted, dueExpenses } from "../lib/workflows";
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
  inventory,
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
import { agingReport, outstanding } from "../lib/outstanding";
import {
  cashDocuments,
  report,
  Table,
  filterData,
  metrics,
} from "../lib/reports";
import { masters, available, rateFor } from "../lib/masters";
import { expenseKeys, expenseHeaders } from "../lib/expense-sheet";
import { salesSummary, packs, packTotal } from "../lib/summary";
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
  const { go } = useFarm();
  const source =
    t.key === "monthly"
      ? "sales"
      : t.key === "monthlyExpenses"
        ? "expenses"
        : "";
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
                  {source && j === 0 && /^\d{2}-\d{2}-\d{4}$/.test(x) ? (
                    <button
                      type="button"
                      title={"Open " + names[source] + " · " + x}
                      style={{
                        padding: 0,
                        border: 0,
                        background: "transparent",
                        color: "inherit",
                        font: "inherit",
                        textDecoration: "underline",
                      }}
                      onClick={() => go(source, parseDate(x))}
                    >
                      {x}
                    </button>
                  ) : (
                    x
                  )}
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
function PhysicalCount() {
  const { raw, run, admin } = useFarm();
  const [key, select] = useState(""),
    [counted, count] = useState(""),
    [busy, wait] = useState(false);
  if (!admin) return null;
  const balances = inventory(enrich(raw, today())).filter((r) =>
    known(r.balance),
  );
  const p = balances.find((r) => r.key === key);
  const diff = p && known(counted) ? dec(counted).minus(p.balance) : null;
  return (
    <details>
      <summary>Reconcile physical stock · {fmt(today())}</summary>
      <form
        className="settings"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            !p ||
            !diff ||
            busy ||
            diff.eq(0) ||
            !confirm(
              "Approve adjustment of " +
                diff.toString() +
                " " +
                p.unit +
                " for " +
                p.item +
                "?",
            )
          )
            return;
          const form = e.currentTarget;
          const entry = {
            ...Object.fromEntries(new FormData(form)),
            id: crypto.randomUUID(),
            date: today(),
            key,
            counted,
          };
          wait(true);
          try {
            if (await run({ action: "countStock", entry })) {
              form.reset();
              select("");
              count("");
            }
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          Stock balance
          <select
            value={key}
            required
            onChange={(e) => {
              select(e.target.value);
              count("");
            }}
          >
            <option value="">Choose stock</option>
            {balances.map((r) => (
              <option value={r.key} key={r.key}>
                {r.item} · {r.batch || "General"} · {r.balance} {r.unit}
              </option>
            ))}
          </select>
        </label>
        <label>
          Physical count
          <input
            required
            inputMode="decimal"
            value={counted}
            onChange={(e) => count(e.target.value)}
          />
        </label>
        {diff?.gt(0) && (
          <label>
            Unit cost of excess (INR)
            <input name="unitCost" inputMode="decimal" />
          </label>
        )}
        <label>
          Reason
          <input name="notes" required />
        </label>
        <button disabled={busy || !diff || diff.eq(0)} className="primary">
          Approve adjustment {diff?.toString()}
        </button>
      </form>
    </details>
  );
}
export function TableView() {
  const { page: k, d, f, go, download, preview } = useFarm(),
    t = report(d, k, f),
    m = metrics(filterData(d, f)),
    a = salesSummary(filterData(d, f).sales);
  return (
    <div className="panel">
      {k === "inventory" && (
        <>
          <PhysicalCount />
          <p>
            Moving weighted average by batch, item and unit. Missing costs
            remain unknown. Expiry assumes earliest dates are used first.
          </p>
        </>
      )}
      {k === "batchCosts" && (
        <p>
          Batch lifetime through {fmt(f.to)}. Yield compares accepted kg with
          target. Estimated margin uses net sales less cost of goods sold. Costs
          include allocated materials and approved batch expenses.
        </p>
      )}
      {k === "wastage" && (
        <p>
          Harvest rejection is excluded before stocking. Record later losses in
          Inventory Movements using Wastage.
        </p>
      )}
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
        <button onClick={() => download(k, { directPDF: true })}>
          <Download /> Download PDF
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
function PartyHistory({ party, buyer }: { party: Row; buyer: boolean }) {
  const { raw, c } = useFarm(),
    to = today(),
    d = enrich(raw, to),
    key = buyer ? "party" : "vendor",
    kind = buyer ? "receivables" : "payables",
    f = { from: "1900-01-01", to, [key]: party.name };
  const docs = d[buyer ? "sales" : "expenses"].filter(
    (x) => x[key] === party.name,
  );
  const purchases = docs.filter((x) => buyer || x.purchase);
  const latest = purchases
    .filter((x) => !x.returnOf)
    .map((x) => x.date)
    .sort()
    .at(-1);
  const cash = cashDocuments(d, buyer ? "In" : "Out").filter(
    (x) => x.counterparty === party.name,
  );
  const credits = cashDocuments(d, buyer ? "Out" : "In").filter(
    (x) => x.returnOf && x[key] === party.name,
  );
  const unpaid = outstanding(d, kind, f);
  return (
    <section>
      <div className="actions bar">
        <strong>
          {party.name} · {isRetired(c, key, party.name) ? "Inactive" : "Active"}
        </strong>
        <small>ID {party.id}</small>
        <span>
          {buyer ? "Sales" : "Purchases"} {money(sum(purchases, "amount"))}
        </span>
        <span>
          {buyer ? "Received" : "Paid"} after refunds{" "}
          {money(net(sum(cash, "amount"), sum(credits, "amount")))}
        </span>
        <span>
          Outstanding{" "}
          {unpaid.some((r) => !known(r.pending))
            ? "Unconfirmed"
            : money(sum(unpaid, "pending"))}
        </span>
        <span>Last purchase {latest ? fmt(latest) : "—"}</span>
      </div>
      <details>
        <summary>Invoice, return and payment history</summary>
        <DataTable t={report(d, buyer ? "customer" : "supplier", f)} />
      </details>
      <details>
        <summary>Outstanding by age</summary>
        <DataTable t={agingReport(d, kind, f)} />
      </details>
    </section>
  );
}
export function Grid() {
  const {
    page: k,
    sheetDirty,
    refresh,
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
    allCols = fields[k].split(" "),
    lock = state.history.find((h: any) => h.lockKey === k + ":" + day),
    cutoff = state.period?.through || "",
    periodLocked = isDay && !!day && day <= cutoff,
    locked = !edit || (!!lock && isDay) || periodLocked;
  const lockedRow = (r?: Row) =>
    !!r &&
    ((!!r.date && r.date <= cutoff) ||
      !!r.counted ||
      !!r.returnOf ||
      !!r.side ||
      !!r.settlementId ||
      (k === "stock" &&
        raw.expenses.some((p) => p.purchase && p.id === r.id)) ||
      r.approval === "Approved" ||
      (k === "sales" && raw.sales.some((x) => x.returnOf === r.id)));
  const list = raw[k].filter((r) => !r.purchase && (!isDay || r.date === day));
  function blank(): Row {
    const r: Row = { id: crypto.randomUUID() };
    if (isDay || allCols.includes("date")) r.date = day;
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
      allCols.some((x) => {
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
  const [search, find] = useState(""),
    [order, sort] = useState<number[] | null>(null),
    [sortKey, sortBy] = useState("");
  const [extra, toggle] = useState(false),
    [rows, set] = useState<Row[]>(original),
    [dirty, mark] = useState(false),
    [active, focus] = useState([0, 0]),
    [busy, loading] = useState(false),
    [saved, status] = useState(""),
    [full, max] = useState(false);
  const compact = k === "expenses" && !extra,
    cols = compact ? expenseKeys : allCols;
  const [widths, resize] = useState<Record<string, number>>({});
  const undo = useRef<Row[][]>([]),
    redo = useRef<Row[][]>([]),
    container = useRef<HTMLDivElement>(null);
  const filter = { from: day, to: day };
  const [previousDraft, showDraft] = useState<Row[]>([]);
  const requestedCell = useRef<{ row: number; field: string } | null>(null);
  const edited = useRef(false);
  const [problem, explain] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [held, hold] = useState("");
  const savedDates = new Set(
    raw[k].filter((r) => !r.purchase).map((r) => r.date),
  );
  const draftDates = (state.draftDays || ([] as string[]))
    .filter((v: string) => v.startsWith(k + ":"))
    .map((v: string) => v.split(":")[1]) as string[];
  const dates = [...new Set([...savedDates, ...draftDates])]
    .filter(Boolean)
    .sort()
    .reverse();
  function switchDay(v: string) {
    if (
      v &&
      v !== day &&
      !busy &&
      (!dirty ||
        confirm(
          "Leave this sheet? Drafts are excluded from reports until you press Save.",
        ))
    )
      setDay(v);
  }

  const draftKey =
    "draft:" + state.user.id + ":" + k + ":" + (isDay ? day : "all");
  useEffect(() => {
    set(original());
    sort(null);
    find("");
    mark(false);
    status("");
    undo.current = [];
    redo.current = [];
    focus([0, 0]);
    explain("");
    edited.current = false;
    setChangeReason("");
    hold("");
    showDraft([]);
    let alive = true;
    if (!locked)
      fetch("/api/farm?draft=" + encodeURIComponent(draftKey))
        .then((r) => r.json())
        .then((a) => {
          if (
            alive &&
            !edited.current &&
            Array.isArray(a?.rows) &&
            a.rows.length
          ) {
            if (
              a.revision !== state.revision &&
              !(
                k === "sales" &&
                a.newSalesOnly &&
                a.partial &&
                a.rows.every(
                  (r: Row) =>
                    r.date === day && !raw.sales.some((s) => s.id === r.id),
                )
              )
            ) {
              showDraft(a.rows);
              return;
            }
            if (isDay || confirm("Restore your saved draft?")) {
              status("Draft resumed · Press Save to post");
              if (k === "sales")
                hold("Draft resumed. Press Save to check batch and stock.");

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
    if (!dirty && !busy) {
      set(original());
      undo.current = [];
      redo.current = [];
    }
  }, [state.revision, dirty, busy]);
  useEffect(() => {
    sheetDirty.current = dirty || busy;
    return () => {
      sheetDirty.current = false;
    };
  }, [dirty, busy, sheetDirty]);
  useEffect(() => {
    if (!dirty || busy || held) return;
    let activeRequest = true;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    const id = setTimeout(async () => {
      if (previousDraft.length) return;
      const pending = rows.filter(
        (r) => changed(r) && (baseline.has(r.id) || filled(r)),
      );
      const ok = await run(
        {
          action: "draft",
          key: draftKey,
          rows: pending,
          partial: true,
          newSalesOnly:
            k === "sales" && pending.every((r) => !baseline.has(r.id)),
        },
        true,
      );
      if (
        activeRequest &&
        ok &&
        !pending.length &&
        rows.length === list.length + (isDay ? 8 : 4)
      )
        mark(false);
      if (activeRequest)
        status(
          ok
            ? pending.length
              ? "Draft only · Press Save to post"
              : "No pending changes"
            : "Draft failed · Press Save to retry",
        );
    }, 600);
    return () => {
      activeRequest = false;
      clearTimeout(id);
      window.removeEventListener("beforeunload", warn);
    };
  }, [rows, dirty, busy, state.revision, previousDraft, held]);
  function update(a: Row[]) {
    if (busy) return;
    explain("");
    edited.current = true;
    hold("");
    if (a.length !== rows.length) sort(null);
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
    if (!busy && from.current.length) {
      hold("");
      sort(null);
      to.current.push(rows);
      set(from.current.pop()!);
      mark(true);
    }
  }
  const auto = (x: string) =>
    x === "serial" ||
    x === "sourceRow" ||
    x === "net" ||
    x === "pending" ||
    (x === "amount" && invoice);
  function write(a: Row[], i: number, x: string, v: string) {
    if (lockedRow(a[i])) return;
    if (compact && x === "date" && v !== day) {
      notify("Switch to the matching day before entering expenses");
      return;
    }
    if (x === "amount" && compact) {
      while (!a[i]) a.push(blank());
      if (a[i].qty && +a[i].qty !== 1)
        return notify("Use details to change quantity and rate");
      a[i] = { ...a[i], qty: v ? "1" : "", rate: v };
      return;
    }
    if (
      !x ||
      auto(x) ||
      (x === "status" && raw.payments.some((p) => p.invoice === a[i]?.id))
    )
      return;
    while (!a[i]) a.push(blank());
    const r = { ...a[i], [x]: v };
    if (
      k === "expenses" &&
      x === "category" &&
      isRawMaterial(a[i].category) !== isRawMaterial(v)
    )
      r.subcategory = "";
    if (x === "party")
      r.address = raw.customers.find((y) => y.name === v)?.address || "";
    if (x === "batch") {
      const exact = raw.batches.find(
        (y) => y.name === v || y.name + " " + y.room === v,
      );
      const matches =
        !exact && k === "sales"
          ? raw.batches.filter(
              (y) =>
                norm(y.name) === norm(v) ||
                norm(y.name + " " + y.room) === norm(v),
            )
          : [];
      const b = exact || (matches.length === 1 ? matches[0] : undefined);
      if (b) {
        r.batch = b.name;
        if (k !== "stock" && cols.includes("item")) r.item = b.item;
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
    invoices = [
      ...enriched.sales.filter((r) => !r.returnOf),
      ...enriched.expenses.filter((r) => !r.returnOf),
    ];
  const choicesFor: Record<string, string[]> = {
    ...choices(k),
    useBatch: raw.batches
      .filter((b) => !isRetired(c, "batch", b.name))
      .map((b) => b.name),
    reason: [
      "Spoilage",
      "Contamination",
      "Expired Stock",
      "Damaged Packaging",
      "Transportation Damage",
      "Quality Rejection",
      "Production Loss",
    ],
    repeat: ["Monthly"],
    approval: ["Pending"],
    party: raw.customers
      .filter((r) => !isRetired(c, "party", r.name))
      .map((x) => x.name),
    vendor: raw.suppliers
      .filter((r) => !isRetired(c, "vendor", r.name))
      .map((x) => x.name),
    batch: raw.batches.map((x) => x.name),
    room: raw.rooms
      .filter((r) => !isRetired(c, "room", r.name))
      .map((x) => x.name),
    invoice: invoices.map((x) => x.id),
  };
  for (const key of [...Object.keys(masters), "destination"]) {
    if (key === "rawMaterial") {
      if (k === "expenses") choicesFor.rawMaterial = available(c, key);
      continue;
    }
    const recent = raw[k]
      .slice()
      .reverse()
      .filter((r) => key !== "subcategory" || !isRawMaterial(r.category))
      .map((r) => r[key])
      .filter(Boolean);
    choicesFor[key] = available(
      c,
      key === "destination" ? "method" : key,
      recent,
    );
  }
  choicesFor.batch = raw.batches
    .filter((r) => !isRetired(c, "batch", r.name))
    .map((b) => b.name + " " + b.room);

  const filled = (r: Row) =>
    allCols.some((x) => !auto(x) && x !== "date" && !!r[x]);
  const receipts = Map.groupBy(raw.payments, (p) => p.invoice);
  let serial = 0;
  const calc = rows.map((r) => {
    const a = { ...r };
    if (compact && filled(r)) a.serial = String(++serial);
    if (k === "sales" && lockedRow(r))
      return enriched.sales.find((x) => x.id === r.id) || r;
    if (invoice) {
      a.amount =
        known(r.qty) && known(r.rate) ? dec(r.qty).mul(r.rate).toFixed(2) : "";
      if (k === "sales" && r.discount)
        a.amount =
          known(r.discount) && known(a.amount)
            ? dec(a.amount).minus(r.discount).toFixed(2)
            : "";
      const later = sum(receipts.get(r.id) || [], "amount");
      if (r.status === "Paid") a.initial = a.amount;
      if (+later && known(a.amount) && known(a.initial || 0)) {
        const paid = dec(a.initial || 0).plus(later);
        a.status = paid.gt(a.amount)
          ? "Overpaid"
          : paid.eq(a.amount)
            ? "Paid"
            : "Partially Paid";
      }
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
  const entered = calc.filter(filled),
    valid = entered.filter(posted);
  const scheduled =
    k === "expenses"
      ? dueExpenses(
          [...raw.expenses, ...rows.filter((r) => !baseline.has(r.id))],
          day,
        )
      : [];
  const visible = order?.filter((n) => !!calc[n]) ?? calc.map((_, n) => n);
  const { pager, start, size, setPage } = usePager(visible.length, k + day);
  function viewSheet(reverse = false) {
    const indices = calc
      .map((_, i) => i)
      .filter(
        (n) =>
          filled(calc[n]) &&
          Object.values(calc[n]).some((v) =>
            String(v).toLowerCase().includes(search.trim().toLowerCase()),
          ),
      );
    if (!indices.length) return notify("No matching rows");
    if (sortKey)
      indices.sort((a, b) => {
        const x = calc[a][sortKey] || "",
          y = calc[b][sortKey] || "";
        return (
          (reverse ? -1 : 1) *
          (known(x) && known(y)
            ? dec(x).cmp(y)
            : x.localeCompare(y, undefined, { numeric: true }))
        );
      });
    sort(indices);
    setPage(0);
    focus([indices[0], 0]);
  }
  const missingBuyer =
    k === "sales" &&
    dirty &&
    rows.find(
      (r) =>
        r.party?.trim() &&
        changed(r) &&
        !raw.customers.some((p) => p.name === r.party.trim()),
    );
  const match =
    missingBuyer &&
    raw.customers.find((p) => norm(p.name) === norm(missingBuyer.party));
  async function registerBuyer() {
    if (!missingBuyer || !admin || busy || locked || match) return;
    loading(true);
    const result = await run(
      {
        action: "save",
        k: "customers",
        rows: [
          {
            id: crypto.randomUUID(),
            name: missingBuyer.party.trim(),
            address: missingBuyer.address || "",
          },
        ],
      },
      false,
      explain,
    );
    if (result) {
      explain("");
      if (held) hold("Buyer registered. Press Save to check batch and stock.");
      status("Customer registered · Press Save to post the sale");
    }
    loading(false);
  }
  async function keepSalesDraft(reason: string) {
    if (previousDraft.length) {
      loading(false);
      explain("Review the older draft before saving a replacement.");
      return false;
    }
    loading(true);
    const pending = rows.filter(
      (r) => changed(r) && (baseline.has(r.id) || filled(r)),
    );
    const ok = await run(
      {
        action: "draft",
        key: draftKey,
        rows: pending,
        partial: true,
        newSalesOnly: pending.every((r) => !baseline.has(r.id)),
      },
      true,
      explain,
    );
    loading(false);
    if (ok) {
      hold(reason);
      status("Private draft saved");
    }
    return false;
  }
  async function save() {
    if (busy) return false;
    hold("");
    explain("");
    function fail(reason: string) {
      explain(reason);
      return false;
    }
    if (!entered.length) return fail("Enter at least one row");
    if (k === "sales") {
      for (const [i, r] of rows.entries()) {
        if (!filled(r) || !changed(r) || lockedRow(r)) continue;
        const missing = [
          "batch",
          "stage",
          "item",
          "party",
          "qty",
          "rate",
        ].filter((x) => !r[x]?.trim());
        if (missing.length)
          return fail(
            "Row " +
              (i + 3) +
              " · Required: " +
              missing.map((x) => label[x]).join(", "),
          );
        const batch = raw.batches.find((b) => b.name === r.batch.trim());
        if (!batch || batch.date > day)
          return keepSalesDraft(
            "Row " +
              (i + 3) +
              " · " +
              (batch
                ? "Batch starts on " + fmt(batch.date) + "."
                : "Batch not found for " + fmt(day) + ".") +
              " Select the correct batch or add it in Batch Management, then save again.",
          );
        if (missingBuyer === r)
          return keepSalesDraft(
            "Row " +
              (i + 3) +
              " · Choose a registered customer or register this buyer before posting.",
          );
        if ((r.status === "Paid" || +r.initial > 0) && !r.method) {
          toggle(true);
          return fail(
            "Row " + (i + 3) + " · Select a payment method in payment details.",
          );
        }
      }
    }
    if (isDay && entered.some((r) => r.date !== day))
      return fail(
        "Use the report date to switch days. Every daily row must match that date.",
      );
    if (k === "expenses") {
      for (const [row, r] of rows.entries()) {
        if (!filled(r) || !changed(r) || lockedRow(r)) continue;
        const field = ["category", "qty", "rate"].find(
          (key) => !r[key]?.trim(),
        );
        if (!field) continue;
        const cell =
          compact && ["qty", "rate"].includes(field) ? "amount" : field;
        requestedCell.current = { row, field: cell };
        sort(null);
        setPage(Math.floor(row / size));
        focus([row, Math.max(0, cols.indexOf(cell))]);
        return fail(
          "Row " +
            (row + 3) +
            " · " +
            (cell === "amount" ? "Amount" : label[cell]) +
            " required.",
        );
      }
    }
    const ids = new Set(entered.map((r) => r.id));
    if (list.some((x) => !ids.has(x.id)))
      return fail("Use the trash icon to delete saved rows.");
    // Apply the default only at posting. An empty template row must stay empty.
    const edits = rows
      .filter((r) => ids.has(r.id) && changed(r))
      .map((r) =>
        k === "expenses" && !r.treatment?.trim()
          ? { ...r, treatment: baseline.get(r.id)?.treatment || "Operating" }
          : r,
      );
    if (edits.length > 4000)
      return fail("Save a maximum of 4,000 changed rows at once.");
    if (!edits.length) {
      mark(false);
      status("Up to date");
      return true;
    }
    loading(true);
    let stockIssue = "";
    const a = await run(
      {
        action: "save",
        k,
        rows: edits,
        changeReason: changeReason.trim(),
        draftKey: previousDraft.length ? undefined : draftKey,
      },
      false,
      (reason) => {
        if (k === "sales" && reason.startsWith("Insufficient verified stock"))
          stockIssue = reason;
        else explain(reason);
      },
    );
    if (stockIssue) return keepSalesDraft(stockIssue);
    if (a) {
      if (invoice) sort(null);
      setChangeReason("");
      mark(false);
      status(
        edits.some((r) => r.approval === "Pending")
          ? "Saved · Awaiting approval"
          : "Saved · " + (isDay ? fmt(day) : names[k]),
      );
      undo.current = [];
      redo.current = [];
    }
    loading(false);
    return !!a;
  }
  async function exportSheet(mode: "excel" | "pdf" | "preview") {
    if (dirty && !(await save())) return;
    if (isDay && !valid.length)
      return notify(
        "No posted rows for this day. Check the date and approval status.",
      );
    const options = isDay ? { filter, id: lock?.id } : {};
    if (mode === "preview") preview(k, options);
    else download(k, { ...options, directPDF: mode === "pdf" });
  }
  useEffect(() => {
    focus([visible[start] ?? 0, 0]);
  }, [start]);
  useEffect(() => {
    const request = requestedCell.current;
    if (!request) return;
    const { row, field } = request;
    const node = container.current?.querySelector<HTMLElement>(
      '[data-pos="' + row + "-" + cols.indexOf(field) + '"]',
    );
    requestedCell.current = null;
    focus([row, Math.max(0, cols.indexOf(field))]);
    node?.focus();
  });
  const [i, j] = active,
    x = cols[j],
    selectId = String.fromCharCode(65 + j) + (i + 3);
  const current = calc[i],
    customer =
      k === "sales" && raw.customers.find((p) => p.name === current?.party),
    rate = customer && rateFor(c, raw.sales, current),
    history = receipts.get(current?.id) || [],
    balances = customer
      ? enriched.sales.filter((s) => s.party === customer.name)
      : [];
  const canRemove = (r?: Row) =>
    !!r && !busy && !locked && !lockedRow(r) && !baseline.get(r.id)?.approval;
  async function removeRow(index: number) {
    const row = rows[index];
    if (!canRemove(row)) return;
    const existing = baseline.has(row.id);
    if (existing && dirty) {
      explain("Save or discard pending edits before deleting a posted row.");
      return;
    }
    if (!existing) {
      if (!filled(row) || !confirm("Clear unsaved row " + (index + 3) + "?"))
        return;
      update(rows.map((r, n) => (n === index ? blank() : r)));
      return;
    }
    const info = [
      names[k],
      row.date && fmt(row.date),
      row.party || row.description || row.name || row.item,
      row.amount && money(row.amount),
    ]
      .filter(Boolean)
      .join(" · ");
    if (
      !confirm(
        "Delete posted row " +
          (index + 3) +
          "? " +
          info +
          " — This cannot be undone from the sheet.",
      )
    )
      return;
    loading(true);
    explain("");
    const result = await run(
      { action: "delete", k, id: row.id, changeReason: changeReason.trim() },
      false,
      explain,
    );
    if (result) {
      setChangeReason("");
      sort(null);
      focus([0, 0]);
      undo.current = [];
      redo.current = [];
      status("Deleted · " + info);
    }
    loading(false);
  }
  const title =
    k === "sales"
      ? "Sales Report :- " + fmt(day)
      : names[k] + (isDay ? " · " + fmt(day) : "");
  return (
    <section className={"panel sheet " + (full ? "full" : "")} ref={container}>
      {isDay && (
        <div className="actions">
          <select
            aria-label="Saved dates"
            value={dates.includes(day) ? day : ""}
            onChange={(e) => switchDay(e.target.value)}
          >
            <option value="">Saved dates</option>
            {dates.map((date) => (
              <option key={date} value={date}>
                {fmt(date)}
                {savedDates.has(date) ? " · Saved" : ""}
                {draftDates.includes(date) ? " · Draft" : ""}
              </option>
            ))}
          </select>
          <button
            disabled={busy || day === today()}
            onClick={() => switchDay(today())}
          >
            Today
          </button>
          <small>
            {list.filter(posted).length} posted ·{" "}
            {list.filter((r) => !posted(r)).length} pending or rejected ·{" "}
            {fmt(day)}
          </small>
        </div>
      )}
      {missingBuyer && !locked && (
        <div className="actions save-issue">
          <span>
            Row {rows.indexOf(missingBuyer) + 3} · Unregistered buyer:{" "}
            {missingBuyer.party}
          </span>
          {match ? (
            <button
              disabled={busy}
              onClick={() =>
                change(rows.indexOf(missingBuyer), "party", match.name)
              }
            >
              Use {match.name}
            </button>
          ) : admin ? (
            <button disabled={busy} onClick={registerBuyer}>
              Register buyer
            </button>
          ) : (
            <small>
              Select a registered customer or ask an administrator to add this
              buyer.
            </small>
          )}
        </div>
      )}
      {held && dirty && k === "sales" && (
        <div className="actions" role="status">
          <strong>Private draft · Not posted</strong>
          <span>{held}</span>
          <button
            disabled={busy}
            onClick={() => download(k, { filter, salesDraft: true })}
          >
            Draft Excel
          </button>
          <button
            disabled={busy}
            onClick={() =>
              download(k, { filter, salesDraft: true, directPDF: true })
            }
          >
            Draft PDF
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="save-issue">
          <strong>Sheet notice · </strong>
          {problem}
          {dirty && invoice && list.some(posted) && (
            <>
              {" "}
              Download previously saved rows only (excludes pending edits)
              <button
                disabled={busy}
                onClick={() => download(k, { filter, id: lock?.id })}
              >
                Saved Excel
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  download(k, { filter, id: lock?.id, directPDF: true })
                }
              >
                Saved PDF
              </button>
            </>
          )}
        </p>
      )}
      {k === "sales" && (
        <div className="actions">
          <strong>
            Posted sales · {fmt(day)} · {money(sum(list, "amount"))}
          </strong>
          <button disabled={busy || dirty} onClick={() => go("monthly")}>
            View monthly sales
          </button>
          <button disabled={busy || dirty} onClick={() => go("analytics")}>
            View sales analytics
          </button>
          {dirty && <small>Save to update totals and reports.</small>}
        </div>
      )}
      {!!previousDraft.length && (
        <details>
          <summary>
            Older draft · Records changed since this draft. Review before
            copying any missing values.
          </summary>
          {previousDraft.map((r, i) => (
            <p key={i}>
              {Object.entries(r)
                .filter(([key, v]) => v && label[key])
                .map(([key, v]) => label[key] + " " + v)
                .join(" · ")}
            </p>
          ))}
          <small>Draft autosave paused to protect this copy.</small>
          <button
            onClick={async () => {
              if (
                confirm(
                  "Discard this older private draft? Posted records stay unchanged.",
                ) &&
                (await run(
                  { action: "draft", key: draftKey, rows: [], partial: true },
                  true,
                ))
              )
                showDraft([]);
            }}
          >
            Discard older draft
          </button>
        </details>
      )}
      <div className="actions">
        {isDay && (
          <input
            type="date"
            aria-label="Report date"
            value={day}
            disabled={busy}
            onChange={(e) => switchDay(e.target.value)}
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
              disabled={busy}
              onClick={() => {
                if (invoice)
                  requestedCell.current = {
                    row: rows.length,
                    field: compact ? "vendor" : cols[0],
                  };
                update([...rows, blank()]);
                setPage(Math.floor(rows.length / size));
                focus([rows.length, 0]);
              }}
            >
              <Plus />
              Row
            </button>
            {isDay && !compact && (
              <button
                title="Copy yesterday’s structure"
                onClick={() => {
                  const a = raw[k]
                    .filter((r) => !r.purchase && r.date === shift(day, -1))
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
                          "subcategory",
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
              {busy ? "Working…" : "Save"}
            </button>
            <button
              disabled={
                !canRemove(current) ||
                (!baseline.has(current?.id) && !filled(current || {}))
              }
              onClick={() => removeRow(i)}
            >
              <Trash2 />
              {baseline.has(current?.id)
                ? "Delete selected row"
                : "Clear selected row"}
            </button>
            {dirty && (
              <button
                disabled={busy}
                onClick={async () => {
                  if (
                    !confirm(
                      "Discard unposted edits on this sheet? Posted records will stay unchanged.",
                    )
                  )
                    return;
                  loading(true);
                  const stale =
                    problem.includes("Another session") ||
                    problem.includes("Records changed");
                  const done =
                    stale ||
                    previousDraft.length ||
                    (await run(
                      {
                        action: "draft",
                        key: draftKey,
                        rows: [],
                        partial: true,
                      },
                      true,
                      explain,
                    ));
                  if (done) {
                    if (stale)
                      await refresh().catch(() =>
                        notify("Retry sync to see the latest records."),
                      );
                    mark(false);
                    hold("");
                    explain("");
                    status(
                      stale
                        ? "Local edits discarded · Saved drafts retained"
                        : "Edits discarded",
                    );
                    setChangeReason("");
                    sort(null);
                    undo.current = [];
                    redo.current = [];
                  }
                  loading(false);
                }}
              >
                Discard edits
              </button>
            )}
          </>
        )}
        <small>
          {locked
            ? periodLocked
              ? "Period locked through " + cutoff
              : "Read only"
            : dirty
              ? busy
                ? "Saving…"
                : saved || "Editing…"
              : saved || "Up to date"}
        </small>
        <span className="spacer" />
        {isDay &&
          (!compact || lock) &&
          edit &&
          !periodLocked &&
          (!lock || admin) && (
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
        <button disabled={busy} onClick={() => exportSheet("excel")}>
          <Download />
          {dirty ? "Save & Excel" : "Excel"}
        </button>
        {isDay && (
          <button disabled={busy} onClick={() => exportSheet("pdf")}>
            <Download />
            {dirty ? "Save & download PDF" : "Download PDF"}
          </button>
        )}
        {!compact && (
          <button disabled={busy} onClick={() => exportSheet("preview")}>
            <FileText />
            {dirty ? "Save & preview PDF" : "Preview PDF"}
          </button>
        )}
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
      {extra && invoice && !locked && list.length > 0 && (
        <label>
          Reason for next save or delete (optional)
          <input
            maxLength={200}
            value={changeReason}
            disabled={busy}
            onChange={(e) => setChangeReason(e.target.value)}
          />
        </label>
      )}
      {k === "harvest" && (
        <p>
          Gross less wastage is accepted into stock. Enter verified cost per
          accepted kg. Leave unknown costs blank.
        </p>
      )}
      {k === "stock" && (
        <p>
          For production usage select Used and the consuming batch. Leave the
          source batch blank for general stock. Enter cost only for incoming
          stock.
        </p>
      )}
      {k === "expenses" && (
        <div className="actions bar">
          <b>Day {money(sum(valid, "amount"))}</b>
          {extra && !locked && scheduled.length > 0 && (
            <button
              onClick={() => {
                const copies = scheduled.map((r) => ({
                  ...r,
                  id: crypto.randomUUID(),
                  date: day,
                  repeat: "",
                  repeatOf: r.id,
                  bill: "",
                  attachment: "",
                  sourceRow: "",
                  approval: "Pending",
                  reviewer: "",
                  method: "",
                  initial: "",
                  status: "Unpaid",
                  due: "",
                }));
                const at = rows.filter(filled).length;
                update([
                  ...rows.filter(filled),
                  ...copies,
                  ...rows.filter((r) => !filled(r)),
                ]);
                setPage(Math.floor(at / size));
                focus([at, 0]);
              }}
            >
              Prepare {scheduled.length} monthly expenses
            </button>
          )}
          {extra &&
            !locked &&
            current &&
            !lockedRow(current) &&
            filled(current) && (
              <>
                {!current.repeatOf && (
                  <label>
                    <input
                      type="checkbox"
                      checked={current.repeat === "Monthly"}
                      onChange={(e) =>
                        change(i, "repeat", e.target.checked ? "Monthly" : "")
                      }
                    />{" "}
                    Repeat monthly
                  </label>
                )}
                {!baseline.get(current.id)?.approval && (
                  <label>
                    <input
                      type="checkbox"
                      checked={current.approval === "Pending"}
                      onChange={(e) =>
                        change(i, "approval", e.target.checked ? "Pending" : "")
                      }
                    />{" "}
                    Request approval
                  </label>
                )}
              </>
            )}
          <span>
            Saved month{" "}
            {money(
              sum(
                enriched.expenses.filter(
                  (r) => !r.purchase && r.date.startsWith(day.slice(0, 7)),
                ),
                "amount",
              ),
            )}
          </span>
          <button
            onClick={() => {
              focus([i, 0]);
              sort(null);
              sortBy("");
              find("");
              toggle(!extra);
            }}
          >
            {extra ? "Template" : "Show details"}
          </button>
          <button
            disabled={busy || dirty}
            onClick={() => go("monthlyExpenses")}
          >
            View monthly expenses
          </button>
          {extra && (
            <button
              disabled={busy || dirty}
              onClick={() =>
                download("monthlyExpenses", {
                  filter: {
                    from: day.slice(0, 7) + "-01",
                    to: new Date(
                      Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0),
                    )
                      .toISOString()
                      .slice(0, 10),
                  },
                })
              }
            >
              Monthly Excel
            </button>
          )}
        </div>
      )}
      {invoice && !compact && (
        <div className="actions bar">
          <input
            type="search"
            aria-label="Find in sheet"
            placeholder="Find in sheet"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <button
            disabled={!search || !!order}
            onClick={() => {
              const matches = calc
                .map((r, n) =>
                  filled(r) &&
                  Object.values(r).some((v) =>
                    String(v).toLowerCase().includes(search.toLowerCase()),
                  )
                    ? n
                    : -1,
                )
                .filter((n) => n >= 0);
              const n = matches.find((n) => n > i) ?? matches[0];
              if (n === undefined) return notify("No matching rows");
              setPage(Math.floor(n / size));
              focus([n, 0]);
              requestAnimationFrame(() =>
                container.current
                  ?.querySelector('[data-pos="' + n + '-0"]')
                  ?.scrollIntoView({ block: "nearest" }),
              );
            }}
          >
            Find next
          </button>
          <select
            value={sortKey}
            aria-label="Sort column"
            onChange={(e) => sortBy(e.target.value)}
          >
            <option value="">Original order</option>
            {cols.map((x) => (
              <option key={x} value={x}>
                {compact ? expenseHeaders[cols.indexOf(x)] : label[x]}
              </option>
            ))}
          </select>
          <button onClick={() => viewSheet()}>
            {sortKey ? "Sort ↑" : "Filter"}
          </button>
          {sortKey && <button onClick={() => viewSheet(true)}>Sort ↓</button>}
          {order && (
            <>
              <button
                onClick={() => {
                  sort(null);
                  find("");
                  sortBy("");
                  setPage(0);
                  focus([0, 0]);
                }}
              >
                Clear view
              </button>
              <small>
                {visible.length} rows · totals, saving and exports cover the
                whole day
              </small>
            </>
          )}
          {k === "sales" && current && !locked && !lockedRow(current) && (
            <label>
              Discount (INR){" "}
              <input
                value={current.discount || ""}
                onChange={(e) => change(i, "discount", e.target.value)}
              />
            </label>
          )}
          {k === "expenses" && entered.some((r) => !posted(r)) && (
            <small>
              Pending and rejected rows are excluded from posted totals.
            </small>
          )}
        </div>
      )}
      {k === "sales" && current && baseline.has(current.id) && (
        <SaleActions
          key={current.id}
          sale={baseline.get(current.id)!}
          dirty={dirty}
        />
      )}
      {k === "expenses" && current && baseline.get(current.id)?.approval && (
        <ExpenseReview row={baseline.get(current.id)!} dirty={dirty} />
      )}
      {["customers", "suppliers"].includes(k) &&
        current &&
        baseline.has(current.id) && (
          <PartyHistory
            party={baseline.get(current.id)!}
            buyer={k === "customers"}
          />
        )}
      {customer && (
        <div className="actions bar">
          <strong>{customer.name}</strong>
          {customer.phone} · {customer.terms || "No terms recorded"} · Balance{" "}
          {balances.some((s) => !known(s.pending))
            ? "Unconfirmed"
            : money(
                dec(customer.opening || 0)
                  .minus(
                    sum(
                      enriched.accounts.filter(
                        (a) =>
                          a.side === "In" && a.counterparty === customer.name,
                      ),
                      "available",
                    ),
                  )
                  .plus(sum(balances, "pending"))
                  .toString(),
              )}
          {rate && (
            <button
              disabled={locked || lockedRow(current)}
              onClick={() => change(i, "rate", rate.rate)}
            >
              {rate.label} {money(rate.rate)} · Apply
            </button>
          )}
        </div>
      )}
      {invoice && !compact && admin && (
        <details>
          <summary>Manage choices</summary>
          <InlineMasters />
        </details>
      )}
      {invoice && !compact && current && filled(current) && (
        <div className="actions bar">
          <span>
            Row {i + 3} · Paid{" "}
            {known(current.pending)
              ? money(current.paid || net(current.amount, current.pending))
              : "Unconfirmed"}{" "}
            · Due {money(current.pending)}
          </span>
          {history.map((p) => (
            <small key={p.id}>
              {fmt(p.date)} · {p.method} · {p.reference} · {money(p.amount)}{" "}
              {p.notes}
            </small>
          ))}
          {!locked && !current.returnOf && (
            <button
              onClick={() => {
                const copy = {
                  ...current,
                  repeatOf: "",
                  repeat: "",
                  approval: "",
                  reviewer: "",
                  reference: "",
                  paid: "",
                  credited: "",
                  state: "",
                  id: crypto.randomUUID(),
                  status: "",
                  initial: "",
                  bill: "",
                  method: "",
                  attachment: "",
                  sourceRow: "",
                  due: "",
                  pending: "",
                };
                const next = rows.slice();
                next.splice(i + 1, 0, copy);
                update(next);
                setPage(Math.floor((i + 1) / size));
                focus([i + 1, 0]);
              }}
            >
              Duplicate row
            </button>
          )}
        </div>
      )}
      {pager}
      {!compact && (
        <div className="formula">
          <span>{selectId}</span>
          <em>fx</em>
          <input
            aria-label="Formula bar"
            disabled={
              locked ||
              lockedRow(current) ||
              auto(x) ||
              (x === "status" && !!history.length)
            }
            value={
              x === "amount" && invoice && !compact
                ? "=ROUND(" +
                  (k === "sales"
                    ? "H" + (i + 3) + "*I"
                    : "G" + (i + 3) + "*I") +
                  (i + 3) +
                  ",2)" +
                  (current?.discount ? "-" + current.discount : "")
                : calc[i]?.[x] || ""
            }
            onChange={(e) => change(i, x, e.target.value)}
          />
        </div>
      )}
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
              (e.target as HTMLElement).tagName !== "SELECT" &&
              !(
                (e.target as HTMLInputElement).list &&
                ["ArrowUp", "ArrowDown"].includes(e.key)
              )
            ) {
              e.preventDefault();
              const [di, dj] = move[e.key];
              container.current
                ?.querySelector<HTMLElement>(
                  '[data-pos="' +
                    visible[visible.indexOf(i) + di] +
                    "-" +
                    (j + dj) +
                    '"]',
                )
                ?.focus();
            }
          }}
          onPaste={(e) => {
            if (locked) return;
            const s = e.clipboardData.getData("text/plain");
            if (order && /[\t\n]/.test(s)) {
              e.preventDefault();
              return notify("Clear the sorted view before pasting a range");
            }
            if (!/[\t\n]/.test(s)) return;
            e.preventDefault();
            if (
              compact &&
              s
                .replace(/\r/g, "")
                .trimEnd()
                .split("\n")
                .some((line) => {
                  const value = line.split("\t")[1 - j];
                  return value && parseDate(value.trim()) !== day;
                })
            )
              return notify(
                "Paste only the selected day or use Excel Import for a full month",
              );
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
                <th
                  key={x}
                  style={{ position: "relative", minWidth: widths[x] }}
                >
                  {String.fromCharCode(65 + j)}
                  <span
                    className="resize-column"
                    title="Drag to resize · double-click to reset"
                    onDoubleClick={() => resize({ ...widths, [x]: 0 })}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      const el = e.currentTarget;
                      el.setPointerCapture(e.pointerId);
                      const width = el.parentElement!.offsetWidth,
                        origin = e.clientX;
                      el.onpointermove = (move) =>
                        resize((w) => ({
                          ...w,
                          [x]: Math.max(
                            72,
                            Math.min(500, width + move.clientX - origin),
                          ),
                        }));
                      el.onlostpointercapture = () => {
                        el.onpointermove = null;
                      };
                    }}
                  />
                </th>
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
                  {compact
                    ? expenseHeaders[expenseKeys.indexOf(x)]
                    : x === "status" && invoice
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
            {visible.slice(start, start + size).map((i) => {
              const r = calc[i];
              const material = k === "expenses" && isRawMaterial(r.category);
              return (
                <tr
                  key={r.id}
                  className={invoice && active[0] === i ? "selected-entry" : ""}
                  onClick={() => {
                    if (invoice && active[0] !== i) focus([i, 0]);
                  }}
                >
                  <th title={r.id}>{i + 3}</th>
                  {cols.map((x, j) => {
                    const v =
                        x === "batch" &&
                        raw.batches.some((b) => b.name === r.batch)
                          ? r.batch +
                            " " +
                            raw.batches.find((b) => b.name === r.batch)?.room
                          : r[x] || "",
                      props = {
                        style: widths[x] ? { width: widths[x] } : undefined,
                        "aria-label":
                          (compact ? expenseHeaders[j] : label[x]) +
                          " " +
                          (i + 3),
                        "data-pos": i + "-" + j,
                        onFocus: () => focus([i, j]),
                        value:
                          compact && x === "amount" && +r.qty === 1
                            ? r.rate
                            : v,
                        disabled:
                          locked ||
                          busy ||
                          lockedRow(r) ||
                          (x === "status" && !!receipts.get(r.id)?.length) ||
                          (compact && x === "amount"
                            ? !!r.qty && +r.qty !== 1
                            : auto(x)),
                        onChange: (e: any) => change(i, x, e.target.value),
                      };
                    return (
                      <td key={x} className={auto(x) ? "computed" : ""}>
                        {x === "attachment" ? (
                          <div className="actions">
                            {v && (
                              <a href={"/api/farm?attachment&id=" + v}>Bill</a>
                            )}
                            {!locked && !lockedRow(r) && (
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
                        ) : material &&
                          ((compact && x === "category") ||
                            x === "subcategory") ? (
                          <>
                            {compact && (
                              <input
                                {...props}
                                type="text"
                                list="optionscategory"
                              />
                            )}
                            <select
                              className="material-choice"
                              aria-label={"Subcategory " + (i + 3)}
                              data-pos={compact ? undefined : props["data-pos"]}
                              value={r.subcategory || ""}
                              disabled={props.disabled}
                              onFocus={props.onFocus}
                              onChange={(e) =>
                                change(i, "subcategory", e.target.value)
                              }
                            >
                              <option value="">Select material</option>
                              {r.subcategory &&
                                !choicesFor.rawMaterial.includes(
                                  r.subcategory,
                                ) && (
                                  <option value={r.subcategory}>
                                    {r.subcategory}
                                  </option>
                                )}
                              {choicesFor.rawMaterial.map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </select>
                          </>
                        ) : choicesFor[x] &&
                          [
                            "status",
                            "movement",
                            "stockGroup",
                            "useBatch",
                            "costType",
                            "approval",
                            "repeat",
                            "treatment",
                            "invoice",
                          ].includes(x) ? (
                          <select {...props}>
                            <option value="">
                              {x === "treatment"
                                ? baseline.get(r.id)?.treatment ||
                                  "Operating (default)"
                                : "—"}
                            </option>
                            {v && !choicesFor[x].includes(v) && (
                              <option value={v}>{v}</option>
                            )}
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
                            style={{
                              ...props.style,
                              textAlign: known(v) ? "right" : "left",
                            }}
                          />
                        )}
                      </td>
                    );
                  })}
                  <td>
                    {r.approval && <small>{r.approval}</small>}
                    {!locked &&
                      !lockedRow(r) &&
                      !baseline.get(r.id)?.approval && (
                        <button
                          title={
                            baseline.has(r.id) ? "Delete row" : "Clear row"
                          }
                          disabled={
                            !canRemove(r) || (!baseline.has(r.id) && !filled(r))
                          }
                          onClick={() => removeRow(i)}
                        >
                          <Trash2 />
                          {baseline.has(r.id) ? "Delete" : "Clear"}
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
                    : x === "boxes"
                      ? packTotal(valid)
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
