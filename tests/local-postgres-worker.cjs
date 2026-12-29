const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
const { PrismaClient } = require("@prisma/client");
const { farmHandlers } = require("../lib/handlers.ts");
const {
  encryptArchive,
  decryptArchive,
  replaceArchive,
  tables,
} = require("../lib/backup.ts");
const mode = process.argv[2],
  directory = process.env.FARM_TEST_DIR;
const target = new URL(process.env.DATABASE_URL);
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.pathname, "/postgres");
assert.equal(target.password, "");
assert.equal(target.search, "?schema=farm");
assert(path.basename(path.dirname(directory)).startsWith("farm-synthetic-"));
assert.equal(
  path.basename(directory),
  mode.startsWith("login") ? "login" : mode === "restore" ? "restore" : "source",
);
async function main() {
  const client = new Client({ connectionString: target.href, ssl: false });
  await client.connect();
  try {
    const {
      rows: [info],
    } = await client.query(
      "SELECT current_setting('data_directory') AS dir, current_setting('listen_addresses') AS addr, inet_server_addr()::text AS ip, inet_server_port() AS port, current_database() AS db, current_user AS actor",
    );
    assert.equal(fs.realpathSync(info.dir), fs.realpathSync(directory));
    assert.equal(info.addr, "127.0.0.1");
    assert.equal(info.ip, "127.0.0.1/32");
    assert.equal(info.port, +target.port);
    assert.equal(info.db, "postgres");
    assert.equal(info.actor, "postgres");
    const publicTables = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public'",
    );
    assert.equal(publicTables.rowCount, 0);
    const { rows } = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='farm'",
    );
    console.log(
      "Verified isolated " +
        mode +
        " target on 127.0.0.1:" +
        info.port +
        ", public tables=0, farm tables=" +
        rows.length,
    );
    if (mode === "empty" || mode === "login-empty") {
      assert.equal(rows.length, 0);
      if (mode === "login-empty" && process.env.FARM_TEST_BASELINE === "1") {
        await client.query("CREATE SCHEMA farm");
        await client.query("SET search_path TO farm");
        await client.query(fs.readFileSync("prisma/migrations/0001_initial/migration.sql", "utf8"));
        const owner = new PrismaClient();
        try {
          await require("../scripts/farm-schema.cjs")(owner, target.href, true);
            await owner.$disconnect();
            await owner.$connect();
            await require("../scripts/farm-schema.cjs")(owner, target.href, true);
            await assert.rejects(require("../scripts/farm-schema.cjs")({
              $queryRawUnsafe: async sql => sql.includes("to_regclass") ?
                [{ total: 19, tracked: true }] :
                [{ migration_name: "0001_initial", finished_at: new Date(), checksum: "wrong" }],
            }, target.href, true), /Migration verification failed/);
          console.log("Initial schema verified and baselined.");
        } finally { await owner.$disconnect(); }
      }
      return;
    }
    assert.equal(rows.length, 19);
    const migrations = await client.query(
      "SELECT migration_name,finished_at FROM farm._prisma_migrations WHERE rolled_back_at IS NULL",
    );
    assert.equal(migrations.rowCount, 1);
    assert.equal(migrations.rows[0].migration_name, "0001_initial");
    assert(migrations.rows[0].finished_at);
  } finally {
    await client.end();
  }
  const db = new PrismaClient();
  try {
    if (mode === "login") {
      await require("./local-login.cjs")(db);
      return;
    }
    const actor = {
      id: "synthetic-test-actor",
      name: "Synthetic operator",
      role: "Accountant",
    };
    const ids = [1, 2].map((n) => "00000000-0000-4000-8000-00000000000" + n);
    const expenses = () =>
      db.expenseTransaction.findMany({ orderBy: { id: "asc" } });
    if (mode === "save") {
      const { allowLogin } = require("../lib/login.ts");
      assert.equal(await allowLogin(db, "synthetic-operator"), true);
      assert.equal(
        await db.settings.count({ where: { id: { startsWith: "auth:" } } }),
        2,
      );
      await db.settings.deleteMany({ where: { id: { startsWith: "auth:" } } });
      console.log("Login throttling verified in farm schema.");
      // Nonfunctional hash placeholder. No password, token, DB role or login is provisioned.
      await db.user.create({ data: { ...actor, hash: "!unusable!" } });
      await db.supplier.create({
        data: {
          id: "synthetic-supplier",
          name: "Synthetic supplier",
          address: "",
          phone: "",
          opening: 0,
          terms: "",
          notes: "",
        },
      });
      const handler = farmHandlers(
        db,
        async () => actor,
        () => {
          throw Error("No login credentials");
        },
      );
      const save = (i, revision) =>
        handler(
          new Request("http://127.0.0.1:3000/api/farm", {
            method: "POST",
            headers: {
              host: "127.0.0.1:3000",
              origin: "http://127.0.0.1:3000",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              action: "save",
              k: "expenses",
              revision,
              rows: [
                {
                  id: ids[i],
                  date: "2026-01-02",
                  category: "Packaging",
                  vendor: "Synthetic supplier",
                  bill: "TEST-" + i,
                  description: "Synthetic boxes",
                  qty: "2",
                  rate: String(10 + i),
                  treatment: "Operating",
                },
              ],
            }),
          }),
        );
      const responses = await Promise.all([save(0, 0), save(1, 0)]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      const loser = responses.findIndex((r) => r.status === 409);
      assert.match(await responses[loser].text(), /Records changed/);
      assert.equal(await db.expenseTransaction.count(), 1);
      assert.equal(await db.auditLog.count(), 1);
      const latest = await db.auditLog.findFirst({ orderBy: { id: "desc" } });
      assert.equal((await save(loser, latest.id)).status, 200);
      const saved = await expenses();
      const revision = (
        await db.auditLog.findFirst({ orderBy: { id: "desc" } })
      ).id;
      const invalid = await handler(
        new Request("http://127.0.0.1:3000/api/farm", {
          method: "POST",
          headers: {
            host: "127.0.0.1:3000",
            origin: "http://127.0.0.1:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            action: "save",
            k: "expenses",
            revision,
            rows: saved.map((r, i) => ({
              ...Object.fromEntries(
                Object.entries(r).map(([key, value]) => [
                  key,
                  String(value ?? ""),
                ]),
              ),
              description: "Uncommitted change",
              vendor: i === 0 ? "Synthetic supplier" : "Missing test supplier",
            })),
          }),
        }),
      );
      assert.equal(invalid.status, 409);
      assert.match(await invalid.text(), /linked to other entries/);
      assert.deepEqual(await expenses(), saved);
      assert.equal(await db.auditLog.count(), 2);
      console.log(
        "Foreign-key failure on second edit rolled back the first edit and left the audit log unchanged.",
      );
      console.log(
        "Concurrent revision 0: one committed, one stale write rejected; retry committed.",
      );
    }
    const rows = await expenses();
    assert.deepEqual(
      rows.map((r) => r.id),
      ids,
    );
    assert.deepEqual(
      rows.map((r) => Number(r.amount)),
      [20, 22],
    );
    assert.equal(await db.auditLog.count(), 2);
    assert.equal(await db.user.count(), 1);
    const postedJournals=async()=> (await db.settings.findMany({where:{id:{startsWith:"ledger:JV-"}},orderBy:{id:"asc"}})).map(v=>v.value)
    const savedJournals=await postedJournals()
    assert.equal(savedJournals.length,2)
    assert.deepEqual(savedJournals.map(j=>j.source).sort(),ids.map(id=>"expenses:"+id).sort())
    if (mode === "restore") {
      console.log(
        "Cold backup restored independently: migration, synthetic actor, two audit events and both expenses totaling 42 verified.",
      );
      const data = {};
      for (const table of tables) data[table] = await db[table].findMany();
      const vector = Uint8Array.from({ length: 32 }, (_, i) => i);
      const blob = encryptArchive(JSON.stringify(data), vector);
      const inconsistent = decryptArchive(blob, vector);
      inconsistent.expenseTransaction[1].vendor = "Missing test supplier";
      await assert.rejects(
        db.$transaction((t) => replaceArchive(t, inconsistent)),
        (e) => e.code === "P2003",
      );
      assert.deepEqual(await expenses(), rows);
      assert.equal(await db.supplier.count(), 1);
      assert.equal(await db.auditLog.count(), 2);
      console.log(
        "Failed restore rolled back its deletions and preserved both original expense rows.",
      );
      await db.expenseTransaction.deleteMany();
      assert.equal(await db.expenseTransaction.count(), 0);
      await db.$transaction((t) =>
        replaceArchive(t, decryptArchive(blob, vector)),
      );
      assert.deepEqual(await expenses(), rows);
      assert.equal(await db.auditLog.count(), 2);
      console.log(
        "Application archive round trip restored complete expense rows using public test vector.",
      );assert.deepEqual(await postedJournals(),savedJournals);console.log("Both source-linked journals persisted through cold restore and archive replacement.")
      const { copyFarm } = require("../scripts/farm-copy.cjs");
      const destination = new PrismaClient();
      try {
        await destination.$executeRawUnsafe("CREATE SCHEMA synthetic_copy");
        const sql = fs.readFileSync("prisma/migrations/0001_initial/migration.sql", "utf8");
        await destination.$transaction(async tx => {
          await tx.$executeRawUnsafe("SET LOCAL search_path TO synthetic_copy");
          for (const statement of sql.split(";").slice(1))
            if (statement.trim()) await tx.$executeRawUnsafe(statement);
        });
        const copy = finish => copyFarm(db, destination, finish, "synthetic_copy");
        await assert.rejects(copy(() => { throw Error("test rollback"); }), /test rollback/);
        await copy(() => {});
        await assert.rejects(copy(() => {}), /transfer check failed/);
        const [row] = await destination.$queryRawUnsafe(
          'SELECT nextval(\'synthetic_copy."AuditLog_id_seq"\') AS next');
        assert.equal(row.next, 3n);
        console.log("Farm transfer verified, including rollback, sequence and overwrite refusal.");
      } finally { await destination.$disconnect(); }
    }
  } finally {
    await db.$disconnect();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
