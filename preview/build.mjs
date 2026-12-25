import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
const dir = "demo/public/";
const bundle = await build({
  entryPoints: ["preview/entry.tsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  outfile: dir + "app.js",
  loader: { ".woff2": "file" },
  metafile: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const file of Object.keys(bundle.metafile.inputs)) {
  if (
    !file.startsWith("node_modules/") &&
    ![
      "lib/farm.ts",
      "lib/reports.ts",
      "app/dashboard.tsx",
      "app/context.tsx",
      "preview/entry.tsx",
    ].includes(file)
  )
    throw Error(file);
}
if (fs.readFileSync(dir + "app.js", "utf8").includes("/api/"))
  throw Error("API reference in demo");
const from = path.resolve("app/style.css");
const css = await postcss([tailwind()]).process(
  fs
    .readFileSync(from, "utf8")
    .replace('"tailwindcss";', '"tailwindcss" source(none);'),
  { from },
);
fs.writeFileSync(dir + "style.css", css.css);
for (const file of ["logo.png", "farm.svg"])
  fs.copyFileSync("public/" + file, dir + file);
fs.writeFileSync(
  dir + "index.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mahadev Mushroom Farm | Demo</title><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/app.js"></script></html>',
);
