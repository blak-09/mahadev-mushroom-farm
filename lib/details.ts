import type { Row } from "./farm";
export const detailFields = [
  "expenseType",
  "payer",
  "department",
  "subcategory",
  "employee",
  "account",
  "sourceRow",
];
export const detailsId = (id: string) => "expense-detail:" + id;
export async function withDetails(t: any, rows: Row[]) {
  if (!rows.length) return rows;
  const data = await t.settings.findMany({
    where: { id: { in: rows.map((r) => detailsId(r.id)) } },
  });
  const byId = new Map<string, Row>(data.map((x: any) => [x.id, x.value]));
  for (const row of rows) {
    const extra = byId.get(detailsId(row.id));
    if (extra) for (const k of detailFields) row[k] = extra[k] || "";
  }
  return rows;
}
export async function saveDetails(t: any, data: Row) {
  const id = detailsId(data.id);
  const value: Row = {};
  for (const k of detailFields) {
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
