// Baseline the connector-applied initial migration only after an exact Prisma diff.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
module.exports = async function prepareSchema(owner, url, fresh) {
  const schema = "prisma/schema.prisma";
  function migrate(...args) {
    const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", ...args], {
      stdio: "ignore", windowsHide: true, timeout: 120000,
      env: { ...process.env, CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1", DATABASE_URL: url },
    });
    if (result.status !== 0) throw Error("Schema verification failed");
  }
  const [state] = await owner.$queryRawUnsafe(
    "SELECT count(*)::int AS total, to_regclass('farm._prisma_migrations') IS NOT NULL AS tracked FROM pg_tables WHERE schemaname='farm'",
  );
  if (fresh && state.total && !state.tracked) {
    if (state.total !== 18) throw Error("Unexpected schema");
    migrate("diff", "--from-schema-datasource", schema, "--to-schema-datamodel", schema, "--exit-code");
    migrate("resolve", "--applied", "0001_initial", "--schema", schema);
  }
  if (!fresh || !state.total) migrate("deploy", "--schema", schema);
  if (fresh) {
    // A completed baseline needs no second CLI connection. Never skip a new migration.
    const dirs = fs.readdirSync("prisma/migrations", { withFileTypes: true })
      .filter(d => d.isDirectory());
    if (dirs.length !== 1 || dirs[0].name !== "0001_initial") throw Error("Review migrations");
    const sql = fs.readFileSync("prisma/migrations/0001_initial/migration.sql", "utf8");
    const applied = await owner.$queryRawUnsafe(
      "SELECT migration_name, checksum, finished_at FROM farm._prisma_migrations WHERE rolled_back_at IS NULL",
    );
    if (applied.length !== 1 || applied[0].migration_name !== "0001_initial" ||
        !applied[0].finished_at || ![sql, sql.replaceAll("\r\n", "\n")].some(value =>
          createHash("sha256").update(value).digest("hex") === applied[0].checksum))
      throw Error("Migration verification failed");
  }
};
