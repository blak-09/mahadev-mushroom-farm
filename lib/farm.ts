import { stockCheck, valuation } from "./stock-cost";
import Decimal from "decimal.js";
import { z } from "zod";
Decimal.set({ precision: 40 });
export type Row = Record<string, string>;
export type Data = Record<string, Row[]>;
export const models: Row = {
  rooms: "room",
  batches: "batch",
  flush: "flush",
  customers: "customer",
  suppliers: "supplier",
  stock: "inventoryTransaction",
  harvest: "productionRecord",
  sales: "salesTransaction",
  expenses: "expenseTransaction",
  payments: "payment",
  accounts: "accountTransaction",
};
export const names: Row = {
  purchases: "Purchases",
  receipts: "Receipts",
  payouts: "Payments",
  rooms: "Room Management",
  batches: "Batch Management",
  flush: "Flush Management",
  customers: "Customers",
  suppliers: "Suppliers",
  stock: "Inventory Movements",
  harvest: "Daily Harvest",
  sales: "Daily Sales",
  expenses: "Daily Expenses",
  payments: "Payment Tracking",
  accounts: "Cash & Bank",
  monthly: "Monthly Sales",
  annual: "Annual Sales",
  monthlyExpenses: "Monthly Expenses",
  annualExpenses: "Annual Expenses",
  csr: "Cumulative Sales Report",
  wastage: "Wastage Management",
  inventory: "Inventory Management",
  stockLedger: "Stock Ledger",
  batchCosts: "Batch Costs & Yield",
  wasteMonth: "Monthly Wastage",
  wasteBatch: "Batch Wastage",
  customer: "Customer Ledger",
  supplier: "Supplier Ledger",
  receivables: "Customer Receivables",
  payables: "Supplier Payables",
  cash: "Cash Book",
  bank: "Bank Book",
  upi: "UPI Register",
  profit: "Operating Summary",
  batch: "Batch-wise Report",
  room: "Room-wise Report",
  stage: "Flush-wise Report",
  category: "Expenses by Category",
  summary: "Financial Summary",
  collections: "Collection Register",
  disbursements: "Supplier Payments",
};
export const books: Record<string, string[]> = {
  Sales: ["sales", "monthly", "annual"],
  "Cumulative Sales": ["csr"],
  Expenses: ["expenses", "monthlyExpenses", "annualExpenses"],
  Production: ["harvest", "batch", "room", "stage", "wastage"],
  Financial: ["customer", "supplier", "cash", "bank", "profit"],
};
export const fields: Row = {
  rooms: "name capacity status notes",
  batches: "name room date item expected actual stage target status notes bags",
  flush: "batch stage date end status",
  customers:
    "name address phone opening creditLimit terms notes email customerType",
  suppliers: "name address phone opening terms notes supplierCategory",
  stock:
    "date item batch movement qty unit notes stockGroup unitCost expiry useBatch reason department",
  harvest:
    "date batch stage item gross waste net time notes grade quality unitCost expiry reason department",
  sales:
    "batch stage item party address packing boxes qty rate amount status initial method due discount reference notes sourceRow",
  expenses:
    "date category description vendor batch room qty unit rate amount method status initial pending bill attachment notes treatment due expenseType payer department subcategory employee account sourceRow repeat approval costType",
  payments: "date invoice reference amount method notes",
  accounts: "date movement method destination amount notes",
};
export const label: Row = {
  company: "Company name",
  contact: "Phone / contact",
  companyEmail: "Company email",
  defaultTerms: "Default terms for new customers and suppliers",
  invoicePrefix: "Invoice prefix",
  reportFooter: "PDF footer",
  bags: "Bags",
  stockGroup: "Stock category",
  unitCost: "Unit cost (INR)",
  expiry: "Expiry",
  useBatch: "Consumed by batch",
  grade: "Classification",
  quality: "Quality",
  reason: "Loss reason",
  costType: "Production allocation",
  discount: "Discount (Rs)",
  repeat: "Repeat",
  approval: "Review",
  expenseType: "Expense Type",
  payer: "Payer Name",
  department: "Department",
  subcategory: "Subcategory",
  employee: "Employee",
  account: "Payment Account",
  sourceRow: "Source row",
  serial: "S.No.",
  name: "Name / ID",
  capacity: "Capacity (kg)",
  status: "Status",
  notes: "Notes",
  room: "Room",
  date: "Date",
  item: "Item Name",
  expected: "Expected Harvest",
  actual: "Actual Harvest",
  stage: "Flush Stage",
  target: "Target (kg)",
  batch: "Batch & Room",
  address: "Address",
  email: "Email",
  customerType: "Customer type",
  supplierCategory: "Supplier category",
  phone: "Phone",
  opening: "Opening Balance",
  creditLimit: "Credit Limit",
  terms: "Terms",
  movement: "Movement",
  qty: "Qty. (Kg)",
  unit: "Unit",
  gross: "Gross Wt.",
  waste: "Wastage",
  net: "Net Wt.",
  time: "Harvest Time",
  party: "Party Name",
  packing: "Packing Type",
  boxes: "No. of Boxes (Nos)",
  rate: "Rate (Rs)",
  amount: "Amount (Rs)",
  initial: "Paid at entry",
  method: "Payment Method",
  due: "Due Date",
  category: "Expense Category",
  description: "Description",
  vendor: "Vendor Name",
  pending: "Pending Amount",
  bill: "Bill Number",
  attachment: "Bill Attachment",
  treatment: "Classification",
  invoice: "Invoice",
  reference: "Payment Reference",
  destination: "Transfer to",
};
export const defaults: Row = {
  company: "MAHADEV MUSHROOM FARM",
  address: "Jamshedpur, Jharkhand",
  contact: "",
  companyEmail: "",
  defaultTerms: "",
  invoicePrefix: "",
  reportFooter: "",
  item: "Button Mushroom,Oyster Mushroom,Milky Mushroom",
  stage: "1st,2nd,3rd,4th",
  packing: "Peti (15 Kg),Plastic,PB",
  method: "Cash,UPI,Bank Transfer,Cheque,Other",
  category:
    "Mushroom Spawn,Compost,Raw Materials,Labour,Salary,Electricity,Water,Packaging,Transportation,Fuel,Machinery,Maintenance,Cleaning,Chemicals,Rent,Office Expenses,Other Expenses",
  rawMaterial: [
    "Wheat Straw (Bhusha)",
    "Chicken Manure",
    "Urea",
    "Gypsum",
    "Ammonium Sulphate",
    "Binola Khali",
    "Chowker",
    "Cocopith",
    "Newspaper",
    "Spwan Seed",
    "Compost Bag",
    "Chunna",
    "Bavistin",
    "Kavach",
    "Veradix",
    "Stepto Plus",
    "Nuvan",
    "Bleaching Powder",
    "Formalin",
    "Punnet",
    "Wrapping Roll",
    "PP plastic",
    "Thermacol Packing Box",
    "Packing Tape",
    "Blade",
  ].join(","),
  low: "5",
  high: "10",
  policy: "Valuation and cost allocation pending approval",
  heading: "#ffda51",
  header: "#c6e8bd",
  total: "#99d897",
  font: "9",
  paper: "A4",
  orientation: "Landscape",
  signature: "Yes",
};
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
export const fmt = (s: string) => s?.split("-").reverse().join("-") || "";
export const shift = (s: string, n: number) =>
  new Date(Date.parse(s) + n * 86400000).toISOString().slice(0, 10);
