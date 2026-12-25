import http from "node:http";
import fs from "node:fs";
const dir = "demo/public/";
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  png: "image/png",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};
const headers = JSON.parse(fs.readFileSync("vercel.json")).headers[0].headers;
http
  .createServer((req, res) => {
    const file = req.url === "/" ? "index.html" : req.url.slice(1);
    if (
      !/^[\w.-]+\.(js|html|css|png|svg|woff2)$/.test(file) ||
      !fs.existsSync(dir + file)
    )
      return res.writeHead(404).end();
    for (const { key, value } of headers) res.setHeader(key, value);
    res.setHeader("Content-Type", types[file.split(".").pop()]);
    fs.createReadStream(dir + file).pipe(res);
  })
  .listen(4173, "127.0.0.1");
