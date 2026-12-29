/* قسم التحميل في الصفحة الرئيسية للموقع وفي التطبيق: npm start ثم node scripts/e2e-download.mjs phone|desktop */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { statSync } from 'node:fs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const k = process.argv[2] ?? 'phone';
const ROOT = process.env.ROOT ?? 'http://localhost:3400';
const shots = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch();
const c = await b.newContext({ viewport: k === 'phone' ? { width: 375, height: 740 } : { width: 1280, height: 850 }, deviceScaleFactor: 2, acceptDownloads: true });
await c.addCookies([{ name: 'lp_lang', value: 'ar', url: ROOT }]);
await c.addInitScript(() => { if (!localStorage['libyapro.reg']) localStorage['libyapro.reg'] = 'later'; });
const p = await c.newPage(); p.setDefaultTimeout(12000);
let bad = 0; const ok = (t, v) => { if (!v) bad++; console.log(v ? '✓' : '✗', k, t); };
const size = statSync(new URL('../static/libyapro-ai.apk', import.meta.url)).size;
const get = async (sel, t) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); ok(`${t}: يُحمّل الملف كاملاً`, d.suggestedFilename() === 'libyapro-ai.apk' && statSync(await d.path()).size === size); };
try {
  for (const [lang, u] of [['ar', '/'], ['en', '/en/']]) {
    await p.goto(ROOT + u, { waitUntil: 'domcontentloaded' });
    if (await p.locator('text=/^(رفض|Decline|Reject)$/').count()) await p.locator('text=/^(رفض|Decline|Reject)$/').first().click();
    const s = p.locator('#ai-app'); await s.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
    for (const i of await s.locator('img').all()) { await i.scrollIntoViewIfNeeded(); await i.evaluate((e) => e.complete || new Promise((r) => { e.onload = e.onerror = r; })); }
    ok(`${lang}: الصور الست تظهر`, (await s.locator('img').evaluateAll((l) => l.filter((e) => e.naturalWidth === 720).length)) === 6);
    ok(`${lang}: لا تمرير جانبي`, await s.evaluate((e) => e.scrollWidth <= innerWidth && e.getBoundingClientRect().width <= innerWidth));
    ok(`${lang}: تحت المصحف مباشرة`, await p.evaluate(() => document.querySelector('#showcase').closest('section').nextElementSibling.id === 'ai-app'));
    await s.locator('.sc-strip').evaluate((e) => { e.scrollLeft = 0; for (const x of document.querySelectorAll('body *')) if (/fixed|sticky/.test(getComputedStyle(x).position)) x.style.visibility = 'hidden'; });
    await s.locator('.showcase').screenshot({ path: `${shots}get-${lang}-${k}.png` });
    await get('#ai-app [download]', lang);
    await p.click('#ai-app a[data-track="ai:open"]'); await p.waitForSelector('.today');
    if (lang === 'ar') {
      const t = await p.locator('#intro').innerText(); ok('شاشة الدخول: اسم التطبيق والشركة والموقع', await p.locator('#intro').isVisible() && ['ليبيا برو AI', 'ليبيا برو للتقنية', 'libyaprotech.com'].every((x) => t.includes(x)));
      await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${shots}intro-${k}.png` });
      await p.waitForSelector('#intro', { state: 'hidden' }); await p.reload(); await p.waitForSelector('.today'); ok('شاشة الدخول لا تتكرر في الجلسة نفسها', !(await p.locator('#intro').isVisible()));
    }
    ok(`${lang}: زر المتصفح يفتح التطبيق`, new URL(p.url()).pathname === '/ai/');
  }
  ok('الخط Cairo محمّل', await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.family === 'Cairo' && f.status === 'loaded'); }));
  await get('.get [download]', 'داخل التطبيق');
  await p.click('text=طريقة التثبيت'); await p.waitForSelector('#ai-app'); ok('طريقة التثبيت تفتح القسم', p.url().endsWith('/#ai-app'));
  const a = await c.request.get(ROOT + '/.well-known/assetlinks.json'); ok('إثبات الملكية منشور', (await a.json())[0].target.package_name === 'com.libyaprotech.ai');
  const h = await c.request.head(ROOT + '/ai/libyapro-ai.apk'); ok('نوع الملف صحيح', h.headers()['content-type'] === 'application/vnd.android.package-archive');
} catch (e) { bad++; console.log('✗', k, e.message.slice(0, 400)); }
await b.close(); process.exit(bad ? 1 : 0);