export function range(key: string, t = today(), startMonth = 4) {
  const m = t.slice(0, 7) + "-01",
    y = +t.slice(0, 4),
    i = +t.slice(5, 7);
  const r: Record<string, string[]> = {
    Today: [t, t],
    Yesterday: [shift(t, -1), shift(t, -1)],
    "Last 30 Days": [shift(t, -29), t],
    "Last 7 Days": [shift(t, -6), t],
    "This Month": [m, t],
    "Last Month": [shift(m, -1).slice(0, 7) + "-01", shift(m, -1)],
    "This Quarter": [
      y +
        "-" +
        String(1 + 3 * Math.floor((i - 1) / 3)).padStart(2, "0") +
        "-01",
      t,
    ],
    "This Financial Year": [
      (i < startMonth ? y - 1 : y) +
        "-" +
        String(startMonth).padStart(2, "0") +
        "-01",
      t,
    ],
    "All Dates": ["1900-01-01", "9999-12-31"],
  };
  return r[key] || [t, t];
}
export const NA = "Insufficient Data";
export const known = (v: any) => v != null && v !== "" && Number.isFinite(+v);
export const num = (v: any) =>
  known(v)
    ? Number(v).toLocaleString("en-IN", { maximumFractionDigits: 3 })
    : v || "—";
