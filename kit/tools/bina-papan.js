// Jana apps-script/Papan.html: papan pemuka dalam satu fail untuk HtmlService Apps Script.
// Jalankan dari folder kit/:  node tools/bina-papan.js
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
let html = read("index.html");
const inline = (s) => s.replace(/<\/script/gi, "<\\/script");
html = html
  .replace('<link rel="stylesheet" href="style.css">', "<style>\n" + read("style.css") + "</style>")
  .replace('<script src="config.js"></script>',
    "<script>\n" + inline(read("config.js")) + "</script>\n" +
    "<script>window.ROSTER_KIT_DATA = <?!= dataJson ?>;</script>")
  .replace('<script src="app.js"></script>', "<script>\n" + inline(read("app.js")) + "</script>")
  .replace(/<meta name="viewport"[^>]*>\n/, "");
if (/<link rel="stylesheet" href="style.css">|src="(config|app)\.js"/.test(html)) throw new Error("Penggantian gagal");
html = "<!-- Fail ini dijana oleh tools/bina-papan.js. Jangan edit dengan tangan. -->\n" + html;
fs.writeFileSync(path.join(dir, "apps-script", "Papan.html"), html);
console.log("Ditulis apps-script/Papan.html (" + html.length + " aksara)");
