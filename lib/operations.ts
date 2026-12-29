import {
  Data,
  Row,
  NA,
  fmt,
  known,
  dec,
  sum,
  ratio,
  names,
  net,
  check,
  clean,
  enrich,
  inventory,
} from "./farm";
import { valuation } from "./stock-cost";
import type { Table } from "./reports";
const total = (a: Row[], key: string) => (a.length ? sum(a, key, true) : "0");
const signed = (n: string) => (known(n) ? dec(n).negated().toString() : NA);
export function operations(all: Data, k: string, f: Row): Table {
  const { from, to } = f;
  all = enrich(all, to);
  const { rows: events, pools } = valuation(all);
  const matches = (r: Row) =>
    ["batch", "room", "item"].every((x) => !f[x] || r[x] === f[x]);
  const during = (r: Row) => r.date >= from && r.date <= to && matches(r);
  const table = (cols: string[], rows: string[][]): Table => ({
    key: k,
    title: names[k],
    from,
    to,
    cols,
    rows,
    totals: [],
  });
  if (k === "inventory") {
    const before = new Map(
      events.filter((e) => e.date < from).map((e) => [e.key, e.balance]),
    );
    const period = Map.groupBy(events.filter(during), (e) => e.key);
    return table(
      [
        "Item",
        "Batch",
        "Room",
        "Category",
        "Unit",
        "Opening",
        "In",
        "Out",
        "Closing",
        "Avg cost",
        "Value (INR)",
        "Next expiry",
      ],
      pools.filter(matches).map((r) => {
        const a = period.get(r.key) || [];
        const flow = (positive: boolean) =>
          a.some((x) => !known(x.delta))
            ? NA
            : dec(
                sum(
                  a.filter((x) => (positive ? +x.delta > 0 : +x.delta < 0)),
                  "delta",
                ),
              )
                .abs()
                .toString();
        return [
          r.item,
          r.batch,
          r.room,
          r.stockGroup || "Unclassified",
          r.unit,
          before.get(r.key) || "0",
          flow(true),
          flow(false),
          r.balance,
          r.average,
          r.value,
          fmt(r.expiry),
        ];
      }),
    );
  }
  if (k === "stockLedger")
    return table(
      [
        "Date",
        "Reference",
        "Item",
        "Batch",
        "Room",
        "Movement",
        "Unit",
        "Change",
        "Balance",
        "Cost (INR)",
        "Value (INR)",
        "Used by",
        "Reason / notes",
      ],
      events
        .filter(during)
        .map((r) => [
          fmt(r.date),
          r.reference,
          r.item,
          r.batch,
          r.room,
          r.kind,
          r.unit,
          r.delta,
          r.balance,
          r.cost,
          r.value,
          r.useBatch,
          [r.reason, r.notes, r.reviewer].filter(Boolean).join(" · "),
        ]),
    );
  if (k === "batchCosts") {
    return table(
      [
        "Batch",
        "Room",
        "Bags",
        "Target kg",
        "Accepted kg",
        "Rejected kg",
        "Yield %",
        "Materials",
        "Labour",
        "Electricity",
        "Other",
        "Cost (INR)",
        "Sales",
        "Est. margin",
      ],
      all.batches
        .filter((b) => matches({ ...b, batch: b.name }))
        .map((b) => {
          const harvest = all.harvest.filter((h) => h.batch === b.name);
          const accepted = total(harvest, "net");
          const sales = all.sales.filter((r) => r.batch === b.name);
          const used = events.filter((e) => e.useBatch === b.name);
          const expenses = all.expenses.filter(
            (e) => e.batch === b.name && e.costType && !e.purchase,
          );
          const pieces = ["Labour", "Electricity", "Other production"].map(
            (type) =>
              sum(
                expenses.filter((x) => x.costType === type),
                "amount",
              ),
          );
          const materials = total(used, "cost");
          const cost =
            known(materials) && (used.length || expenses.length)
              ? pieces.reduce((a, v) => a.plus(v), dec(materials)).toFixed(2)
              : NA;
          const revenue = sum(sales, "amount");
          const cogs = total(
            events
              .filter(
                (r) =>
                  r.batch === b.name &&
                  ["Sale", "Sales return"].includes(r.kind),
              )
              .map((r) => ({
                amount: r.kind === "Sale" ? r.cost : signed(r.cost),
              })),
            "amount",
          );
          return [
            b.name,
            b.room,
            b.bags || "",
            b.target || "",
            accepted,
            total(harvest, "waste"),
            ratio(accepted, b.target, 100),
            materials,
            ...pieces,
            cost,
            revenue,
            sales.length ? net(revenue, cogs) : NA,
          ];
        }),
    );
  }
  const loss: Row[] = [
    ...all.harvest
      .filter((h) => during(h) && (!known(h.waste) || +h.waste > 0))
      .map((h) => ({
        ...h,
        kind: "Rejected harvest",
        qty: h.waste || NA,
        unit: "kg",
        cost:
          known(h.waste) && known(h.unitCost)
            ? dec(h.waste).times(h.unitCost).toFixed(2)
            : NA,
      })),
    ...events
      .filter((r) => during(r) && r.kind === "Wastage")
      .map((r) => ({ ...r, qty: signed(r.delta) })),
  ];
  loss.sort((a, b) => a.date.localeCompare(b.date));
  if (k === "wastage")
    return table(
      [
        "Date",
        "Item",
        "Batch",
        "Room",
        "Type",
        "Qty",
        "Unit",
        "Est. cost",
        "Reason",
        "Department",
        "Notes",
      ],
      loss.map((r) => [
        fmt(r.date),
        r.item,
        r.batch,
        r.room,
        r.kind,
        r.qty,
        r.unit,
        r.cost,
        r.reason || "",
        r.department || "",
        r.notes || "",
      ]),
    );
  const grouped = Map.groupBy(loss, (r) =>
    JSON.stringify([
      k === "wasteMonth" ? r.date.slice(0, 7) : r.batch,
      r.item,
      r.unit.toLowerCase(),
      r.kind,
    ]),
  );
  return table(
    [
      k === "wasteMonth" ? "Month" : "Batch",
      "Item",
      "Type",
      "Unit",
      "Quantity",
      "Est. cost",
    ],
    [...grouped.values()].map((a) => {
      const r = a[0];
      return [
        k === "wasteMonth" ? r.date.slice(0, 7) : r.batch,
        r.item,
        r.kind,
        r.unit,
        total(a, "qty"),
        total(a, "cost"),
      ];
    }),
  );
}
export function countAdjustment(d: Data, x: Row, reviewer: string): Row {
  const p = inventory(enrich(d, x.date)).find((p) => p.key === x.key);
  check(p && known(p.balance), "Choose a verified stock balance");
  check(
    /^\d{1,12}(\.\d{1,3})?$/.test(x.counted) && x.notes?.trim(),
    "Enter a physical count and reason",
  );
  const change = dec(x.counted).minus(p.balance);
  check(!change.eq(0), "Physical count matches stock");
  const row = clean("stock", {
    id: x.id,
    date: x.date,
    item: p.item,
    batch: p.batch,
    unit: p.unit,
    qty: change.abs().toString(),
    movement: change.gt(0) ? "Adjustment +" : "Adjustment -",
    notes: x.notes,
    unitCost: change.gt(0) ? x.unitCost || "" : "",
  });
  return { ...row, reviewer, counted: x.counted };
}
