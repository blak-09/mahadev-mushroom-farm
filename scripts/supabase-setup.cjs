// One interactive operator session. Never persist the operator connection string.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const maskedInput = require("./masked-input.cjs");
const { randomUUID } = require("node:crypto");
const root = path.resolve(__dirname, "..");
process.chdir(root);
const keep = new Set([
  "systemroot",
  "windir",
  "path",
  "temp",
  "tmp",
  "comspec",
  "pathext",
  "systemdrive",
  "username",
]);
for (const key of Object.keys(process.env))
  if (!keep.has(key.toLowerCase())) delete process.env[key];
const status = path.join(root, "test-results", "supabase-status.log");
fs.mkdirSync(path.dirname(status), { recursive: true });
function report(message) {
  console.log(message);
  fs.appendFileSync(status, message + "\n");
}
async function run() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error();
  for (const dir of [root, path.join(root, "prisma")])
    if (fs.readdirSync(dir).some((name) => /^\.env($|\.)/.test(name)))
      throw Error();
  const host = "aws-0-eu-central-1.pooler.supabase.com";
  const ref = "ijdkddzqjpvxgrlzuvlb";
  const cert = path.resolve("prisma/supabase-ca.crt");
  const { PrismaClient } = require("@prisma/client");
  const { Client } = require("pg");
  console.log("Farm Management | Supabase | " + ref);
  console.log(
    "Initialize empty farm schema and test one rolled-back room. Ctrl+C cancels.",
  );
  report("Type your Supabase database password, then press Enter. Only stars appear.");
  const password = await maskedInput(process.stdin, process.stdout);
  if (!password) {
    report("No password entered. No connection attempted.");
    process.exitCode = 1;
    return;
  }
  const user = "postgres." + ref;
  const client = new Client({
    host,
    port: 5432,
    user,
    password,
    database: "postgres",
    ssl: { ca: fs.readFileSync(cert, "utf8"), rejectUnauthorized: true },
    connectionTimeoutMillis: 15000,
  });
  report("Checking project, TLS and empty schema.");
  await client.connect();
  try {
    const {
      rows: [check],
    } = await client.query(`
      SELECT current_database() = 'postgres' AND current_user = 'postgres'
      AND NOT EXISTS (SELECT FROM pg_tables WHERE schemaname='public')
      AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='farm') AS ready`);
    if (!check.ready) {
      report(
        "Target already contains tables or farm schema. No migration attempted.",
      );
      return;
    }
  } finally {
    await client.end();
  }
  const url = new URL("postgresql://" + host + ":5432/postgres");
  url.username = user;
  url.password = encodeURIComponent(password);
  url.search = new URLSearchParams({
    schema: "farm",
    sslmode: "require",
    sslaccept: "strict",
    sslcert: cert.replaceAll("\\", "/"),
    connection_limit: "1",
    connect_timeout: "15",
  }).toString();
  const db = new PrismaClient({ datasourceUrl: url.href, log: [] });
  try {
    await db.$queryRaw`SELECT 1`;
    report("Prisma TLS verified. Applying checked-in migration.");
    const result = spawnSync(
      process.execPath,
      [
        "node_modules/prisma/build/index.js",
        "migrate",
        "deploy",
        "--schema",
        "prisma/schema.prisma",
      ],
      {
        env: {
          ...process.env,
          DATABASE_URL: url.href,
          CHECKPOINT_DISABLE: "1",
          PRISMA_HIDE_UPDATE_MESSAGE: "true",
        },
        encoding: "utf8",
        timeout: 120000,
        windowsHide: true,
      },
    );
    if (result.status !== 0) {
      report(
        "Migration stopped. " +
          (result.stderr?.match(/\bP\d{4}\b/)?.[0] || "Check migration state."),
      );
      throw Error();
    }
    const [info] = await db.$queryRaw`SELECT current_schema() AS name,
      (SELECT count(*)::int FROM pg_tables WHERE schemaname='farm') AS total,
      (SELECT count(*)::int FROM pg_tables WHERE schemaname='public') AS exposed,
      (SELECT count(*)::int FROM farm._prisma_migrations WHERE finished_at IS NOT NULL) AS applied,
      has_schema_privilege('anon','farm','USAGE') OR has_schema_privilege('authenticated','farm','USAGE') AS api_access`;
    if (
      info.name !== "farm" ||
      info.total !== 19 ||
      info.exposed !== 0 ||
      info.applied !== 1 ||
      info.api_access
    )
      throw Error();
    report(
      "Migration verified. 18 app tables, migration history and no anon/authenticated schema access.",
    );
    const id = randomUUID(),
      rollback = new Error();
    try {
      await db.$transaction(async (tx) => {
        await tx.room.create({
          data: { id, name: "Synthetic-" + id, status: "Available", notes: "" },
        });
        if (
          (await tx.room.findUniqueOrThrow({ where: { id } })).status !==
          "Available"
        )
          throw Error();
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    }
    if (await db.room.count({ where: { id } })) throw Error();
    report(
      "Synthetic Prisma write, read and rollback passed. No test room retained.",
    );
  } finally {
    await db.$disconnect();
  }
}
run().catch((e) => {
  const code = e.errorCode || e.code;
  if (code === "28P01")
    report("Input received. Supabase rejected the database login. Check the project and database password.");
  report(
    "Setup stopped. " +
      (/^(P\d{4}|28P01|ETIMEDOUT|ECONNREFUSED)$/.test(code)
        ? code
        : "Check the last verified step."),
  );
  process.exitCode = 1;
});
