import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { models } from "./farm";
import { Denied } from "./security";
export const tables = [
  ...Object.values(models),
  "settings",
  "workbook",
  "spreadsheetVersion",
  "report",
  "attachment",
];
export function backupAvailable() {
  const s = process.env.FARM_BACKUP_KEY;
  return (
    !!s &&
    /^[a-f0-9]{64}$/i.test(s) &&
    s.toLowerCase() !== process.env.AUTH_SECRET?.toLowerCase()
  );
}
function key() {
  if (!backupAvailable())
    throw new Denied(503, "Independent backup key required");
  return Buffer.from(process.env.FARM_BACKUP_KEY!, "hex");
}
export function seal(payload: string) {
  return encryptArchive(payload, key());
}
export function encryptArchive(payload: string, secret: Uint8Array) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(Buffer.from("mahadev-backup-v1"));
  const ciphertext = Buffer.concat([
    cipher.update(payload, "utf8"),
    cipher.final(),
  ]);
  return {
    version: 1,
    iv: iv.toString("base64"),
    data: ciphertext.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}
export function validateTables(data: any) {
  if (
    !data ||
    Object.keys(data).length !== tables.length ||
    tables.some((t) => !Object.hasOwn(data, t) || !Array.isArray(data[t])) ||
    data.settings.some(
      (r: any) =>
        r.id !== "farm" &&
        !/^finance:(period|bank:[a-f0-9-]{36})$/.test(r.id) &&
        !/^ops:(profile|asset:[A-Z0-9][A-Z0-9_-]{0,31}|(budget|tax):[a-f0-9]{64})$/.test(
          r.id,
        ) &&
        !/^hr:pay:\d{4}-\d{2}:[A-Z0-9][A-Z0-9_-]{0,31}$/.test(r.id) &&
        !/^hr:(employee|day:\d{4}-\d{2}-\d{2}):[A-Z0-9][A-Z0-9_-]{0,31}$/.test(
          r.id,
        ) &&
        !/^ledger:(chart|JV-\d{8})$/.test(r.id) &&
        !/^(stock|harvest|batch|expense|sale|account|payment|customer|supplier)-detail:[a-f0-9-]{36}$/i.test(
          r.id,
        ) &&
        !r.id.startsWith("draft:"),
    )
  )
    throw new Denied(400, "Unexpected backup structure");
  return data;
}
export function unseal(b: any) {
  return decryptArchive(b, key());
}
export function decryptArchive(b: any, secret: Uint8Array) {
  try {
    if (b.version !== 1) throw Error();
    const iv = Buffer.from(b.iv, "base64"),
      tag = Buffer.from(b.tag, "base64");
    if (iv.length !== 12 || tag.length !== 16) throw Error();
    const cipher = createDecipheriv("aes-256-gcm", secret, iv, {
      authTagLength: 16,
    });
    cipher.setAAD(Buffer.from("mahadev-backup-v1"));
    cipher.setAuthTag(tag);
    const payload = Buffer.concat([
      cipher.update(Buffer.from(b.data, "base64")),
      cipher.final(),
    ]);
    return validateTables(JSON.parse(payload.toString()));
  } catch {
    throw new Denied(400, "Invalid or incompatible encrypted backup");
  }
}

export async function replaceArchive(
  t: import("@prisma/client").Prisma.TransactionClient,
  data: any,
) {
  validateTables(data);
  for (const m of [...tables].reverse())
    await (t as any)[m].deleteMany(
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
    );
  for (const m of tables) {
    const rows: any[] = data[m];
    await (t as any)[m].createMany({
      data: rows.map((r) =>
        m === "attachment" ? { ...r, data: Buffer.from(r.data, "base64") } : r,
      ),
    });
  }
}