export const money = (v: any) => (known(v) ? "₹" + num(v) : NA);
export const dec = (v: string | number) => new Decimal(v);
export const sum = (a: Row[], k: string, strict = false) =>
  strict && (!a.length || a.some((r) => !known(r[k])))
    ? NA
    : a.reduce((s, r) => (known(r[k]) ? s.plus(r[k]) : s), dec(0)).toString();
export const ratio = (x: string, y: string, m = 1) =>
  known(x) && known(y) && +y ? dec(x).mul(m).div(y).toFixed(2) : NA;
export const net = (x: string, y: string) =>
  known(x) && known(y) ? dec(x).minus(y).toString() : NA;
export const group = (a: Row[], k: string) =>
  Object.entries(Object.groupBy(a, (r) => r[k] || "Unassigned")) as [
    string,
    Row[],
  ][];
export const dateFields = [
  "date",
  "expiry",
  "expected",
  "actual",
  "due",
  "end",
];
export const statuses = [
  "Unknown",
  "Unpaid",
  "Paid",
  "Partially Paid",
  "Overdue",
];
export const choices = (k: string) =>
  ({
    status:
      k === "rooms"
        ? [
            "Available",
            "Occupied",
            "Production Active",
            "Cleaning",
            "Maintenance",
          ]
        : k === "batches" || k === "flush"
          ? [
              "Planned",
              "In Progress",
              "Ready for Harvest",
              "Active",
              "Harvesting",
              "Completed",
              "Cancelled",
            ]
          : statuses,
    movement:
      k === "stock"
        ? [
            "Opening",
            "Received",
            "Used",
            "Wastage",
            "Adjustment +",
            "Adjustment -",
          ]
        : [
            "Opening",
            "Transfer",
            "Other Income",
            "Other Expense",
            "Adjustment +",
            "Adjustment -",
          ],
    stockGroup: ["Raw Materials", "Packaging Materials", "Finished Goods"],
    costType: ["Labour", "Electricity", "Other production"],
    treatment: [
      "Operating",
      "Inventory",
      "Capital",
      "Cost of Goods Sold",
      "Depreciation",
      "Other Expense",
    ],
  }) as Record<string, string[]>;
