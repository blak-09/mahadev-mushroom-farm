import { names } from "./farm";
import type { Table } from "./reports";
export function csvBytes(table: Table) {
  const quote = (cell: string) => {
    const value = String(cell ?? "");
    const unsafe =
      /^[\s\u0000-\u001f]*[=+@-]/.test(value) &&
      !/^[-+]?[0-9]+(\.\d+)?$/.test(value);
    return '"' + (unsafe ? "'" : "") + value.replaceAll('"', '""') + '"';
  };
  return new TextEncoder().encode(
    "\ufeff" +
      [table.cols, ...table.rows, table.totals]
        .map((row) => row.map(quote).join(","))
        .join("\r\n"),
  );
}

export const reportGroups: Record<string, string[]> = {
  Sales: ["sales", "monthly", "annual", "csr"],
  Spending: [
    "expenses",
    "monthlyExpenses",
    "annualExpenses",
    "category",
    "purchases",
    "payouts",
  ],
  "Farm operations": [
    "harvest",
    "batch",
    "room",
    "stage",
    "wastage",
    "wasteMonth",
    "wasteBatch",
    "batchCosts",
    "inventory",
    "stockLedger",
    "stock",
  ],
  "Cash and parties": [
    "cash",
    "bank",
    "upi",
    "accounts",
    "collections",
    "disbursements",
    "receipts",
    "payments",
    "customer",
    "supplier",
    "receivables",
    "payables",
  ],
  Summaries: ["summary", "profit"],
  Directories: ["customers", "suppliers", "rooms", "batches", "flush"],
};

const synonyms: Record<string, string> = {
  harvest: "production yield",
  wastage: "loss waste",
  csr: "csr cumulative",
  payouts: "payments supplier",
  receipts: "customer collections",
  profit: "surplus operating",
  payables: "outstanding vendor aging",
  receivables: "outstanding buyer aging",
  stockLedger: "stock inventory valuation",
  expenses: "spending",
  category: "expense breakdown",
  batchCosts: "production yield cost",
};

export function findReports(group: string, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  const byGroup = Object.entries(reportGroups).filter(
    ([label]) => !group || label === group,
  );
  return byGroup.flatMap(([label, keys]) =>
    keys
      .filter((key) => {
        const search = [label, names[key], synonyms[key]]
          .join(" ")
          .toLowerCase();
        return words.every((word) => search.includes(word));
      })
      .map((key) => ({ key, title: names[key], group: label })),
  );
}
