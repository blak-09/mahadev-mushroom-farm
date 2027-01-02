import { z } from "zod";
import {
  check,
  clean,
  Data,
  dec,
  enrich,
  known,
  Row,
  sum,
  validate,
} from "./farm";
import { available, checkActive, norm } from "./masters";

const moneyInput = (v: string) => {
  check(
    /^\d{1,12}(\.\d{1,2})?$/.test(v || "0"),
    "Use a non-negative amount with up to two decimal places",
  );
  return dec(v || 0);
};
export function purchaseTotal(
  qty: string,
  rate: string,
  discount: string,
  tax: string,
) {
  const gross = dec(qty).times(rate).toDecimalPlaces(2);
  const reduction = moneyInput(discount);
  check(reduction.lte(gross), "Discount exceeds purchase value");
  return gross.minus(reduction).plus(moneyInput(tax)).toFixed(2);
}
type Line = { k: string; row: Row };
const record = z.record(z.string(), z.string().trim().max(1500));
function uniqueRef(d: Data, ref: string) {
  check(ref && ref.length <= 120, "Enter a reference up to 120 characters");
  check(
    ![...d.accounts, ...d.sales, ...d.expenses, ...d.payments].some(
      (x) => x.reference && norm(x.reference) === norm(ref),
    ),
    "Reference already used",
  );
}

export function lineTax(x: Row) {
  if (!x.taxRate) return moneyInput(x.tax).toFixed(2);
  check(
    !x.tax && /^\d+(\.\d{1,3})?$/.test(x.taxRate) && +x.taxRate <= 100,
    "Choose either a valid tax rate or a tax amount",
  );
  return dec(purchaseTotal(x.qty, x.rate, x.discount, ""))
    .times(x.taxRate)
    .div(100)
    .toFixed(2);
}
export function lineAmount(x: Row) {
  return purchaseTotal(x.qty, x.rate, x.discount, lineTax(x));
}
const item = z
  .object({
    expiry: z.string().optional(),
    stockGroup: z.string().optional(),
    description: z.string(),
    unit: z.string(),
    qty: z.string(),
    rate: z.string(),
    discount: z.string().optional(),
    tax: z.string().optional(),
    taxRate: z.string().optional(),
  })
  .strict();
export function purchase(
  d: Data,
  raw: unknown,
  c: Row,
  extra: unknown = [],
): Line[] {
  const x = record.parse(raw),
    items = z.array(item).max(49).parse(extra);
  if (!items.length) return one(d, x, c);
  check(!x.returnOf, "Return one item at a time");
  let remaining = moneyInput(x.initial);
  const lines: Line[] = [];
  for (const [i, part] of [x, ...items].entries()) {
    const next: Row = {
      ...x,
      discount: "",
      tax: "",
      taxRate: "",
      expiry: "",
      stockGroup: "",
      ...part,
      id: i ? crypto.randomUUID() : x.id,
      initial: "0",
    };
    const pair = one(d, next, c),
      r = pair[0].row;
    r.purchaseId = x.id;
    const applied = remaining.gt(r.amount) ? dec(r.amount) : remaining;
    if (applied.gt(0)) {
      check(x.method, "Enter payment mode");
      uniqueRef(d, x.reference);
      r.method = x.method;
      r.account = x.account || "";
      r.reference = x.reference;
      checkActive(c, r);
      r.initial = applied.toFixed(2);
      r.status = applied.eq(r.amount) ? "Paid" : "Partially Paid";
      remaining = remaining.minus(applied);
    }
    lines.push(...pair);
  }
  check(remaining.eq(0), "Payment exceeds purchase");
  return checked(d, lines);
}
function one(d: Data, raw: unknown, c: Row): Line[] {
  const x = record.parse(raw),
    id = z.string().uuid().parse(x.id);
  const original = d.expenses.find((r) => r.id === x.returnOf);
  check(
    !x.returnOf || original?.purchase === "Purchase",
    "Choose an original purchase",
  );
  const source = original || x;
  check(
    source.description && source.unit && source.vendor && x.bill,
    "Enter number, supplier, material and unit",
  );
  check(
    d.suppliers.some((p) => p.name === source.vendor),
    "Unknown supplier",
  );
  check(
    !d.expenses.some(
      (r) =>
        r.vendor === source.vendor && r.bill && norm(r.bill) === norm(x.bill),
    ),
    "Supplier document number already posted",
  );
  const row = clean("expenses", {
    id,
    date: x.date,
    category: source.category || "Inventory",
    vendor: source.vendor,
    description: source.description,
    unit: source.unit,
    qty: x.qty,
    rate: source.rate,
    bill: x.bill,
    notes: x.notes || "",
    batch: source.batch || "",
    due: original ? "" : x.due || "",
    treatment: "Inventory",
    status: "Unpaid",
    account: x.account || "",
  });
  check(!row.due || row.due >= row.date, "Due date precedes purchase");
  row.purchase = original ? "Return" : "Purchase";
  row.method = x.method || "";
  row.reference = x.reference || "";
  if (original) {
    check(
      x.notes && row.date >= original.date,
      "Enter a reason and valid return date",
    );
    const prior = d.expenses.filter((r) => r.returnOf === original.id);
    check(
      prior.every((r) => r.date <= row.date) &&
        d.payments.every(
          (r) => r.invoice !== original.id || r.date <= row.date,
        ),
      "Return must follow earlier credits and payments",
    );
    const qty = dec(sum(prior, "qty")).negated().plus(row.qty);
    check(qty.lte(original.qty), "Return exceeds remaining quantity");
    for (const field of ["amount", "discount", "tax"]) {
      row[field] = dec(original[field] || 0)
        .mul(qty)
        .div(original.qty)
        .toDecimalPlaces(2)
        .plus(sum(prior, field))
        .negated()
        .toFixed(2);
    }
    const outstanding = enrich(d).expenses.find(
      (r) => r.id === original.id,
    )!.pending;
    check(known(outstanding), "Confirm the purchase balance first");
    const refund = dec(row.amount).negated().minus(outstanding);
    if (refund.gt(0)) row.initial = refund.negated().toString();
    row.returnOf = original.id;
    row.status = "Returned";
  } else {
    checkActive(c, row);
    checkActive(c, { item: row.description });
    if (x.taxRate) {
      check(
        available(c, "taxRate").includes(x.taxRate),
        "Choose an active tax rate",
      );
      row.taxRate = x.taxRate;
    }
    row.tax = lineTax({ ...x, qty: row.qty, rate: row.rate });
    row.discount = moneyInput(x.discount).toString();
    row.amount = purchaseTotal(row.qty, row.rate, row.discount, row.tax);
    row.initial = moneyInput(x.initial).toString();
    check(dec(row.initial).lte(row.amount), "Payment exceeds purchase");
    row.status = dec(row.initial).eq(row.amount)
      ? "Paid"
      : +row.initial
        ? "Partially Paid"
        : "Unpaid";
  }
  if (+row.initial) {
    check(row.method, "Enter payment or refund mode");
    uniqueRef(d, row.reference);
  } else {
    row.reference = "";
    row.method = "";
    row.account = "";
  }
  const stock = clean("stock", {
    id,
    date: row.date,
    batch: row.batch,
    item: row.description,
    unit: row.unit,
    qty: row.qty,
    expiry: original ? "" : x.expiry || "",
    stockGroup: original ? "" : x.stockGroup || "",
    movement: original ? "Used" : "Received",
    notes: row.purchase + " · " + row.bill,
  });
  if (original) row.qty = dec(row.qty).negated().toString();
  return checked(d, [
    { k: "expenses", row },
    { k: "stock", row: stock },
  ]);
}

