import type { Row } from "./farm";
export const detailFields = [
  "purchase",
  "costType",
  "tax",
  "taxRate",
  "purchaseId",
  "discount",
  "returnOf",
  "reference",
  "approval",
  "reviewer",
  "repeat",
  "repeatOf",
  "expenseType",
  "payer",
  "department",
  "subcategory",
  "employee",
  "account",
  "sourceRow",
];
const metadata: Record<string, string[]> = {
  expenses: detailFields,
  batches: ["bags"],
  stock: [
    "stockGroup",
    "unitCost",
    "expiry",
    "useBatch",
    "reason",
    "department",
    "counted",
    "reviewer",
  ],
  harvest: ["grade", "quality", "unitCost", "expiry", "reason", "department"],
  sales: ["returnOf", "discount", "notes", "reference", "sourceRow"],
  payments: ["settlementId"],
  accounts: ["side", "counterparty", "account", "reference"],
  customers: ["email", "customerType"],
  suppliers: ["supplierCategory"],
};
export const detailRegisters = Object.keys(metadata);
const keys = (k: string) => metadata[k];
export const detailsId = (id: string, k = "expenses") =>
  (k === "batches"
    ? "batch"
    : k === "harvest" || k === "stock"
      ? k
      : k.slice(0, -1)) +
  "-detail:" +
  id;
export async function withDetails(t: any, rows: Row[], k = "expenses") {
  if (!rows.length) return rows;
  const data = await t.settings.findMany({
    where: { id: { in: rows.map((r) => detailsId(r.id, k)) } },
  });
  const byId = new Map<string, Row>(data.map((x: any) => [x.id, x.value]));
  for (const row of rows) {
    const extra = byId.get(detailsId(row.id, k));
    if (!extra) continue;
    for (const key of keys(k)) row[key] = extra[key] || "";
    if (
      k === "expenses" &&
      !row.purchase &&
      !row.vendor &&
      typeof extra.vendorLabel === "string"
    )
      row.vendor = extra.vendorLabel;
  }
  return rows;
}
export async function saveDetails(
  t: any,
  data: Row,
  k = "expenses",
  vendorLabel = "",
) {
  const id = detailsId(data.id, k);
  const value: Row = {},
    keysForRow = keys(k);
  if (k === "expenses" && vendorLabel) value.vendorLabel = vendorLabel;
  for (const k of keysForRow) {
    if (data[k]) value[k] = data[k];
    delete data[k];
  }
  if (Object.keys(value).length)
    await t.settings.upsert({
      where: { id },
      create: { id, value },
      update: { value },
    });
  else await t.settings.deleteMany({ where: { id } });
}
