import {
  Books,
  Journal,
  emptyBooks,
  manual,
  changeAccount,
  undo,
  synchronize,
  balanced,
} from "./accounting";
import { check, Data } from "./farm";
import { z } from "zod";
import { readPeriod, requireOpen } from "./periods";
export async function readReviews(
  t: any,
): Promise<import("./periods").Review[]> {
  const rows = await t.settings.findMany({
    where: { id: { startsWith: "finance:bank:" } },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map((row: any) => row.value);
}
export async function bookPage(t: any, after: string) {
  check(!after || /^JV-\d{8}$/.test(after), "Invalid journal cursor");
  const rows = await t.settings.findMany({
    where: { id: { startsWith: "ledger:JV-", gt: "ledger:" + after } },
    orderBy: { id: "asc" },
    take: 101,
  });
  const chart = emptyBooks().chart;
  if (!after) {
    const custom = await t.settings.findMany({ where: { id: "ledger:chart" } });
    if (custom.length) chart.push(...custom[0].value);
  }
  const journals: Journal[] = rows.slice(0, 100).map((r: any, i: number) => {
    const j: Journal = r.value;
    check(
      j.number ===
        "JV-" + String(Number(after.slice(3)) + i + 1).padStart(8, "0") &&
        r.id === "ledger:" + j.number,
      "Invalid journal order",
    );
    balanced(j.lines);
    return j;
  });
  return {
    reviews: after ? [] : await readReviews(t),
    chart,
    journals,
    next: rows.length > 100 ? journals.at(-1)!.number : "",
  };
}
export async function readBooks(t: any): Promise<Books> {
  const b = emptyBooks();
  const rows = await t.settings.findMany({
    where: { id: { startsWith: "ledger:" } },
    orderBy: { id: "asc" },
  });
  for (const row of rows) {
    if (row.id === "ledger:chart") b.chart.push(...row.value);
    else {
      const j: Journal = row.value;
      check(
        row.id === "ledger:" + j.number &&
          j.number === "JV-" + String(b.journals.length + 1).padStart(8, "0"),
        "Check journal sequence",
      );
      balanced(j.lines);
      b.journals.push(j);
    }
  }
  return b;
}
export async function append(t: any, entries: Journal[]) {
  if (entries.length)
    requireOpen(await readPeriod(t), ...entries.map((e) => e.date));
  if (entries.length)
    await t.settings.createMany({
      data: entries.map((value) => ({ id: "ledger:" + value.number, value })),
    });
  return entries.map((e) => e.number);
}
export async function postChanges(
  t: any,
  d: Data,
  author: string,
  keys: Set<string>,
) {
  const b = await readBooks(t);
  return append(t, synchronize(b, d, author, keys));
}
export async function accountingAction(
  t: any,
  input: any,
  author: string,
  d?: Data,
) {
  const b = await readBooks(t);
  if (input.action === "chart") {
    const account = changeAccount(b, input.entry);
    const id = "ledger:chart",
      value = b.chart.slice(emptyBooks().chart.length);
    await t.settings.upsert({
      where: { id },
      create: { id, value },
      update: { value },
    });
    return account;
  }
  if (input.action === "reconcile") {
    const when = z.string().date().parse(input.date);
    check(d && input.confirm === true, "Review existing transactions first");
    return append(t, synchronize(b, d, author, undefined, when));
  }
  const entry =
    input.action === "journal"
      ? manual(b, input.entry, author)
      : undo(b, input.entry, author);
  await append(t, [entry]);
  return entry;
}
