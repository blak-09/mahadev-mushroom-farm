import { Row, check, known, dec, parseDate, sum, shift } from "./farm";
import type { Workbook } from "exceljs";
import { available } from "./masters";
export const expenseKeys = [
  "serial",
  "date",
  "vendor",
  "category",
  "description",
  "expenseType",
  "amount",
  "method",
  "payer",
];
export const expenseHeaders = [
  "S.No.",
  "Date",
  "Name / Firm Name",
  "Category",
  "Purpose",
  "Expense Type",
  "Amount (₹)",
  "Payment Mode",
  "Payer Name",
];
export function isExpenseSheet(matrix: string[][]) {
  return expenseHeaderIndex(matrix) !== -1;
}
export function expenseHeaderIndex(matrix: string[][]) {
  return (
    [1, 5].find((n) =>
      expenseHeaders.every((v, i) => matrix[n]?.[i]?.trim() === v),
    ) ?? -1
  );
}
export function reportFooter(a: string[]) {
  const first = a.find((x) => !!x)?.trim();
  return (
    first === "Prepared by" &&
    a
      .filter(Boolean)
      .every((x) => ["Prepared by", "Owner’s signature"].includes(x.trim()))
  );
}
export function templateRow(
  a: string[],
  sheet: string,
  n: number,
  treatment: string,
): Row | null {
  if (!a.slice(1, 9).some(Boolean)) return null;
  const date = parseDate(a[1] || "");
  check(date, "Date missing");
  check(treatment, "Select classification after reviewing the entries");
  check(known(a[6]) && dec(a[6]).gt(0), "Enter a positive amount");
  const r: Row = {
    id: crypto.randomUUID(),
    qty: "1",
    rate: a[6],
    treatment,
    status: "Unknown",
    sourceRow: sheet + "!" + n,
  };
  expenseKeys.forEach((key, i) => {
    if (i > 1) r[key] = a[i] || "";
  });
  r.date = date;
  return r;
}
export function monthlySheet(
  book: Workbook,
  c: Row,
  all: Row[],
  month: string,
) {
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month), "Select a month");
  const rows = all
    .filter((r) => r.date.startsWith(month + "-"))
    .sort((a, b) => a.date.localeCompare(b.date));
  const s = book.addWorksheet(
    new Date(month + "-01T00:00Z").toLocaleDateString("en-GB", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }),
    { views: [{ state: "frozen", ySplit: 6 }] },
  );
  const lists = book.addWorksheet("Dropdown Lists", { state: "hidden" });
  const end = Math.max(506, 6 + rows.length);
  const date = (v: string) => new Date(v + "T00:00Z");
  const fill = (argb: string) => ({
    type: "pattern" as const,
    pattern: "solid" as const,
    fgColor: { argb },
  });
  function title(n: number, text: string, color: string) {
    s.mergeCells("A" + n + ":I" + (n === 1 ? 3 : n));
    const cell = s.getCell("A" + n);
    cell.value = text;
    cell.font = { bold: true, size: n === 1 ? 17 : 12 };
    cell.fill = fill(color);
    cell.alignment = { horizontal: "center", vertical: "middle" };
  }
  title(1, c.company, "FFFFF2CC");
  title(5, "Expenses · " + s.name, "FFFFC7CE");
  s.getRow(6).values = expenseHeaders;
  s.getRow(6).eachCell((cell) => {
    cell.fill = fill("FFFCE4D6");
    cell.font = { bold: true };
  });
  [8, 15, 34, 27, 35, 37, 17, 19, 24].forEach(
    (w, i) => (s.getColumn(i + 1).width = w),
  );
  const options = ["category", "expenseType", "method"].map((key, j) => {
    const choices = [
      ...new Set([
        ...available(c, key),
        ...rows.map((r) => r[key]).filter(Boolean),
      ]),
    ];
    choices.forEach((x, i) => (lists.getCell(i + 1, j + 1).value = x));
    return choices;
  });
  for (let n = 7; n <= end; n++) {
    const r = rows[n - 7],
      line = s.getRow(n);
    line.getCell(1).value = {
      formula: "IF(B" + n + '="","",COUNT($B$7:B' + n + "))",
      ...(r ? { result: n - 6 } : {}),
    };
    for (let j = 1; j < 9; j++) {
      const cell = line.getCell(j + 1);
      if (r)
        cell.value =
          j === 1
            ? date(r.date)
            : j === 6
              ? +r.amount
              : r[expenseKeys[j]] || "";
      if (j === 1) cell.numFmt = "dd-mm-yyyy";
      if (j === 6) cell.numFmt = "#,##0.00";
      cell.border = { bottom: { style: "thin", color: { argb: "FFE5DAD2" } } };
    }
    options.forEach((v, j) => {
      if (v.length) {
        const col = "ABC"[j];
        line.getCell([4, 6, 8][j]).dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: [
            "'Dropdown Lists'!$" + col + "$1:$" + col + "$" + v.length,
          ],
        };
      }
    });
  }
  title(end + 2, "Monthly summary", "FFF4B183");
  s.getCell(end + 3, 2).value = "Total";
  s.getCell(end + 3, 3).value = {
    formula: "SUM(G7:G" + end + ")",
    result: +sum(rows, "amount"),
  };
  s.getCell(end + 3, 5).value = "Entries";
  s.getCell(end + 3, 6).value = {
    formula: "COUNT(G7:G" + end + ")",
    result: rows.length,
  };
  s.getRow(end + 5).values = [
    "",
    "Date",
    "Daily total",
    "",
    "Category",
    "Category total",
  ];
  let n = end + 6;
  for (
    let day = month + "-01";
    day.startsWith(month);
    day = shift(day, 1), n++
  ) {
    s.getCell(n, 2).value = date(day);
    s.getCell(n, 2).numFmt = "dd-mm-yyyy";
    s.getCell(n, 3).value = {
      formula: "SUMIF($B$7:$B$" + end + ",B" + n + ",$G$7:$G$" + end + ")",
      result: +sum(
        rows.filter((r) => r.date === day),
        "amount",
      ),
    };
  }
  options[0].forEach((category, i) => {
    const row = end + 6 + i;
    s.getCell(row, 5).value = category;
    s.getCell(row, 6).value = {
      formula:
        "SUMPRODUCT(--($D$7:$D$" + end + "=E" + row + "),$G$7:$G$" + end + ")",
      result: +sum(
        rows.filter((r) => r.category.toLowerCase() === category.toLowerCase()),
        "amount",
      ),
    };
  });
  const foot = Math.max(end + 38, end + 7 + options[0].length);
  title(foot, "Review", "FFF4B183");
  s.mergeCells("C" + (foot + 1) + ":I" + (foot + 2));
  s.pageSetup = {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: "1:6",
  };
}
