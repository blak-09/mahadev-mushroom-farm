// Local deterministic checks only. Never start PostgreSQL, create identities or load farm.env.
import { spawnSync } from "node:child_process";
const env = { FARM_LOCAL: "1" };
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
const result = spawnSync(
  process.execPath,
  [
    "node_modules/tsx/dist/cli.mjs",
    "--test",
    "tests/access.test.ts",
    "tests/engineering.test.ts",
    "tests/farm.test.ts",
    "tests/erp.test.ts",
    "tests/workflows.test.ts",
    "tests/outstanding.test.ts",
    "tests/transactions.test.ts",
    "tests/accounting.test.ts",
    "tests/statements.test.ts",
    "tests/workforce.test.ts",
    "tests/management.test.ts",
    "tests/report-center.test.ts",
    "tests/operations.test.ts",
    "tests/insights.test.ts",
  ],
  { stdio: "inherit", env, windowsHide: true },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
