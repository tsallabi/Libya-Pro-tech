/* التسجيل كما يراه المستخدم والمدير: npm run db:local ثم npm start ثم node scripts/e2e-register.mjs phone|desktop */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const k = process.argv[2] ?? 'phone', R = 'http://localhost:3400';
const view = k === 'phone' ? { width: 375, height: 740 } : { width: 1280, height: 850 };
const shots = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch();
let bad = 0; const errs = []; const ok = (t, v) => { if (!v) bad++; console.log(v ? '✓' : '✗', k, t); };
const open = async () => { const c = await b.newContext({ viewport: view, deviceScaleFactor: 2, acceptDownloads: true }); const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); return p; };
const flat = async (p, t) => ok(`${t}: لا تمرير جانبي`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
const h1 = (p) => p.locator('h1').first().innerText();
const n = String(Date.now()).slice(-7), ph = `091${n}`, tn = `+21655${n}`;
const name = `سالم ${n}`;
const post = 'button:has-text("سجّل")';
try {
  const p = await open();
  await p.goto(R + '/ai/'); await p.waitForSelector('#intro', { state: 'hidden' }); ok('أول فتح: التسجيل بعد شاشة الدخول', (await h1(p)).includes('أهلاً بك'));
  await p.screenshot({ path: `${shots}reg-${k}.png` }); await flat(p, 'التسجيل');
  await p.click('text=لاحقاً'); await p.waitForSelector('.today'); await p.reload(); await p.waitForSelector('.today'); ok('لاحقاً: لا يعود بعد التحديث', true);
  await p.click('text=سجّل الآن'); await p.waitForSelector('form.pay');
  const sel = p.locator('.pay select');
  await p.fill('[autocomplete=name]', name); await sel.nth(1).selectOption('سبها'); await p.fill('[type=tel]', '0512'); await p.click('form ' + post);
  await p.waitForSelector('.err'); ok('رقم خاطئ: رسالة واضحة', (await p.locator('.err').innerText()).includes('0912345678'));
  await p.fill('[type=tel]', ph); await p.click('form ' + post); await p.waitForSelector('#card');
  ok('بعد التسجيل: بياناته في حسابي', ['سبها', 'ليبيا', ph, name].every(async (x) => (await p.locator('#card').innerText()).includes(x)) && (await p.locator('#card').innerText()).includes('سبها'));
  await p.screenshot({ path: `${shots}reg-me-${k}.png` }); await flat(p, 'حسابي');
  await p.reload(); await p.waitForSelector('#card'); ok('البيانات باقية بعد التحديث', (await p.locator('#card').innerText()).includes(ph));
  await p.click('.brand a'); ok('الرئيسية بلا دعوة تسجيل', !(await p.locator('text=لم تسجّل بعد').count()));
  await p.click('.nav >> text=حسابي'); await p.click('text=تعديل'); ok('التعديل يبدأ ببياناته', (await sel.nth(1).inputValue()) === 'سبها' && (await p.inputValue('[type=tel]')) === ph);
  await sel.nth(1).selectOption('other'); await p.fill('.pay .in:nth-of-type(4) input', 'هون'); await p.click('text=احفظ'); await p.waitForSelector('#card'); ok('مدينة خارج القائمة', (await p.locator('#card').innerText()).includes('هون'));

  const q = await open(); await q.goto(R + '/ai/'); await q.waitForSelector('form.pay');
  await q.fill('[autocomplete=name]', `=HYPERLINK("x") ${n}`); await q.locator('.pay select').first().selectOption('TN'); ok('خارج ليبيا: تُكتب المدينة', (await q.locator('.pay select').count()) === 1);
  await q.waitForSelector('#intro', { state: 'hidden' });
  await q.locator('.pay input').nth(1).fill('صفاقس'); await q.fill('[type=tel]', tn); await q.click('form ' + post); await q.waitForSelector('.today'); ok('من أول فتح ينتقل إلى الرئيسية', true);

  const a = await open(); await a.goto(R + '/admin'); await a.fill('[name=password]', 'local-only'); await a.click('#login-form button'); await a.click('[data-tab=ai]');
  await a.waitForSelector(`#ai-people tr:has-text("${ph}")`);
  const row = (x) => a.locator(`#ai-people tbody tr:has-text("${x}")`);
  ok('المدير يرى الاسم والمدينة والدولة', (await row(ph).innerText()).includes('هون') && (await row(tn).innerText()).includes('تونس'));
  ok('الأعداد حسب المدينة والدولة', (await a.locator('#ai-cities').innerText()).includes('هون') && (await a.locator('#ai-countries').innerText()).includes('تونس') && !(await a.locator('#ai-cities').innerText()).includes('صفاقس'));
  ok('بطاقة عدد المسجّلين', (await a.locator('#ai-kpis').innerText()).includes('المسجّلون'));
  await a.locator('#ai-kpis').scrollIntoViewIfNeeded(); await a.screenshot({ path: `${shots}reg-admin-${k}.png`, fullPage: true }); await flat(a, 'اللوحة');
  await a.fill('#ai-find', ph); ok('البحث', (await a.locator('#ai-people tbody tr').count()) === 1);
  const [d] = await Promise.all([a.waitForEvent('download'), a.click('#ai-csv')]); const csv = readFileSync(await d.path(), 'utf8');
  ok('ملف Excel: عربي، وكل الأسماء، وبلا معادلات', csv.startsWith('\ufeff') && csv.includes(ph) && csv.includes('صفاقس') && !csv.includes('"=HYPER') && !csv.includes('"+216'));
  await row(ph).locator('text=حذف').click(); await a.waitForFunction(() => document.querySelector('#ai-people').innerText.includes('لا نتائج')); ok('المدير يحذف مسجّلاً', true);
  await p.goto(R + '/ai/me'); await p.waitForSelector('text=سجّل اسمك ومدينتك'); ok('يظهر الحذف عند المستخدم', true);
  await q.click('.nav >> text=حسابي'); await q.click('text=حذف بياناتي'); await q.click('button:text-is("احذف")'); await q.waitForSelector('text=حُذفت بياناتك'); ok('المستخدم يحذف بياناته', true);
  await a.click('[data-tab=overview], nav button >> nth=0'); await a.click('[data-tab=ai]'); await a.waitForFunction((x) => !document.querySelector('#ai-people').innerText.includes(x), tn); ok('اختفى من اللوحة', true);
} catch (e) { bad++; console.log('✗', k, e.message.slice(0, 500)); }
ok('لا أخطاء ' + errs, !errs.length);
await b.close(); process.exit(bad ? 1 : 0);
