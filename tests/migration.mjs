// Schema-only comparison. Never use a datasource, migration database or .env files.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const dir = "prisma/migrations/0001_initial",
  file = dir + "/migration.sql";
for (const p of [".", "prisma"])
  if (
    fs
      .readdirSync(p)
      .some((x) => x === ".env" || x.startsWith("prisma.config."))
  )
    throw Error("Use a clean source copy");
const env = {
  CHECKPOINT_DISABLE: "1",
  PRISMA_HIDE_UPDATE_MESSAGE: "1",
  PRISMA_SCHEMA_ENGINE_BINARY: path.resolve(
    "node_modules/@prisma/engines/schema-engine-windows.exe",
  ),
};
if (process.platform !== "win32") delete env.PRISMA_SCHEMA_ENGINE_BINARY;
for (const k of [
  "SystemRoot",
  "WINDIR",
  "PATH",
  "TEMP",
  "TMP",
  "COMSPEC",
  "PATHEXT",
])
  if (process.env[k]) env[k] = process.env[k];
const sql =
  execFileSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "diff",
      "--from-empty",
      "--to-schema-datamodel",
      "prisma/schema.prisma",
      "--script",
    ],
    { env, encoding: "utf8", windowsHide: true },
  )
    .replaceAll("\r\n", "\n")
    .trim() + "\n";
assert(
  !/\b(?:GRANT|REVOKE|INSERT|DELETE FROM|TRUNCATE|DROP|CREATE USER|CREATE ROLE)\b/i.test(
    sql,
  ),
);
const tables = Array.from(
  fs.readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+)/gm),
  (m) => m[1],
);
for (const name of tables) assert(sql.includes('CREATE TABLE "' + name + '"'));
if (process.argv.includes("--write-initial")) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, sql, { flag: "wx" });
}
assert.equal(fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n"), sql);
console.log(
  "Initial SQL matches schema:",
  tables.length,
  "tables,",
  sql.match(/FOREIGN KEY/g).length,
  "foreign keys,",
  sql.match(/CREATE (UNIQUE )?INDEX/g).length,
  "indexes",
);
