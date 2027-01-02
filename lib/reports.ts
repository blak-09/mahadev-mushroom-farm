import { operations } from "./operations";
import { agingReport } from "./outstanding";
import { packTotal } from "./summary";
import {
  Row,
  Data,
  names,
  fields,
  label,
  group,
  net,
  known,
  sum,
  ratio,
  fmt,
  NA,
  csr,
  register,
  dec,
  dateFields,
} from "./farm";
export type Table = {
  sheetLayout?: boolean;
  widths?: number[];
  title: string;
  cols: string[];
  rows: string[][];
  totals: string[];
  key: string;
  from: string;
  to: string;
};
export function filterData(d: Data, f: Row) {
  const o: Data = {};
  for (const [k, a] of Object.entries(d))
    o[k] = a.filter((r) => {
      if (k === "sales" || k === "expenses") {
        if (f.paymentStatus && (r.state || r.status) !== f.paymentStatus)
          return false;
        if (f.paymentMode && r.method !== f.paymentMode) return false;
        if (k === "expenses" && f.department && r.department !== f.department)
          return false;
      }
      return (
        (!r.date || (r.date >= f.from && r.date <= f.to)) &&
        ["batch", "room", "party", "stage", "item", "vendor", "category"].every(
          (x) => !f[x] || !(x in r) || r[x] === f[x],
        )
      );
    });
  return o;
}
export function cashDocuments(d: Data, side: string): Row[] {
  const cash = d.accounts.filter((a) => a.side === side);
  for (const r of d.payments)
    if (!r.settlementId && r.direction === side)
      cash.push({
        ...r,
        counterparty: r.party,
        account: r.account || "",
        available: "0",
      });
  for (const r of [...d.sales, ...d.expenses]) {
    if (!+r.initial) continue;
    const direction = !!r.party !== !!r.returnOf ? "In" : "Out";
    if (direction === side)
      cash.push({
        ...r,
        counterparty: r.party || r.vendor || "",
        account: r.account || "",
        reference: r.reference || r.bill || r.id.slice(0, 8),
        amount: dec(r.initial).abs().toString(),
        available: "0",
        notes: r.returnOf ? "Refund" : "Paid at entry",
      });
  }
  return cash.sort((a, b) => a.date.localeCompare(b.date));
}
export function metrics(d: Data) {
  const { sales: s, expenses: e, harvest: h } = d;
  const revenue = sum(s, "amount"),
    qty = sum(s, "qty"),
    expenses = sum(e, "amount"),
    gross = sum(h, "gross", true),
    waste = sum(h, "waste", true),
    production = sum(h, "net", true);
  const recognized = e.filter(
    (r) => !["Inventory", "Capital"].includes(r.treatment),
  );
  const operating = dec(sum(recognized, "amount"))
    .plus(
      sum(
        d.accounts.filter((r) => r.movement === "Other Expense"),
        "amount",
      ),
    )
    .toString();
  const income = sum(
    d.accounts.filter((r) => r.movement === "Other Income"),
    "amount",
  );
  const receipts = dec(sum(s, "initial"))
    .plus(
      sum(
        d.accounts.filter((a) => a.side === "In"),
        "amount",
      ),
    )
    .plus(
      sum(
        d.payments.filter((p) => !p.settlementId && p.direction === "In"),
        "amount",
      ),
    )
    .toString();
  const surplus = net(dec(revenue).plus(income).toString(), operating);
  return {
    revenue,
    qty,
    expenses,
    gross,
    waste,
    production,
    operating,
    receipts,
    average: ratio(revenue, qty),
    wasteRate: ratio(waste, gross, 100),
    income,
    surplus,
    surplusRate: ratio(surplus, revenue, 100),
    operatingPerKg: ratio(operating, production),
  };
}
export function report(all: Data, k: string, f: Row): Table {
  if (
    [
      "inventory",
      "stockLedger",
      "wastage",
      "wasteMonth",
      "wasteBatch",
      "batchCosts",
    ].includes(k)
  )
    return operations(all, k, f);
  if (k === "receivables" || k === "payables") return agingReport(all, k, f);
  const d = filterData(all, f),
    m = metrics(d);
  let title = names[k] || k,
    cols: string[] = [],
    rows: string[][] = [],
    totals: string[] = [];
  const { from, to } = f;
  if (k === "sales" && from === to) title = "Sales Report :- " + fmt(from);
  if (k === "purchases") {
    const a = d.expenses.filter((r) => r.purchase);
    cols = [
      "Date",
      "Number",
      "Type",
      "Supplier",
      "Material",
      "Quantity",
      "Unit",
      "Rate",
      "Discount",
      "Tax",
      "Amount",
      "Paid",
      "Pending",
      "Status",
    ];
    rows = a.map((r) => [
      fmt(r.date),
      r.bill,
      r.purchase,
      r.vendor,
      r.description,
      r.qty,
      r.unit,
      r.rate,
      r.discount,
      r.tax,
      r.amount,
      r.paid,
      r.pending,
      r.state,
    ]);
    totals = [
      "Total",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      sum(a, "discount"),
      sum(a, "tax"),
      sum(a, "amount"),
      sum(a, "paid"),
      sum(a, "pending"),
      "",
    ];
  } else if (k === "receipts" || k === "payouts") {
    const side = k === "receipts" ? "In" : "Out",
      a = cashDocuments(d, side);
    cols = [
      "Date",
      "Number",
      "Party",
      "Account",
      "Method",
      "Reference",
      "Amount",
      "Advance",
      "Notes",
    ];
    rows = a.map((r) => [
      fmt(r.date),
      r.id.slice(0, 8),
      r.counterparty,
      r.account,
      r.method,
      r.reference,
      r.amount,
      r.available,
      r.notes,
    ]);
    totals = [
      "Total",
      "",
      "",
      "",
      "",
      "",
      sum(a, "amount"),
      sum(a, "available"),
      "",
    ];
  } else if (k === "csr") {
    title = f.batch
      ? f.batch +
        " " +
        (all.batches.find((r) => r.name === f.batch)?.room || "") +
        " - Sales"
      : "Combined CSR";
    const a = csr(d);
    cols = [
      "Date",
      "Flush Stage",
      "Gross Wt.",
      "Wastage",
      "Net Wt.",
      "Sales Amt.",
    ];
    if (!f.batch) cols.unshift("Batch & Room");
    rows = a.map((r) => [
      ...(!f.batch ? [r.batch + " " + r.room] : []),
      fmt(r.date),
      r.stage,
      r.grossText,
      r.wasteText,
      r.net,
      r.amount,
    ]);
    totals = [
      "Total",
      "",
      sum(a, "gross", true),
      sum(a, "waste", true),
      sum(a, "net", true),
      sum(a, "amount"),
    ];
    if (!f.batch) totals.splice(1, 0, "");
  } else if (
    ["monthly", "annual", "monthlyExpenses", "annualExpenses"].includes(k)
  ) {
    const expense = k.includes("Expenses"),
      a = expense ? d.expenses.filter((r) => !r.purchase) : d.sales;
    cols = [
      k.startsWith("annual") ? "Month" : "Date",
      expense ? "Quantity" : "Sales Qty. (Kg)",
      "Amount (Rs)",
      expense ? "Paid" : "Received",
      "Pending",
      "Transactions",
      "Average Rate",
    ];
    const calc = (a: Row[]) => [
      sum(a, "qty"),
      sum(a, "amount"),
      sum(a, "paid"),
      sum(a, "pending", true),
      String(a.length),
      ratio(sum(a, "amount"), sum(a, "qty")),
    ];
    rows = group(
      a.map((r) => ({
        ...r,
        period: r.date.slice(0, k.startsWith("annual") ? 7 : 10),
      })),
      "period",
    )
      .sort()
      .map(([p, a]) => [fmt(p), ...calc(a)]);
    totals = ["Total", ...calc(a)];
  } else if (["room", "batch", "stage"].includes(k)) {
    cols = [
      label[k],
      "Gross (kg)",
      "Waste (kg)",
      "Net (kg)",
      "Sold (kg)",
      "Sales (Rs)",
      "Expenses (Rs)",
    ];
    for (const [key] of group(
      [...d.sales, ...d.harvest, ...(k === "stage" ? [] : d.expenses)],
      k,
    )) {
      const a = metrics(filterData(d, { ...f, [k]: key }));
      if (key !== "Unassigned")
        rows.push([
          key,
          a.gross,
          a.waste,
          a.production,
          a.qty,
          a.revenue,
          k === "stage" ? NA : a.expenses,
        ]);
    }
  } else if (k === "category") {
    d.expenses = d.expenses.filter((r) => !r.purchase);
    cols = ["Expense Category", "Entries", "Total (Rs)"];
    rows = group(d.expenses, "category").map(([x, a]) => [
      x,
      String(a.length),
      sum(a, "amount"),
    ]);
    totals = ["Total", String(d.expenses.length), sum(d.expenses, "amount")];
  } else if (k === "customer" || k === "supplier") {
    const cust = k === "customer",
      field = cust ? "party" : "vendor";
    cols = [
      "Party",
      "Date",
      "Reference",
      "Type",
      "Debit",
      "Credit",
      "Balance",
      "Status",
    ];
    for (const p of all[cust ? "customers" : "suppliers"]) {
      if (f[field] && p.name !== f[field]) continue;
      let bal = dec(p.opening);
      const events: Row[] = [];
      for (const r of all[cust ? "sales" : "expenses"].filter(
        (r) => r[field] === p.name,
      )) {
        events.push({
          date: r.date,
          ref: r.bill || r.id.slice(0, 8),
          type: r.returnOf
            ? "Credit note"
            : cust
              ? "Sale"
              : r.purchase || "Expense",
          charge: r.amount,
          paid: r.initial,
          status: r.state,
        });
        for (const x of all.payments.filter(
          (x) => !x.settlementId && x.invoice === r.id,
        ))
          events.push({
            date: x.date,
            ref: x.reference,
            type: "Payment",
            charge: "0",
            paid: x.amount,
            status: "",
          });
      }
      for (const h of all.accounts)
        if (h.side === (cust ? "In" : "Out") && h.counterparty === p.name)
          events.push({
            date: h.date,
            ref: h.reference,
            type: h.movement,
            charge: "0",
            paid: h.amount,
            status: +h.available ? "Advance" : "Allocated",
          });
      let first = true;
      for (const e of events.sort((a, b) => a.date.localeCompare(b.date))) {
        if (e.date >= from && first) {
          rows.push([
            p.name,
            fmt(from),
            "",
            "Opening",
            "",
            "",
            bal.toString(),
            "",
          ]);
          first = false;
        }
        bal = bal.plus(e.charge).minus(e.paid);
        if (e.date >= from)
          rows.push([
            p.name,
            fmt(e.date),
            e.ref,
            e.type,
            cust ? e.charge : e.paid,
            cust ? e.paid : e.charge,
            bal.toString(),
            e.status,
          ]);
      }
      if (first)
        rows.push([
          p.name,
          fmt(from),
          "",
          "Opening",
          "",
          "",
          bal.toString(),
          "",
        ]);
    }
  } else if (
    ["cash", "bank", "upi", "collections", "disbursements"].includes(k)
  ) {
    cols = [
      "Date",
      "Reference",
      "Party / Type",
      "Method",
      "In",
      "Out",
      "Balance",
    ];
    let b = dec(0);
    for (const r of register(all).filter((r) =>
      k === "cash"
        ? r.method === "Cash"
        : k === "bank"
          ? ["Bank Transfer", "UPI", "Cheque"].includes(r.method)
          : k === "upi"
            ? r.method === "UPI"
            : r.party !== "Transfer" &&
              Number(k === "collections" ? r.debit : r.credit) > 0,
    )) {
      b = b.plus(r.debit).minus(r.credit);
      if (r.date >= from)
        rows.push([
          fmt(r.date),
          r.reference,
          r.party,
          r.method,
          r.debit,
          r.credit,
          b.toString(),
        ]);
    }
    totals = ["Closing", "", "", "", "", "", b.toString()];
  } else if (k === "profit" || k === "summary") {
    title = "Provisional operating summary";
    cols = ["Particulars", "Amount (Rs)"];
    rows = [
      ["Sales revenue", m.revenue],
      ["Payments received", m.receipts],
      ["Total purchases and expenses", m.expenses],
      ...group(d.expenses, "treatment").map(([x, a]) => [x, sum(a, "amount")]),
      ["Other income", m.income],
      ["Recognised expenses", m.operating],
      ["Provisional surplus", m.surplus],
      ["Gross profit", NA],
      ["Net profit", NA],
      ["Profit margin", NA],
    ];
  } else {
    const a = (d[k === "wastage" ? "harvest" : k] || []).filter(
      (r) => k !== "expenses" || !r.purchase,
    );
    const keys =
      k === "sales"
        ? [
            ...(from === to ? [] : ["date"]),
            ...fields.sales.split(" ").slice(0, 11),
          ]
        : k === "expenses"
          ? ["id", ...fields.expenses.split(" ")]
          : k === "wastage"
            ? ["date", "batch", "stage", "gross", "waste", "net", "percent"]
            : fields[k]?.split(" ") || [];
    cols = keys.map((x) =>
      x === "id"
        ? "Expense ID"
        : x === "status" && ["sales", "expenses"].includes(k)
          ? "Payment Status"
          : x === "percent"
            ? "Waste %"
            : x === "qty" && k !== "sales"
              ? "Quantity"
              : label[x],
    );
    rows = a.map((r) =>
      keys.map((x) =>
        dateFields.includes(x)
          ? fmt(r[x])
          : x === "batch"
            ? r.batch + " " + (r.room || "")
            : x === "status"
              ? r.state || r.status
              : x === "id" || x === "invoice"
                ? r[x]?.slice(0, 8)
                : x === "percent"
                  ? ratio(r.waste, r.gross, 100)
                  : ["gross", "waste"].includes(x) &&
                      r[x + "State"] !== "Number"
                    ? r[x + "State"]
                    : r[x] || "",
      ),
    );
    totals = keys.map((x, i) =>
      i === 0
        ? "Total"
        : x === "boxes"
          ? packTotal(a)
          : [
                "qty",
                "amount",
                "gross",
                "waste",
                "net",
                "initial",
                "pending",
              ].includes(x)
            ? sum(a, x, ["gross", "waste", "net", "pending"].includes(x))
            : "",
    );
  }
  return { key: k, title, from, to, cols, rows, totals };
}
