/* يبني التطبيق إلى مجلد /ai/ في جذر الموقع. الموقع يُنشر دون خطوة بناء، لذلك يُحفظ الناتج في المستودع. */
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
  loader: { '.woff2': 'file' },
  outdir: join(out, 'assets'), entryNames: '[name]-[hash]', assetNames: '[name]-[hash]', publicPath: '/ai/assets',
  metafile: true, legalComments: 'none',
});
const files = Object.keys(r.metafile.outputs).map((f) => basename(f));
const js = files.find((f) => f.endsWith('.js'));
const css = files.find((f) => f.endsWith('.css'));
const font = files.find((f) => f.includes('arabic') && f.endsWith('.woff2'));

// عناوين الصفحات من ملف الدروس نفسه
const tmp = join(app, 'node_modules', '.lessons.mjs');
await build({ absWorkingDir: app, entryPoints: ['src/content/lessons.ts'], bundle: true, format: 'esm', outfile: tmp });
const { LESSONS } = await import(pathToFileURL(tmp).href);

const APP = 'ليبيا برو AI';
const ABOUT = 'دروس قصيرة بالعربية تعلّمك استخدام الذكاء الاصطناعي، وكل درس ينتهي بتجربة داخل الدردشة.';
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const page = (file, title, about = ABOUT) => writeFileSync(join(out, file), `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title ? `${title} | ${APP}` : APP)}</title>
<meta name="description" content="${esc(about)}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1820" media="(prefers-color-scheme: dark)">
<meta name="format-detection" content="telephone=no">
<link rel="icon" href="/ai/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/ai/apple-icon.png">
<link rel="manifest" href="/ai/manifest.webmanifest">
<link rel="preload" href="/ai/assets/${font}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/ai/assets/${css}">
<script type="module" src="/ai/assets/${js}"></script>
</head>
<body>
<div id="root"><p class="boot">${APP}، جارٍ الفتح…</p></div>
<noscript><p class="boot">يحتاج التطبيق إلى تفعيل JavaScript في المتصفح.</p></noscript>
</body>
</html>
`);
page('index.html', '');
page('lessons.html', 'الدروس');
page('chat.html', 'الدردشة');
page('me.html', 'حسابي');
page('subscribe.html', 'الاشتراك');
page('404.html', 'الصفحة غير موجودة');
for (const l of LESSONS) page(`lessons/${l.slug}.html`, l.title, l.idea[0]);
// دوال الخادم مع مكتبة Claude في ملف واحد، لأن الموقع يُنشر دون npm install
await build({
  absWorkingDir: app, entryPoints: ['src/server/index.ts'], bundle: true, format: 'esm', target: 'es2022', platform: 'neutral',
  mainFields: ['module', 'main'], conditions: ['workerd', 'worker', 'import'], external: ['node:*'], minifySyntax: true, minifyWhitespace: true, legalComments: 'none',
  banner: { js: '/* ملف مُولّد: لا تعدّله. المصدر ai-app/src/server ثم npm run build */' },
  outfile: join(app, '..', 'functions', '_ai.js'),
});
console.log(`ai/: ${files.length} assets, ${6 + LESSONS.length} pages, js ${Math.round(r.metafile.outputs[Object.keys(r.metafile.outputs).find((f) => f.endsWith('.js'))].bytes / 1024)} KB`);
