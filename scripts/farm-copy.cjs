// Offline only. A repeatable, read-only snapshot. No dump files or record logging.
const { createHash } = require("node:crypto");
const names = ("User AuditLog Workbook SpreadsheetVersion Settings Report Attachment " +
  "Customer Supplier Room Batch Flush SalesTransaction ExpenseTransaction Payment " +
  "ProductionRecord InventoryTransaction AccountTransaction").split(" ");
const options = { timeout: 300000, isolationLevel: "RepeatableRead" };
function check(ok) { if (!ok) throw Error("Farm transfer check failed"); }

async function fingerprint(tx, schema, destination) {
  check(["farm", "synthetic_copy"].includes(schema));
  const hash = createHash("sha256");
  for (const name of names) {
    hash.update(name);
    const table = schema + '."' + name + '"';
    // Preserve JSON numbers, timestamps, decimals and bytea as Postgres text.
    for (let offset = 0; ; offset += 32) {
      const rows = await tx.$queryRawUnsafe(
        'SELECT row_to_json(t)::text AS payload FROM ' + table +
        ' AS t ORDER BY id::text COLLATE "C" LIMIT 32 OFFSET ' + offset);
      if (!rows.length) break;
      const payload = "[" + rows.map(r => r.payload).join(",") + "]";
      hash.update(payload);
      if (destination) {
        const n = await destination.tx.$executeRawUnsafe(
          "INSERT INTO " + destination.schema + '."' + name +
          '" SELECT * FROM json_populate_recordset(NULL::' +
          destination.schema + '."' + name + '", $1::json)', payload);
        check(n === rows.length);
      }
      if (rows.length < 32) break;
    }
  }
  return hash.digest("hex");
}
async function copyFarm(source, target, finish, schema = "farm") {
  check(["farm", "synthetic_copy"].includes(schema));
  const digest = await target.$transaction(async tx => {
    const relations = names.map(n => schema + '."' + n + '"');
    await tx.$executeRawUnsafe("LOCK TABLE " + relations.join(",") + " IN ACCESS EXCLUSIVE MODE NOWAIT");
    const [meta] = await tx.$queryRawUnsafe("SELECT NOT EXISTS (" +
      relations.map(t => "SELECT 1 FROM " + t).join(" UNION ALL ") + ") AS empty");
    check(meta.empty);
    const expected = await source.$transaction(async from => {
      await from.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      return fingerprint(from, "farm", { tx, schema });
    }, options);
    check(expected === await fingerprint(tx, schema));
    // Transactional sequence reset, including the empty audit case.
    const [audit] = await tx.$queryRawUnsafe('SELECT coalesce(max(id),0)::bigint + 1 AS next FROM ' +
      schema + '."AuditLog"');
    check(audit.next > 0n && audit.next <= 2147483647n);
    await tx.$executeRawUnsafe('ALTER SEQUENCE ' + schema + '."AuditLog_id_seq" RESTART WITH ' + audit.next);
    await finish(tx);
    check(expected === await fingerprint(source, "farm"));
    return expected;
  }, options);
  check(digest === await fingerprint(target, schema));
  return digest;
}
module.exports = { copyFarm, fingerprint, check };
