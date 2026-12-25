import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
if (
  process.env.VERCEL ||
  process.platform !== "win32" ||
  process.env.DATABASE_URL
)
  throw Error(
    "Local database launcher requires Windows and an unset DATABASE_URL",
  );
const root = path.join(process.env.LOCALAPPDATA, "MahadevFarm");
const data = path.join(root, "postgres");
const env = path.join(root, "farm.env");
const run = (cmd, args) =>
  execFileSync(
    path.resolve(
      "node_modules/@embedded-postgres/windows-x64/native/bin/" + cmd + ".exe",
    ),
    args,
    { stdio: "inherit", windowsHide: true },
  );
fs.mkdirSync(root, { recursive: true });
if (!fs.existsSync(env))
  fs.writeFileSync(
    env,
    "DATABASE_URL=postgresql://farm:" +
      randomBytes(26).toString("hex") +
      "@127.0.0.1:55439/postgres\nAUTH_SECRET=" +
      randomBytes(42).toString("hex") +
      "\n",
  );
process.loadEnvFile(env);
if (!fs.existsSync(path.join(data, "PG_VERSION"))) {
  const pw = path.join(root, "init-password");
  fs.writeFileSync(pw, new URL(process.env.DATABASE_URL).password);
  try {
    run("initdb", [
      "-D",
      data,
      "-U",
      "farm",
      "--encoding=UTF8",
      "--locale=C",
      "--auth=scram-sha-256",
      "--pwfile=" + pw,
    ]);
  } finally {
    fs.unlinkSync(pw);
  }
}
if (process.argv[2] === "stop") run("pg_ctl", ["stop", "-D", data]);
else {
  try {
    run("pg_ctl", ["status", "-D", data]);
  } catch {
    run("pg_ctl", [
      "start",
      "-D",
      data,
      "-l",
      path.join(root, "postgres.log"),
      "-o",
      "-p 55439 -h 127.0.0.1",
      "-w",
    ]);
  }
  if (process.argv[2] === "setup")
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "db", "push"],
      { stdio: "inherit" },
    );
}
