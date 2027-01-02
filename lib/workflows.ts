import { Data, Row, check, clean, dec, enrich, fmt, known, sum } from "./farm";
import type { Table } from "./reports";
export function returnRow(d: Data, input: Row): Row {
  const sale = d.sales.find((r) => r.id === input.returnOf);
  check(sale && !sale.returnOf, "Choose an original sale");
  check(
    input.notes?.trim() && input.notes.length <= 500,
    "Give a return reason",
  );
  check(input.date >= sale.date, "Return predates sale");
  const prior = d.sales.filter((r) => r.returnOf === sale.id);
  check(
    prior.every((r) => r.date <= input.date) &&
      d.payments.every((r) => r.invoice !== sale.id || r.date <= input.date),
    "Record returns in date order after linked receipts",
  );
  const info = enrich(d).sales.find((r) => r.id === sale.id)!;
  check(known(info.pending), "Confirm payment status before a return");
  const row = clean("sales", {
    ...sale,
    id: input.id,
    date: input.date,
    qty: input.qty,
    discount: "",
    initial: "0",
    status: "Unpaid",
    packing: "",
    boxes: "",
    due: "",
    method: "",
    notes: input.notes,
    reference: "",
    sourceRow: "",
  });
  const returned = dec(sum(prior, "qty")).negated().plus(row.qty);
  check(returned.lte(sale.qty), "Return exceeds remaining quantity");
  const credit = dec(sale.amount)
    .mul(returned)
    .div(sale.qty)
    .toDecimalPlaces(2)
    .plus(sum(prior, "amount"));
  const refund = credit.minus(info.pending);
  if (refund.gt(0)) {
    check(
      input.method?.trim() &&
        input.method.length <= 150 &&
        input.reference?.trim() &&
        input.reference.length <= 150,
      "Refund requires payment method and reference",
    );
    check(
      !d.sales.some((r) => r.reference === input.reference.trim()) &&
        !d.payments.some((r) => r.reference === input.reference.trim()),
      "Duplicate refund reference",
    );
    row.initial = refund.negated().toString();
    row.method = input.method.trim();
    row.reference = input.reference.trim();
  }
  row.qty = dec(row.qty).negated().toString();
  row.amount = credit.negated().toFixed(2);
  row.returnOf = sale.id;
  row.status = "Returned";
  return row;
}
export function invoiceTable(d: Data, id: string, prefix = ""): Table {
  const r = d.sales.find((s) => s.id === id);
  check(r, "Sale not found");
  const rows = [
    ["Customer", r.party],
    ["Address", r.address],
    ["Batch / room / flush", [r.batch, r.room, r.stage].join(" · ")],
    ["Product", r.item],
    ["Packing", [r.packing, r.boxes].filter(Boolean).join(" · ")],
    ["Weight (kg)", r.qty],
    ["Rate (INR/kg)", r.rate],
  ];
  if (r.returnOf)
    rows.push(
      ["Original invoice", r.returnOf],
      ["Credit (INR)", dec(r.amount).abs().toFixed(2)],
      ["Refund (INR)", dec(r.initial).abs().toFixed(2)],
    );
  else
    rows.push(
      ["Gross (INR)", dec(r.qty).times(r.rate).toFixed(2)],
      ["Discount (INR)", r.discount || "0"],
      ["Invoice total (INR)", r.amount],
      ["Credits (INR)", r.credited || "0"],
      ["Paid (INR)", r.paid],
      ["Due date", fmt(r.due)],
    );
  if (r.method)
    rows.push(["Payment", [r.method, r.reference].filter(Boolean).join(" · ")]);
  if (r.notes) rows.push(["Notes", r.notes]);
  for (const p of d.payments.filter((x) => x.invoice === id))
    rows.push([
      fmt(p.date),
      [p.method, p.reference, "INR " + p.amount].join(" · "),
    ]);
  return {
    key: "sales",
    title:
      (r.returnOf ? "Credit note " : "Sales invoice ") +
      (prefix ? prefix + "-" : "") +
      r.id,
    from: r.date,
    to: r.date,
    cols: ["Details", "Value"],
    rows,
    totals: r.returnOf ? [] : ["Outstanding (INR)", r.pending],
    widths: [24, 58],
  };
}
export function dueExpenses(rows: Row[], date: string) {
  const month = date.slice(0, 7),
    last = new Date(
      Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0),
    ).getUTCDate();
  return rows.filter(
    (r) =>
      r.repeat === "Monthly" &&
      posted(r) &&
      r.date.slice(0, 7) < month &&
      Math.min(+r.date.slice(8), last) === +date.slice(8) &&
      !rows.some((x) => x.repeatOf === r.id && x.date.startsWith(month)),
  );
}
export const posted = (r: Row) => !["Pending", "Rejected"].includes(r.approval);
export function reviewExpense(
  d: Data,
  r: Row,
  old: Row | undefined,
  admin: boolean,
  decision: string | undefined,
  actor: string,
) {
  check(!r.repeat || r.repeat === "Monthly", "Invalid recurrence");
  if (old?.approval === "Approved") check(false, "Approved expense is locked");
  if (decision) {
    check(
      admin &&
        old?.approval === "Pending" &&
        ["Approved", "Rejected"].includes(decision),
      "Administrator must review a pending expense",
    );
    return { ...old, approval: decision, reviewer: actor };
  }
  check(
    !r.approval || r.approval === "Pending" || r.approval === old?.approval,
    "Invalid approval",
  );
  if (old?.approval) r.approval = "Pending";
  if (r.approval === "Pending")
    check(
      !+r.initial && !d.payments.some((p) => p.invoice === r.id),
      "Submit expenses before paying them",
    );
  if (old?.repeatOf)
    check(
      old.repeatOf === r.repeatOf && old.date === r.date,
      "Recurring source and date are fixed",
    );
  if (r.repeatOf) {
    check(
      !r.repeat &&
        dueExpenses(
          d.expenses.filter((x) => x.id !== r.id),
          r.date,
        ).some((x) => x.id === r.repeatOf),
      "Invalid or duplicate recurrence",
    );
  }
  return r;
}
