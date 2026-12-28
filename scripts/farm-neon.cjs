// One-time Windows operator command. No passwords in arguments, files or output.
const fs = require("node:fs");
const path = require("node:path");
const { copyFarm, fingerprint, check } = require("./farm-copy.cjs");
const masked = require("./masked-input.cjs");
const form = process.argv[3] === "--form";
let fields;
async function ask(input, output, label, visible) {
  if (!form) return masked(input, output, label, visible);
  if (!fields) {
    check(process.argv[2] === "--new-farm" && !input.isTTY && !output.isTTY);
    const payload = fs.readFileSync(0, "utf8").replace(/^\uFEFF/, "");
    check(payload.length < 8192);
    fields = JSON.parse(payload);
    check(Array.isArray(fields) && fields.length === 9 && fields.every(v => typeof v === "string"));
  }
  check(fields.length > 0);
  return fields.shift();
}
let phase = "preflight";
let step = "start";
const diagnostic = path.join(process.env.LOCALAPPDATA || "", "MahadevFarm", "winter-night-07353211", "setup-check.txt");
function recordStep(value) {
  step = value;
  if (form) {
    try { fs.writeFileSync(diagnostic, value); } catch {}
  }
}
async function run() {
  process.chdir(path.resolve(__dirname, ".."));
  const fresh = process.argv[2] === "--new-farm";
  check(
    process.platform === "win32" &&
      (fresh || ["--apply", "--check-source"].includes(process.argv[2])) &&
      !process.env.CI &&
      !process.env.NETLIFY &&
      !process.env.VERCEL,
  );
  for (const dir of [".", "prisma"])
    check(!fs.readdirSync(dir).some((f) => /^\.env($|\.)/.test(f)));
  for (const k of Object.keys(process.env))
    if (
      !/^(systemroot|windir|path|temp|tmp|comspec|pathext|systemdrive|username|localappdata|userprofile|appdata)$/i.test(
        k,
      )
    )
      delete process.env[k];
  require("tsx/cjs");
  const { PrismaClient } = require("@prisma/client");
  const { farmEndpoint, farmNeonTarget } = require("../lib/neon.ts");
  const { farmSessionTarget, prismaConnection } = require("../lib/supabase.ts");
  const { grantApp } = require("./farm-provision.cjs");
  const client = (url) =>
    new PrismaClient({ datasourceUrl: prismaConnection(url.href), log: [] });
  const params =
    "schema=farm&sslmode=require&sslaccept=strict&connection_limit=2&connect_timeout=15";
  const admin = { where: { active: true, role: "Administrator" } };
  let source, owner, app;
  try {
    if (!fresh) {
      const ref = "ijdkddzqjpvxgrlzuvlb";
      phase = "Farm source";
      const saved = path.join(
        process.env.LOCALAPPDATA,
        "MahadevFarm",
        ref,
        "runtime.dpapi",
      );
      const old = new URL(
        "postgresql://aws-0-eu-central-1.pooler.supabase.com:5432/postgres",
      );
      old.username = "farm_app." + ref;
      old.password = JSON.parse(
        require("./farm-vault.cjs")(fs.readFileSync(saved, "utf8"), true),
      ).rolePassword;
      old.search = params;
      check(farmSessionTarget(old) && /^[a-f0-9]{64}$/.test(old.password));
      source = client(old);
      phase = "source TLS connection";
      await source.$connect();
      phase = "source identity";
      const [src] = await source.$queryRawUnsafe(
        "SELECT current_user::text AS actor,current_schema()::text AS ns",
      );
      check(src.actor === "farm_app" && src.ns === "farm");
      phase = "source administrator";
      check((await source.user.count(admin)) > 0);
      if (process.argv[2] === "--check-source") {
        console.log("Source connection and active admin verified.");
        return;
      }
      console.log(
        "Farm Supabase -> mahadev-farm-production / production / neondb. Pause Farm edits.",
      );
    } else
      console.log(
        "New empty Farm | mahadev-farm-production | production | neondb",
      );
    const dest = new URL("postgresql://" + farmEndpoint + ":5432/neondb");
    dest.search = params;
    dest.username = "neondb_owner";
    phase = "Neon owner";
    const prompt = (label) => ask(process.stdin, process.stdout, label);
    let secret;
    for (let attempt = 1; attempt <= 3; attempt++) {
      secret = await prompt("Neon neondb_owner password only (not a URL)");
      if (secret.length < 10 || secret.includes("://")) {
        console.log("Paste only the production owner password.");
        continue;
      }
      dest.password = secret;
      owner = client(dest);
      try {
        await owner.$connect();
        break;
      } catch (error) {
        await owner.$disconnect();
        owner = undefined;
        if (form || error.errorCode !== "P1000") throw error;
        console.log(
          "Owner login rejected. Check the Neon production project and role.",
        );
      }
    }
    check(owner);
    const [meta] = await owner.$queryRawUnsafe(
      "SELECT current_user::text AS actor,current_database() AS db, NOT EXISTS(SELECT FROM pg_roles WHERE rolname='farm_app') AS fresh, NOT EXISTS(SELECT FROM pg_tables WHERE schemaname='public') AS clean",
    );
    check(
      meta.actor === "neondb_owner" &&
        meta.db === "neondb" &&
        meta.fresh &&
        meta.clean,
    );
    phase = "schema";
    console.log("Checking the Farm schema...");
    await require("./farm-schema.cjs")(owner, dest.href, fresh);
    const [tables] = await owner.$queryRawUnsafe(
      "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='farm'",
    );
    check(tables.n === 19);
    await owner.$disconnect();
    console.log("Schema OK. Accounts are NOT created yet.");
    phase = "app password";
    console.log(
      "Owner verified. Create a different random password in your password manager.",
    );
    let pw;
    for (;;) {
      pw = await prompt("NEW farm_app DB password (40-100 letters/digits/_/-)");
      if (!/^[A-Za-z0-9_-]{40,100}$/.test(pw) || pw === secret) {
        console.log(
          "Use 48 random letters and numbers. No spaces or other symbols.",
        );
        continue;
      }
      if (pw === (await prompt("Repeat NEW farm_app DB password"))) break;
      console.log("Passwords did not match. Try again.");
    }
    const accounts = [];
    if (fresh) {
      phase = "private accounts";
      for (const role of ["Administrator", "Accountant"]) {
        const name = (
          await ask(process.stdin, process.stdout, role + " username", true)
        ).trim();
        check(
          name &&
            name.length <= 60 &&
            !accounts.some((a) => a.name.toLowerCase() === name.toLowerCase()),
        );
        for (;;) {
          const pass = await prompt(
            role + " NEW unique password (16-128 characters)",
          );
          if (
            pass.trim().length >= 16 &&
            pass.length <= 128 &&
            pass !== secret &&
            pass !== pw &&
            !accounts.some((a) => a.pass === pass) &&
            pass === (await prompt("Repeat password"))
          ) {
            accounts.push({ name, pass, role });
            break;
          }
          console.log("Use a different unique password and repeat it exactly.");
        }
      }
    }
    if (form) check(fields.length === 0);
    console.log("Checking records and permissions. Please wait.");
    phase = "owner reconnect";
    await owner.$connect();
    phase = "copy and permission checks";
    let digest;
    if (fresh) {
      phase = "new accounts and permissions";
      recordStep("transaction");
      await owner.$transaction(
        async (tx) => {
          await require("./farm-provision.cjs").newFarm(
            tx,
            accounts,
            pw,
            "neondb",
            recordStep,
          );
        },
        { timeout: 90000, maxWait: 20000 },
      );
    } else
      digest = await copyFarm(source, owner, async (tx) => {
        check((await tx.user.count(admin)) > 0);
        await grantApp(tx, pw, true);
      });
    phase = "post-commit verification (do not rerun)";
    recordStep("verify");
    dest.username = "farm_app";
    dest.password = pw;
    check(farmNeonTarget(dest));
    app = client(dest);
    if (fresh) {
      const { verifyPassword } = require("../lib/password.ts");
      for (const a of accounts) {
        const row = await app.user.findUnique({ where: { name: a.name } });
        check(
          row?.active &&
            row.role === a.role &&
            verifyPassword(a.pass, row.hash),
        );
      }
    } else check((await fingerprint(app, "farm")) === digest);
    check((await app.user.count(admin)) > 0);
    recordStep("complete");
    console.log(
      "COMPLETE: verified private logins and restricted database access.",
    );
  } finally {
    for (const db of [source, owner, app]) if (db) await db.$disconnect();
  }
}
run()
  .catch((error) => {
    const kind = ["Error", "TypeError", "ReferenceError", "PrismaClientValidationError",
      "PrismaClientKnownRequestError", "PrismaClientUnknownRequestError"].includes(error?.name)
      ? error.name : "other";
    const tag = [error?.code, error?.errorCode, error?.meta?.code]
      .filter(x => typeof x === "string" && /^(?:P\d{4}|[0-9A-Z]{5})$/.test(x)).join(" ");
    const reason = /entropy|password is too weak|password strength/i.test(error?.message || "")
      ? " weak-password" : /only supports being given plaintext/i.test(error?.message || "")
        ? " verifier-rejected" : "";
    recordStep(step + " " + kind + " " + tag + reason);
    const code =
      error?.errorCode ||
      error?.code ||
      [
        "timed out",
        "timeout",
        "certificate",
        "TLS",
        "authentication failed",
        "Can't reach database",
        "connection closed",
        "tenant or user not found",
        "pool size",
      ].find((label) =>
        String(error?.message).toLowerCase().includes(label.toLowerCase()),
      );
    console.error(
      "Stopped at " +
        phase +
        (code && ((!error?.errorCode && !error?.code) || /^P\d{4}$/.test(code))
          ? " " + code
          : "") +
        ". Check Neon state before retry.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    if (
      process.argv[2] !== "--check-source" &&
      process.stdin.isTTY &&
      process.stdout.isTTY
    )
      await ask(process.stdin, process.stdout, "Press Enter to close").catch(
        () => {},
      );
  });
