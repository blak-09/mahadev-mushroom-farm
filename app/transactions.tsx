import { useRef, useState } from "react";
import { useFarm, fileData } from "./context";
import {
  today,
  Row,
  names,
  enrich,
  fmt,
  dec,
  money,
  sum,
  known,
} from "../lib/farm";
import { report } from "../lib/reports";
import { lineAmount } from "../lib/transactions";
import { available, isRetired } from "../lib/masters";
import { DataTable } from "./grid";
import { Filters } from "./workspace";

export function Transactions() {
  const {
    page: k,
    raw,
    c,
    f,
    run,
    notify,
    download,
    preview,
    edit,
  } = useFarm();
  const purchasing = k === "purchases",
    incoming = k === "receipts",
    side = incoming ? "In" : "Out";
  const [entry, set] = useState<Row>({ date: today() }),
    [parts, allocate] = useState<Row>({}),
    [busy, wait] = useState(false);
  const [items, setItems] = useState<Row[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const all = enrich(raw),
    charges = all.expenses.filter((r) => r.purchase === "Purchase");
  const original = charges.find((r) => r.id === entry.returnOf);
  const statements = all.accounts.filter(
    (r) => r.side === side && r.counterparty === entry.counterparty,
  );
  const advance = statements.find((r) => r.id === entry.advance);
  const parties = raw[incoming ? "customers" : "suppliers"].filter(
    (r) => !isRetired(c, incoming ? "party" : "vendor", r.name),
  );
  const open = (incoming ? all.sales : all.expenses).filter(
    (r) =>
      !r.returnOf &&
      r[incoming ? "party" : "vendor"] === entry.counterparty &&
      +r.pending > 0 &&
      r.date <= entry.date,
  );
  const selected = open
    .filter((r) => parts[r.id])
    .map((r) => ({ invoice: r.id, amount: parts[r.id] }));
  const allocated = sum(selected, "amount");
  const amount = advance?.available || entry.amount;
  const left = known(amount) ? dec(amount).minus(allocated).toString() : "";
  const history = report(enrich(raw, f.to), k, f);
  function change(key: string, value: string) {
    if (["date", "advance", "counterparty"].includes(key)) allocate({});
    if (key === "counterparty" || key === "advance")
      set({ date: entry.date, counterparty: entry.counterparty, [key]: value });
    else set({ ...entry, [key]: value });
  }
  function field(
    key: string,
    title: string,
    choices?: string[],
    type = "text",
  ) {
    return (
      <label>
        {title}
        <input
          type={type}
          list={choices ? "tx-" + key : undefined}
          value={entry[key] || ""}
          onChange={(e) => change(key, e.target.value)}
        />
        {choices && (
          <datalist id={"tx-" + key}>
            {choices.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        )}
      </label>
    );
  }
  function taxChoice(row: Row, update: (r: Row) => void) {
    return (
      <label>
        Tax rate
        <select
          value={row.taxRate || ""}
          onChange={(e) => update({ ...row, taxRate: e.target.value, tax: "" })}
        >
          <option value="">Manual amount or none</option>
          {available(c, "taxRate").map((rate) => (
            <option key={rate} value={rate}>
              {rate}%
            </option>
          ))}
        </select>
      </label>
    );
  }
  function clear() {
    setItems([]);
    set({ date: today() });
    allocate({});
    if (file.current) file.current.value = "";
  }
  async function post() {
    if (busy) return;
    if (
      !purchasing &&
      +left > 0 &&
      !confirm("Keep " + money(left) + " as an unallocated advance?")
    )
      return;
    if (
      original &&
      !confirm("Return this stock to the supplier and post the credit?")
    )
      return;
    wait(true);
    try {
      const attachment = file.current?.files?.[0];
      const result = await run({
        action: purchasing ? "purchase" : "settle",
        entry: { ...entry, side, id: crypto.randomUUID() },
        allocations: selected,
        ...(purchasing ? { items } : {}),
        ...(attachment ? { file: await fileData(attachment) } : {}),
      });
      if (result) clear();
    } catch (e: any) {
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  let total = "",
    refund = "";
  if (purchasing && known(entry.qty))
    try {
      if (!original && known(entry.rate))
        total = items
          .reduce((a, r) => a.plus(lineAmount(r)), dec(lineAmount(entry)))
          .toFixed(2);
      if (original) {
        const prior = all.expenses.filter((r) => r.returnOf === original.id);
        total = dec(original.amount)
          .mul(dec(entry.qty).minus(sum(prior, "qty")))
          .div(original.qty)
          .toDecimalPlaces(2)
          .plus(sum(prior, "amount"))
          .toFixed(2);
        refund = dec(total).gt(original.pending)
          ? dec(total).minus(original.pending).toFixed(2)
          : "0";
      }
    } catch {
      total = "";
    }
  return (
    <section className="panel">
      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            post();
          }}
        >
          <h3>
            {purchasing
              ? original
                ? "Purchase return"
                : "New inventory purchase"
              : incoming
                ? "Receive from customer"
                : "Pay supplier"}
          </h3>
          <fieldset
            disabled={busy}
            style={{ border: 0, padding: 0, minWidth: 0 }}
          >
            <div className="settings">
              {field("date", "Date", undefined, "date")}
              {purchasing ? (
                <>
                  <label>
                    Original purchase
                    <select
                      value={entry.returnOf || ""}
                      onChange={(e) => {
                        clear();
                        set({ date: entry.date, returnOf: e.target.value });
                      }}
                    >
                      <option value="">New purchase</option>
                      {charges.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.vendor} · {r.bill} · {r.description}
                        </option>
                      ))}
                    </select>
                  </label>
                  {field(
                    "bill",
                    original ? "Return number" : "Purchase number",
                  )}
                  {!original && (
                    <>
                      {field(
                        "vendor",
                        "Supplier",
                        parties.map((p) => p.name),
                      )}
                      {field(
                        "description",
                        "Material / product",
                        available(
                          c,
                          "item",
                          charges.map((x) => x.description),
                        ),
                      )}
                      {field(
                        "batch",
                        "Batch (optional)",
                        raw.batches.map((b) => b.name),
                      )}
                      {field(
                        "unit",
                        "Unit",
                        available(
                          c,
                          "unit",
                          all.stock.map((r) => r.unit),
                        ),
                      )}
                      {field("stockGroup", "Stock category", [
                        "Raw Materials",
                        "Packaging Materials",
                        "Finished Goods",
                      ])}
                      {field("expiry", "Expiry", undefined, "date")}
                      {field("rate", "Rate (INR)")}
                      {field("discount", "Discount (INR)")}
                      {taxChoice(entry, set)}
                      {!entry.taxRate && field("tax", "Tax amount (INR)")}
                      {field("initial", "Paid now (INR)")}
                      {field("due", "Due date", undefined, "date")}
                    </>
                  )}
                  {field(
                    "qty",
                    original
                      ? "Return quantity (" + original.unit + ")"
                      : "Quantity",
                  )}
                  <label>
                    Invoice attachment
                    <input
                      ref={file}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                    />
                  </label>
                </>
              ) : (
                <>
                  {field(
                    "counterparty",
                    incoming ? "Customer" : "Supplier",
                    parties.map((r) => r.name),
                  )}
                  <label>
                    Funds
                    <select
                      value={entry.advance || ""}
                      onChange={(e) => change("advance", e.target.value)}
                    >
                      <option value="">New transaction</option>
                      {statements
                        .filter((a) => +a.available > 0)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.reference} · {money(a.available)} available
                          </option>
                        ))}
                    </select>
                  </label>
                  {!advance && field("amount", "Amount (INR)")}
                </>
              )}
              {!advance && (
                <>
                  {field(
                    "method",
                    original ? "Refund mode" : "Payment mode",
                    available(c, "method"),
                  )}
                  {field("account", "Account", available(c, "account"))}
                  {field("reference", "Reference number")}
                  {field("notes", original ? "Return reason" : "Notes")}
                </>
              )}
            </div>
            {purchasing && !original && (
              <>
                {items.map((r, i) => {
                  const update = (next: Row) =>
                    setItems(items.map((v, j) => (j === i ? next : v)));
                  return (
                    <fieldset key={i}>
                      <legend>Item {i + 2}</legend>
                      <div className="settings">
                        {Object.entries({
                          stockGroup: "Stock category",
                          expiry: "Expiry",
                          description: "Material / product",
                          unit: "Unit",
                          qty: "Quantity",
                          rate: "Rate (INR)",
                          discount: "Discount (INR)",
                          tax: "Tax amount (INR)",
                        }).map(([key, label]) =>
                          key === "tax" && r.taxRate ? null : (
                            <label key={key}>
                              {label}
                              <input
                                type={key === "expiry" ? "date" : "text"}
                                list={"tx-" + key}
                                value={r[key] || ""}
                                onChange={(e) =>
                                  update({ ...r, [key]: e.target.value })
                                }
                              />
                            </label>
                          ),
                        )}
                        {taxChoice(r, update)}
                        <button
                          type="button"
                          onClick={() =>
                            setItems(items.filter((_, j) => j !== i))
                          }
                        >
                          Remove item
                        </button>
                      </div>
                    </fieldset>
                  );
                })}
                <div className="actions bar">
                  <button
                    type="button"
                    disabled={items.length >= 49}
                    onClick={() => setItems([...items, {}])}
                  >
                    Add item
                  </button>
                  {!!items.length && (
                    <span>
                      Paid now applies to items in order. Return or settle each
                      line separately.
                    </span>
                  )}
                </div>
              </>
            )}
            {!purchasing && entry.counterparty && (
              <>
                <h3>Allocate to open invoices</h3>
                <div className="scroll">
                  <table className="official">
                    <thead>
                      <tr>
                        {[
                          "Invoice",
                          "Date",
                          "Due",
                          "Outstanding",
                          "Apply (INR)",
                        ].map((v) => (
                          <th key={v}>{v}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {open.map((r) => (
                        <tr key={r.id}>
                          <td>
                            {r.bill || r.id.slice(0, 8)} ·{" "}
                            {r.description || r.item}
                          </td>
                          <td>{fmt(r.date)}</td>
                          <td>{fmt(r.due)}</td>
                          <td>{money(r.pending)}</td>
                          <td>
                            <input
                              aria-label={
                                "Apply " +
                                (r.bill || r.id.slice(0, 8)) +
                                (r.purchaseId ? " " + r.description : "")
                              }
                              value={parts[r.id] || ""}
                              onChange={(e) =>
                                allocate({ ...parts, [r.id]: e.target.value })
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>
                  Leave amounts blank to hold a new advance. Applying an
                  existing advance does not move cash again.
                </p>
              </>
            )}
            <div className="actions bar">
              <strong>
                {purchasing
                  ? original
                    ? "Credit " + money(total) + " · Refund " + money(refund)
                    : "Total " + money(total)
                  : "Allocated " +
                    money(allocated) +
                    " · Remaining " +
                    money(left)}
              </strong>
              <button type="button" onClick={clear}>
                Clear
              </button>
              <button
                className="primary"
                disabled={
                  busy ||
                  (!!advance && !selected.length) ||
                  (!purchasing && +left < 0)
                }
              >
                {busy
                  ? "Saving…"
                  : purchasing
                    ? original
                      ? "Post return"
                      : "Post purchase"
                    : advance
                      ? "Apply advance"
                      : incoming
                        ? "Record receipt"
                        : "Record payment"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      <h3>{names[k]} · History</h3>
      <Filters />
      <div className="actions bar">
        <button onClick={() => download(k)}>Excel</button>
        <button onClick={() => preview(k)}>Preview PDF</button>
      </div>
      <DataTable t={history} />
      {purchasing
        ? all.expenses
            .filter(
              (r) =>
                r.purchase &&
                r.attachment &&
                r.date >= f.from &&
                r.date <= f.to,
            )
            .map((r) => (
              <a
                key={r.id}
                className="list"
                href={
                  "/api/farm?attachment&id=" + encodeURIComponent(r.attachment)
                }
              >
                Attachment · {r.vendor} · {r.bill}
              </a>
            ))
        : all.accounts
            .filter(
              (a) => a.side === side && a.date >= f.from && a.date <= f.to,
            )
            .map((a) => (
              <details key={a.id}>
                <summary>
                  {a.reference} · {a.counterparty} · Unallocated{" "}
                  {money(a.available)}
                </summary>
                {all.payments
                  .filter((p) => p.settlementId === a.id)
                  .map((p) => (
                    <p key={p.id}>
                      {fmt(p.date)} · Invoice {p.invoice.slice(0, 8)} ·{" "}
                      {money(p.amount)}
                    </p>
                  ))}
              </details>
            ))}
    </section>
  );
}
