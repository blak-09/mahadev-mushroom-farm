// Opt-in only. No CLI URL, no owner credentials and no automatic setup.
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const ref = "ijdkddzqjpvxgrlzuvlb";
let phase = "preflight";
function verify(ok) { if (!ok) throw Error(); }

async function main() {
  process.chdir(path.resolve(__dirname, ".."));
  verify(process.platform === "win32" && process.argv[2] === "--farm-only" &&
    !process.env.CI && !process.env.VERCEL && !process.env.NETLIFY);
  for (const dir of [".", "prisma"])
    verify(!fs.readdirSync(dir).some(n => /^\.env($|\.)/.test(n)));
  for (const k of Object.keys(process.env))
    if (!/^(systemroot|windir|path|temp|tmp|comspec|pathext|systemdrive|username|localappdata|userprofile|appdata)$/i.test(k))
      delete process.env[k];
  require("tsx/cjs");
  const { PrismaClient } = require("@prisma/client");
  const { farmSessionTarget, prismaConnection } = require("../lib/supabase.ts");
  const vault = path.join(process.env.LOCALAPPDATA, "MahadevFarm", ref, "runtime.dpapi");
  const url = new URL("postgresql://aws-0-eu-central-1.pooler.supabase.com:5432/postgres");
  url.username = "farm_app." + ref;
  url.search = "schema=farm&sslmode=require&sslaccept=strict&connection_limit=1&connect_timeout=15";
  phase = "Windows saved Farm connection";
  const saved = require("../scripts/farm-vault.cjs")(fs.readFileSync(vault, "utf8"), true);
  const { rolePassword } = JSON.parse(saved);
  verify(/^[a-f0-9]{64}$/.test(rolePassword));
  url.password = rolePassword;
  verify(farmSessionTarget(url));
  const db = new PrismaClient({ datasourceUrl: prismaConnection(url.href), log: [] });
  const id = randomUUID(), name = "Synthetic-" + id;
  const rollback = new Error();
  let attempted = false;
  try {
    phase = "TLS and database identity";
    const [meta] = await db.$queryRaw`SELECT current_user::text AS actor,
      current_database()::text AS db, current_schema()::text AS schema,
      has_schema_privilege('anon','farm','USAGE') OR
      has_schema_privilege('authenticated','farm','USAGE') OR
      has_schema_privilege(current_user,'farm','CREATE') AS unsafe`;
    verify(meta.actor === "farm_app" && meta.db === "postgres" && meta.schema === "farm" && !meta.unsafe);
    phase = "farm tables";
    const tables = await db.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='farm'
      AND tablename <> '_prisma_migrations' AND has_table_privilege(current_user,
      format('%I.%I',schemaname,tablename),'SELECT')`;
    const names = Array.from(fs.readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+) /gm), m => m[1]);
    verify(names.length === 18 && tables.length === 18 && names.every(n => tables.some(t => t.tablename === n)));
    console.log("TLS, restricted farm_app, private farm schema, 18 model table names verified.");
    phase = "isolated transaction";
    try {
      await db.$transaction(async tx => {
        // Hold the normal read lock until rollback, excluding concurrent table rewrites.
        verify(await tx.room.count({ where: { OR: [{ id }, { name }] } }) === 0);
        const [guard] = await tx.$queryRaw`SELECT relkind = 'r' AND NOT relhasrules AND NOT relrowsecurity
          AND NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid=c.oid AND NOT tgisinternal)
          AND NOT EXISTS (SELECT FROM pg_attrdef WHERE adrelid=c.oid AND pg_get_expr(adbin,adrelid) LIKE '%nextval%')
          AS safe FROM pg_class c WHERE oid='farm."Room"'::regclass`;
        verify(guard.safe);
        attempted = true;
        const now = new Date();
        await tx.room.create({data:{id,name,status:"Available",notes:"",createdAt:now,updatedAt:now},select:{id:true}});
        verify(await tx.room.count({where:{id,name,status:"Available"}}) === 1);
        await tx.room.update({where:{id}, data:{notes:"synthetic-only"},select:{id:true}});
        verify(await tx.room.count({where:{id,name,notes:"synthetic-only"}}) === 1);
        throw rollback;
      }, { timeout: 45000 });
      throw Error();
    } catch (e) {
      if (e !== rollback) throw e;
      console.log("Synthetic Room insert, read and update passed. Rollback requested.");
    } finally {
      if (attempted) {
        await db.$disconnect();
        verify(await db.room.count({where:{OR:[{id},{name}]}}) === 0);
        console.log("Fresh connection verified zero matching test rows.");
      }
    }
  } finally { await db.$disconnect(); }
}
main().catch(e => {
  console.error("Stopped at " + phase, /^P\d{4}$/.test(e?.code) ? e.code : "");
  process.exitCode = 1;
});
