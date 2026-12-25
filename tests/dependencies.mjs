// Offline lock review. No npm registry access, advisory lookup, lifecycle scripts or credential files.
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import semver from "semver";
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const lock = json("package-lock.json").packages,
  root = lock[""];
const issues = [],
  deprecated = [],
  scripts = [],
  pre = [];
for (const [path, p] of Object.entries(lock)) {
  if (!path) continue;
  if (p.inBundle) {
    const i = path.lastIndexOf("/node_modules/"),
      parent = lock[path.slice(0, i)];
    assert(
      parent?.integrity?.startsWith("sha512-") &&
        parent.bundleDependencies.includes(
          path.slice(i + "/node_modules/".length),
        ),
      path,
    );
    continue;
  }
  if (
    !p.resolved?.startsWith("https://registry.npmjs.org/") ||
    !p.integrity?.startsWith("sha512-")
  )
    issues.push("Review source/integrity: " + path);
  if (p.hasInstallScript && !p.optional) scripts.push(path);
  if (p.deprecated) deprecated.push(path + " " + p.version);
}
for (const [name, range] of Object.entries({
  ...root.dependencies,
  ...root.devDependencies,
})) {
  const path = "node_modules/" + name;
  const p = lock[path];
  assert(semver.satisfies(p.version, range), name + " version mismatch");
  assert(
    existsSync(path + "/package.json") &&
      json(path + "/package.json").version === p.version,
    name + " installation mismatch",
  );
  if (p.engines?.node && !semver.satisfies(process.version, p.engines.node))
    issues.push("Node engine: " + name);
  if (semver.prerelease(p.version)) pre.push(name + " " + p.version);
  for (const [peer, wanted] of Object.entries(p.peerDependencies || {})) {
    const installed =
      lock[path + "/node_modules/" + peer] || lock["node_modules/" + peer];
    if (!installed && p.peerDependenciesMeta?.[peer]?.optional) continue;
    if (
      !installed ||
      !semver.satisfies(installed.version, wanted, { includePrerelease: true })
    )
      issues.push("Review peer " + name + " -> " + peer + " " + wanted);
  }
}
assert.equal(
  lock["node_modules/prisma"].version,
  lock["node_modules/@prisma/client"].version,
);
console.log(
  "Node",
  process.version,
  "direct dependencies checked:",
  Object.keys({ ...root.dependencies, ...root.devDependencies }).length,
  "lock entries:",
  Object.keys(lock).length - 1,
);
console.log("Prerelease direct packages:", pre.join(", "));
console.log("Deprecated lock entries:", deprecated.join(", "));
console.log("Required install hooks:", scripts.join(", "));
console.log("Compatibility / integrity review flags:", issues.length);
for (const issue of issues) console.log(issue);
console.log(
  "No current CVE feed queried. This is not a vulnerability clearance.",
);
if (issues.length) process.exitCode = 1;
