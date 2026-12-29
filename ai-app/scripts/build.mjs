/* يبني التطبيق إلى مجلد /ai/ في جذر الموقع. الموقع يُنشر دون خطوة بناء، لذلك يُحفظ الناتج في المستودع. */
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(app, '..', 'ai');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'lessons'), { recursive: true });
cpSync(join(app, 'static'), out, { recursive: true });

const r = await build({
  absWorkingDir: app,
  entryPoints: ['src/main.tsx'],
  bundle: true, minify: true, format: 'esm', target: ['es2022', 'safari17.5'], jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  external: ['/assets/fonts/*'],
  outdir: join(out, 'assets'), entryNames: '[name]-[hash]', assetNames: '[name]-[hash]', publicPath: '/ai/assets',
  metafile: true, legalComments: 'none',
});
const files = Object.keys(r.metafile.outputs).map((f) => basename(f));
const js = files.find((f) => f.endsWith('.js'));
const css = files.find((f) => f.endsWith('.css'));

// عناوين الصفحات من ملف الدروس نفسه
const tmp = join(app, 'node_modules', '.lessons.mjs');
await build({ absWorkingDir: app, entryPoints: ['src/content/lessons.ts'], bundle: true, format: 'esm', outfile: tmp });
const { LESSONS } = await import(pathToFileURL(tmp).href);

const APP = 'ليبيا برو AI';
const ABOUT = 'دروس قصيرة بالعربية تعلّمك استخدام الذكاء الاصطناعي، وكل درس ينتهي بتجربة داخل الدردشة.';
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const page = (file, title, about = ABOUT, intro = '') => writeFileSync(join(out, file), `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title ? `${title} | ${APP}` : APP)}</title>
<meta name="description" content="${esc(about)}">
<meta name="theme-color" content="#f3f5f9">
<meta name="format-detection" content="telephone=no">
<link rel="icon" href="/ai/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/ai/apple-icon.png">
<link rel="manifest" href="/ai/manifest.webmanifest">
<link rel="preload" href="/assets/fonts/cairo-arabic-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/ai/assets/${css}">
<script src="/ai/old.js"></script>${intro && '\n<script src="/ai/intro.js"></script>'}
<script type="module" src="/ai/assets/${js}"></script>
</head>
<body>${intro}
<div id="root"><p class="boot">${APP}، جارٍ الفتح…</p></div>
<noscript><p class="boot">يحتاج التطبيق إلى تفعيل JavaScript في المتصفح.</p></noscript>
</body>
</html>
`);
// شاشة الدخول: اسم التطبيق ثم اسم الشركة وعنوان الموقع. static/intro.js يعرضها مرة عند كل فتح
page('index.html', '', ABOUT, `
<div class="intro" id="intro" aria-hidden="true"><div>
${readFileSync(join(app, 'static', 'icon.svg'), 'utf8').trim()}
<b>${APP}</b><span>تعلّم الذكاء الاصطناعي بالعربية</span>
<i></i><strong>ليبيا برو للتقنية</strong><small dir="ltr">libyaprotech.com</small>
</div></div>`);
page('lessons.html', 'الدروس');
page('chat.html', 'الدردشة');
page('me.html', 'حسابي');
page('subscribe.html', 'الاشتراك');
page('register.html', 'التسجيل');
page('404.html', 'الصفحة غير موجودة');
for (const l of LESSONS) page(`lessons/${l.slug}.html`, l.title, l.idea[0]);
// دوال الخادم مع مكتبة Claude في ملف واحد، لأن الموقع يُنشر دون npm install
await build({
  absWorkingDir: app, entryPoints: ['src/server/index.ts'], bundle: true, format: 'esm', target: 'es2022', platform: 'neutral',
  mainFields: ['module', 'main'], conditions: ['workerd', 'worker', 'import'], external: ['node:*'], minifySyntax: true, minifyWhitespace: true, legalComments: 'none',
  banner: { js: '/* ملف مُولّد: لا تعدّله. المصدر ai-app/src/server ثم npm run build */' },
  outfile: join(app, '..', 'functions', '_ai.js'),
});
console.log(`ai/: ${files.length} assets, ${7 + LESSONS.length} pages, js ${Math.round(r.metafile.outputs[Object.keys(r.metafile.outputs).find((f) => f.endsWith('.js'))].bytes / 1024)} KB`);