export function settlement(
  d: Data,
  raw: unknown,
  parts: unknown,
  c: Row,
): Line[] {
  const x = record.parse(raw),
    allocations = z.array(record).max(200).parse(parts);
  const existing = d.accounts.find((a) => a.id === x.advance);
  check(!x.advance || existing?.side, "Unknown advance");
  const lines: Line[] = [];
  const header = existing || {
    ...clean("accounts", {
      id: x.id,
      date: x.date,
      amount: x.amount,
      method: x.method,
      movement: x.side === "In" ? "Other Income" : "Other Expense",
      notes: x.notes,
    }),
    movement: x.side === "In" ? "Receipt" : "Payment",
    side: x.side,
    counterparty: x.counterparty,
    reference: x.reference,
    account: x.account || "",
  };
  const incoming = header.side === "In";
  check(incoming || header.side === "Out", "Choose receipt or payment");
  const party = incoming ? "party" : "vendor";
  check(
    d[incoming ? "customers" : "suppliers"].some(
      (r) => r.name === header.counterparty,
    ),
    "Unknown party",
  );
  if (!existing) {
    uniqueRef(d, header.reference);
    checkActive(c, {
      [party]: header.counterparty,
      method: header.method,
      account: header.account,
    });
    lines.push({ k: "accounts", row: header });
  } else
    check(
      allocations.length && x.date >= header.date,
      "Select allocations on or after advance date",
    );
  const snapshot = enrich(d);
  const prior = d.payments.filter((r) => r.settlementId === header.id);
  let remaining = dec(header.amount).minus(sum(prior, "amount"));
  const seen = new Set<string>();
  for (const [i, p] of allocations.entries()) {
    const invoice = snapshot[incoming ? "sales" : "expenses"].find(
      (r) => r.id === p.invoice,
    );
    check(
      invoice && !invoice.returnOf && invoice[party] === header.counterparty,
      "Invoice does not match party",
    );
    check(!seen.has(invoice.id), "Duplicate allocation");
    seen.add(invoice.id);
    const amount = moneyInput(p.amount);
    check(
      amount.gt(0) && known(invoice.pending) && amount.lte(invoice.pending),
      "Allocation exceeds confirmed balance",
    );
    remaining = remaining.minus(amount);
    check(remaining.gte(0), "Allocated amount exceeds available funds");
    const payment = clean("payments", {
      id: crypto.randomUUID(),
      invoice: invoice.id,
      date: x.date,
      method: header.method,
      amount: amount.toString(),
      reference: header.reference + " / " + (prior.length + i + 1),
      notes: header.notes,
    });
    payment.settlementId = header.id;
    lines.push({ k: "payments", row: payment });
  }
  return checked(d, lines);
}
function checked(d: Data, lines: Line[]) {
  const next = { ...d };
  for (const { k, row } of lines) {
    check(
      !Object.values(d).some((rs) => rs.some((r) => r.id === row.id)),
      "Document already posted",
    );
    next[k] = [...next[k], row];
  }
  validate(next);
  return lines;
}
