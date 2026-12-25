import type { Table } from "./reports";
import type { Row } from "./farm";
export function present(t: Table, c: Row) {
  const spec = c["layout_" + t.key];
  if (!spec) return t;
  const columns = JSON.parse(spec) as {
    index: number;
    name: string;
    width: string;
  }[];
  if (columns.length !== t.cols.length || columns.some((x) => !t.cols[x.index]))
    return t;
  const sort = (a: string[]) =>
    a.length ? columns.map((x) => a[x.index]) : [];
  return {
    ...t,
    cols: columns.map((x) => x.name || t.cols[x.index]),
    rows: t.rows.map(sort),
    totals: sort(t.totals),
    widths: columns.map((x) => Math.min(60, Math.max(10, +x.width || 18))),
  };
}
