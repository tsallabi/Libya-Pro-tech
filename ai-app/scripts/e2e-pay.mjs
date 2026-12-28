/* مسار الدفع كاملاً مع بوابة بديلة محلية: npm run db:local ثم npm start ثم npm run e2e:pay */
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const ROOT = 'http://localhost:3400', SECRET = 'e2e-secret';
const shots = new URL('../shots/', import.meta.url).pathname;
let down = false, n = 0;
const jobs = {};
createServer((q, r) => {
  let b = ''; q.on('data', (c) => (b += c)); q.on('end', async () => {
    const u = new URL(q.url, 'http://x'), out = (v) => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(v));
    if (down) return r.writeHead(500).end('down');
    if (u.pathname.endsWith('/token')) return out({ data: { access_token: 't' } });
    if (u.pathname.endsWith('/create')) { const t = 'tok' + Date.now() + ++n; jobs[t] = JSON.parse(b); return out({ data: { token: t, payment_url: `http://127.0.0.1:3403/page/${t}` } }); }
    const [, kind, t] = u.pathname.split('/'), j = jobs[t];
    if (!j) return r.writeHead(404).end();
    if (kind === 'page') return r.writeHead(200, { 'content-type': 'text/html' }).end(`<h1>${j.amount} ${j.currency}</h1><a id=pay href=/ok/${t}>pay</a> <a id=cancel href="${j.cancel_url}">cancel</a>`);
    r.writeHead(302, { location: j.return_url }).end();
    await new Promise((f) => setTimeout(f, 2500)); // الإشعار يصل بعد عودة المشترك
    const raw = JSON.stringify({ event: 'payment.success', status: 'success', custom: j.custom, token: t, amount: j.amount });
    await fetch(j.webhook_url, { method: 'POST', body: raw, headers: { 'x-mypay-signature': createHmac('sha256', SECRET).update(raw).digest('hex') } });
  });
}).listen(3403);

