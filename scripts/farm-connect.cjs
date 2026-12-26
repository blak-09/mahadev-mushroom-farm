// Windows-only operator launcher. Run from the project directory.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { randomBytes } = require("node:crypto");
const protect = require("./farm-vault.cjs");
const prompt = require("./masked-input.cjs");
const ref = "ijdkddzqjpvxgrlzuvlb";
const origin = "http://127.0.0.1:3000";
process.chdir(path.resolve(__dirname, ".."));
const status = "test-results/farm-connect.log";
fs.mkdirSync("test-results", { recursive: true });
function report(line) {
  console.log(line);
  fs.appendFileSync(status, line + "\n");
}
function check(value) {
  if (!value) throw Error();
}
function connection(role, password) {
  const url = new URL(
    "postgresql://aws-0-eu-central-1.pooler.supabase.com:5432/postgres",
  );
  url.username = role + "." + ref;
  url.password = encodeURIComponent(password);
  url.search =
    "schema=farm&sslmode=require&sslaccept=strict&connection_limit=2&connect_timeout=15";
  return url.href;
}
async function testLogin(name, password) {
  const jar = new Map();
  async function request(route, form) {
    const r = await fetch(origin + route, {
      method: form ? "POST" : "GET",
      redirect: "manual",
      body: form,
      headers: {
        origin,
        cookie: [...jar.values()].join("; "),
        "X-Auth-Return-Redirect": "1",
      },
      signal: AbortSignal.timeout(45000),
    });
    for (const item of r.headers.getSetCookie()) {
      const pair = item.split(";")[0],
        key = pair.split("=")[0];
      if (pair === key + "=" || /max-age=0/i.test(item)) jar.delete(key);
      else jar.set(key, pair);
    }
    return r;
  }
  async function auth(action, values) {
    const { csrfToken } = await (await request("/api/auth/csrf")).json();
    check(csrfToken);
    const res = await request(
      "/api/auth/" + action,
      new URLSearchParams({ csrfToken, callbackUrl: origin, ...values }),
    );
    await res.body?.cancel();
  }
  check((await request("/api/farm")).status === 401);
  check((await (await request("/")).text()).includes("Welcome back"));
  report("Login page ready. Anonymous access denied (401).");
  if (!name) return;
  try {
    await auth("callback/credentials", { name, password });
    const response = await request("/api/farm");
    check(response.status === 200);
    const { user } = await response.json();
    check(user.role === "Administrator" && user.name === name);
    check((await (await request("/")).text()).includes("Opening farm records"));
    report("Admin sign-in, dashboard and authorized records API passed (200).");
  } finally {
    await auth("signout");
    check((await request("/api/farm")).status === 401);
    report("Signed out. Records denied (401).");
  }
}
async function main() {
  check(
    process.platform === "win32" &&
      (process.argv[2] === "--check" ||
        (process.stdin.isTTY && process.stdout.isTTY)) &&
      !process.env.VERCEL &&
      !process.env.CI &&
      process.env.LOCALAPPDATA &&
      fs.existsSync(".next/BUILD_ID"),
  );
  for (const dir of [".", "prisma"])
    check(!fs.readdirSync(dir).some((n) => /^\.env($|\.)/.test(n)));
  for (const k of Object.keys(process.env))
    if (
      !/^(systemroot|windir|path|temp|tmp|comspec|pathext|systemdrive|username|localappdata|userprofile|appdata)$/i.test(
        k,
      )
    )
      delete process.env[k];
  require("tsx/cjs");
  const { PrismaClient } = require("@prisma/client");
  const { prismaConnection } = require("../lib/supabase.ts");
  const { provision } = require("./farm-provision.cjs");
  const folder = path.join(process.env.LOCALAPPDATA, "MahadevFarm", ref);
  const vault = path.join(folder, "runtime.dpapi");
  const pending = vault + ".pending";
  fs.mkdirSync(folder, { recursive: true });
  const server = http.createServer();
  if (process.argv[2] !== "--check")
    await new Promise((resolve, reject) =>
      server.once("error", reject).listen(3000, "127.0.0.1", resolve),
    );
  let name, password;
  report("Farm Management | Supabase | " + ref);
  if (
    !fs.existsSync(vault) &&
    (process.argv[2] === "--setup" || !fs.existsSync(pending))
  ) {
    check(process.argv[2] === "--setup");
    const ask = (label, visible) =>
      prompt(process.stdin, process.stdout, label, visible);
    report(
      "First setup: create farm_app and first Administrator. Ctrl+C cancels.",
    );
    let owner;
    while (!owner) {
      owner = await ask("Supabase database password");
      if (!owner)
        report("Nothing entered. Type the database password before Enter.");
    }
    report("Input received. Checking database login over TLS.");
    const db = new PrismaClient({
      datasourceUrl: prismaConnection(connection("postgres", owner)),
      log: [],
    });
    try {
      await db.$connect();
      report("Owner connection opened. Checking first-run state.");
      const [info] = await db.$queryRaw`SELECT current_schema()::text AS schema,
        NOT EXISTS (SELECT 1 FROM farm."User") AS empty,
        NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='farm_app') AS available`;
      if (info.schema !== "farm") report("Unexpected schema. Setup blocked.");
      check(info.schema === "farm");
      if (!info.empty || !info.available) {
        if (!fs.existsSync(pending))
          report(
            "Users or application role already exist. No overwrite allowed.",
          );
        check(!info.empty && !info.available && fs.existsSync(pending));
        report(
          "Existing setup found. Checking encrypted settings without changing accounts.",
        );
      } else {
        report(
          "Owner verified. Choose your app login. Use a different password.",
        );
        name = await ask("Admin username (1-60 characters)", true);
        check(
          name &&
            name === name.trim() &&
            name.length <= 60 &&
            !/[\x00-\x1f]/.test(name),
        );
        while (true) {
          password = await ask("New Admin password (16-128 characters)");
          if (
            password === owner ||
            password.trim().length < 16 ||
            password.length > 128
          ) {
            report("Choose a separate 16-128 character Admin password.");
            continue;
          }
          if (password === (await ask("Repeat Admin password"))) break;
          report("Passwords did not match. Try again.");
        }
        const credentials = fs.existsSync(pending)
          ? protect(fs.readFileSync(pending, "utf8"), true)
          : JSON.stringify({
              rolePassword: randomBytes(32).toString("hex"),
              secret: randomBytes(48).toString("hex"),
            });
        const ciphertext = protect(credentials);
        check(protect(ciphertext, true) === credentials);
        if (!fs.existsSync(pending))
          fs.writeFileSync(pending, ciphertext, { flag: "wx", flush: true });
        report(
          "Encrypted settings saved. Creating restricted role and audited Admin together.",
        );
        await provision(
          db,
          JSON.parse(credentials).rolePassword,
          name,
          password,
        );
        report("Role and first Administrator committed.");
      }
    } finally {
      await db.$disconnect();
    }
  }
  const cfg = JSON.parse(
    protect(
      fs.readFileSync(fs.existsSync(vault) ? vault : pending, "utf8"),
      true,
    ),
  );
  check(
    /^[a-f0-9]{64}$/.test(cfg.rolePassword) &&
      /^[a-f0-9]{96}$/.test(cfg.secret),
  );
  Object.assign(process.env, {
    DATABASE_URL: connection("farm_app", cfg.rolePassword),
    AUTH_URL: origin,
    AUTH_SECRET: cfg.secret,
    FARM_LOCAL: "1",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
  });
  if (process.argv[2] === "--check") {
    const db = new PrismaClient({
      datasourceUrl: prismaConnection(process.env.DATABASE_URL),
      log: [],
    });
    try {
      const [meta] = await db.$queryRaw`SELECT current_user::text AS actor,
        current_schema()::text AS schema, EXISTS (SELECT 1 FROM farm."User"
        WHERE active AND role='Administrator') AS ready`;
      check(meta.actor === "farm_app" && meta.schema === "farm" && meta.ready);
      report(
        "Saved connection verified: farm_app, farm schema, active Administrator.",
      );
      const models = Object.values(require("../lib/farm.ts").models);
      const id = require("node:crypto").randomUUID();
      for (const timeout of [5000, 30000]) {
        const start = Date.now();
        try {
          await db.$transaction(
            async (tx) => {
              for (const key of [
                ...models,
                "workbook",
                "report",
                "user",
                "settings",
                "auditLog",
                "auditLog",
                "user",
              ]) {
                await tx[key].findMany({
                  where: { id: key === "auditLog" ? -1 : id },
                  select: { id: true },
                  take: 1,
                });
              }
            },
            { isolationLevel: "RepeatableRead", timeout },
          );
          report(
            "Read-only query timing check passed in " +
              (Date.now() - start) +
              " ms.",
          );
          break;
        } catch (e) {
          if (timeout !== 5000 || e.code !== "P2028") throw e;
          report("Default transaction timed out (P2028).");
        }
      }
    } finally {
      await db.$disconnect();
    }
    return;
  }
  const app = require("next")({
    dev: false,
    hostname: "127.0.0.1",
    port: 3000,
  });
  await app.prepare();
  const handle = app.getRequestHandler();
  server.on("request", (req, res) => {
    // Fixed status labels only. Never log credentials, cookies or query strings.
    if (req.method === "GET" && req.url === "/api/farm")
      res.once("finish", () =>
        report("Workspace GET status " + res.statusCode),
      );
    if (req.method === "POST" && req.url === "/api/auth/signout")
      res.once("finish", () => report("Sign-out status " + res.statusCode));
    return handle(req, res);
  });
  await testLogin(name, password);
  if (!fs.existsSync(vault)) fs.renameSync(pending, vault);
  password = undefined;
  report(
    "Ready at " + origin + " | Keep window open. Ctrl+C stops the server.",
  );
}
main().catch((e) => {
  const code = e?.errorCode || e?.code || e?.message?.match(/\bP\d{4}\b/)?.[0];
  if (/authentication failed|password authentication/i.test(e?.message || ""))
    report("Database login rejected.");
  report(
    "Stopped safely. " +
      (/^(P\d{4}|EADDRINUSE|ABORT_ERR|EEXIST)$/.test(code)
        ? code
        : "Check last completed step. No password needed in chat."),
  );
  setTimeout(() => process.exit(1), 3000);
});
