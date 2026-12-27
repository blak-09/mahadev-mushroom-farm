// One-time Windows operator command. No passwords in arguments, files or output.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { copyFarm, fingerprint, check } = require("./farm-copy.cjs");
const ask = require("./masked-input.cjs");
let phase = "preflight";
async function run() {
  process.chdir(path.resolve(__dirname, ".."));
  check(process.platform === "win32" && process.argv[2] === "--apply" &&
    !process.env.CI && !process.env.NETLIFY && !process.env.VERCEL);
  for (const dir of [".", "prisma"])
    check(!fs.readdirSync(dir).some(f => /^\.env($|\.)/.test(f)));
  for (const k of Object.keys(process.env))
    if (!/^(systemroot|windir|path|temp|tmp|comspec|pathext|systemdrive|username|localappdata|userprofile|appdata)$/i.test(k))
      delete process.env[k];
  require("tsx/cjs");
  const { PrismaClient } = require("@prisma/client");
  const { farmEndpoint, farmNeonTarget } = require("../lib/neon.ts");
  const { farmSessionTarget, prismaConnection } = require("../lib/supabase.ts");
  const { grantApp } = require("./farm-provision.cjs");
  const ref = "ijdkddzqjpvxgrlzuvlb";
  phase = "Farm source";
  const saved = path.join(process.env.LOCALAPPDATA, "MahadevFarm", ref, "runtime.dpapi");
  const old = new URL("postgresql://aws-0-eu-central-1.pooler.supabase.com:5432/postgres");
  old.username = "farm_app." + ref;
  old.password = JSON.parse(require("./farm-vault.cjs")(fs.readFileSync(saved, "utf8"), true)).rolePassword;
  old.search = "schema=farm&sslmode=require&sslaccept=strict&connection_limit=2&connect_timeout=15";
  check(farmSessionTarget(old) && /^[a-f0-9]{64}$/.test(old.password));
  const client = url => new PrismaClient({ datasourceUrl: prismaConnection(url.href), log: [] });
  const source = client(old);
  let owner, app;
  try {
    const [src] = await source.$queryRawUnsafe("SELECT current_user::text AS actor,current_schema()::text AS ns");
    check(src.actor === "farm_app" && src.ns === "farm");
    const admin = { where: { active: true, role: "Administrator" } };
    check(await source.user.count(admin) > 0);
    console.log("Farm Supabase -> mahadev-farm-production / production / neondb. Pause Farm edits.");
    const dest = new URL("postgresql://" + farmEndpoint + ":5432/neondb");
    dest.search = old.search;
    dest.username = "neondb_owner";
    phase = "Neon owner";
    const prompt = label => ask(process.stdin, process.stdout, label);
    const secret = await prompt("Neon neondb_owner password (not a URL)");
    check(secret.length >= 10 && !secret.includes("://"));
    dest.password = secret;
    owner = client(dest);
    const [meta] = await owner.$queryRawUnsafe("SELECT current_user::text AS actor,current_database() AS db, NOT EXISTS(SELECT FROM pg_roles WHERE rolname='farm_app') AS fresh, NOT EXISTS(SELECT FROM pg_tables WHERE schemaname='public') AS clean");
    check(meta.actor === "neondb_owner" && meta.db === "neondb" && meta.fresh && meta.clean);
    phase = "app password";
    const pw = await prompt("NEW farm_app DB password (40-100 random letters/digits/_/- from password manager)");
    check(/^[A-Za-z0-9_-]{40,100}$/.test(pw) && pw !== secret && pw === await prompt("Repeat NEW farm_app DB password"));
    phase = "schema";
    const r = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy",
      "--schema", "prisma/schema.prisma"], { stdio: "ignore", windowsHide: true, timeout: 120000,
      env: { ...process.env, CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1", DATABASE_URL: dest.href } });
    check(r.status === 0);
    const [tables] = await owner.$queryRawUnsafe("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='farm'");
    check(tables.n === 19);
    phase = "copy and permission checks";
    const digest = await copyFarm(source, owner, async tx => {
      check(await tx.user.count(admin) > 0);
      await grantApp(tx, pw);
    });
    phase = "post-commit verification (do not rerun)";
    dest.username = "farm_app";
    dest.password = pw;
    check(farmNeonTarget(dest));
    app = client(dest);
    check(await fingerprint(app, "farm") === digest && await app.user.count(admin) > 0);
    console.log("Verified all 18 tables, active admin and limited runtime connection. Source unchanged.");
  } finally {
    for (const db of [source, owner, app]) if (db) await db.$disconnect();
  }
}
run().catch(() => { console.error("Stopped at " + phase + ". Check Neon state before retry."); process.exitCode = 1; });