let bad = 0;
const errs = [];
const ok = (t, v) => { if (!v) bad++; console.log(v ? '✓' : '✗', t); };
const b = await chromium.launch();
const open = async (w, h) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await c.addCookies([{ name: 'lp_lang', value: 'ar', url: ROOT }]);
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  return p;
};
const flat = async (p, t) => ok(`${t}: لا تمرير جانبي`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
try {
  const a = await open(1280, 900);
  await a.goto(ROOT + '/admin'); await a.fill('[name=password]', 'local-only'); await a.click('#login-form button'); await a.waitForSelector('[data-tab=ai]', { state: 'visible' });
  const got = (m) => a.waitForResponse((r) => r.url().endsWith('/api/admin/ai') && r.request().method() === m);
  const sales = async (v) => {
    await Promise.all([got('GET'), a.click('[data-tab=ai]')]); await a.waitForTimeout(300);
    await a.selectOption('[name=ai_sales]', v);
    await Promise.all([got('POST'), a.click('#ai-caps button')]);
    await a.reload(); await Promise.all([got('GET'), a.click('[data-tab=ai]')]); await a.waitForTimeout(300);
    ok(`حفظ البيع = ${v}`, (await a.locator('[name=ai_sales]').inputValue()) === v);
  };
  await sales('0');
  const p = await open(375, 740);
  await p.goto(ROOT + '/ai/subscribe'); await p.waitForSelector('text=يفتح قريباً'); ok('البيع مغلق: لا نموذج دفع', !(await p.locator('.pay').count()));
  await a.evaluate((s) => fetch('/api/admin/academy/mypay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: 'x', client_secret: 'y', webhook_secret: s }) }), SECRET);
  await sales('1');
  await p.goto(ROOT + '/ai/me'); await p.click('text=اشترك من 50'); await p.waitForSelector('.pay');
  await p.screenshot({ path: shots + 'pay-phone.png', fullPage: true }); await flat(p, 'صفحة الاشتراك');
  await p.fill('[autocomplete=name]', 'سالم التجربة'); await p.fill('[type=tel]', '123'); await p.click('.pay .btn'); await p.waitForSelector('.pay .err'); ok('رقم خاطئ برسالة واضحة', (await p.locator('.err').innerText()).includes('0912345678'));
  await p.fill('[type=tel]', '0912345678'); await p.click('.pay .btn'); await p.waitForSelector('#pay'); ok('المبلغ عند البوابة 50.00 LYD', (await p.locator('h1').innerText()) === '50.00 LYD');
  await p.click('#cancel'); await p.waitForSelector('text=ألغيت الدفع'); ok('الإلغاء لا يفعّل', true); await p.screenshot({ path: shots + 'pay-cancel.png' });
  await p.click('text=ابدأ طلباً جديداً'); await p.fill('[autocomplete=name]', 'سالم التجربة'); await p.fill('[type=tel]', '0912345678'); await p.click('.pay .btn'); await p.waitForSelector('#pay'); await p.click('#pay');
  await p.waitForSelector('text=ننتظر تأكيد الدفع'); ok('العودة قبل الإشعار: انتظار لا تفعيل', true);
  await p.waitForSelector('.codebox'); const code = await p.locator('.codebox').innerText(); await p.screenshot({ path: shots + 'pay-done.png' }); await flat(p, 'صفحة الرمز');
  await p.click('text=ابدأ الدردشة'); await p.waitForFunction(() => document.querySelector('.head').textContent.includes('من 100')); ok('الاشتراك فعّال فوراً', true);
  const d = await open(1280, 850);
  await d.goto(ROOT + '/ai/me'); await d.fill('#code', code); await d.click('.code button'); await d.waitForSelector('text=مشترك حتى'); const before = await d.locator('text=مشترك حتى').innerText();
  await d.click('text=جدّد الاشتراك'); await d.waitForSelector('.pay'); await d.screenshot({ path: shots + 'pay-desktop.png' }); await flat(d, 'التجديد');
  await d.click('text=3 أشهر'); await d.fill('[autocomplete=name]', 'سالم التجربة'); await d.fill('[type=tel]', '0912345678'); await d.click('.pay .btn'); await d.waitForSelector('#pay'); ok('3 أشهر: 120.00', (await d.locator('h1').innerText()) === '120.00 LYD');
  await d.click('#pay'); await d.waitForSelector('.codebox'); ok('التجديد يُبقي الرمز نفسه', (await d.locator('.codebox').innerText()) === code);
  await d.click('.nav >> text=حسابي'); await d.waitForSelector('text=مشترك حتى'); ok('التجديد يمدّد التاريخ', (await d.locator('text=مشترك حتى').innerText()) !== before);
  down = true;
  const m = await open(375, 740);
  await m.goto(ROOT + '/ai/subscribe'); await m.fill('[autocomplete=name]', 'طلب يدوي'); await m.fill('[type=tel]', '0923456789'); await m.click('.pay .btn'); await m.waitForSelector('text=أكمل الدفع على واتساب'); ok('تعطل البوابة: ينتقل إلى واتساب', true); await m.screenshot({ path: shots + 'pay-manual.png' });
  await a.click('[data-tab=ai]'); await a.waitForSelector('#ai-orders tbody tr:has-text("طلب يدوي")'); await a.screenshot({ path: shots + 'pay-admin.png', fullPage: true });
  await a.click('#ai-orders tr:has-text("طلب يدوي") button'); await m.waitForSelector('.codebox', { timeout: 20000 }); ok('تأكيد المدير يُظهر الرمز في صفحة المشترك', true);
  await m.route('**/api/ai/me', (r) => r.abort()); await m.goto(ROOT + '/ai/me'); await m.waitForSelector('text=تعذّر تحميل حصتك'); await m.unroute('**/api/ai/me'); await m.click('text=تعذّر تحميل حصتك'); await m.waitForSelector('text=مشترك حتى'); ok('تعثر الشبكة لا يخفي الاشتراك', true);
  await sales('0');
} catch (e) { bad++; console.log('✗ توقف:', e.message.slice(0, 500)); }
if (errs.length) { bad++; console.log('✗ أخطاء المتصفح', errs); }
console.log(bad ? `${bad} فشل` : 'مسار الدفع ناجح');
await b.close();
process.exit(bad ? 1 : 0);
