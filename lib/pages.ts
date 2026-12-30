import { detailRegisters, withDetails } from "./details";
import type { Actor } from "./security";
import { profileOf, restrictedProfile } from "./profiles";
import { Denied } from "./security";
import { models, Row } from "./farm";
export function normalizeRows(k: string, rows: any[]) {
  return rows.map((r: any) => {
    const x: Row = {};
    for (const [key, value] of Object.entries(r))
      if (!["createdAt", "updatedAt"].includes(key))
        x[key] = String(value ?? "");
    if (k === "payments") {
      x.invoice = x.saleId || x.expenseId;
      delete x.saleId;
      delete x.expenseId;
    }
    if (k === "harvest")
      for (const f of ["gross", "waste"])
        if (x[f + "State"] !== "Number")
          x[f] = x[f + "State"] === "Nil" ? "0" : x[f + "State"];
    return x;
  });
}
export async function page(
  t: any,
  actor: Actor,
  k: string,
  after = "",
  first = false,
) {
  const viewer = actor.role === "Viewer";
  if (
    restrictedProfile(actor.profile) ||
    (viewer && k !== "history") ||
    (k === "users" && actor.role !== "Administrator")
  )
    throw new Denied(403, "No access");
  const isRegister = Object.hasOwn(models, k);
  const desc = k === "history";
  const options: any = {
    orderBy: [
      { createdAt: desc ? "desc" : "asc" },
      { id: desc ? "desc" : "asc" },
    ],
  };
  const count = first ? 10 : 100;
  if (after) {
    options.cursor = { id: after };
    options.skip = 1;
  }
  let model = models[k];
  if (desc) {
    model = "report";
    if (viewer) options.where = { lockKey: { not: null } };
    options.select = {
      id: true,
      createdAt: true,
      title: true,
      ...(viewer ? {} : { author: true, lockKey: true }),
    };
  } else if (k === "users") {
    model = "user";
    options.select = { id: true, name: true, role: true, active: true };
  } else if (k === "workbooks") {
    model = "workbook";
    options.select = { id: true, name: true, updatedAt: true, archived: true };
  } else if (!isRegister) throw new Denied(400, "Invalid register");
  const rows = await t[model].findMany({ ...options, take: count + 1 });
  const page = rows.slice(0, count);
  if (k === "users") {
    const assignments = await t.settings.findMany({
      where: { id: { in: page.map((r: any) => "access:" + r.id) } },
    });
    const byKey = new Map(assignments.map((a: any) => [a.id, a.value]));
    for (const user of page)
      if (byKey.has("access:" + user.id))
        user.role = profileOf(user.role, byKey.get("access:" + user.id));
  }
  return {
    rows: detailRegisters.includes(k)
      ? await withDetails(t, normalizeRows(k, page), k)
      : isRegister
        ? normalizeRows(k, page)
        : page,
    next: rows.length > count ? page.at(-1).id : null,
  };
}
export async function initialPages(t: any, u: Actor) {
  const data: any = {},
    result: any = { data, users: [] },
    next: Record<string, string> = {};
  for (const k of [
    ...Object.keys(models),
    "workbooks",
    "history",
    ...(u.role === "Administrator" ? ["users"] : []),
  ]) {
    const p = await page(t, u, k, "", true);
    if (p.next) next[k] = p.next;
    if (Object.hasOwn(models, k)) data[k] = p.rows;
    else result[k] = p.rows;
  }
  return { ...result, next };
}
