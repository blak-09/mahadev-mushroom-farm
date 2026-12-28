// Baseline the connector-applied initial migration only after an exact Prisma diff.
const { spawnSync } = require("node:child_process");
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
  migrate("deploy", "--schema", schema);
};
