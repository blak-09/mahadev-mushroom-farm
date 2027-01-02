import { Row, check, known } from "./farm";
export const linked: Row = {
  customers: "party",
  suppliers: "vendor",
  rooms: "room",
  batches: "batch",
};
export const isRetired = (c: Row, key: string, value: string) =>
  (JSON.parse(c["retired_" + key] || "[]") as string[]).some(
    (v) => norm(v) === norm(value),
  );
export const masters: Row = {
  customerType: "Customer types",
  supplierCategory: "Supplier categories",
  item: "Products",
  productCategory: "Product categories",
  category: "Expense categories",
  subcategory: "Expense subcategories",
  rawMaterial: "Raw material subcategories",
  packing: "Packing types",
  stage: "Harvest flush",
  method: "Payment modes",
  account: "Payment accounts",
  unit: "Units",
  department: "Departments",
  payer: "Payer names",
  employee: "Employees",
  expenseType: "Expense types",
  taxRate: "Tax rates (%)",
  description: "Purposes",
};
export const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export const isRawMaterial = (category = "") =>
  /^raw materials?$/.test(norm(category));
export const values = (s = "") =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
export function available(c: Row, key: string, recent: string[] = []) {
  const retired = new Set(values(c["inactive_" + key]).map(norm));
  const map = new Map<string, string>();
  for (const v of [...recent, ...values(c[key])])
    if (v && !retired.has(norm(v)) && !map.has(norm(v))) map.set(norm(v), v);
  return [...map.values()];
}
export function checkMasters(c: Row) {
  if (c.companyEmail)
    check(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.companyEmail) &&
        c.companyEmail.length <= 120,
      "Check company email",
    );
  if (c.invoicePrefix)
    check(
      /^[A-Za-z0-9_-]{1,18}$/.test(c.invoicePrefix),
      "Use up to 18 letters, digits, underscores or hyphens for the invoice prefix",
    );
  for (const [field, max] of Object.entries({
    defaultTerms: 150,
    reportFooter: 85,
  }))
    if (c[field])
      check(
        c[field].length <= max && !/[\r\n]/.test(c[field]),
        "Check length and line breaks in " + field,
      );
  for (const key of Object.values(linked)) {
    const list = JSON.parse(c["retired_" + key] || "[]");
    check(
      Array.isArray(list) && list.every((v) => typeof v === "string"),
      "Invalid inactive list",
    );
  }
  for (const k of Object.keys(masters)) {
    const names = values(c[k]),
      disabled = values(c["inactive_" + k]);
    const all = [...names, ...disabled];
    check(
      new Set(all.map(norm)).size === all.length,
      "Duplicate or inactive " + masters[k],
    );
    for (const v of all) {
      check(v.length <= 150 && !/[\r\n]/.test(v), "Invalid " + masters[k]);
      if (k === "taxRate")
        check(/^\d+(\.\d{1,3})?$/.test(v) && +v <= 100, "Invalid percentage");
    }
  }
  const rates = JSON.parse(c.saleRates || "[]");
  check(
    Array.isArray(rates) &&
      rates.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          values(c.item).includes(p[0]) &&
          typeof p[1] === "string" &&
          known(p[1]) &&
          /^\d{1,12}(\.\d{1,2})?$/.test(p[1]),
      ),
    "Invalid product rates",
  );
  check(
    new Set(rates.map((p) => norm(p[0]))).size === rates.length,
    "Duplicate rates",
  );
}
export function checkActive(c: Row, r: Row, old?: Row) {
  for (const key of Object.values(linked))
    if (r[key] && old?.[key] !== r[key])
      check(!isRetired(c, key, r[key]), "Inactive " + key);
  for (const k of [...Object.keys(masters), "destination"]) {
    if (!r[k] || old?.[k] === r[k]) continue;
    const key =
      k === "destination"
        ? "method"
        : k === "subcategory" && isRawMaterial(r.category)
          ? "rawMaterial"
          : k;
    check(
      !values(c["inactive_" + key]).some((v) => norm(v) === norm(r[k])),
      "Inactive " + masters[key],
    );
  }
}
export function rateFor(c: Row, sales: Row[], r: Row) {
  if (!r.item || !r.party) return;
  const previous = sales
    .filter(
      (x) =>
        !x.returnOf &&
        x.id !== r.id &&
        x.party === r.party &&
        x.item === r.item &&
        x.date <= r.date,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  if (previous) return { label: "Previous rate", rate: previous.rate };
  const rate = JSON.parse(c.saleRates || "[]").find(
    (p: string[]) => p[0] === r.item,
  )?.[1];
  if (rate) return { label: "Default rate", rate };
}
