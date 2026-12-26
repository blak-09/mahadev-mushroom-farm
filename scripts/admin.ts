// Operator-only utility. Does not run in the application or during builds.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { PrismaClient } from "@prisma/client";
import { prismaConnection } from "../lib/supabase";
import { adminTarget, applyAdmin } from "./admin-policy";
async function run() {
  const args = process.argv.slice(2),
    action = args[0];
  if (
    args.length !== 2 ||
    args[1] !== "--apply" ||
    !["bootstrap", "recover"].includes(action) ||
    !process.stdin.isTTY ||
    !process.stdout.isTTY ||
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.CI ||
    !process.env.DATABASE_URL
  )
    throw Error();
  const target = adminTarget(process.env.DATABASE_URL);
  const label = target.host + "/" + target.database + "/" + target.schema;
  let mute = false;
  const terminal = createInterface({
    input: process.stdin,
    terminal: true,
    historySize: 0,
    output: new Writable({
      write(chunk, _, done) {
        if (!mute) process.stdout.write(chunk);
        done();
      },
    }),
  });
  const abort = new AbortController();
  terminal.on("SIGINT", () => abort.abort());
  async function ask(prompt: string, hidden = false) {
    process.stdout.write(prompt);
    mute = hidden;
    try {
      return await terminal.question("", { signal: abort.signal });
    } finally {
      mute = false;
      if (hidden) process.stdout.write("\n");
    }
  }
  try {
    const operator = await ask("Authorized operator reference: ");
    const name = await ask("Administrator username (exact spelling): ");
    const confirmation = action + " " + name + " " + label;
    if (
      (await ask(
        "After verifying the target, type " + confirmation + " to continue: ",
      )) !== confirmation
    )
      throw Error();
    const pass = await ask("New password (16–128 characters): ", true);
    if ((await ask("Repeat new password: ", true)) !== pass) throw Error();
    const db = new PrismaClient({
      datasourceUrl: prismaConnection(process.env.DATABASE_URL),
      log: [],
    });
    try {
      await db.$transaction((t) =>
        applyAdmin(t, action, name, pass, target, operator),
      );
      console.log("Administrator operation committed and audited.");
    } finally {
      await db.$disconnect();
    }
  } finally {
    terminal.close();
  }
}
run().catch(() => {
  console.error(
    "Operation refused or failed. Verify operator approval, terminal, database, account state and inputs.",
  );
  process.exitCode = 1;
});
