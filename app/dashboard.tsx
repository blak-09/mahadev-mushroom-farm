import { useEffect, useState, useMemo } from "react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
} from "recharts";
import {
  ArrowUpRight,
  IndianRupee,
  Wallet,
  Boxes,
  Scale,
  ChartSpline,
  ClipboardList,
  Plus,
  FileSpreadsheet,
  ReceiptText,
  Sprout,
} from "lucide-react";
import { useFarm } from "./context";
import {
  Row,
  group,
  sum,
  fmt,
  money,
  num,
  NA,
  inventory,
  today,
  net,
  register,
  names,
  known,
} from "../lib/farm";
import { outstanding } from "../lib/outstanding";
import { metrics, filterData, cashDocuments } from "../lib/reports";
const colors = [
  "#18734a",
  "#eca94b",
  "#7a93d6",
  "#80be92",
  "#ca784e",
  "#80bccc",
];
const trends = [
  "Sales vs Expenses",
  "Daily Sales Trend",
  "Monthly Revenue Trend",
  "Operating surplus trend",
  "Production vs Sales",
  "Wastage Trend",
  "Average Selling Price Trend",
  "Receipts vs payments",
];
const segments = [
  "Expense Category Breakdown",
  "Batch-wise Sales",
  "Room-wise Production",
  "Flush-wise Production",
  "Customer-wise Revenue",
  "Payment Status Distribution",
  "Product-wise Sales",
];
export default function Dashboard() {
  const { d, raw, go, f, state } = useFarm(),
    [view, change] = useState("Overview"),
    [trend, line] = useState(0),
    [segment, pie] = useState(0),
    [tab, switchTab] = useState(0);
  const a = filterData(d, f);
  const purchases = a.expenses.filter((r) => r.purchase);
  const receipts = cashDocuments(a, "In"),
    payouts = cashDocuments(a, "Out");
  const pools = useMemo(() => inventory(d), [d]);
  const query = new URLSearchParams({
    profitSummary: "1",
    revision: String(state.revision),
    from: f.from,
    to: f.to,
  }).toString();
  const [result, show] = useState<{
    key: string;
    gross?: string;
    net?: string;
    warnings: string[];
  }>();
  const profit = result?.key === query ? result : undefined;
  useEffect(() => {
    if (view !== "Finance") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/farm?" + query, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (data.actor !== state.user.id) throw Error();
        if (!controller.signal.aborted) show({ ...data, key: query });
      } catch {
        if (!controller.signal.aborted)
          show({
            key: query,
            warnings: [
              "Posted profit unavailable. Refresh or open Profit & Loss.",
            ],
          });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [view, query, state.user.id]);
  a.expenses = a.expenses.filter((r) => !r.purchase);
  const m = metrics(a),
    { sales: s, expenses: e, harvest: h } = a;
  const cash = (yes: boolean) => {
    const a = register(d).filter((x) =>
      yes
        ? x.method === "Cash"
        : ["Bank Transfer", "UPI", "Cheque"].includes(x.method),
    );
    return a.length ? money(net(sum(a, "debit"), sum(a, "credit"))) : NA;
  };
  const kg = (x: string) => (known(x) ? num(x) + " kg" : NA);
  const fin = [
    ["Total Sales", money(m.revenue), "sales"],
    ["Total Expenses", money(m.expenses), "expenses"],
    ["Payments Received", money(sum(receipts, "amount")), "receipts"],
    ["Payments Made", money(sum(payouts, "amount")), "payouts"],
    ["Net Purchases", money(sum(purchases, "amount")), "purchases"],
    [
      "Gross Profit · Posted",
      profit ? money(profit.gross || "") : "Loading…",
      "earnings",
    ],
    [
      "Net Profit · Posted",
      profit ? money(profit.net || "") : "Loading…",
      "earnings",
    ],
    ["Inventory Value", money(sum(pools, "value", true)), "inventory"],
    [
      "Pending Customers",
      money(sum(outstanding(d, "receivables", { to: f.to }), "pending", true)),
      "outstanding",
    ],
    [
      "Pending Suppliers",
      money(sum(outstanding(d, "payables", { to: f.to }), "pending", true)),
      "outstanding",
    ],
    ["Cash Balance", cash(true), "cash"],
    ["Bank Balance", cash(false), "bank"],
    ["Operating Expenses", money(m.operating), "profit"],
    ["Operating Surplus", money(m.surplus), "profit"],
    [
      "Surplus / Sales",
      known(m.surplusRate) ? m.surplusRate + "%" : NA,
      "profit",
    ],
    ["Average Selling Price / kg", money(m.average), "monthly"],
    ["Operating Expenses / kg Produced", money(m.operatingPerKg), "batch"],
  ];
  const ops = [
    ["Total Production", kg(m.production), "harvest"],
    ["Gross Weight", kg(m.gross), "harvest"],
    ["Net Weight", kg(m.production), "harvest"],
    ["Quantity Sold", kg(m.qty), "sales"],
    ["Wastage", kg(m.waste), "wastage"],
    ["Wastage Rate", known(m.wasteRate) ? m.wasteRate + "%" : NA, "wastage"],
    [
      "Active Batches",
      String(
        d.batches.filter((x) =>
          ["Active", "In Progress", "Ready for Harvest", "Harvesting"].includes(
            x.status,
          ),
        ).length,
      ),
      "batches",
    ],
    [
      "Active Rooms",
      String(
        d.rooms.filter((x) =>
          ["Occupied", "Production Active"].includes(x.status),
        ).length,
      ),
      "rooms",
    ],
    [
      "Completed Batches",
      String(d.batches.filter((x) => x.status === "Completed").length),
      "batches",
    ],
    [
      "Available Stock",
      kg(
        sum(
          pools.filter(
            (r) =>
              r.stockGroup === "Finished Goods" &&
              r.unit.toLowerCase() === "kg",
          ),
          "balance",
          true,
        ),
      ),
      "inventory",
    ],
    [
      "Today’s Harvest",
      kg(
        sum(
          raw.harvest
            .filter((r) => r.date === today())
            .map((r) => ({ ...r, net: net(r.gross, r.waste) })),
          "net",
          true,
        ),
      ),
      "harvest",
    ],
    [
      "Current Flush Stages",
      Array.from(
        new Set(
          d.flush.filter((r) => r.status === "Active").map((r) => r.stage),
        ),
      ).join(", ") || "—",
      "flush",
    ],
  ];
  const cards =
    view === "Overview"
      ? [fin[0], fin[1], ops[0], ops[3]]
      : view === "Finance"
        ? fin
        : ops;
  const period = (r: Row) => r.date.slice(0, trend === 2 ? 7 : 10);
  const buckets = new Map(
    [s, e, h, a.accounts, a.payments, receipts, payouts].map(
      (rows) => [rows, Map.groupBy(rows, period)] as const,
    ),
  );
  const data = [
    ...new Set(
      [
        ...s,
        ...e,
        ...h,
        ...(trend === 7 ? [...receipts, ...payouts] : []),
        ...a.accounts.filter((r) =>
          ["Other Income", "Other Expense"].includes(r.movement),
        ),
      ].map(period),
    ),
  ]
    .sort()
    .map((day) => {
      const rows = (entries: Row[]) => buckets.get(entries)?.get(day) || [];
      const b = metrics({
        ...a,
        sales: rows(s),
        expenses: rows(e),
        harvest: rows(h),
        accounts: rows(a.accounts),
        payments: rows(a.payments),
      });
      return {
        day: fmt(day),
        Sales: +b.revenue,
        Expenses: +b.expenses,
        "Provisional surplus": +b.surplus,
        Production: +b.production,
        Sold: +b.qty,
        Waste: +b.waste,
        Rate: +b.average,
        Receipts: +sum(rows(receipts), "amount"),
        Payments: +sum(rows(payouts), "amount"),
      };
    });
  const axes = [
    ["Sales", "Expenses"],
    ["Sales"],
    ["Sales"],
    ["Provisional surplus"],
    ["Production", "Sold"],
    ["Waste"],
    ["Rate"],
    ["Receipts", "Payments"],
  ][trend];
  const slices = group(
    [e, s, h, h, s, s, s][segment],
    ["category", "batch", "room", "stage", "party", "state", "item"][segment],
  )
    .map(([name, a]) => ({
      name,
      value:
        segment === 5
          ? a.length
          : +sum(a, [2, 3].includes(segment) ? "net" : "amount", true),
    }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);
  const tables = [
    "Sales Transactions",
    "Recent Expenses",
    "Pending Payments",
    "Top Customers",
    "Active Batches",
    "Room Performance",
    "Recent Reports",
    "Activity",
  ];
  const target = [
    "sales",
    "expenses",
    "customer",
    "customers",
    "batches",
    "room",
    "history",
    "logs",
  ][tab];
  const rows: string[][][] = [
    s
      .slice()
      .reverse()
      .map((r) => [
        fmt(r.date),
        r.party,
        r.batch,
        kg(r.qty),
        money(r.amount),
        r.state,
      ]),
    e
      .slice()
      .reverse()
      .map((r) => [
        fmt(r.date),
        r.category,
        r.vendor,
        money(r.amount),
        r.state,
      ]),
    d.sales
      .filter((r) => +r.pending > 0)
      .map((r) => [r.party, fmt(r.due), money(r.pending)]),
    group(s, "party")
      .sort((a, b) => +sum(b[1], "amount") - +sum(a[1], "amount"))
      .map(([x, a]) => [x, kg(sum(a, "qty")), money(sum(a, "amount"))]),
    d.batches
      .filter((r) =>
        ["Active", "In Progress", "Ready for Harvest", "Harvesting"].includes(
          r.status,
        ),
      )
      .map((r) => [r.name, r.room, r.stage, r.status]),
    group(h, "room").map(([x, a]) => [x, kg(sum(a, "net", true))]),
    state.history.map((r: any) => [r.title, r.author]),
    state.logs.map((r: any) => [r.user.name, r.action, r.target]),
  ];
  return (
    <>
      <div className="heading">
        <div className="tabs">
          {["Overview", "Finance", "Operations"].map((x) => (
            <button
              key={x}
              className={view === x ? "active" : ""}
              onClick={() => change(x)}
            >
              {x}
            </button>
          ))}
        </div>
        <small>
          {fmt(f.from)} – {fmt(f.to)} · INR
        </small>
      </div>
      {view === "Finance" &&
        profit?.warnings.map((note) => (
          <p className="hint" key={note}>
            {note}
          </p>
        ))}
      <div className="cards">
        {cards.map(([title, v, key], i) => {
          const Icon = [IndianRupee, Wallet, Sprout, Scale][i % 4];
          return (
            <button className="panel kpi" key={title} onClick={() => go(key)}>
              <span>
                <i className={"icon i" + (i % 4)}>
                  <Icon />
                </i>
                {title}
                <ArrowUpRight />
              </span>
              <strong className={v === NA ? "muted" : ""}>{v}</strong>
            </button>
          );
        })}
      </div>
      {!raw.rooms.length && (
        <div className="setup panel">
          <i className="icon">
            <Sprout />
          </i>
          <div>
            <h3>Set up your farm</h3>
            <p>Add a room and batch before recording your first harvest.</p>
          </div>
          <button onClick={() => go("rooms")}>
            <Plus />
            Add room
          </button>
          <button onClick={() => go("batches")}>Add batch</button>
          <button onClick={() => go("customers")}>Add customer</button>
        </div>
      )}
      <div className="charts">
        <section className="panel">
          <select
            className="chartTitle"
            value={trend}
            onChange={(e) => line(+e.target.value)}
          >
            {trends.map((x, i) => (
              <option key={x} value={i}>
                {x}
              </option>
            ))}
          </select>
          {data.length ? (
            <div
              onClick={() =>
                go(
                  trend === 7
                    ? "cashFlow"
                    : [4, 5].includes(trend)
                      ? "harvest"
                      : trend === 3
                        ? "profit"
                        : "monthly",
                )
              }
            >
              <div className="legend">
                {axes.map((x, i) => (
                  <span key={x}>
                    <i style={{ background: colors[i] }} />
                    {x}
                  </span>
                ))}
              </div>
              <ResponsiveContainer width="100%" height={215}>
                <AreaChart data={data}>
                  <CartesianGrid vertical={false} strokeDasharray="4 4" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis width={60} axisLine={false} tickLine={false} />
                  <Tooltip />
                  {axes.map((x, i) => (
                    <Area
                      key={x}
                      dataKey={x}
                      stroke={colors[i]}
                      fill={colors[i]}
                      fillOpacity={0.08}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="empty graph">
              <ChartSpline />
              No entries in this period
            </div>
          )}
        </section>
        <section className="panel">
          <select
            className="chartTitle"
            value={segment}
            onChange={(e) => pie(+e.target.value)}
          >
            {segments.map((x, i) => (
              <option key={x} value={i}>
                {x}
              </option>
            ))}
          </select>
          {slices.length ? (
            <div
              onClick={() =>
                go(
                  [
                    "expenses",
                    "batch",
                    "room",
                    "stage",
                    "customer",
                    "payments",
                    "monthly",
                  ][segment],
                )
              }
            >
              <ResponsiveContainer width="100%" height={178}>
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="value"
                    innerRadius={54}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {slices.map((x, i) => (
                      <Cell key={x.name} fill={colors[i % 6]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="legend">
                {slices.map((x, i) => (
                  <span key={x.name}>
                    <i style={{ background: colors[i % 6] }} />
                    {x.name} · {num(x.value)}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="empty">
              <div className="ring" />
              No breakdown available
            </div>
          )}
        </section>
      </div>
      <div className="panel">
        <div className="heading">
          <select
            className="chartTitle"
            value={tab}
            onChange={(e) => switchTab(+e.target.value)}
          >
            {tables.map((x, i) => (
              <option key={i} value={i}>
                {x}
              </option>
            ))}
          </select>
          <button onClick={() => go(target)}>
            View all <ArrowUpRight />
          </button>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Date|Party|Batch|Quantity|Amount|Status",
                  "Date|Category|Vendor|Amount|Status",
                  "Customer|Due|Pending",
                  "Customer|Quantity|Sales",
                  "Batch|Room|Flush|Status",
                  "Room|Production",
                  "Report|Author",
                  "User|Action|Register",
                ][tab]
                  .split("|")
                  .map((x) => (
                    <th key={x}>{x}</th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {rows[tab].slice(0, 6).map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows[tab].length && <p className="blank">No matching records</p>}
      </div>
    </>
  );
}
