// Run with the existing Windows PostgreSQL binaries. Never inherit application configuration.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const net = require("node:net");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const bin = path.join(
  root,
  "node_modules/@embedded-postgres/windows-x64/native/bin",
);
const env = {
  FARM_GRID_TEST: process.argv.includes("--browser")?"1":"0",
  FARM_LOCAL: "1",
  PRISMA_HIDE_UPDATE_MESSAGE: "true",
  CHECKPOINT_DISABLE: "1",
};
for (const key of [
  "SystemRoot",
  "WINDIR",
  "PATH",
  "TEMP",
  "TMP",
  "COMSPEC",
  "PATHEXT",
  "SYSTEMDRIVE",
  "USERNAME",
])
  if (process.env[key]) env[key] = process.env[key];
for (const dir of [root, path.join(root, "prisma")])
  assert(
    !fs.readdirSync(dir).some((f) => /^\.env($|\.)/.test(f)),
    "Local env file present",
  );
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "farm-synthetic-"));
const source = path.join(scratch, "source"),
  snapshot = path.join(scratch, "snapshot"),
  restore = path.join(scratch, "restore");
const ctl = (...args) =>
  execFileSync(path.join(bin, "pg_ctl.exe"), args, {
    cwd: scratch,
    env,
    stdio: "ignore",
  });
const run = (args, extra = {}) =>
  execFileSync(process.execPath, args, {
    cwd: root,
    env: { ...env, ...extra },
    stdio: "inherit",
  });
let running;
async function start(dir) {
  const listener = net.createServer();
  await new Promise((resolve, reject) =>
    listener.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  running = dir;
  ctl(
    "start",
    "-w",
    "-t",
    "30",
    "-D",
    dir,
    "-l",
    path.join(scratch, path.basename(dir) + ".log"),
    "-o",
    "-h 127.0.0.1 -p " + port,
  );
  return {
    DATABASE_URL:
      "postgresql://postgres@127.0.0.1:" + port + "/postgres?schema=farm",
    FARM_TEST_DIR: dir,
  };
}
function stop() {
  if (running) {
    ctl("stop", "-w", "-m", "fast", "-D", running);
    running = undefined;
  }
}
const worker = (mode, configuration) =>
  run(
    [
      "--import",
      "tsx",
      path.join(__dirname, "local-postgres-worker.cjs"),
      mode,
    ],
    configuration,
  );
(async () => {
  try {
    execFileSync(
      path.join(bin, "initdb.exe"),
      [
        "-D",
        source,
        "-U",
        "postgres",
        "--encoding=UTF8",
        "--locale=C",
        "--auth=trust",
      ],
      { cwd: scratch, env, stdio: "inherit" },
    );
    fs.writeFileSync(
      path.join(source, "pg_hba.conf"),
      "host postgres postgres 127.0.0.1/32 trust\n",
    );
    const config = await start(source);
    worker("empty", config);
    run(
      [
        "node_modules/prisma/build/index.js",
        "migrate",
        "deploy",
        "--schema",
        "prisma/schema.prisma",
      ],
      config,
    );
    worker("save", config);
    stop();
    fs.cpSync(source, snapshot, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    fs.cpSync(snapshot, restore, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    worker("restore", await start(restore));
    if (process.argv.includes("--login")) {
      stop();
      const login = path.join(scratch, "login");
      execFileSync(path.join(bin, "initdb.exe"), [
        "-D", login, "-U", "postgres", "--encoding=UTF8", "--locale=C", "--auth=trust",
      ], { cwd: scratch, env, stdio: "ignore" });
      const limited = process.argv.includes("--limited");
      fs.writeFileSync(path.join(login, "pg_hba.conf"),
        "host postgres postgres 127.0.0.1/32 trust\n" +
        (limited ? "host postgres farm_app 127.0.0.1/32 scram-sha-256\n" : ""));
      const local = await start(login);
      worker("login-empty", { ...local, FARM_TEST_BASELINE: limited ? "1" : "0" });
      run(["node_modules/prisma/build/index.js", "migrate", "deploy",
        "--schema", "prisma/schema.prisma"], local);
      worker("login", { ...local, FARM_TEST_LIMITED: limited ? "1" : "0" });
    }
  } finally {
    stop();
    assert.equal(path.dirname(scratch), os.tmpdir());
    assert(path.basename(scratch).startsWith("farm-synthetic-"));
    // initdb creates Windows ACLs that may require native recursive removal.
    execFileSync(
      path.join(
        env.SystemRoot,
        "System32/WindowsPowerShell/v1.0/powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$ErrorActionPreference='Stop'; $p=(Resolve-Path -LiteralPath $env:FARM_SCRATCH).Path; if ((Split-Path $p -Parent) -ne ([IO.Path]::GetTempPath()).TrimEnd('\\') -or (Split-Path $p -Leaf) -notmatch '^farm-synthetic-[a-zA-Z0-9]+$') { throw 'Unexpected test path' }; Remove-Item -LiteralPath $p -Recurse -Force",
      ],
      { cwd: root, env: { ...env, FARM_SCRATCH: scratch }, stdio: "inherit" },
    );
    assert(!fs.existsSync(scratch));
    console.log("Closed test cluster and removed temporary files.");
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
