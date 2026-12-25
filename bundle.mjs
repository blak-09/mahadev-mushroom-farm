import { build } from "esbuild";
import fs from "node:fs";
const presets = [
  "core",
  "sort",
  "filter",
  "find-replace",
  "conditional-formatting",
  "data-validation",
];
const imports = presets
  .map((p, i) => {
    const base = "@univerjs/preset-sheets-" + p;
    return (
      "import {UniverSheets" +
      p
        .split("-")
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join("") +
      "Preset as P" +
      i +
      '} from "' +
      base +
      '";import L' +
      i +
      ' from "' +
      base +
      '/locales/en-US";' +
      (fs.existsSync("node_modules/" + base + "/lib/index.css")
        ? 'import "' + base + '/lib/index.css";'
        : "")
    );
  })
  .join("\n");
await build({
  stdin: {
    contents:
      imports +
      `
import {createUniver,LocaleType,mergeLocales} from '@univerjs/presets'
window.openFarmSheet=(container,snapshot)=>{
 const {univerAPI,univer}=createUniver({locale:LocaleType.EN_US,locales:{[LocaleType.EN_US]:mergeLocales(L0,L1,L2,L3,L4,L5)},presets:[P0({container}),P1(),P2(),P3(),P4(),P5()]})
 const book=univerAPI.createWorkbook(snapshot)
 return {save:()=>book.save(),dispose:()=>univer.dispose()}
}`,
    resolveDir: process.cwd(),
  },
  write: !process.argv.includes("--check"),
  bundle: true,
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  outfile: "public/univer.js",
});
