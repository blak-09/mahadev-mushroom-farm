import type ExcelJS from "exceljs";
export function toSnapshot(b: ExcelJS.Workbook, name: string, id: string) {
  const snap: any = { id, name, sheetOrder: [], sheets: {}, styles: {} };
  const rgb = (color?: Partial<ExcelJS.Color>) =>
    color?.argb ? "#" + color.argb.slice(-6) : undefined;
  b.eachSheet((ws) => {
    const key = crypto.randomUUID(),
      cellData: any = {},
      columnData: any = {},
      rowData: any = {},
      mergeData: any[] = [];
    snap.sheetOrder.push(key);
    snap.sheets[key] = {
      id: key,
      name: ws.name,
      cellData,
      columnData,
      rowData,
      mergeData,
      rowCount: Math.max(500, ws.rowCount + 30),
      columnCount: Math.max(26, ws.columnCount + 4),
      tabColor: rgb(ws.properties.tabColor) || "",
    };
    for (const merge of ws.model.merges || []) {
      const [start, end] = merge
        .split(":")
        .map((addr: string) => ws.getCell(addr));
      mergeData.push({
        startRow: Number(start.row) - 1,
        startColumn: Number(start.col) - 1,
        endRow: Number(end.row) - 1,
        endColumn: Number(end.col) - 1,
      });
    }
    ws.columns?.forEach((x, j) => {
      if (x.width) columnData[j] = { w: Math.round(x.width * 7) };
    });
    ws.eachRow((row, i) => {
      if (row.height) rowData[i - 1] = { h: (row.height * 4) / 3 };
      const cells: any = {};
      cellData[i - 1] = cells;
      row.eachCell((cell, j) => {
        if (cell.isMerged && cell.master.address !== cell.address) return;
        const font = cell.font,
          fill = cell.fill;
        const v = cell.formula ? cell.result : cell.value;
        const style: any = {};
        if (font) {
          style.ff = font.name;
          style.fs = font.size;
          style.bl = Number(!!font.bold);
          style.it = Number(!!font.italic);
          if (rgb(font.color)) style.cl = { rgb: rgb(font.color) };
        }
        if (fill?.type === "pattern" && rgb(fill.fgColor))
          style.bg = { rgb: rgb(fill.fgColor) };
        if (cell.numFmt) style.n = { pattern: cell.numFmt };
        if (cell.alignment?.horizontal)
          style.ht = ({ left: 1, center: 2, right: 3 } as any)[
            cell.alignment.horizontal
          ];
        if (cell.alignment?.wrapText) style.tb = 3;
        const x: any = {
          v:
            v instanceof Date
              ? v.toISOString().slice(0, 10)
              : typeof v === "object"
                ? cell.text
                : v,
          s: style,
        };
        if (cell.formula) x.f = "=" + cell.formula;
        cells[j - 1] = x;
      });
    });
  });
  return snap;
}
