import { validSupabaseTarget } from "./supabase";
import { farmNeonTarget } from "./neon";
export function netlifyHost(env: NodeJS.ProcessEnv = process.env) {
  return (
    !!env.NETLIFY ||
    !!env.NETLIFY_DEV ||
    !!env.NETLIFY_PREVIEW_SERVER ||
    ["netlify-production", "blocked"].includes(
      process.env.FARM_BUILD_TARGET ?? "",
    )
  );
}
export type Actor = {
  profile?: import("./profiles").Profile;
  id: string;
  name: string;
  role: "Administrator" | "Accountant" | "Viewer";
};
export const maxBytes = 4_000_000;
export class Denied extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function origin(env: NodeJS.ProcessEnv = process.env) {
  const hosted =
    netlifyHost(env) ||
    !!env.VERCEL ||
    !!env.VERCEL_ENV ||
    env.FARM_LOCAL !== "1";
  const value = env.AUTH_URL || (!hosted ? "http://127.0.0.1:3000" : "");
  try {
    const url = new URL(value);
    if (url.origin !== value) return null;
    if (
      url.protocol !== "https:" &&
      (hosted ||
        !["http://localhost:3000", "http://127.0.0.1:3000"].includes(value))
    )
      return null;
    if (hosted && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      return null;
    return url;
  } catch {
    return null;
  }
}
export function configured(env: NodeJS.ProcessEnv = process.env) {
  if (
    !origin(env) ||
    !env.AUTH_SECRET ||
    env.AUTH_SECRET.trim().length < 32 ||
    !env.DATABASE_URL
  )
    return false;
  try {
    const db = new URL(env.DATABASE_URL);
    if (!validSupabaseTarget(db)) return false;
    if (netlifyHost(env)) {
      return (
        process.env.FARM_BUILD_TARGET === "netlify-production" &&
        env.NODE_ENV === "production" &&
        (!env.CONTEXT || env.CONTEXT === "production") &&
        !env.VERCEL &&
        !env.VERCEL_ENV &&
        !env.NETLIFY_DEV &&
        !env.NETLIFY_PREVIEW_SERVER &&
        !env.FARM_LOCAL &&
        !env.FARM_LOCAL_SHELL &&
        !env.FARM_ALLOW_ISOLATED_PREVIEW &&
        farmNeonTarget(db)
      );
    }
    if (/\.neon\.tech\.?$/i.test(db.hostname) && !farmNeonTarget(db))
      return false;
    // Owner credentials belong only in the offline database tools.
    if (/\.(supabase\.co|supabase\.com)\.?$/i.test(db.hostname)) {
      const user = decodeURIComponent(db.username);
      const pooled = db.hostname
        .replace(/\.$/, "")
        .endsWith(".pooler.supabase.com");
      if (
        !db.password ||
        (pooled ? !/^farm_app\.[a-z0-9]+$/.test(user) : user !== "farm_app")
      )
        return false;
    }
    if (!["postgresql:", "postgres:"].includes(db.protocol) || !db.hostname)
      return false;
    if (env.VERCEL || env.VERCEL_ENV || env.FARM_LOCAL !== "1") {
      if (
        ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
        db.searchParams.getAll("sslmode").length !== 1 ||
        db.searchParams.get("sslmode") !== "require" ||
        db.searchParams.getAll("sslaccept").length !== 1 ||
        db.searchParams.get("sslaccept") !== "strict"
      )
        return false;
      if (
        env.VERCEL_ENV !== "production" &&
        env.FARM_ALLOW_ISOLATED_PREVIEW !== "yes"
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}
export function trusted(req: Request, site = origin()) {
  if (!site || req.headers.get("host") !== site.host) return false;
  const forwarded = req.headers.get("x-forwarded-host");
  if (forwarded && forwarded !== site.host) return false;
  if (!["GET", "POST"].includes(req.method)) return false;
  return req.method === "GET" || req.headers.get("origin") === site.origin;
}
export function activeActor(
  id: unknown,
  version: unknown,
  record: any,
): Actor | null {
  if (
    !id ||
    !record?.active ||
    record.id !== id ||
    record.updatedAt.toISOString() !== version ||
    !["Viewer", "Accountant", "Administrator"].includes(record.role)
  )
    return null;
  return { id: record.id, name: record.name, role: record.role };
}
export function authorize(u: Actor | null, action: string) {
  if (!u) throw new Denied(401, "Sign in");
  const reader = ["overview", "pdf", "excel"];
  const staff = [
    "csv",
    "ledger",
    "bankMatch",
    "journal",
    "purchase",
    "settle",
    "draft",
    "attachment",
    "book",
    "version",
    "save",
    "delete",
    "import",
    "finalize",
  ];
  const restricted = [
    "activity",
    "workforce",
    "employee",
    "attendance",
    "payDraft",
    "approvePay",
    "payBalance",
    "manage",
    "health",
    "countStock",
    "chart",
    "period",
    "reverse",
    "reconcile",
    "audit",
    "backup",
    "restore",
    "settings",
    "user",
    "reopen",
  ];
  if (![...reader, ...staff, ...restricted].includes(action))
    throw new Denied(400, "Unknown action");
  if (
    u.role === "Administrator" ||
    (u.role === "Accountant" && !restricted.includes(action)) ||
    (u.role === "Viewer" && reader.includes(action))
  )
    return u;
  throw new Denied(403, "Access denied");
}
export function guardAdjustment(
  u: Actor,
  k: string,
  old: any,
  input: any,
  deleting: boolean,
) {
  if (!["stock", "accounts"].includes(k)) return;
  if (
    ![old?.movement, input.movement].some(
      (x) => typeof x === "string" && x.startsWith("Adjustment"),
    )
  )
    return;
  if (u.role !== "Administrator")
    throw new Denied(403, "Administrator required for corrections");
  if (!deleting && !input.notes?.trim())
    throw new Denied(400, "Correction notes required");
}
export async function boundedJson(req: Request) {
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    throw new Denied(415, "JSON required");
  if (Number(req.headers.get("content-length")) > maxBytes)
    throw new Denied(413, "Request exceeds 4 MB");
  const reader = req.body?.getReader();
  if (!reader) throw new Denied(400, "Missing body");
  let size = 0;
  const parts: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Denied(413, "Request exceeds 4 MB");
    }
    parts.push(value);
  }
  try {
    const b = JSON.parse(Buffer.concat(parts).toString());
    if (b && typeof b.action === "string") return b;
  } catch {}
  throw new Denied(400, "Invalid request");
}
