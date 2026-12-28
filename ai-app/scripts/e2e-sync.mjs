/* حفظ المحادثات بين هاتف وكمبيوتر برمز واحد: npm run db:local ثم npm start ثم npm run e2e:sync */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const ROOT = 'http://localhost:3400';
const shots = new URL('../shots/', import.meta.url).pathname;
let bad = 0; const errs = [];
const ok = (t, v) => { if (!v) bad++; console.log(v ? '✓' : '✗', t); };
const b = await chromium.launch();
const open = async (w, h) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await c.addCookies([{ name: 'lp_lang', value: 'ar', url: ROOT }]);
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => errs.push(e.message)); return p;
};
const flat = async (p, t) => ok(`${t}: لا تمرير جانبي`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
const send = async (p, t, n) => { await p.fill('#msg', t); await p.click('form button:has-text("إرسال")'); await p.waitForFunction((k) => document.querySelectorAll('.ai').length === k && !document.querySelector('form button[type=button]'), n); };
const saved = (p) => p.waitForResponse((r) => r.url().endsWith('/api/ai/sync') && r.ok() && (r.request().postData() ?? '').includes('"data"'));
try {
  const a = await open(1280, 900);
  await a.goto(ROOT + '/admin'); await a.fill('[name=password]', 'local-only'); await a.click('#login-form button'); await a.waitForSelector('[data-tab=ai]', { state: 'visible' });
  const code = await a.evaluate(async () => (await (await fetch('/api/admin/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create', plan: 'm1', name: 'تجربة الحفظ' }) })).json()).code);
  const [ph, pc] = [await open(375, 740), await open(1280, 850)];
  await ph.goto(ROOT + '/ai/me'); await ph.waitForSelector('#code'); ok('المجاني لا يرى الحفظ', !(await ph.locator('text=فعّل الحفظ').count()));
  await ph.goto(ROOT + '/ai/chat'); await send(ph, 'سؤال من الهاتف قبل الاشتراك', 1);
  for (const p of [ph, pc]) { await p.goto(ROOT + '/ai/me'); await p.fill('#code', code); await p.click('.code button'); await p.waitForSelector('text=مشترك حتى'); }
  await ph.locator('text=فعّل الحفظ').scrollIntoViewIfNeeded(); await ph.screenshot({ path: shots + 'sync-off.png' }); await flat(ph, 'قبل التفعيل');
  await pc.goto(ROOT + '/ai/chat'); await pc.waitForSelector('#msg'); ok('دون تفعيل لا يظهر شيء على الكمبيوتر', !(await pc.locator('.convs li').count()));
  await ph.click('text=فعّل الحفظ'); await ph.waitForSelector('text=حُفظت محادثاتك'); await ph.screenshot({ path: shots + 'sync-on.png' }); await flat(ph, 'بعد التفعيل');
  await pc.goto(ROOT + '/ai/me'); await pc.click('text=فعّل الحفظ'); await pc.waitForSelector('text=حُفظت محادثاتك'); await pc.screenshot({ path: shots + 'sync-pc.png' }); await flat(pc, 'الكمبيوتر');
  await pc.click('.nav >> text=الدردشة'); await pc.click('.convs li a'); await pc.waitForSelector('.me'); ok('محادثة الهاتف ظهرت على الكمبيوتر كاملة', (await pc.locator('.me').innerText()).includes('سؤال من الهاتف') && (await pc.locator('.ai').count()) === 1);
  const s1 = saved(pc); await send(pc, 'متابعة من الكمبيوتر', 2); await s1; await pc.waitForTimeout(2500);
  await ph.goto(ROOT + '/ai/chat'); await ph.click('.past li a'); await ph.waitForFunction(() => document.querySelectorAll('.me').length === 2); ok('المتابعة ظهرت على الهاتف', (await ph.locator('.me').last().innerText()).includes('متابعة من الكمبيوتر')); await ph.screenshot({ path: shots + 'sync-chat.png' });
  await ph.goto(ROOT + '/ai/chat'); const s2 = saved(ph); await ph.click('.past li button'); await s2;
  await pc.reload(); await pc.waitForFunction(() => !document.querySelector('.convs li')); ok('الحذف من الهاتف وصل إلى الكمبيوتر', true);
  const s3 = saved(pc); await pc.goto(ROOT + '/ai/chat'); await send(pc, 'محادثة ثانية', 1); await s3; await pc.waitForTimeout(2000);
  await pc.goto(ROOT + '/ai/me'); await pc.click('text=إيقاف وحذف النسخ من الخادم'); await pc.waitForSelector('text=حُذفت النسخ من الخادم'); ok('حذف نسخ الخادم يوقف الحفظ', !!(await pc.locator('text=فعّل الحفظ').count()));
  await pc.goto(ROOT + '/ai/chat'); await pc.waitForSelector('.convs li'); ok('محادثات الجهاز باقية', (await pc.locator('.convs li').count()) === 1);
} catch (e) { bad++; console.log('✗ توقف:', e.message.slice(0, 500)); }
if (errs.length) { bad++; console.log('✗ أخطاء المتصفح', errs); }
console.log(bad ? `${bad} فشل` : 'حفظ المحادثات ناجح');
await b.close(); process.exit(bad ? 1 : 0);
