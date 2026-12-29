import { useState } from "react";
import { Row } from "../lib/farm";
import { masters, norm, values } from "../lib/masters";
import { useFarm } from "./context";
export function Masters({
  c,
  set,
  inline,
}: {
  inline?: boolean;
  c: Row;
  set: (c: Row) => void;
}) {
  const { go, notify } = useFarm();
  const [key, select] = useState("item"),
    [term, search] = useState(""),
    [name, type] = useState(""),
    [editing, edit] = useState("");
  const off = "inactive_" + key,
    active = values(c[key]),
    inactive = values(c[off]),
    rates: [string, string][] = JSON.parse(c.saleRates || "[]");
  function update(a: string[], b: string[]) {
    if (
      [...a, ...b].some((v) => !v || v.includes(",") || v.length > 150) ||
      new Set([...a, ...b].map(norm)).size !== a.length + b.length
    )
      return notify(
        "Enter a unique name without commas (150 characters maximum).",
      );
    set({
      ...c,
      [key]: a.join(","),
      [off]: b.join(","),
      saleRates: JSON.stringify(
        rates.filter(([v]) => key !== "item" || a.includes(v)),
      ),
    });
    type("");
    edit("");
  }
  return (
    <section className="master-editor">
      <h3>Master data</h3>
      {!inline && (
        <div className="actions">
          {["customers", "suppliers", "batches", "rooms"].map((k) => (
            <button key={k} onClick={() => go(k)}>
              Manage {k}
            </button>
          ))}
        </div>
      )}
      <p>
        Save changes below before switching pages. Renaming retires the old
        choice and keeps existing entries intact.
      </p>
      <div className="actions">
        <select
          aria-label="Master list"
          value={key}
          onChange={(e) => {
            select(e.target.value);
            search("");
            edit("");
            type("");
          }}
        >
          {Object.entries(masters).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          placeholder="Search options"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <input
          placeholder="Option name"
          value={name}
          onChange={(e) => type(e.target.value)}
        />
        <button
          disabled={!name.trim() || name.trim() === editing}
          onClick={() =>
            update(
              [...active.filter((x) => x !== editing), name.trim()],
              editing ? [...inactive, editing] : inactive,
            )
          }
        >
          {editing ? "Replace" : "Add"}
        </button>
        {editing && (
          <button
            onClick={() => {
              edit("");
              type("");
            }}
          >
            Cancel
          </button>
        )}
      </div>
      <div className="scroll" style={{ maxHeight: 260 }}>
        {[...active, ...inactive]
          .filter((v) => norm(v).includes(norm(term)))
          .map((v) => (
            <div className="actions list" key={v}>
              <strong>{v}</strong>
              <span className="spacer" />
              {active.includes(v) ? (
                <>
                  {key === "item" && (
                    <input
                      aria-label={"Default rate for " + v}
                      placeholder="Default ₹ / kg"
                      value={rates.find(([x]) => x === v)?.[1] || ""}
                      onChange={(e) =>
                        set({
                          ...c,
                          saleRates: JSON.stringify([
                            ...rates.filter(([x]) => x !== v),
                            ...(e.target.value ? [[v, e.target.value]] : []),
                          ]),
                        })
                      }
                    />
                  )}
                  <button
                    onClick={() => {
                      edit(v);
                      type(v);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    onClick={() =>
                      update(
                        active.filter((x) => x !== v),
                        [...inactive, v],
                      )
                    }
                  >
                    Deactivate
                  </button>
                </>
              ) : (
                <button
                  onClick={() =>
                    update(
                      [...active, v],
                      inactive.filter((x) => x !== v),
                    )
                  }
                >
                  Reactivate
                </button>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}
