import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { verifyPassword } from "./password";
export async function allowLogin(db: PrismaClient, name: string) {
  const bucket = createHash("sha256")
    .update(name.toLowerCase())
    .digest("hex")
    .slice(0, 3);
  for (const [id, limit] of [
    ["auth:global", 120],
    ["auth:" + bucket, 10],
  ] as const) {
    const changed = await db.$executeRaw`
 INSERT INTO "Settings" ("id","value","updatedAt") VALUES (${id},'1'::jsonb,now())
 ON CONFLICT ("id") DO UPDATE SET
 "value"=CASE WHEN "Settings"."updatedAt" < now()-interval '1 minute' THEN '1'::jsonb
 ELSE to_jsonb(("Settings"."value"::int)+1) END,
 "updatedAt"=CASE WHEN "Settings"."updatedAt" < now()-interval '1 minute' THEN now() ELSE "Settings"."updatedAt" END
 WHERE "Settings"."updatedAt" < now()-interval '1 minute' OR "Settings"."value"::int < ${limit}::int`;
    if (!changed) return false;
  }
  return true;
}
export async function authenticate(
  db: PrismaClient,
  c: Record<string, unknown>,
  verify = verifyPassword,
) {
  if (
    "setup" in c ||
    typeof c.name !== "string" ||
    typeof c.password !== "string"
  )
    return null;
  const name = c.name.trim(),
    pw = c.password;
  if (
    !name ||
    name.length > 60 ||
    pw.length > 128 ||
    pw.length < 12 ||
    !(await allowLogin(db, name))
  )
    return null;
  const u = await db.user.findUnique({ where: { name } });
  if (!verify(pw, u?.hash) || !u?.active) return null;
  return { id: u.id, name: u.name, version: u.updatedAt.toISOString() };
}
