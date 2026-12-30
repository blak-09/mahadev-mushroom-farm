import { createHash } from "node:crypto";
import { z } from "zod";
import { check, Data } from "./farm";
import { Period, requireOpen } from "./periods";
import {
  assetEvent,
  makeBudget,
  Management,
  registerAsset,
  taxRecord,
  taxSettings,
} from "./management";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const taxKey = (side: string, id: string) => "ops:tax:" + hash(side + ":" + id);
export async function readManagement(t: any): Promise<Management> {
  const m: Management = { assets: [], budgets: [], taxes: [], pay: [] };
  const rows = await t.settings.findMany({
    where: {
      OR: [
        "ops:asset:",
        "ops:budget:",
        "ops:profile",
        "hr:pay:",
        "finance:bank:",
      ].map((startsWith) => ({ id: { startsWith } })),
    },
    orderBy: { id: "asc" },
  });
  for (const { id, value } of rows) {
    if (
      id.startsWith("finance:bank:") &&
      (!m.bank ||
        value.to > m.bank.to ||
        (value.to === m.bank.to && value.at > m.bank.at))
    )
      m.bank = { to: value.to, at: value.at, count: value.uncleared.length };
    if (id.startsWith("hr:pay:") && (!value.approval || +value.pending > 0))
      m.pendingPay = (m.pendingPay || 0) + 1;
    if (id.startsWith("ops:asset:")) m.assets.push(value);
    if (id.startsWith("ops:budget:")) m.budgets.push(value);
    if (id === "ops:profile") m.profile = value;
    if (id.startsWith("hr:pay:") && value.approval)
      m.pay.push({
        category: "Salary",
        date: value.approval.date,
        department: value.approval.department,
        amount: value.gross,
      });
  }
  return m;
}
export async function readTax(t: any, month: string) {
  z.string()
    .date()
    .parse(month + "-01");
  const rows = await t.settings.findMany({
    where: {
      id: { startsWith: "ops:tax:" },
      value: { path: ["date"], string_starts_with: month + "-" },
    },
  });
  return rows.map((r: any) => r.value);
}
export async function guardDocument(t: any, k: string, id: string) {
  const side = k === "sales" ? "Sales" : "Purchases";
  check(
    !(await t.settings.findMany({ where: { id: taxKey(side, id) }, take: 1 }))
      .length,
    "Remove the tax link before changing the invoice",
  );
  if (k === "expenses")
    check(
      !(
        await t.settings.findMany({
          where: {
            id: { startsWith: "ops:asset:" },
            value: { path: ["source"], equals: id },
          },
          take: 1,
        })
      ).length,
      "Capital expense linked to an asset",
    );
}
export async function manage(
  t: any,
  kind: string,
  input: unknown,
  p: Period,
  author: string,
  d: Data,
) {
  const previous = async (id: string) =>
    (await t.settings.findUnique({ where: { id } }))?.value;
  let target: string, after: any;
  if (kind === "asset") {
    after = registerAsset(input, d, p);
    target = "ops:asset:" + after.id;
    check(!(await previous(target)), "Asset ID already registered");
    if (after.source)
      check(
        !(await readManagement(t)).assets.some(
          (a) => a.source === after.source,
        ),
        "Expense already linked to an asset",
      );
  } else if (kind === "event") {
    const { id } = z
      .object({ id: z.string().regex(/^[A-Z0-9_-]{1,32}$/) })
      .parse(input);
    target = "ops:asset:" + id;
    const existing = await previous(target);
    check(existing, "Asset not found");
    after = assetEvent(existing, input, p);
  } else if (kind === "budget") {
    after = makeBudget(input, p, author);
    target =
      "ops:budget:" +
      hash(
        JSON.stringify([
          after.from,
          after.to,
          after.category.toLowerCase(),
          after.department.toLowerCase(),
        ]),
      );
  } else if (kind === "profile") {
    target = "ops:profile";
    after = taxSettings(input);
  } else if (kind === "tax") {
    const settings = await previous("ops:profile");
    check(settings, "Save reviewed tax settings first");
    after = taxRecord(input, settings, d, p);
    target = taxKey(after.side, after.source);
  } else if (kind === "unlink") {
    const r = z
      .object({
        source: z.string().min(1),
        side: z.enum(["Sales", "Purchases"]),
        reason: z.string().trim().min(3).max(200),
      })
      .parse(input);
    target = taxKey(r.side, r.source);
    const before = await previous(target);
    check(before, "No linked tax entry");
    requireOpen(p, before.date);
    await t.settings.delete({ where: { id: target } });
    return { target, before, after: { reason: r.reason } };
  } else
    throw Object.assign(Error("Unknown management action"), {
      name: "FarmValidation",
    });
  const before = await previous(target);
  await t.settings.upsert({
    where: { id: target },
    create: { id: target, value: after },
    update: { value: after },
  });
  return { before, after, target };
}
