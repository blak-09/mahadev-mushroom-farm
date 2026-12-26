import { resolve } from "node:path";

// Use a session connection for Prisma's schema search path and raw login SQL.
export function validSupabaseTarget(url: URL) {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.endsWith(".supabase.co") && !host.endsWith(".supabase.com"))
    return true;
  const params = url.searchParams;
  return (
    (host.startsWith("db.") || host.endsWith(".pooler.supabase.com")) &&
    (!url.port || url.port === "5432") &&
    url.pathname === "/postgres" &&
    params.getAll("schema").length === 1 &&
    params.get("schema") === "farm" &&
    params.getAll("sslmode").length === 1 &&
    params.get("sslmode") === "require" &&
    params.getAll("sslaccept").length === 1 &&
    params.get("sslaccept") === "strict" &&
    !params.has("pgbouncer")
  );
}

export function prismaConnection(value?: string) {
  if (!value) return undefined;
  const url = new URL(value);
  if (!/\.(supabase\.co|supabase\.com)\.?$/i.test(url.hostname)) return value;
  if (!validSupabaseTarget(url))
    throw Error("Invalid Supabase connection settings");
  url.searchParams.set(
    "sslcert",
    resolve("prisma/supabase-ca.crt").replaceAll("\\", "/"),
  );
  return url.href;
}
