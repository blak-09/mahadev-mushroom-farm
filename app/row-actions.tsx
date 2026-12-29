import { useState } from "react";
import { Row, fmt, money, today } from "../lib/farm";
import { returnRow } from "../lib/workflows";
import { useFarm } from "./context";
export function SaleActions({ sale, dirty }: { sale: Row; dirty: boolean }) {
  const { raw, run, preview, edit, setDay } = useFarm();
  const [form, setForm] = useState<Row>(() => ({
    date: today(),
    id: crypto.randomUUID(),
    returnOf: sale.id,
  }));
  const [busy, wait] = useState(false);
  let message = "",
    credit: Row | undefined;
  try {
    credit = returnRow(raw, form);
  } catch (e: any) {
    message = e.message;
  }
  const history = raw.sales.filter((r) => r.returnOf === sale.id);
  return (
    <>
      <div className="actions bar">
        <button
          disabled={dirty}
          onClick={() => preview("sales", { invoice: sale.id })}
        >
          {sale.returnOf ? "Credit note PDF" : "Invoice PDF"}
        </button>
        {sale.returnOf && (
          <span>
            Credit for {sale.returnOf.slice(0, 8)} · {sale.notes}
          </span>
        )}
        {history.map((r) => (
          <button key={r.id} disabled={dirty} onClick={() => setDay(r.date)}>
            Credit {money(r.amount)} · {fmt(r.date)}
          </button>
        ))}
      </div>
      {edit && !sale.returnOf && !dirty && (
        <details>
          <summary>Record sale return</summary>
          <p>
            Only return stock that can be sold again. A credit reduces the open
            balance first. Record any refund already made using its method and
            reference.
          </p>
          <div className="actions">
            {Object.entries({
              date: "Return date",
              qty: "Returned kg",
              notes: "Return reason",
              method: "Refund method",
              reference: "Refund reference",
            }).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type={key === "date" ? "date" : "text"}
                  value={form[key] || ""}
                  list={key === "method" ? "optionsmethod" : undefined}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
            {credit ? (
              <strong>
                Credit {money(credit.amount)} · Refund {money(credit.initial)}
              </strong>
            ) : (
              <small>{message}</small>
            )}
            <button
              disabled={!credit || busy}
              onClick={async () => {
                if (
                  !confirm(
                    "Post this credit and return the quantity to stock? This locks the original sale.",
                  )
                )
                  return;
                wait(true);
                if (await run({ action: "save", k: "sales", rows: [form] })) {
                  setDay(form.date);
                  setForm({
                    ...form,
                    id: crypto.randomUUID(),
                    qty: "",
                    reference: "",
                    notes: "",
                  });
                }
                wait(false);
              }}
            >
              Post return
            </button>
          </div>
        </details>
      )}
    </>
  );
}
export function ExpenseReview({ row, dirty }: { row: Row; dirty: boolean }) {
  const { run, admin } = useFarm();
  return (
    <div className="actions bar">
      <strong>
        {row.approval} {row.reviewer && " · " + row.reviewer}
      </strong>
      {row.approval === "Pending" &&
        admin &&
        ["Approved", "Rejected"].map((decision) => (
          <button
            disabled={dirty}
            key={decision}
            onClick={() => {
              if (confirm(decision + " · " + money(row.amount) + "?"))
                run({ action: "save", k: "expenses", decision, rows: [row] });
            }}
          >
            {decision === "Approved" ? "Approve expense" : "Reject expense"}
          </button>
        ))}
    </div>
  );
}
