// Static checks. No environment file, database, credential generation or deployment.
import { build } from "esbuild";
import { readFileSync, readdirSync, existsSync, realpathSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import path from "node:path";
const text = (p) => readFileSync(p, "utf8");
const pkg = JSON.parse(text("package.json"));
const lock = JSON.parse(text("package-lock.json"));
for (const section of [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "engines",
])
  assert.deepEqual(pkg[section], lock.packages[""][section]);
assert(
  !Object.keys(lock.packages).some((p) =>
    p.startsWith("node_modules/@embedded-postgres/linux"),
  ),
);
assert(!/db push|migrate|seed|launch|db\.mjs/.test(pkg.scripts.build));
assert(
  pkg.scripts.build.includes("prisma generate") &&
    pkg.scripts.build.includes("bundle.mjs"),
);
const rules = text(".vercelignore")
  .trim()
  .split(/\r?\n/)
  .filter((r) => r && !r.endsWith("/"));
const allowed = (file) =>
  rules.reduce(
    (open, rule) =>
      path.posix.matchesGlob(file, rule.replace(/^!/, ""))
        ? rule.startsWith("!")
        : open,
    false,
  );
for (const file of [
  ".env.local",
  "farm.env",
  ".next/server/app/page.js",
  "local/data.json",
  "test-results/sales.png",
  "tests/access.test.ts",
  "scripts/admin.ts",
  "scripts/admin-policy.ts",
  "prisma/migrations/0001_initial/migration.sql",
  "private.sql",
  "db.mjs",
  "public/private.pdf",
  "public/database.xlsx",
  "app/.env.production",
  "lib/secret.key",
  ".vercel/project.json",
])
  assert(!allowed(file), file);
const config = JSON.parse(text("vercel.json"));
assert.equal(config.git.deploymentEnabled["backend/postgres-checks"], false);
assert.equal(config.env, undefined);
const files = [
  "vercel.json",
  "prisma/supabase-ca.crt",
  "auth.ts",
  "next.config.mjs",
  "postcss.config.mjs",
  "bundle.mjs",
  "prisma/schema.prisma",
  "package.json",
  "package-lock.json",
  ".npmrc",
  "tsconfig.json",
  "public/logo.png",
  "public/farm.svg",
  ...["app", "lib"].flatMap((d) =>
    readdirSync(d, { recursive: true, withFileTypes: true })
      .filter((x) => {
        // OneDrive can report regular source files as reparse points.
        const file = path.join(x.parentPath, x.name);
        assert.equal(realpathSync(file), path.join(realpathSync("."), file));
        return statSync(file).isFile();
      })
      .map((x) =>
        path
          .relative(".", path.join(x.parentPath, x.name))
          .split(path.sep)
          .join("/"),
      ),
  ),
];
assert(files.includes("app/api/farm/route.ts") && files.includes("lib/security.ts"));
for (const file of files) {
  assert(allowed(file) && existsSync(file), file);
  if (file.endsWith(".png")) continue;
  const s = text(file);
  assert(
    !/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s/]+:[^\s/]+@|NEXT_PUBLIC_(?:AUTH_SECRET|DATABASE_URL|FARM_BACKUP_KEY)|(?:AUTH_SECRET|DATABASE_URL|FARM_BACKUP_KEY)\s*=\s*['"][^'"]+['"]/.test(
      s,
    ),
    "Review sensitive pattern in " + file,
  );
}
console.log(
  "Lock roots, Linux exclusions, source patterns and approximate allowlist OK:",
  files.length,
  "files",
);
for (const [platform, entryPoints] of [
  ["browser", ["app/workspace.tsx", "app/login.tsx"]],
  ["node", ["app/api/farm/route.ts", "app/api/auth/[...nextauth]/route.ts"]],
]) {
  const result = await build({
    entryPoints,
    platform,
    bundle: true,
    write: false,
    outdir: "memory",
    packages: "external",
    metafile: true,
    format: "esm",
  });
  if (platform === "browser") {
    assert(
      !Object.keys(result.metafile.inputs).some((p) =>
        /lib\/(db|handlers|security|backup)\.ts|^auth\.ts/.test(p),
      ),
    );
    assert(
      !result.outputFiles.some((x) =>
        /AUTH_SECRET|FARM_BACKUP_KEY|DATABASE_URL/.test(x.text),
      ),
    );
  }
  console.log(platform, "application source bundle OK");
}
