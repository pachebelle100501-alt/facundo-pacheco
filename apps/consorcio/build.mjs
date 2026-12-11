// Arma dist/: un index.html con CSS y JS incluidos y minificados.
// Uso: node build.mjs   (requiere npx terser)
import fs from "fs"; import { execSync } from "child_process";
const W = "web/", D = "dist/";
fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(D + "all.js", ["config.js", "app.js", "excel.js"].map(f => fs.readFileSync(W + f, "utf8")).join("\n"));
execSync(`npx --yes terser ${D}all.js -c -m -o ${D}all.min.js`);
const css = fs.readFileSync(W + "app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "").replace(/\s*([{};:,])\s*/g, "$1");
let h = fs.readFileSync(W + "index.html", "utf8")
  .replace(`<link rel="stylesheet" href="app.css">`, () => `<style>${css}</style>`)
  .replace(/<script src="config.js"><\/script>\s*<script src="app.js"><\/script>\s*<script src="excel.js"><\/script>/, () => `<script>${fs.readFileSync(D + "all.min.js", "utf8").replace(/<\/script/gi, "<\\/script")}</script>`);
if (h.includes('src="app.js"')) throw new Error("No se pudo incluir el JS");
fs.writeFileSync(D + "index.html", h);
for (const f of ["manifest.webmanifest", "icon.svg"]) fs.copyFileSync(W + f, D + f);
fs.rmSync(D + "all.js"); fs.rmSync(D + "all.min.js");
console.log("dist/index.html", h.length, "bytes");
