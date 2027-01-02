import { useState } from "react";
import { signOut } from "next-auth/react";
import { entryFields } from "../lib/profiles";
import { names, label, today, choices, dateFields, Row } from "../lib/farm";

export function EntryDesk({ state, run, refresh, message }: any) {
  const spec = entryFields(state.user.profile);
  const [k, choose] = useState(Object.keys(spec)[0]),
    [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  const data = state.entries,
    fields = spec[k].split(" ");
  const options: Record<string, string[]> = {
    ...choices(k),
    method: ["Cash", "Bank Transfer", "UPI"],
    movement: ["Used", "Wastage"],
  };
  for (const [key, source] of Object.entries({
    party: "customers",
    batch: "batches",
    room: "rooms",
  }))
    options[key] = (data[source] || []).map((r: Row) => r.name);
  return (
    <main style={{ maxWidth: 1150, margin: "auto", padding: 20 }}>
      <section className="panel">
        <div className="heading">
          <h2>Mahadev Mushroom Farm</h2>
          <button
            disabled={busy}
            onClick={() => refresh().catch(() => warn("Refresh failed"))}
          >
            Refresh
          </button>
          <button onClick={() => signOut()}>Sign out</button>
        </div>
        <p>
          {state.user.name} · {state.user.profile} · New entries only. Ask an
          administrator for corrections.
        </p>
        <div className="actions bar">
          {Object.keys(spec).map((key) => (
            <button
              key={key}
              disabled={busy}
              className={key === k ? "primary" : ""}
              onClick={() => {
                if (
                  key !== k &&
                  confirm("Switch registers and discard unsaved fields?")
                ) {
                  choose(key);
                  warn("");
                }
              }}
            >
              {names[key]}
            </button>
          ))}
        </div>
        <h3>{names[k]}</h3>
        <form
          key={k}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const row = {
              ...Object.fromEntries(new FormData(form)),
              id: crypto.randomUUID(),
            };
            setBusy(true);
            warn("");
            try {
              if (await run({ action: "save", k, rows: [row] }, false, warn))
                form.reset();
            } finally {
              setBusy(false);
            }
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))",
              gap: 12,
            }}
          >
            {fields.map((field) => (
              <label key={field} style={{ display: "grid", gap: 5 }}>
                {label[field] || field}
                {field === "invoice" ? (
                  <select name={field} required>
                    <option value="">Choose open sale</option>
                    {data.sales
                      .filter((r: Row) => +r.pending > 0)
                      .map((r: Row) => (
                        <option key={r.id} value={r.id}>
                          {r.date} · {r.party} ·{" "}
                          {r.reference || r.id.slice(0, 8)} · ₹{r.pending}
                        </option>
                      ))}
                  </select>
                ) : options[field] ? (
                  <select name={field}>
                    <option value="">Choose</option>
                    {options[field].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    name={field}
                    type={dateFields.includes(field) ? "date" : "text"}
                    defaultValue={field === "date" ? today() : ""}
                  />
                )}
              </label>
            ))}
          </div>
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save entry"}
          </button>
          <p role="status">{error || message}</p>
        </form>
        <h3>Recent entries</h3>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                {fields.map((f) => (
                  <th key={f}>{label[f] || f}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data[k]
                .slice(-50)
                .reverse()
                .map((r: Row) => (
                  <tr key={r.id}>
                    {fields.map((f) => (
                      <td key={f}>{r[f]}</td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
