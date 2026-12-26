import type { Prisma } from "@prisma/client";
import { hash } from "../lib/password";
import { validSupabaseTarget } from "../lib/supabase";
export function adminTarget(s: string) {
  const u = new URL(s);
  if (!validSupabaseTarget(u)) throw Error("Invalid Supabase operator target");
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    !u.hostname ||
    !/^\/[\w-]+$/.test(u.pathname)
  )
    throw Error();
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) &&
    (u.searchParams.get("sslmode") !== "require" ||
      u.searchParams.get("sslaccept") !== "strict")
  )
    throw Error();
  const schema = u.searchParams.get("schema") || "public";
  if (
    !/^\w+$/.test(schema) ||
    [...u.searchParams.keys()].some(
      (k) =>
        u.searchParams.getAll(k).length !== 1 ||
        ![
          "schema",
          "sslmode",
          "sslaccept",
          "connection_limit",
          "connect_timeout",
          "pool_timeout",
        ].includes(k),
    )
  )
    throw Error();
  return { host: u.host, database: u.pathname.slice(1), schema };
}
export function plan(
  action: string,
  name: string,
  total: number,
  target: { id: string; active: boolean; role: string; updatedAt: Date } | null,
) {
  if (
    !name ||
    name !== name.trim() ||
    name.length > 60 ||
    /[\x00-\x1f]/.test(name)
  )
    throw Error();
  if (action === "bootstrap" && total === 0 && !target)
    return { kind: "bootstrap" as const };
  if (action === "recover" && target?.active && target.role === "Administrator")
    return {
      kind: "recover" as const,
      id: target.id,
      version: target.updatedAt,
    };
  throw Error();
}
export async function applyAdmin(
  tx: Prisma.TransactionClient,
  action: string,
  name: string,
  pass: string,
  expected: ReturnType<typeof adminTarget>,
  operator: string,
) {
  if (
    !/^[A-Za-z0-9_.@-]{2,80}$/.test(operator) ||
    pass.length < 16 ||
    pass.length > 128 ||
    !pass.trim()
  )
    throw Error();
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(6421)`;
  const [actual] = await tx.$queryRaw<
    { database: string; schema: string }[]
  >`SELECT current_database() AS database,current_schema() AS schema`;
  if (
    actual.database !== expected.database ||
    actual.schema !== expected.schema
  )
    throw Error();
  const old = await tx.user.findUnique({
    where: { name },
    select: { id: true, role: true, active: true, updatedAt: true },
  });
  const task = plan(action, name, await tx.user.count(), old);
  const digest = hash(pass);
  const row =
    task.kind === "bootstrap"
      ? await tx.user.create({
          data: { name, role: "Administrator", hash: digest },
          select: { id: true },
        })
      : await tx.user.update({
          where: {
            id: task.id,
            active: true,
            role: "Administrator",
            updatedAt: task.version,
          },
          data: {
            hash: digest,
            updatedAt: new Date(
              Math.max(Date.now(), task.version.getTime() + 1),
            ),
          },
          select: { id: true },
        });
  await tx.auditLog.create({
    data: {
      userId: row.id,
      action: "offline-" + task.kind,
      target: row.id,
      after: { operator, channel: "offline" },
    },
  });
}
