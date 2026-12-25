import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import { Menu, LayoutDashboard, Table2 } from "lucide-react";
import Dashboard from "../app/dashboard";
import { Context } from "../app/context";
import { models, names, Data, enrich, today, shift, fmt } from "../lib/farm";
import { report } from "../lib/reports";

const end = today();
const raw: Data = Object.fromEntries(Object.keys(models).map((k) => [k, []]));
for (const n of ["A", "B", "C"]) {
  const room = "Room " + n;
  raw.rooms.push({ name: room, status: "Occupied", capacity: "800" });
  raw.batches.push({
    name: "Lot " + n,
    room,
    date: shift(end, -29),
    stage: "Flush 1",
    status: "Harvesting",
    item: "Button",
  });
  raw.customers.push({ name: "Demo Market " + n, opening: "0" });
}
raw.suppliers.push({ name: "Demo Supply", opening: "0" });
for (let i = 0; i < 30; i++) {
  const date = shift(end, i - 29),
    n = "ABC"[i % 3],
    qty = 25 + ((i * 13) % 21),
    rate = 125 + (i % 8);
  const common = { date, batch: "Lot " + n, stage: "Flush 1", item: "Button" };
  const amount = String(qty * rate),
    cost = String(1200 + i * 17);
  raw.harvest.push({
    ...common,
    id: "H" + i,
    gross: String(qty + 3),
    waste: String(i % 3),
    grossState: "Number",
    wasteState: "Number",
  });
  raw.sales.push({
    ...common,
    id: "S" + i,
    party: "Demo Market " + n,
    qty: String(qty),
    rate: String(rate),
    amount,
    initial: i % 5 ? amount : "0",
    status: i % 5 ? "Paid" : "Pending",
    method: i % 2 ? "Cash" : "UPI",
    due: shift(date, 7),
    packing: "Loose",
    boxes: "NA",
  });
  raw.expenses.push({
    ...common,
    id: "E" + i,
    category: ["Packing", "Transport", "Compost"][i % 3],
    vendor: "Demo Supply",
    amount: cost,
    initial: cost,
    status: "Paid",
    method: "Cash",
    treatment: "Expense",
  });
}
const d = enrich(raw),
  titles: Record<string, string> = {
    home: "Dashboard",
    ...names,
    history: "Recent Reports",
    logs: "Activity",
  };
const compact = () => window.innerWidth < 960;
function Demo() {
  const [page, setPage] = useState("home"),
    [closed, toggle] = useState(compact),
    [days, period] = useState(30);
  const f = { from: shift(end, 1 - days), to: end };
  function go(key: string) {
    setPage(key);
    if (compact()) toggle(true);
    window.scrollTo(0, 0);
  }
  const table = names[page] ? report(d, page, f) : null;
  return (
    <Context.Provider
      value={{ raw, d, f, go, state: { history: [], logs: [] } }}
    >
      <div className={closed ? "shell closed" : "shell"}>
        <aside>
          <div className="brand">
            <img src="/logo.png" alt="Farm logo" />
            <div>
              Mahadev<span>Mushroom Farm</span>
            </div>
          </div>
          <nav>
            <small>READ-ONLY DEMO</small>
            {[
              "home",
              "sales",
              "expenses",
              "harvest",
              "rooms",
              "batches",
              "customers",
              "inventory",
              "monthly",
              "cash",
              "bank",
              "profit",
            ].map((k) => (
              <button
                key={k}
                className={page === k ? "active" : ""}
                onClick={() => go(k)}
              >
                {k === "home" ? <LayoutDashboard /> : <Table2 />}
                {titles[k]}
              </button>
            ))}
          </nav>
        </aside>
        <main>
          <header>
            <button
              aria-label="Toggle navigation"
              onClick={() => toggle(!closed)}
            >
              <Menu />
            </button>
            <strong>Demo · Sample data only</strong>
            <select
              aria-label="Period"
              value={days}
              onChange={(e) => period(+e.target.value)}
            >
              {[7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
          </header>
          <article>
            <div className="heading">
              <div>
                <h1>{titles[page]}</h1>
                <small>
                  {fmt(f.from)} – {fmt(end)}
                </small>
              </div>
              {page !== "home" && (
                <button onClick={() => go("home")}>Back to dashboard</button>
              )}
            </div>
            {page === "home" ? (
              <Dashboard />
            ) : table ? (
              <div className="panel" style={{ overflow: "auto" }}>
                <table className="official">
                  <thead>
                    <tr>
                      {table.cols.map((c, i) => (
                        <th key={i}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      {table.totals.map((v, i) => (
                        <td key={i}>{v}</td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
                {!table.rows.length && <p>No records in this period.</p>}
              </div>
            ) : (
              <p>No activity in this read-only demo.</p>
            )}
          </article>
        </main>
      </div>
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<Demo />);
