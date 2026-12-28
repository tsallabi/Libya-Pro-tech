/* يضع ختم بناء واحداً على كل الصفحات ويعلّق به روابط الكود (app.js / style.css / boot.js / print.css)
   حتى لا يبقى متصفّح الزائر على نسخة قديمة بعد النشر. يُشغَّل قبل كل دفع:  node scripts/stamp.mjs */
import fs from "fs";

const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const pages = ["index.html", "banks.html", "government.html", "business.html", "marketing.html", "academy.html", "profile.html", "404.html", "admin.html"]
  .concat(fs.existsSync("cases") ? fs.readdirSync("cases").filter(f => f.endsWith(".html")).map(f => "cases/" + f) : [])
  .concat(fs.existsSync("en") ? fs.readdirSync("en", { recursive: true }).filter(f => f.endsWith(".html")).map(f => "en/" + f) : []);
const assets = ["app.js", "style.css", "boot.js", "print.css", "track.js", "engage.js", "i18n-en.js", "admin.js", "admin.css", "academy.js", "admin-academy.js", "admin-ai.js"];

for (const f of pages) {
  if (!fs.existsSync(f)) continue;
  let s = fs.readFileSync(f, "utf8");
  s = s.replace(/<meta name="build" content="[^"]*">/,
                `<meta name="build" content="${stamp}">`);
  for (const a of assets) {
    s = s.replace(new RegExp(`(assets/${a.replace(".", "\\.")})(\\?v=[0-9]+)?`, "g"), `$1?v=${stamp}`);
  }
  fs.writeFileSync(f, s);
}
console.log("build stamp:", stamp);
