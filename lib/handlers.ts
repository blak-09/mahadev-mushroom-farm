import { snapshot } from "./monitor";
import {
  manage,
  readManagement,
  readTax,
  guardDocument,
} from "./management-store";
import { workforce, changeWorkforce } from "./workforce";
import { savePayDraft } from "./payroll";
import { approvedPayroll } from "./payroll-report";
import type { PayDraft } from "./payroll";
import { payrollPost } from "./payroll-post";
import { statementNames, statementTable } from "./statement-export";
import {
  readPeriod,
  requireOpen,
  periodChange,
  periodKey,
  reconcileBank,
} from "./periods";
import { countAdjustment } from "./operations";
import { differences, financial } from "./accounting";
import {
  bookPage,
  postChanges,
  accountingAction,
  readBooks,
  readReviews,
} from "./journal-store";
import { purchase, settlement } from "./transactions";
import { returnRow, invoiceTable, reviewExpense } from "./workflows";
import {
  linked,
  norm,
  checkMasters,
  checkActive,
  isRawMaterial,
} from "./masters";
import {
  detailRegisters,
  withDetails,
  saveDetails,
  detailsId,
} from "./details";
import { monthlySheet } from "./expense-sheet";
import { page, initialPages, normalizeRows } from "./pages";
import { inspectXlsx } from "./xlsx-safety";
import type { PrismaClient } from "@prisma/client";
import {
  authorize,
  netlifyHost,
  Actor,
  trusted,
  boundedJson,
  guardAdjustment,
  Denied,
  maxBytes,
} from "./security";
import {
  replaceArchive,
  backupAvailable,
  seal,
  unseal,
  tables,
} from "./backup";

import {
  models,
  Row,
  Data,
  defaults,
  clean,
  check,
  validate,
  enrich,
  books,
  fmt,
  names,
} from "./farm";
import { present } from "./templates";
import { report } from "./reports";
import { pdf, excelTable, excelBook, sheetLayout } from "./output";
import Excel from "exceljs";
import { z } from "zod";

function transactionKey(k: string, row: Row) {
  const columns =
    k === "sales"
      ? [
          "date",
          "batch",
          "stage",
          "party",
          "packing",
          "boxes",
          "qty",
          "rate",
          "item",
        ]
      : ["date", "vendor", "bill", "category", "description", "qty", "rate"];
  const parts = columns.map((column) => row[column]);
  if (k === "expenses" && isRawMaterial(row.category))
    parts.push(norm(row.subcategory || ""));
  return JSON.stringify(parts);
}

function json(v: any, status = 200) {
  const content = JSON.stringify(v);
  if (Buffer.byteLength(content) > maxBytes)
    throw new Denied(
      413,
      "Result exceeds 4 MB. Reduce the date range or contact the administrator.",
    );
  return new Response(content, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
    },
  });
}
const download = (buf: any, name: string, type: string, pages = 0) => {
  if (buf.byteLength > maxBytes)
    throw new Denied(
      413,
      "File exceeds 4 MB. Narrow the report or use an offline backup.",
    );
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": type,
      "Content-Disposition":
        (type === "application/pdf"
          ? 'inline; filename="'
          : 'attachment; filename="') +
        name.replace(/[^a-z0-9_.-]/gi, "_") +
        '"',
      "Cache-Control": "no-store",
      "X-Pages": String(pages),
    },
  });
};
async function read(t: any) {
  const data: Data = {};
  for (const [k, model] of Object.entries(models)) {
    const rows = await t[model].findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    data[k] = normalizeRows(k, rows);
  }
  for (const k of detailRegisters) await withDetails(t, data[k], k);
  return data;
}
async function upsert(t: any, k: string, r: Row, d: Data) {
  const data: any = { ...r };
  // A daily sheet can name a one-off payee. Only registered names belong in the supplier FK.
  let vendorLabel = "";
  if (
    k === "expenses" &&
    !r.purchase &&
    r.vendor &&
    !d.suppliers.some((s) => s.name === r.vendor)
  ) {
    vendorLabel = r.vendor;
    data.vendor = null;
  }
  if (detailRegisters.includes(k)) await saveDetails(t, data, k, vendorLabel);
  if (k === "payments") {
    const sale = d.sales.some((s) => s.id === r.invoice);
    data.saleId = sale ? r.invoice : null;
    data.expenseId = sale ? null : r.invoice;
    delete data.invoice;
  }
  for (const key of [
    "gross",
    "waste",
    "target",
    "capacity",
    "creditLimit",
    "vendor",
  ])
    if (data[key] === "") data[key] = null;
  await t[models[k]].upsert({
    where: { id: r.id },
    create: data,
    update: data,
  });
}
const config = async (t: any) => ({
  ...defaults,
  ...(await t.settings.findUnique({ where: { id: "farm" } }))?.value,
});
import {
  profiles,
  baseRole,
  entryData,
  permittedEntry,
  profileOf,
  restrictedProfile,
} from "./profiles";
import { csvBytes } from "./report-center";
const revision = async (t: any) =>
  (
    await t.auditLog.findFirst({
      where: { action: { notIn: ["excel", "pdf", "csv", "backup", "login"] } },
      orderBy: { id: "desc" },
    })
  )?.id || 0;

