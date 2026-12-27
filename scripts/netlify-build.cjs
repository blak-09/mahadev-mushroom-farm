// Netlify builds on Linux. Include the Lambda engine as well as the build host's engine.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const schema = "prisma/netlify.generated.prisma";
const source = fs.readFileSync("prisma/schema.prisma", "utf8");
const engine = "rhel-openssl-3.0.x";
const generated = source.replace('provider = "prisma-client-js"',
  'provider = "prisma-client-js"\n binaryTargets = ["native", "' + engine + '"]');
if (generated === source || process.env.NETLIFY !== "true" || process.env.NETLIFY_DEV ||
    process.env.NETLIFY_PREVIEW_SERVER ||
    process.env.CONTEXT !== "production" || process.platform !== "linux")
  throw Error("Only Netlify production builds are enabled.");
// Build code and assets without database or authentication credentials.
for (const key of ["DATABASE_URL", "AUTH_SECRET", "AUTH_URL", "FARM_BACKUP_KEY"])
  delete process.env[key];
const run = (...args) => execFileSync(process.execPath, args, { stdio: "inherit" });
fs.writeFileSync(schema, generated, { flag: "wx" });
try {
  run("node_modules/prisma/build/index.js", "generate", "--schema", schema);
} finally {
  fs.unlinkSync(schema);
}
if (!fs.existsSync("node_modules/.prisma/client/libquery_engine-" + engine + ".so.node"))
  throw Error("Missing Prisma Lambda engine");
run("bundle.mjs");
run("node_modules/next/dist/bin/next", "build", "--webpack");