export function check(ok: any, message: string): asserts ok {
  if (!ok) throw Object.assign(Error(message), { name: "FarmValidation" });
}
export function parseDate(s: string) {
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(s))
    return s.split(/[-/]/).reverse().join("-");
  return s;
}
export function clean(k: string, input: Row) {
  check(Object.hasOwn(models, k), "Invalid register");
  const r: Row = { id: z.string().uuid().parse(input.id) };
  for (const f of (fields[k] + (k === "sales" ? " date" : "")).split(" ")) {
    if (["pending", "net"].includes(f)) continue;
    let v = z
      .string()
      .max(1500)
      .parse(input[f] ?? "")
      .trim();
    if (dateFields.includes(f) && v) {
      v = parseDate(v);
      check(
        /^\d{4}-\d\d-\d\d$/.test(v) &&
          !isNaN(Date.parse(v)) &&
          shift(v, 0) === v,
        "Invalid " + label[f],
      );
    }
    if (["gross", "waste"].includes(f)) {
      if (["", "NA", "Nil", "Unknown"].includes(v)) {
        r[f + "State"] = v;
        v = v === "Nil" ? "0" : "";
      } else r[f + "State"] = "Number";
    }
    if (
      [
        "gross",
        "waste",
        "capacity",
        "target",
        "qty",
        "rate",
        "opening",
        "creditLimit",
        "unitCost",
        "bags",
        "discount",
        "initial",
        "amount",
      ].includes(f)
    ) {
      if (["initial", "opening"].includes(f) && !v) v = "0";
      if (v) {
        check(
          /^\d{1,12}(\.\d{1,3})?$/.test(v) &&
            (["qty", "gross", "waste", "capacity", "target"].includes(f) ||
              dec(v).dp() <= 2),
          "Invalid " + label[f],
        );
        v = dec(v).toString();
      }
    }
    r[f] = v;
  }
  const required: Row = {
    sales: "date batch stage item party qty rate",
    expenses: "date category qty rate treatment",
    harvest: "date batch stage item",
    stock: "date item movement qty unit",
    rooms: "name status",
    batches: "name date room item status",
    flush: "date batch stage status",
    payments: "date invoice amount reference method",
    accounts: "date movement method amount",
    customers: "name",
    suppliers: "name",
  };
  for (const f of required[k].split(" ")) check(r[f], label[f] + " required");
  if (r.bags)
    check(/^[1-9]\d*$/.test(r.bags), "Enter a positive whole bag count");
  if (r.expiry) check(r.expiry >= r.date, "Expiry precedes receipt");
  if (k === "batches")
    for (const day of [r.expected, r.actual])
      check(!day || day >= r.date, "Harvest precedes batch start");
  if (k === "stock") {
    if (r.useBatch)
      check(r.movement === "Used", "Only usage can be allocated to production");
    if (["Used", "Wastage", "Adjustment -"].includes(r.movement))
      check(
        !r.unitCost && !r.expiry,
        "Issue costs and expiry come from receipts",
      );
    if (r.movement === "Wastage")
      check(r.reason || r.notes, "Enter a wastage reason");
  }
  if (r.costType)
    check(
      r.batch && r.treatment === "Operating",
      "Allocate only operating costs with a batch",
    );
  if (r.email)
    check(z.string().email().safeParse(r.email).success, "Invalid email");
  if (r.qty) check(+r.qty > 0, "Quantity must be positive");
  if (k === "sales" || k === "expenses") {
    r.amount = dec(r.qty).times(r.rate).toFixed(2);
    if (k === "sales" && r.discount) {
      check(dec(r.discount).lte(r.amount), "Discount exceeds gross sale");
      r.amount = dec(r.amount).minus(r.discount).toFixed(2);
    }
    r.status ||= "Unknown";
    if (r.status === "Paid") r.initial = r.amount;
    check(dec(r.initial).lte(r.amount), "Payment exceeds invoice");
    if (+r.initial) {
      check(r.method, "Select payment method");
      r.status = dec(r.initial).eq(r.amount) ? "Paid" : "Partially Paid";
    } else
      check(
        !["Paid", "Partially Paid"].includes(r.status),
        "Enter amount paid",
      );
  } else if (r.amount) check(+r.amount > 0, "Enter positive amount");
  if (r.movement === "Transfer")
    check(
      r.destination && r.destination !== r.method,
      "Choose a different destination",
    );
  if (k === "harvest" && r.gross && r.waste)
    check(dec(r.gross).gte(r.waste), "Wastage exceeds gross weight");
  for (const [f, list] of Object.entries(choices(k)))
    if (r[f]) check(list.includes(r[f]), "Invalid " + label[f]);
  return r;
}
export function enrich(d: Data, end = "9999-12-31") {
  const out: Data = {};
  for (const k of Object.keys(models))
    out[k] = d[k]
      .filter((r) => !r.date || r.date <= end)
      .map((r) => ({ ...r }));
  out.expenses = out.expenses.filter(
    (r) => !["Pending", "Rejected"].includes(r.approval),
  );
  const credits = Map.groupBy(
    [...out.sales, ...out.expenses].filter((r) => r.returnOf),
    (r) => r.returnOf,
  );
  const batches = new Map(out.batches.map((r) => [r.name, r])),
    invoices = new Map([...out.sales, ...out.expenses].map((r) => [r.id, r]));
  const receipts = Map.groupBy(out.payments, (p) => p.invoice),
    asOf = today();
  for (const k of ["sales", "expenses", "harvest", "flush", "stock"])
    for (const r of out[k]) {
      const b = batches.get(r.batch);
      r.room = b?.room || r.room || "";
      if (k === "harvest") r.net = net(r.gross, r.waste);
      if (k === "sales" || k === "expenses") {
        r.paid = dec(r.initial)
          .plus(sum(receipts.get(r.id) || [], "amount"))
          .toString();
        r.pending =
          r.status === "Unknown" && !+r.paid ? NA : net(r.amount, r.paid);
        if (r.returnOf) {
          r.pending = "0";
          r.state = "Returned";
          continue;
        }
        const reductions = credits.get(r.id) || [];
        if (reductions.length) {
          r.credited = dec(sum(reductions, "initial"))
            .minus(sum(reductions, "amount"))
            .toString();
          r.pending = net(r.pending, r.credited);
        }
        r.state =
          r.pending === NA
            ? "Unknown"
            : +r.pending === 0
              ? "Paid"
              : r.due && r.due < asOf
                ? "Overdue"
                : +r.paid
                  ? "Partially Paid"
                  : r.status;
      }
    }
  for (const r of out.payments) {
    const inv = invoices.get(r.invoice);
    r.party = inv?.party || inv?.vendor || "";
    r.direction = inv?.party ? "In" : "Out";
  }
  const linked = Map.groupBy(
    out.payments.filter((p) => p.settlementId),
    (p) => p.settlementId,
  );
  for (const a of out.accounts)
    if (a.side)
      a.available = net(a.amount, sum(linked.get(a.id) || [], "amount"));
  return out;
}
export function inventory(d: Data) {
  return valuation(d).pools;
}
export function validate(d: Data) {
  const full = enrich(d);
  const byBatch = new Map(d.batches.map((r) => [r.name, r])),
    byInvoice = new Map(
      [
        ...full.sales.filter((r) => !r.returnOf),
        ...full.expenses.filter((r) => !r.returnOf),
      ].map((r) => [r.id, r.date]),
    );
  for (const r of [
    ...full.harvest,
    ...full.sales,
    ...full.stock,
    ...full.expenses,
  ]) {
    if (r.useBatch)
      check(
        byBatch.has(r.useBatch) && byBatch.get(r.useBatch)!.date <= r.date,
        "Choose a valid consuming batch",
      );
    if (r.batch) {
      const b = byBatch.get(r.batch);
      check(b && b.date <= r.date, "Select a batch active by this date");
      if (r.item && r.unit === undefined)
        check(b.item === r.item, "Item must match batch");
    }
  }
  for (const p of d.payments)
    check(
      byInvoice.has(p.invoice) && byInvoice.get(p.invoice)! <= p.date,
      "Invalid payment invoice or date",
    );
  for (const r of [...full.sales, ...full.expenses])
    check(!(Number(r.pending) < 0), "Total payments exceed invoice");
  const headers = new Map(
    full.accounts.filter((a) => a.side).map((a) => [a.id, a]),
  );
  for (const a of headers.values())
    check(dec(a.available).gte(0), "Advance over-allocated");
  for (const p of full.payments)
    if (p.settlementId) {
      const header = headers.get(p.settlementId);
      check(
        header &&
          header.side === p.direction &&
          header.counterparty === p.party &&
          p.date >= header.date,
        "Allocation mismatch",
      );
    }
  stockCheck(full);
}
export function register(d: Data) {
  const rows: Row[] = [];
  function add(
    r: Row,
    amount: string,
    incoming: boolean,
    party: string,
    method = r.method,
  ) {
    if (+amount)
      rows.push({
        date: r.date,
        reference: r.reference || r.id.slice(0, 8),
        party,
        movement: r.movement || "",
        method,
        debit: incoming ? amount : "0",
        credit: incoming ? "0" : amount,
      });
  }
  for (const r of d.sales)
    add(r, dec(r.initial).abs().toString(), !r.returnOf, r.party);
  for (const r of d.expenses)
    add(r, dec(r.initial).abs().toString(), !!r.returnOf, r.vendor);
  for (const r of d.payments)
    if (!r.settlementId) add(r, r.amount, r.direction === "In", r.party);
  for (const r of d.accounts) {
    if (r.side) {
      add(r, r.amount, r.side === "In", r.counterparty);
      continue;
    }
    add(
      r,
      r.amount,
      ["Opening", "Other Income", "Adjustment +"].includes(r.movement),
      r.movement,
    );
    if (r.movement === "Transfer")
      add(r, r.amount, true, "Transfer", r.destination);
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}
export function csr(d: Data) {
  const map = new Map<string, Row>();
  const keyOf = (r: Row) => JSON.stringify([r.date, r.batch, r.room, r.stage]);
  const harvest = Map.groupBy(d.harvest, keyOf),
    sales = Map.groupBy(d.sales, keyOf);
  for (const key of new Set([...harvest.keys(), ...sales.keys()])) {
    const h = harvest.get(key) || [],
      s = sales.get(key) || [];
    const { date, batch, room, stage } = h[0] || s[0];
    const gross = sum(h, "gross", true),
      waste = sum(h, "waste", true);
    const show = (f: string, v: string) =>
      h.length === 1 && ["Nil", "NA", "Unknown"].includes(h[0][f + "State"])
        ? h[0][f + "State"]
        : v;
    map.set(key, {
      date,
      batch,
      room,
      stage,
      gross,
      waste,
      net: net(gross, waste),
      grossText: show("gross", gross),
      wasteText: show("waste", waste),
      amount: sum(s, "amount"),
      qty: sum(s, "qty"),
    });
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
