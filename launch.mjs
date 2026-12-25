import { spawn } from "node:child_process";
import fs from "node:fs";
if (process.env.VERCEL) throw Error("Local launcher only");
await import("./db.mjs");
process.env.FARM_LOCAL = "1";
process.env.AUTH_URL = "http://127.0.0.1:3000";
if (!fs.existsSync("public/univer.js")) await import("./bundle.mjs");
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    ...process.argv.slice(2),
    "-H",
    "127.0.0.1",
  ],
  { stdio: "inherit", windowsHide: true },
);
child.on("exit", (code) => process.exit(code || 0));
