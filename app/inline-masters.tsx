import { useState } from "react";
import { useFarm } from "./context";
import { Masters } from "./masters";
import { Row, fields, label, choices, dateFields } from "../lib/farm";
import { isRetired, linked } from "../lib/masters";
export function InlineMasters() {
  const { raw, c, run, notify } = useFarm();
  const [config, set] = useState<Row>(c),
    [kind, choose] = useState("customers"),
    [entry, edit] = useState<Row>({}),
    [busy, wait] = useState(false);
  const rows = raw[kind],
    key = linked[kind];
  async function save() {
    wait(true);
    if (
      await run({
        action: "save",
        k: kind,
        rows: [{ ...entry, id: entry.id || crypto.randomUUID() }],
      })
    ) {
      edit({});
      notify("Register updated");
    }
    wait(false);
  }
  return (
    <div>
      <div className="actions">
        <select
          aria-label="Linked register"
          value={kind}
          onChange={(e) => {
            choose(e.target.value);
            edit({});
          }}
        >
          {Object.keys(linked).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="Select master record"
          value={entry.id || ""}
          onChange={(e) =>
            edit(rows.find((r) => r.id === e.target.value) || {})
          }
        >
          <option value="">Add new</option>
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {isRetired(config, key, r.name) ? " (inactive)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="settings">
        {fields[kind].split(" ").map((x) => {
          const attrs = {
            value: entry[x] || "",
            onChange: (
              e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
            ) => edit({ ...entry, [x]: e.target.value }),
          };
          return (
            <label key={x}>
              {label[x]}
              {x === "status" ? (
                <select {...attrs}>
                  <option value="">Choose</option>
                  {choices(kind).status.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <input
                  {...attrs}
                  list={"options" + x}
                  type={dateFields.includes(x) ? "date" : "text"}
                />
              )}
            </label>
          );
        })}
      </div>
      <div className="actions">
        <button disabled={busy || !entry.name?.trim()} onClick={save}>
          Save register entry
        </button>
        {entry.id && (
          <button
            disabled={busy}
            onClick={async () => {
              const original = rows.find((r) => r.id === entry.id)!;
              const id = "retired_" + key;
              const current: string[] = JSON.parse(c[id] || "[]");
              const next = JSON.stringify(
                current.includes(original.name)
                  ? current.filter((n) => n !== original.name)
                  : [...current, original.name],
              );
              wait(true);
              if (
                await run({ action: "settings", value: { ...c, [id]: next } })
              )
                set({ ...config, [id]: next });
              wait(false);
            }}
          >
            {isRetired(c, key, rows.find((r) => r.id === entry.id)?.name || "")
              ? "Reactivate"
              : "Deactivate"}
          </button>
        )}
      </div>
      <Masters c={config} set={set} inline />
      <button
        className="primary"
        disabled={busy}
        onClick={async () => {
          wait(true);
          await run({ action: "settings", value: config });
          wait(false);
        }}
      >
        Save choices
      </button>
    </div>
  );
}
