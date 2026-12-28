const {
  randomBytes,
  pbkdf2Sync,
  createHmac,
  createHash,
} = require("node:crypto");
const { applyAdmin } = require("./admin-policy.ts");

// Send a SCRAM verifier instead of putting a clear password in SQL text.
function verifier(password) {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(password)) throw Error();
  const salt = randomBytes(16);
  const key = pbkdf2Sync(password, salt, 4096, 32, "sha256");
  const sign = (label) => createHmac("sha256", key).update(label).digest();
  const stored = createHash("sha256")
    .update(sign("Client Key"))
    .digest("base64");
  return (
    "SCRAM-SHA-256$4096:" +
    salt.toString("base64") +
    "$" +
    stored +
    ":" +
    sign("Server Key").toString("base64")
  );
}

async function provision(db, rolePassword, name, password, cloud = true) {
  if (!/^[a-f0-9]{64}$/.test(rolePassword)) throw Error();
  await db.$transaction(
    async (tx) => {
      const [target] = await tx.$queryRaw`SELECT current_user::text AS actor,
      current_database() AS database, current_schema()::text AS schema,
      (SELECT count(*)::int FROM pg_tables WHERE schemaname='farm') AS total,
      (SELECT count(*)::int FROM farm._prisma_migrations WHERE migration_name='0001_initial'
        AND finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied`;
      if (
        target.actor !== "postgres" ||
        target.database !== "postgres" ||
        target.schema !== "farm" ||
        target.total !== 19 ||
        target.applied !== 1
      )
        throw Error();
      if (cloud) {
        const [access] =
          await tx.$queryRaw`SELECT has_schema_privilege('anon','farm','usage')
        OR has_schema_privilege('authenticated','farm','usage') AS exposed`;
        if (access.exposed) throw Error();
      }
      await applyAdmin(tx, "bootstrap", name, password, target, "farm-owner");
      await grantApp(tx, rolePassword);
    },
    { timeout: 60000 },
  );
}
async function grantApp(tx, rolePassword) {
  // Static identifiers. The only interpolation is a generated base64 SCRAM verifier.
  await tx.$executeRawUnsafe(
    "CREATE ROLE farm_app LOGIN NOINHERIT NOCREATEDB NOCREATEROLE PASSWORD '" +
      verifier(rolePassword) +
      "'",
  );
  await tx.$executeRaw`GRANT USAGE ON SCHEMA farm TO farm_app`;
  await tx.$executeRaw`GRANT USAGE ON SEQUENCE farm."AuditLog_id_seq" TO farm_app`;
  await tx.$executeRaw`GRANT SELECT, INSERT ON farm."AuditLog", farm."Attachment",
      farm."SpreadsheetVersion" TO farm_app`;
  await tx.$executeRaw`GRANT SELECT, INSERT, UPDATE ON farm."Workbook", farm."Report" TO farm_app`;
  await tx.$executeRaw`GRANT SELECT, INSERT, UPDATE ("active","role","updatedAt")
      ON farm."User" TO farm_app`;
  await tx.$executeRaw`GRANT SELECT, INSERT, UPDATE, DELETE ON farm."Settings", farm."Customer",
      farm."Supplier", farm."Room", farm."Batch", farm."Flush", farm."SalesTransaction",
      farm."ExpenseTransaction", farm."Payment", farm."ProductionRecord",
      farm."InventoryTransaction", farm."AccountTransaction" TO farm_app`;
  const [checks] = await tx.$queryRaw`SELECT
      has_schema_privilege('farm_app','farm','CREATE') OR
      has_table_privilege('farm_app','farm._prisma_migrations','SELECT') OR
      has_table_privilege('farm_app','farm."AuditLog"','DELETE') OR
      has_column_privilege('farm_app','farm."User"','hash','UPDATE') AS unsafe`;
  if (checks.unsafe) throw Error();
}
async function newFarm(tx, [admin, staff], password, database) {
  const [state] = await tx.$queryRawUnsafe(`SELECT current_user::text AS actor,
    current_database() AS db,current_schema()::text AS ns,
    (SELECT count(*)::int FROM pg_tables WHERE schemaname='farm') AS tables,
    (SELECT count(*)::int FROM farm._prisma_migrations WHERE finished_at IS NOT NULL
      AND migration_name='0001_initial' AND rolled_back_at IS NULL) AS applied`);
  if (
    state.db !== database ||
    state.ns !== "farm" ||
    state.tables !== 19 ||
    state.applied !== 1 ||
    state.actor !== (database === "neondb" ? "neondb_owner" : "postgres") ||
    admin.role !== "Administrator" ||
    staff.role !== "Accountant" ||
    staff.pass.trim().length < 16 ||
    staff.pass === admin.pass
  )
    throw Error();
  const models = require("@prisma/client").Prisma.ModelName;
  if (Object.keys(models).length !== 18) throw Error();
  // A single round trip avoids a separate network wait for every table.
  const names = Object.keys(models);
  if (names.some(name => !/^[A-Za-z]+$/.test(name))) throw Error();
  const [presence] = await tx.$queryRawUnsafe("SELECT EXISTS (" +
    names.map(name => 'SELECT 1 FROM farm."' + name + '"').join(" UNION ALL ") + ") AS populated");
  if (presence.populated) throw Error();
  await applyAdmin(
    tx,
    "bootstrap",
    admin.name,
    admin.pass,
    { database, schema: "farm" },
    "farm-owner",
  );
  const actor = await tx.user.findUniqueOrThrow({
    where: { name: admin.name },
    select: { id: true },
  });
  const user = await tx.user.create({
    data: {
      name: staff.name,
      role: staff.role,
      hash: require("../lib/password.ts").hash(staff.pass),
    },
    select: { id: true },
  });
  await tx.auditLog.create({
    data: { userId: actor.id, action: "offline-staff", target: user.id },
  });
  await grantApp(tx, password);
}
module.exports = { provision, grantApp, newFarm };
