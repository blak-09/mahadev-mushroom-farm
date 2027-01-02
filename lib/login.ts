import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { verifyPassword } from "./password";
export async function allowLogin(db: PrismaClient, name: string) {
  // Do not depend on a hosted connection's session search_path. The legacy
  // Windows launcher uses public, while Farm's hosted schema is private.
  const table = process.env.DATABASE_URL &&
    new URL(process.env.DATABASE_URL).searchParams.get("schema") === "farm"
    ? Prisma.sql`"farm"."Settings"`
    : Prisma.sql`"Settings"`;
  const bucket = createHash("sha256")
    .update(name.toLowerCase())
    .digest("hex")
    .slice(0, 3);
  for (const [id, limit] of [
    ["auth:global", 120],
    ["auth:" + bucket, 10],
  ] as const) {
    const changed = await db.$executeRaw`
 INSERT INTO ${table} ("id","value","updatedAt") VALUES (${id},'1'::jsonb,now())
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
    pw.length < 12
  )
    return null;
  let stage = "throttle";
  try {
    if (!(await allowLogin(db, name))) return null;
    stage = "lookup";
    let u = await db.user.findUnique({ where: { name } });
    if (!u) {
      const matches = await db.user.findMany({
        where: { name: { equals: name, mode: "insensitive" } },
        take: 2,
      });
      if (matches.length === 1 && matches[0].name.toLowerCase() === name.toLowerCase())
        u = matches[0];
    }
    stage = "verify";
    if (!verify(pw, u?.hash) || !u?.active) return null;
    return { id: u.id, name: u.name, version: u.updatedAt.toISOString() };
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "internal";
    console.error("Farm login failure", stage, code);
    throw new Error("Login service unavailable");
  }
}