function localRestore() {
  return (
    !netlifyHost() &&
    !process.env.VERCEL &&
    !process.env.VERCEL_ENV &&
    process.env.FARM_LOCAL === "1" &&
    !!process.env.DATABASE_URL &&
    ["127.0.0.1", "localhost", "[::1]"].includes(
      new URL(process.env.DATABASE_URL).hostname,
    )
  );
}
export function farmHandlers(
  db: PrismaClient,
  current: () => Promise<Actor | null>,
  hash: (pw: string) => string,
) {
  async function handler(req: Request) {
    try {
      const u = authorize(await current(), "overview");
      if (!trusted(req)) throw new Denied(403, "Invalid origin");
      return await (req.method === "GET" ? get(req, u) : post(req, u));
    } catch (e: any) {
      if (e instanceof Denied) return json(e.message, e.status);
      if (e.code === "P2025") return json("Record not found", 404);
      if (e.code === "P2002") return json("Duplicate reference or name", 409);
      if (e.code === "P2003")
        return json("Record is linked to other entries", 409);
      if (e instanceof z.ZodError) return json("Invalid fields", 400);
      if (e instanceof Error && e.name === "FarmValidation")
        return json(e.message.slice(0, 250), 400);
      return json("Unable to complete the request", 500);
    }
  }
  async function get(req: Request, u: Actor) {
    const q = new URL(req.url).searchParams,
      id = q.get("id") || "",
      admin = u.role === "Administrator";
    if (restrictedProfile(u.profile)) {
      if (q.size) throw new Denied(403, "Restricted workspace");
      return db.$transaction(
        async (t) =>
          json({
            user: u,
            revision: await revision(t),
            entries: entryData(u.profile!, enrich(await read(t))),
          }),
        { isolationLevel: "RepeatableRead", timeout: 45000 },
      );
    }
    const selectors = [
      "activity",
      "taxMonth",
      "workforce",
      "health",
      "ledger",
      "profitSummary",
      "page",
      "audit",
      "draft",
      "attachment",
      "book",
      "version",
      "backup",
    ].filter((k) => q.has(k));
    if (selectors.length > 1) throw new Denied(400, "Choose one resource");
    if (q.has("taxMonth")) {
      authorize(u, "manage");
      return db.$transaction(
        async (t) => {
          if (q.get("revision") !== String(await revision(t)))
            throw new Denied(409, "Refresh before opening tax entries");
          return json({
            actor: u.id,
            rows: await readTax(t, q.get("taxMonth")!),
          });
        },
        { isolationLevel: "RepeatableRead", timeout: 30000 },
      );
    }
    if (q.has("workforce")) {
      authorize(u, "workforce");
      return db.$transaction(
        async (t) => {
          if (q.get("revision") !== String(await revision(t)))
            throw new Denied(409, "Refresh before opening employee records");
          return json({
            ...(await workforce(t, q.get("workforce") || "")),
            drafts: (
              await t.settings.findMany({
                where: {
                  id: { startsWith: "hr:pay:" + q.get("workforce") + ":" },
                },
              })
            ).map((r) => r.value),
            actor: u.id,
          });
        },
        { isolationLevel: "RepeatableRead", timeout: 30000 },
      );
    }
    if (q.has("health")) {
      authorize(u, "health");
      const start = performance.now();
      try {
        await db.$queryRaw`SELECT 1`;
        return json({
          ...snapshot(),
          databaseMs: Math.round(performance.now() - start),
        });
      } catch {
        return json("Database check unavailable", 503);
      }
    }
    if (q.has("profitSummary")) {
      authorize(u, "ledger");
      return db.$transaction(
        async (t) => {
          if (q.get("revision") !== String(await revision(t)))
            throw new Denied(409, "Refresh before viewing profit");
          const table = statementTable(
            await readBooks(t),
            await read(t),
            "earnings",
            { from: q.get("from"), to: q.get("to") },
          );
          const amounts = new Map(
            table.rows.map(([name, value]) => [name, value] as const),
          );
          return json({
            actor: u.id,
            gross: amounts.get("Gross profit"),
            net: amounts.get("Net profit / loss"),
            warnings: table.rows
              .filter((row) => row[1] === "")
              .map((row) => row[0]),
          });
        },
        { isolationLevel: "RepeatableRead", timeout: 45000 },
      );
    }
    if (q.has("ledger")) {
      authorize(u, "ledger");
      return db.$transaction(
        async (t) => {
          if (q.get("revision") !== String(await revision(t)))
            throw new Denied(409, "Refresh before opening accounts");
          return json({
            ...(await bookPage(t, q.get("after") || "")),
            actor: u.id,
            role: u.role,
          });
        },
        { isolationLevel: "RepeatableRead" },
      );
    }
    if (q.has("page"))
      return db.$transaction(
        async (t) => {
          const v = await revision(t);
          if (q.get("revision") !== String(v))
            throw new Denied(409, "Records changed. Reload to continue.");
          const next = await page(t, u, q.get("page")!, q.get("after") || "");
          return json({ ...next, revision: v, actor: u.id, role: u.role });
        },
        { isolationLevel: "RepeatableRead", timeout: 30000 },
      );
    authorize(u, selectors[0] || "overview");
    if (u.role === "Viewer")
      return db.$transaction(
        async (t) => {
          const h = await page(t, u, "history");
          return json({
            user: u,
            history: h.rows,
            ...(h.next
              ? { next: { history: h.next }, revision: await revision(t) }
              : {}),
          });
        },
        { isolationLevel: "RepeatableRead", timeout: 30000 },
      );
    if (!selectors.length && q.has("sync"))
      return json({ revision: await revision(db), actor: u.id, role: u.role });
    if (q.has("activity")) {
      const cursor = q.get("after"),
        term = q.get("search")?.trim().slice(0, 80);
      const after = cursor
        ? z.coerce.number().int().positive().max(2147483647).parse(cursor)
        : undefined;
      const contains = { contains: term, mode: "insensitive" as const };
      const rows = await db.auditLog.findMany({
        where: {
          ...(after ? { id: { lt: after } } : {}),
          ...(q.has("archives")
            ? { action: { in: ["backup", "restore"] } }
            : {}),
          ...(term
            ? {
                OR: [
                  { target: contains },
                  { action: contains },
                  { user: { name: contains } },
                  ...(/^\d{1,9}$/.test(term) ? [{ id: Number(term) }] : []),
                ],
              }
            : {}),
        },
        select: {
          id: true,
          createdAt: true,
          action: true,
          target: true,
          user: { select: { name: true } },
        },
        orderBy: { id: "desc" },
        take: 51,
      });
      return json({
        actor: u.id,
        rows: rows.slice(0, 50),
        next: rows.length > 50 ? rows[49].id : null,
      });
    }
    if (q.has("audit")) {
      if (!/^\d{1,10}$/.test(id))
        throw new Denied(400, "Invalid activity reference");
      return json(
        await db.auditLog.findUniqueOrThrow({
          where: { id: Number(id) },
          select: { before: true, after: true },
        }),
      );
    }
    if (q.has("draft")) {
      const key = q.get("draft")!;
      if (!key.startsWith("draft:" + u.id + ":")) return json({}, 403);
      return json(
        (await db.settings.findUnique({ where: { id: key } }))?.value || {},
      );
    }
    if (q.has("attachment")) {
      const a = await db.attachment.findUniqueOrThrow({ where: { id } });
      return download(a.data, a.name, "application/octet-stream");
    }
    if (q.has("book"))
      return json(
        await db.workbook.findUniqueOrThrow({
          where: { id },
          include: {
            versions: {
              select: { id: true, createdAt: true, author: true },
              orderBy: { createdAt: "desc" },
            },
          },
        }),
      );
    if (q.has("version"))
      return json(
        await db.spreadsheetVersion.findUniqueOrThrow({ where: { id } }),
      );
    if (q.has("backup")) {
      if (!backupAvailable()) throw new Denied(503, "Backup key unavailable");
      const payload = await db.$transaction(
        async (t) => {
          const obj: any = {};
          for (const m of tables)
            obj[m] = (
              await (t as any)[m].findMany(
                m === "settings"
                  ? {
                      where: {
                        OR: [
                          { id: { startsWith: "stock-detail:" } },
                          { id: { startsWith: "harvest-detail:" } },
                          { id: { startsWith: "batch-detail:" } },
                          { id: { startsWith: "customer-detail:" } },
                          { id: { startsWith: "supplier-detail:" } },
                          { id: { startsWith: "payment-detail:" } },
                          { id: { startsWith: "account-detail:" } },
                          { id: { startsWith: "sale-detail:" } },
                          { id: { startsWith: "expense-detail:" } },
                          { id: { startsWith: "ledger:" } },
                          { id: { startsWith: "finance:" } },
                          { id: { startsWith: "hr:" } },
                          { id: { startsWith: "ops:" } },
                          { id: "farm" },
                          { id: { startsWith: "draft:" } },
                        ],
                      },
                    }
                  : {},
              )
            ).map((r: any) =>
              m === "attachment"
                ? { ...r, data: Buffer.from(r.data).toString("base64") }
                : r,
            );
          return JSON.stringify(obj);
        },
        { isolationLevel: "RepeatableRead", timeout: 60000 },
      );
      const encrypted = Buffer.from(JSON.stringify(seal(payload)));
      if (encrypted.length > maxBytes - 512)
        throw new Denied(
          413,
          "Backup exceeds restore limit. Use a managed database backup.",
        );
      await db.auditLog.create({
        data: { userId: u.id, action: "backup", target: "Encrypted export" },
      });
      return download(
        encrypted,
        "Mahadev-backup.json",
        "application/octet-stream",
      );
    }
    return json(
      await db.$transaction(
        async (t) => ({
          user: u,
          draftDays:
            u.role === "Viewer"
              ? []
              : (
                  await t.settings.findMany({
                    where: { id: { startsWith: "draft:" + u.id + ":" } },
                    select: { id: true },
                  })
                )
                  .map((x) => x.id.slice(("draft:" + u.id + ":").length))
                  .filter((x) =>
                    /^(sales|expenses|harvest):\d{4}-\d{2}-\d{2}$/.test(x),
                  ),
          backupReady: admin && backupAvailable(),
          webRestore: admin && localRestore(),
          ...(await initialPages(t, u)),
          config: await config(t),
          period: u.role === "Viewer" ? undefined : await readPeriod(t),
          management: admin ? await readManagement(t) : undefined,
          revision: await revision(t),
          logs: !admin
            ? []
            : await t.auditLog.findMany({
                select: {
                  id: true,
                  createdAt: true,
                  action: true,
                  target: true,
                  user: { select: { name: true } },
                },
                take: 6,
                orderBy: { id: "desc" },
              }),
        }),
        // Keep all register pages in a consistent snapshot across the remote pooler.
        { isolationLevel: "RepeatableRead", timeout: 45000 },
      ),
    );
  }

  async function post(req: Request, u: Actor) {
    const b = await boundedJson(req);
    const { action, k, id } = b,
      admin = u.role === "Administrator";
    const scoped = restrictedProfile(u.profile);
    if (scoped) {
      if (
        action !== "save" ||
        typeof k !== "string" ||
        !Array.isArray(b.rows) ||
        b.rows.length !== 1 ||
        !permittedEntry(u.profile!, k, b.rows[0]) ||
        b.draftKey
      )
        throw new Denied(403, "Restricted entry");
    } else authorize(u, action);
    if (action === "restore" && !localRestore())
      throw new Denied(403, "Hosted restore requires offline review");
    if (
      ![
        "pdf",
        "csv",
        "excel",
        "draft",
        "purchase",
        "countStock",
        "period",
        "bankMatch",
        "employee",
        "attendance",
        "payDraft",
        "approvePay",
        "payBalance",
        "manage",
        "chart",
        "journal",
        "reverse",
        "reconcile",
        "settle",
        "save",
        "import",
        "delete",
        "finalize",
        "reopen",
        "book",
        "settings",
        "user",
        "attachment",
        "restore",
      ].includes(action)
    )
      throw new Denied(400, "Unknown operation");
    if (
      !scoped &&
      u.role === "Viewer" &&
      (!id || typeof id !== "string" || b.book || b.collection)
    )
      throw new Denied(403, "Only finalized reports are available");
    if (
      action === "draft" &&
      (typeof b.key !== "string" || !b.key.startsWith("draft:" + u.id + ":"))
    )
      throw new Denied(403, "Private draft");
    const c = await config(db);
    if (action === "pdf" || action === "excel" || action === "csv") {
      if (
        action === "csv" &&
        (id ||
          b.book ||
          b.invoice ||
          b.collection ||
          Object.hasOwn(statementNames, k))
      )
        throw new Denied(400, "Choose a register");
      const audit = async (title: string) => {
        await db.auditLog.create({
          data: { userId: u.id, action, target: title },
        });
      };

      if (
        k === "payroll" ||
        (typeof k === "string" && Object.hasOwn(statementNames, k))
      ) {
        authorize(u, k === "payroll" ? "workforce" : "ledger");
        check(
          !id && !b.book && !b.collection && !b.invoice && !b.salesDraft,
          "Choose a single report",
        );
        const key = k as keyof typeof statementNames;
        const table = await db.$transaction(
          async (t) => {
            if (b.revision !== (await revision(t)))
              throw new Denied(409, "Refresh before exporting reports");
            if (k === "payroll") {
              const month = z
                .string()
                .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
                .parse(b.month);
              const entries = await t.settings.findMany({
                where: { id: { startsWith: "hr:pay:" + month + ":" } },
              });
              const result = approvedPayroll(
                month,
                entries.map((e) => e.value as unknown as PayDraft),
              );
              check(result.rows.length, "No approved payroll for this month");
              return result;
            }
            return statementTable(
              await readBooks(t),
              await read(t),
              key,
              b.filter,
            );
          },
          { isolationLevel: "RepeatableRead", timeout: 45000 },
        );
        const base = key + "_" + table.from + "_" + table.to;
        if (action === "csv") {
          const csv = csvBytes(table);
          await audit(table.title);
          return download(csv, base + ".csv", "text/csv; charset=utf-8");
        }
        if (action === "pdf") {
          const file = await pdf(table, c);
          await audit(table.title);
          return download(
            file.buffer,
            base + ".pdf",
            "application/pdf",
            file.pages,
          );
        }
        const wb = new Excel.Workbook();
        excelTable(
          wb,
          table,
          c,
          k === "payroll" ? "Approved payroll" : statementNames[key],
        );
        const file = await wb.xlsx.writeBuffer();
        await audit(table.title);
        return download(
          file,
          base + ".xlsx",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
      }
      const source = id
        ? await db.report.findUnique({
            where: { id },
            select: { content: true, lockKey: true },
          })
        : null;
      if (u.role === "Viewer" && !source?.lockKey)
        throw new Denied(403, "Report is not finalized");
      if (id && !source) throw new Denied(404, "Record not found");
      const saved = source?.content as any;
      if (!id && !b.book && !Object.hasOwn(names, k))
        throw new Denied(400, "Unknown report");
      const f = b.filter || {},
        d = saved ? null : enrich(await read(db), b.invoice ? undefined : f.to);
      if (b.salesDraft) {
        authorize(u, "draft");
        check(
          k === "sales" &&
            !id &&
            !b.invoice &&
            !b.book &&
            !b.collection &&
            !b.expenseMonth &&
            action !== "csv" &&
            typeof f.from === "string" &&
            /^\d{4}-\d\d-\d\d$/.test(f.from) &&
            f.from === f.to,
          "Choose a single sales draft date",
        );
        const stored = await db.settings.findUnique({
          where: { id: "draft:" + u.id + ":sales:" + f.from },
        });
        const draft = z
          .object({
            rows: z.array(z.record(z.string(), z.string())).min(1).max(4000),
          })
          .safeParse(stored?.value);
        check(draft.success, "No saved draft for this date");
        const daily = new Map(
          d!.sales.filter((r) => r.date === f.from).map((r) => [r.id, r]),
        );
        for (const input of draft.data!.rows) {
          const row = clean("sales", input);
          check(row.date === f.from, "Draft contains another date");
          const batch = d!.batches.find((b) => b.name === row.batch);
          row.room = batch?.room || "";
          daily.set(row.id, row);
        }
        d!.sales = [...daily.values()];
      }
      if (b.invoice)
        check(
          !id && k === "sales" && action === "pdf" && !b.book,
          "Choose a posted sale",
        );
      const original =
        !saved && !b.book && !b.invoice ? report(d!, k, f) : null;
      const sourceTable = saved?.table || original;
      const sheet =
        sourceTable &&
        action !== "csv" &&
        !b.invoice &&
        !b.book &&
        !b.collection &&
        !b.expenseMonth
          ? sheetLayout(sourceTable)
          : null;
      const tab = b.invoice
          ? invoiceTable(d!, b.invoice, c.invoicePrefix)
          : sheet?.sheetLayout
            ? sheet
            : saved?.table || (original && present(original, c)),
        style = saved?.style || {
          ...c,
          orientation: b.orientation || c.orientation,
          paper: b.paper || c.paper,
          signature: b.signature || c.signature,
          summary: b.summary,
        };
      if (b.salesDraft) tab.title = "DRAFT - NOT POSTED | " + tab.title;
      const base =
        (b.salesDraft ? "DRAFT_" : "") +
        "MAHADEV_MUSHROOM_FARM_" +
        (tab ? names[tab.key] + "_" + fmt(tab.from) : "Workbook");
      if (action === "csv") {
        check(tab?.cols.length, "Select a report");
        const response = download(
          csvBytes(tab),
          base + ".csv",
          "text/csv; charset=utf-8",
        );
        await audit(tab.title);
        return response;
      }
      if (action === "pdf") {
        check(tab?.cols.length, "Select a report");
        const out = await pdf(tab, style);
        await audit(tab.title);
        if (!saved && !b.salesDraft && u.role !== "Viewer")
          await db.report.create({
            data: {
              content: { table: tab, style },
              title: tab.title,
              author: u.name,
            },
          });
        return download(
          out.buffer,
          base + ".pdf",
          "application/pdf",
          out.pages,
        );
      }
      const book = new Excel.Workbook();

      if (b.expenseMonth) {
        check(!saved && k === "expenses" && d, "Select the expense register");
        monthlySheet(
          book,
          c,
          d.expenses.filter((r) => !r.purchase),
          b.expenseMonth,
        );
      } else if (b.book)
        excelBook(
          book,
          (await db.workbook.findUniqueOrThrow({ where: { id: b.book } }))
            .snapshot,
        );
      else if (b.collection && Object.hasOwn(books, b.collection)) {
        for (const key of books[b.collection])
          excelTable(book, present(report(d!, key, f), c), c, names[key]);
        if (b.collection === "Cumulative Sales")
          for (const lot of d!.batches)
            excelTable(
              book,
              report(d!, "csr", { ...f, batch: lot.name }),
              c,
              "CSR " + lot.name + " " + lot.room,
            );
      } else excelTable(book, tab, style, names[tab.key]);
      await audit(base);
      return download(
        await book.xlsx.writeBuffer(),
        base + ".xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
    }
    if (["restore", "settings", "user", "reopen"].includes(action))
      check(admin, "Administrator required");
    return json(
      await db.$transaction(
        async (t) => {
          await t.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(6421)`;
          const actor = await t.user.findUnique({
            where: { id: u.id },
            select: { active: true, role: true },
          });
          if (!actor?.active || actor.role !== u.role)
            throw new Denied(403, "Account access changed");
          if (
            u.profile &&
            profileOf(
              actor.role,
              (await t.settings.findUnique({ where: { id: "access:" + u.id } }))
                ?.value,
            ) !== u.profile
          )
            throw new Denied(403, "Access changed");
          if (
            !["book", "attachment"].includes(action) &&
            (await revision(t)) !== b.revision
          )
            throw new Denied(409, "Records changed. Refresh before saving.");
          if (action === "draft") {
            const value = {
              rows: z
                .array(z.record(z.string(), z.string()))
                .max(4000)
                .parse(b.rows),
              revision: b.revision,
              partial: b.partial === true,
              ...(b.newSalesOnly === true &&
              b.key.startsWith("draft:" + u.id + ":sales:")
                ? { newSalesOnly: true }
                : {}),
            };
            if (!value.rows.length)
              await t.settings.deleteMany({ where: { id: b.key } });
            else
              await t.settings.upsert({
                where: { id: b.key },
                create: { id: b.key, value },
                update: { value },
              });
            return { revision: b.revision };
          }
          let before: any = null,
            after: any = null,
            target = String(k || id || action),
            result: any = {};
          const period = await readPeriod(t);
          if (action === "manage") {
            ({ before, after, target } = await manage(
              t,
              b.kind,
              b.entry,
              period,
              u.name,
              ["asset", "tax"].includes(b.kind) ? await read(t) : {},
            ));
          } else if (action === "employee" || action === "attendance") {
            ({ before, after, target } = await changeWorkforce(
              t,
              action,
              b.entry,
              period,
              b.editing === true,
            ));
          } else if (action === "approvePay" || action === "payBalance") {
            ({ before, after, target } = await payrollPost(
              t,
              action,
              b.entry,
              period,
              u.name,
            ));
          } else if (action === "payDraft") {
            ({ before, after, target } = await savePayDraft(
              t,
              b.entry,
              period,
            ));
          } else if (action === "period") {
            const { value, reason } = periodChange(b.entry);
            if (value.through > period.through) {
              const pending = differences(await readBooks(t), await read(t));
              check(
                !pending.some((x) =>
                  [x.prior, x.next].some((j) => j && j.date <= value.through),
                ),
                "Post or correct outstanding source changes before closing this period",
              );
            }
            before = period;
            after = { ...value, reason };
            target = "Financial periods";
            await t.settings.upsert({
              where: { id: periodKey },
              create: { id: periodKey, value },
              update: { value },
            });
          } else if (action === "bankMatch") {
            const value = reconcileBank(
              await readBooks(t),
              b.entry,
              u.name,
              period,
              await readReviews(t),
            );
            await t.settings.create({
              data: { id: "finance:bank:" + crypto.randomUUID(), value },
            });
            after = value;
            target = "Bank reconciliation · " + value.to;
          } else if (action === "countStock") {
            const d = await read(t);
            const row = countAdjustment(
              d,
              z.record(z.string(), z.string()).parse(b.entry),
              u.name,
            );
            check(
              !d.stock.some((r) => r.id === row.id),
              "Count already posted",
            );
            requireOpen(period, row.date);
            d.stock.push(row);
            validate(d);
            await upsert(t, "stock", row, d);
            await postChanges(t, d, u.name, new Set(["stock:" + row.id]));
            after = row;
            target = "Physical count · " + row.id;
          } else if (
            ["chart", "journal", "reverse", "reconcile"].includes(action)
          ) {
            after = await accountingAction(
              t,
              b,
              u.name,
              action === "reconcile" ? await read(t) : undefined,
            );
            target = after.number || after.code || action;
          } else if (action === "purchase" || action === "settle") {
            const d = await read(t),
              configNow = await config(t);
            const lines =
              action === "purchase"
                ? purchase(d, b.entry, configNow, b.items)
                : settlement(d, b.entry, b.allocations, configNow);
            const head = lines[0].row;
            target = action + " · " + head.id;
            if (action === "purchase") {
              check(
                !(await t.report.findFirst({
                  where: { lockKey: "expenses:" + head.date },
                })),
                "Expense date is finalized",
              );
              if (b.file)
                head.attachment = (await attach(t, b.file, u.name)).id;
            }
            for (const line of lines) {
              requireOpen(period, line.row.date);
              await upsert(t, line.k, line.row, d);
              d[line.k].push(line.row);
            }
            await postChanges(
              t,
              d,
              u.name,
              new Set(lines.map((l) => l.k + ":" + l.row.id)),
            );
            after = lines;
            result.id = head.id;
          } else if (["save", "delete", "import"].includes(action)) {
            check(Object.hasOwn(models, k), "Invalid register");
            const d = await read(t),
              locks = await t.report.findMany({
                where: { lockKey: { not: null } },
                select: { lockKey: true },
              });
            const a: Row[] =
              action === "delete"
                ? [{ id }]
                : z
                    .array(z.record(z.string(), z.string()))
                    .min(1)
                    .max(4000)
                    .parse(b.rows);
            const byId = new Map(d[k].map((row) => [row.id, row]));
            const locked = new Set(locks.map((lock) => lock.lockKey));
            const seen = new Set<string>();
            const counts = new Map<string, number>();
            const invoice = k === "sales" || k === "expenses";
            if (action !== "import" && a.length === 1)
              target = k + " · " + a[0].id;
            if (action !== "import" && b.changeReason) {
              const note = z
                .string()
                .trim()
                .min(1)
                .max(200)
                .regex(/^[^\r\n]+$/)
                .parse(b.changeReason);
              target += " · " + note;
            }
            // Validate the final sheet, including swaps between existing rows.
            const replacing = new Set(a.map((row) => row.id));
            if (invoice)
              for (const row of byId.values()) {
                if (replacing.has(row.id)) continue;
                const key = transactionKey(k, row);
                counts.set(key, (counts.get(key) ?? 0) + 1);
              }
            before = [];
            after = [];
            for (const input of a) {
              check(
                !seen.has(input.id),
                "Repeated row ID in the submitted batch",
              );
              seen.add(input.id);
              const old = byId.get(input.id);
              if (
                scoped &&
                (old ||
                  (k === "payments" &&
                    !d.sales.some(
                      (s) =>
                        s.id === input.invoice &&
                        !s.returnOf &&
                        !d.expenses.some((e) => e.id === s.id),
                    )))
              )
                throw new Denied(403, "New authorized entries only");
              if (old && invoice) await guardDocument(t, k, old.id);
              check(
                !old?.counted &&
                  !old?.purchase &&
                  !old?.settlementId &&
                  !old?.side &&
                  !(
                    k === "stock" &&
                    d.expenses.some((p) => p.purchase && p.id === input.id)
                  ),
                "Linked posting is locked",
              );
              if (
                old &&
                ["customers", "suppliers"].includes(k) &&
                old.name !== input.name
              )
                check(
                  !d.accounts.some(
                    (a) =>
                      a.side === (k === "customers" ? "In" : "Out") &&
                      a.counterparty === old.name,
                  ),
                  "Party has linked settlements",
                );
              if (k === "payments" && old)
                check(
                  !d.expenses.some((r) => r.returnOf === old.invoice),
                  "Payment linked to a purchase return is locked",
                );
              guardAdjustment(u, k, old, input, action === "delete");
              if (k === "payments" && old)
                check(
                  !d.sales.some((r) => r.returnOf === old.invoice),
                  "Receipt linked to credited sale is locked",
                );

              if (k === "sales") {
                check(
                  !old?.returnOf &&
                    !d.sales.some((x) => x.returnOf === input.id),
                  "Sales with credits are locked",
                );
                if (input.returnOf)
                  check(
                    !old && action === "save" && a.length === 1,
                    "Post one new return at a time",
                  );
              }
              if (k === "expenses" && action === "delete")
                check(
                  !old?.approval &&
                    !d.expenses.some((x) => x.repeatOf === input.id),
                  "Reviewed or recurring expense is linked",
                );
              let r =
                action === "delete"
                  ? null
                  : k === "sales" && input.returnOf
                    ? returnRow(d, input)
                    : clean(k, input);
              if (
                r &&
                !old &&
                action === "save" &&
                (k === "customers" || k === "suppliers") &&
                !r.terms &&
                c.defaultTerms
              )
                r.terms = c.defaultTerms;
              if (r && k === "stock" && r.movement.startsWith("Adjustment"))
                r.reviewer = u.name;
              if (r && k === "expenses") {
                if (
                  old?.vendor &&
                  old.vendor !== r.vendor &&
                  d.suppliers.some((s) => s.name === old.vendor) &&
                  !d.suppliers.some((s) => s.name === r!.vendor)
                )
                  throw new Denied(
                    409,
                    "This expense already has a registered supplier. Keep the original name or select another supplier in Name / Firm Name.",
                  );
                r.repeatOf = input.repeatOf || "";
                r = reviewExpense(d, r, old, admin, b.decision, u.name);
                if (r.repeatOf)
                  check(
                    !after.some(
                      (p: Row) =>
                        p.repeatOf === r!.repeatOf &&
                        p.date.slice(0, 7) === r!.date.slice(0, 7),
                    ),
                    "Duplicate monthly expense",
                  );
              }
              if (r && k === "sales" && old) r.sourceRow = old.sourceRow || "";

              if (action === "import")
                check(!old, "Import cannot replace existing records");
              if (r) {
                if (k === "payments")
                  check(
                    !d.accounts.some(
                      (a) => a.side && norm(a.reference) === norm(r!.reference),
                    ),
                    "Reference already used",
                  );
                if (k === "expenses" && r.bill)
                  check(
                    !d.expenses.some(
                      (x) =>
                        x.purchase &&
                        x.vendor === r!.vendor &&
                        norm(x.bill) === norm(r!.bill),
                    ),
                    "Purchase already posted",
                  );
                if (linked[k] && old?.name !== r.name)
                  check(
                    ![...byId.values()].some(
                      (x) => x.id !== r!.id && norm(x.name) === norm(r!.name),
                    ),
                    "Duplicate master name",
                  );
                if (!r.returnOf) checkActive(c, r, old);
                if (k === "expenses" && old) r.sourceRow = old.sourceRow || "";
              }
              requireOpen(period, old?.date, r?.date);
              if (old) before.push(old);
              for (const x of [old, r])
                if (x?.date)
                  check(
                    !locked.has(k + ":" + x.date),
                    "Report finalized. Administrator must reopen it.",
                  );
              byId.delete(input.id);
              if (r) {
                if (k === "harvest")
                  for (const f of ["gross", "waste"])
                    if (r[f + "State"] !== "Number" && r[f + "State"] !== "Nil")
                      r[f] = r[f + "State"];
                if (invoice) {
                  const key = transactionKey(k, r);
                  check(
                    !counts.get(key),
                    "Duplicate transaction on " + fmt(r.date),
                  );
                  counts.set(key, 1);
                }
                byId.set(r.id, r);
                after.push(r);
              }
            }
            d[k] = [...byId.values()];
            validate(d);
            if (k === "sales") {
              const customers = new Set(d.customers.map((r) => r.name));
              for (const sale of after)
                check(
                  customers.has(sale.party),
                  "Select a registered customer in Party Name before saving the sale.",
                );
            }
            if (b.draftKey?.startsWith("draft:" + u.id + ":"))
              await t.settings.deleteMany({ where: { id: b.draftKey } });
            if (action === "delete" && detailRegisters.includes(k))
              await t.settings.deleteMany({ where: { id: detailsId(id, k) } });
            if (action === "delete")
              await (t as any)[models[k]].delete({ where: { id } });
            for (const x of after) {
              const r = { ...x };
              if (k === "harvest")
                for (const f of ["gross", "waste"])
                  if (!["Number", "Nil"].includes(r[f + "State"])) r[f] = "";
              await upsert(t, k, r, d);
            }
            if (financial.includes(k) || k === "stock" || k === "harvest")
              await postChanges(
                t,
                d,
                u.name,
                new Set(a.map((row) => k + ":" + row.id)),
              );
            if (action === "import" && b.file) {
              const a = await attach(t, b.file, u.name);
              target += " · " + a.id;
              result.id = a.id;
            }
          } else if (action === "finalize") {
            check(
              ["sales", "expenses", "harvest"].includes(k) && b.date,
              "Choose daily report",
            );
            const key = k + ":" + b.date;
            check(
              !(await t.report.findFirst({ where: { lockKey: key } })),
              "Already finalized",
            );
            const source = await read(t);
            if (k === "expenses")
              check(
                !source.expenses.some(
                  (r) => r.date === b.date && r.approval === "Pending",
                ),
                "Review pending expenses first",
              );
            const table = present(
              report(enrich(source, b.date), k, {
                from: b.date,
                to: b.date,
              }),
              c,
            );
            check(table.rows.length, "No entries to finalize");
            after = await t.report.create({
              data: {
                title: table.title + " · " + fmt(b.date),
                lockKey: key,
                author: u.name,
                content: { table, style: c },
              },
            });
          } else if (action === "reopen") {
            if (period.through) {
              const report = await t.report.findUniqueOrThrow({
                where: { id },
              });
              requireOpen(period, report.lockKey?.split(":")[1]);
            }
            before = await t.report.update({
              where: { id },
              data: { lockKey: null },
            });
          } else if (action === "book") {
            const old = await t.workbook.findUnique({ where: { id } });
            check(
              !old || old.updatedAt.toISOString() === b.updatedAt,
              "Workbook changed. Reopen it.",
            );
            const data = {
              name: z.string().trim().min(1).max(80).parse(b.name),
              snapshot: b.snapshot || old?.snapshot || { name: b.name },
              archived: !!b.archived,
            };
            const book = await t.workbook.upsert({
              where: { id },
              create: { id, ...data },
              update: data,
            });
            await t.spreadsheetVersion.create({
              data: { bookId: id, snapshot: data.snapshot, author: u.name },
            });
            result.updatedAt = book.updatedAt;
            target = data.name;
            if (b.file) {
              const original = await attach(t, b.file, u.name);
              target += " · " + original.id;
              after = { attachment: original.id };
            }
          } else if (action === "settings") {
            const value = z
              .record(z.string(), z.string().max(5000))
              .parse(b.value);
            for (const f of ["heading", "header", "total"])
              check(/^#[a-f0-9]{6}$/i.test(value[f]), "Invalid color");
            check(
              +value.font >= 6 && +value.font <= 16,
              "Font size must be 6–16",
            );
            checkMasters(value);
            before = c;
            after = value;
            await t.settings.upsert({
              where: { id: "farm" },
              create: { id: "farm", value },
              update: { value },
            });
          } else if (action === "user") {
            const profile = z.enum(profiles).parse(b.role),
              role = baseRole(profile);
            let accountId = id;
            if (id) {
              check(id !== u.id, "Cannot disable own account");
              const prior = await t.user.findUniqueOrThrow({
                where: { id },
                select: { name: true, role: true, active: true },
              });
              before = {
                ...prior,
                role: profileOf(
                  prior.role,
                  (
                    await t.settings.findUnique({
                      where: { id: "access:" + id },
                    })
                  )?.value,
                ),
              };
              await t.user.update({
                where: { id },
                data: { active: z.boolean().parse(b.active), role },
              });
            } else {
              accountId = (
                await t.user.create({
                  select: { id: true },
                  data: {
                    name: z.string().trim().min(1).max(60).parse(b.name),
                    role,
                    hash: hash(z.string().min(12).max(128).parse(b.password)),
                  },
                })
              ).id;
            }
            const key = "access:" + accountId;
            if (profile === role)
              await t.settings.deleteMany({ where: { id: key } });
            else
              await t.settings.upsert({
                where: { id: key },
                create: { id: key, value: profile },
                update: { value: profile },
              });
            target = before?.name ?? b.name.trim();
            after = {
              id: accountId,
              name: target,
              role: profile,
              active: id ? b.active : true,
            };
          } else if (action === "attachment") {
            result = await attach(t, b.file, u.name);
          } else if (action === "restore") {
            const data = unseal(b.backup);
            await replaceArchive(t, data);
          } else throw new Denied(400, "Unknown action");
          const log = await t.auditLog.create({
            data: {
              userId: u.id,
              action,
              target,
              before: before ?? undefined,
              after: after ?? undefined,
            },
          });
          return { ...result, revision: log.id };
        },
        { timeout: 60000 },
      ),
    );
  }
  return handler;
}
async function attach(t: any, file: any, author: string) {
  const data = Buffer.from(file.content, "base64"),
    name = String(file.name);
  const magic: Record<string, string> = {
    pdf: "255044462d",
    jpg: "ffd8ff",
    jpeg: "ffd8ff",
    png: "89504e470d0a1a0a",
    xlsx: "504b0304",
  };
  const ext = name.toLowerCase().split(".").pop() || "";
  check(
    data.length <= 2_500_000 &&
      name.length <= 180 &&
      /^[^\\/\x00-\x1f]+\.[a-z0-9]+$/i.test(name) &&
      Object.hasOwn(magic, ext) &&
      data.toString("hex", 0, 8).startsWith(magic[ext]),
    "Expected matching PDF, image or XLSX up to 2.5 MB",
  );
  if (ext === "xlsx") {
    try {
      await inspectXlsx(data);
    } catch {
      throw new Denied(400, "Rejected unsafe or unsupported XLSX");
    }
  }
  if (ext === "pdf") {
    const text = data
      .toString("latin1")
      .replace(/#([a-f0-9]{2})/gi, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
    check(
      /%%EOF\s*$/.test(text) &&
        !/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|OpenAction|AA|XFA|Encrypt)\b/i.test(
          text,
        ),
      "Only plain PDF bills are accepted",
    );
  }
  if (ext === "png")
    check(
      data.length >= 45 &&
        data.toString("ascii", 12, 16) === "IHDR" &&
        data.readUInt32BE(16) * data.readUInt32BE(20) <= 40000000 &&
        data.toString("ascii", data.length - 8, data.length - 4) === "IEND",
      "Invalid or oversized PNG",
    );
  if (ext === "jpg" || ext === "jpeg")
    check(
      data.length > 20 && data.readUInt16BE(data.length - 2) === 0xffd9,
      "Incomplete JPEG",
    );
  return t.attachment.create({
    data: { name, data, author },
    select: { id: true },
  });
}
