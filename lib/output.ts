import ExcelJS from "exceljs";
import PDF from "pdfkit";
import { Table } from "./reports";
import { dec, Row, fmt, known, check, label, names, defaults } from "./farm";
import { expenseHeaders, expenseKeys } from "./expense-sheet";

const signers = ["Prepared by", "Owner’s signature"];
const companyName = (c: Row) => c.company?.trim() || defaults.company;
const location = (c: Row) => c.address?.trim() || defaults.address;

// Project a stored or freshly generated report without altering its source.
export function sheetLayout(t: Table): Table {
  if (t.sheetLayout) return t;
  const monthly = t.key === "monthly" || t.key === "monthlyExpenses";
  const expense = t.key === "expenses" && t.from === t.to;
  const sales = t.key === "sales" && t.from === t.to && t.cols[0] !== "Details";
  if (!monthly && !expense && !sales) return t;
  const period =
    t.from === t.to ? fmt(t.from) : fmt(t.from) + " to " + fmt(t.to);
  const title = (sales ? "Sales Report :- " : names[t.key] + " · ") + period;
  const widths = monthly
    ? [18, 19, 19, 17, 17, 16, 17]
    : expense
      ? [9, 16, 26, 22, 29, 18, 17, 17, 20]
      : [15, 12, 20, 20, 18, 26, 14, 12, 12, 16, 15];
  if (!expense) return { ...t, title, widths, sheetLayout: true };
  const indices = expenseKeys.map((key) => t.cols.indexOf(label[key]));
  // Old customized snapshots may have renamed columns. Never guess their meaning.
  if (indices.slice(1).some((i) => i < 0)) return t;
  return {
    ...t,
    title,
    widths,
    sheetLayout: true,
    cols: [...expenseHeaders],
    rows: t.rows.map((row, n) =>
      indices.map((index, j) => (j === 0 ? String(n + 1) : row[index] || "")),
    ),
    totals: expenseKeys.map((key, j) =>
      j === 0 ? "Total" : key === "amount" ? t.totals[indices[j]] || "" : "",
    ),
  };
}
function color(t: Table, c: Row, i: number, j: number) {
  if (!i) return t.key === "csr" ? "#bbdefb" : c.heading;
  if (i === 1) return t.key === "csr" ? "#f9d9bd" : c.header;
  if (i === t.rows.length + 2)
    return t.cols[j].startsWith("No.")
      ? "#94caff"
      : t.cols[j].startsWith("Qty")
        ? "#ffed55"
        : c.total;
  if (
    t.key === "csr" &&
    ["Nil", "0"].includes(t.rows[i - 2][t.cols.indexOf("Gross Wt.")])
  )
    return "#fff275";
  return "#ffffff";
}
export async function pdf(t: Table, c: Row) {
  const doc = new PDF({
    size: c.paper,
    layout: c.orientation === "Landscape" ? "landscape" : "portrait",
    margin: 0,
    bufferPages: true,
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (b) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const w = doc.page.width - 48,
    h = doc.page.height - 36;
  const sizes =
    t.widths ||
    t.cols.map((x) =>
      /Packing|Description|Notes|Item|Party|Particulars/.test(x) ? 1.6 : 1,
    );
  const widths = sizes.map((n) => (w * n) / sizes.reduce((a, b) => a + b, 0));
  let y = 0;
  const fs = Math.max(6, Math.min(+c.font, w / t.cols.length / 7));
  function row(a: string[], i: number) {
    const widthsUsed = i ? widths : [w];
    doc
      .font(i < 2 || i === t.rows.length + 2 ? "Helvetica-Bold" : "Helvetica")
      .fontSize(i ? fs : 12);
    const height = Math.max(
      21,
      ...widthsUsed.map(
        (v, j) => doc.heightOfString(a[j] || "", { width: v - 6 }) + 9,
      ),
    );
    check(height < h - 160, "Cell text too long for this paper size");
    // Keep the signing space with the total and, when possible, the last entry.
    const reserve =
      t.sheetLayout && i >= 2
        ? i === t.rows.length + 2
          ? 68
          : i === t.rows.length + 1
            ? 98
            : 0
        : 0;
    if (y + height + reserve > h) {
      doc.addPage();
      head();
      doc
        .font(i === t.rows.length + 2 ? "Helvetica-Bold" : "Helvetica")
        .fontSize(fs);
    }
    let x = 24;
    widthsUsed.forEach((v, j) => {
      doc
        .rect(x, y, v, height)
        .lineWidth(0.5)
        .fillAndStroke(color(t, c, i, j), "#232821");
      const text = i === 1 && t.sheetLayout ? a[j]?.replace("₹", "Rs") : a[j];
      doc.fillColor("#111111").text(text || "", x + 3, y + 4, {
        width: v - 6,
        align: i < 2 ? "center" : known(a[j]) ? "right" : "left",
      });
      x += v;
    });
    y += height;
  }
  function head() {
    doc.image("public/logo.png", 24, 14, { width: 42 });
    if (t.sheetLayout) {
      const centered = { width: w - 112, align: "center" as const };
      doc
        .font("Helvetica-Bold")
        .fontSize(17)
        .fillColor("#174826")
        .text(companyName(c), 80, 17, centered);
      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#435F50")
        .text(location(c), 80, doc.y + 3, centered);
      y = Math.max(66, doc.y + 10);
    } else {
      doc
        .font("Helvetica-Bold")
        .fontSize(14)
        .fillColor("#174826")
        .text(c.company, 74, 18, { width: w - 58 });
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(
          [
            c.address,
            c.contact,
            c.companyEmail,
            fmt(t.from) + " to " + fmt(t.to),
          ]
            .filter(Boolean)
            .join("   |   "),
          74,
          Math.max(39, doc.y + 3),
          { width: w - 58 },
        );
      y = Math.max(64, doc.y + 9);
    }
    row([t.title], 0);
    row(t.cols, 1);
  }
  head();
  t.rows.forEach((r, i) => row(r, i + 2));
  if (t.totals.length && (t.sheetLayout || c.summary !== "No"))
    row(t.totals, t.rows.length + 2);
  if (t.sheetLayout) {
    const width = Math.min(164, w * 0.32);
    signers.forEach((caption, index) => {
      const x = 24 + (index ? w - width : 0);
      doc
        .moveTo(x, y + 44)
        .lineTo(x + width, y + 44)
        .lineWidth(0.8)
        .stroke("#62816B");
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor("#174826")
        .text(caption, x, y + 51, { width, align: "center" });
    });
  } else if (c.signature === "Yes") {
    if (y + 48 > h) {
      doc.addPage();
      head();
    }
    doc
      .fontSize(9)
      .text("Prepared by ____________________", 24, y + 32)
      .text("Approved by ____________________", w - 145, y + 32);
  }
  const pages = doc.bufferedPageRange().count;
  const generated =
    new Date().toLocaleString("en-GB", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " IST";
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    doc
      .font("Helvetica")
      .fillColor("#435F50")
      .fontSize(8)
      .text(
        [c.reportFooter, "Generated " + generated]
          .filter(Boolean)
          .join("   |   "),
        24,
        h + 12,
        { width: w - 85 },
      );
    doc.fontSize(8).text("Page " + (i + 1) + " / " + pages, 24, h + 12, {
      width: w,
      align: "right",
    });
  }
  doc.end();
  return { buffer: await done, pages };
}
export function excelTable(
  b: ExcelJS.Workbook,
  t: Table,
  c: Row,
  name = t.title,
) {
  const s = b.addWorksheet(name.replace(/[\\/:*?\[\]]/g, " ").slice(0, 31), {
    views: [{ state: "frozen", ySplit: 2, showGridLines: !t.sheetLayout }],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:2",
    },
  });
  s.mergeCells(1, 1, 1, t.cols.length);
  if (t.sheetLayout) {
    const logo = b.addImage({ filename: "public/logo.png", extension: "png" });
    s.addImage(logo, {
      tl: { col: 0.08, row: 0.15 },
      ext: { width: 68, height: 68 },
    });
  }
  const border = { style: "thin" as const };
  const lines = [
    [t.title],
    t.cols,
    ...t.rows,
    ...(t.totals.length ? [t.totals] : []),
  ];
  lines.forEach((a, i) => {
    const row = s.getRow(i + 1);
    row.height = i === 0 ? (t.sheetLayout ? 78 : 28) : 34;
    a.forEach((val, j) => {
      const col = s.getColumn(j + 1),
        cell = row.getCell(j + 1);
      col.width =
        t.widths?.[j] ||
        (/Packing|Description|Party|Item/.test(t.cols[j]) ? 30 : 19);
      const numeric =
        i > 1 &&
        known(val) &&
        ((t.key === "payroll" && j >= 3) ||
          /Qty|Rate|Amount|Wt\.|Wastage|Amt\.|Total|Received|Paid|Pending|Quantity|Boxes|Balance|Debit|Credit|Advance|Discount|Tax|kg|Rs/.test(
            t.cols[j],
          ));
      cell.value = numeric ? +val : val;
      if (numeric) cell.numFmt = "#,##0.00#";
      if (
        t.key === "sales" &&
        i > 1 &&
        i <= t.rows.length + 1 &&
        t.cols[j] === "Amount (Rs)" &&
        t.cols[j - 2] === "Qty. (Kg)" &&
        t.cols[j - 1] === "Rate (Rs)" &&
        known(a[j - 2]) &&
        known(a[j - 1]) &&
        dec(a[j - 2])
          .mul(a[j - 1])
          .toDecimalPlaces(2)
          .eq(val)
      )
        cell.value = {
          formula:
            "ROUND(" +
            row.getCell(j - 1).address +
            "*" +
            row.getCell(j).address +
            ",2)",
          result: +val,
        };
      if (
        t.key === "sales" &&
        t.rows.length &&
        i === t.rows.length + 2 &&
        numeric &&
        !t.cols[j].includes("Boxes")
      )
        cell.value = {
          formula: "SUM(" + col.letter + "3:" + col.letter + i + ")",
          result: +val,
        };
      cell.font = {
        name: "Calibri",
        size: i ? 11 : 14,
        bold: i < 2 || i === t.rows.length + 2,
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF" + color(t, c, i, j).slice(1) },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: i < 2 ? "center" : numeric ? "right" : "left",
        wrapText: true,
      };
      cell.border = {
        top: border,
        bottom: border,
        left: border,
        right: border,
      };
    });
  });
  if (t.sheetLayout) {
    const heading = s.getCell("A1");
    const green = { argb: "FF174826" };
    heading.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF6FAF5" },
    };
    heading.value = {
      richText: [
        { text: companyName(c), font: { bold: true, size: 18, color: green } },
        {
          text: "\n" + location(c),
          font: { size: 11, color: { argb: "FF435F50" } },
        },
        { text: "\n" + t.title, font: { bold: true, size: 12, color: green } },
      ],
    };
    const footer = lines.length + 2;
    const span = t.cols.length >= 4 ? 2 : 1;
    s.getRow(footer - 1).height = 50;
    s.getRow(footer).height = 24;
    signers.forEach((caption, index) => {
      const start = index ? t.cols.length - span + 1 : 1;
      const line = t.cols.length === 1 ? footer + index * 2 : footer;
      if (span > 1) s.mergeCells(line, start, line, start + span - 1);
      const cell = s.getRow(line).getCell(start);
      cell.value = caption;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.font = { name: "Calibri", size: 11, bold: true, color: green };
      cell.border = { top: { style: "thin", color: { argb: "FF62816B" } } };
    });
  }
}
export function excelBook(b: ExcelJS.Workbook, snap: any) {
  for (const id of snap.sheetOrder || []) {
    const sheet = snap.sheets[id],
      s = b.addWorksheet(sheet.name);
    if (sheet.tabColor)
      s.properties.tabColor = { argb: "FF" + sheet.tabColor.replace("#", "") };
    for (const [i, cols] of Object.entries<any>(sheet.cellData || {}))
      for (const [j, x] of Object.entries<any>(cols)) {
        const cell = s.getCell(+i + 1, +j + 1);
        cell.value = x.f
          ? { formula: x.f.replace(/^=/, ""), result: x.v }
          : x.v;
        const st = typeof x.s === "string" ? snap.styles[x.s] : x.s;
        if (st) {
          cell.font = {
            bold: !!st.bl,
            italic: !!st.it,
            name: st.ff,
            size: st.fs,
            color: st.cl?.rgb ? { argb: st.cl.rgb.slice(1) } : undefined,
          };
          if (st.bg?.rgb)
            cell.fill = {
              pattern: "solid",
              type: "pattern",
              fgColor: { argb: st.bg.rgb.slice(1) },
            };
          if (st.n?.pattern) cell.numFmt = st.n.pattern;
          cell.alignment = {
            horizontal: ([undefined, "left", "center", "right"] as const)[
              Number(st.ht)
            ],
            wrapText: st.tb === 3,
          };
        }
      }
    for (const [i, x] of Object.entries<any>(sheet.columnData || {}))
      if (x.w) s.getColumn(+i + 1).width = x.w / 7;
    for (const [i, x] of Object.entries<any>(sheet.rowData || {}))
      if (x.h) s.getRow(+i + 1).height = x.h * 0.75;
    for (const m of sheet.mergeData || [])
      s.mergeCells(
        m.startRow + 1,
        m.startColumn + 1,
        m.endRow + 1,
        m.endColumn + 1,
      );
  }
  check(b.worksheets.length, "Save workbook before export");
}
