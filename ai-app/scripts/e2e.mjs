/* تجربة التطبيق كمستخدم حقيقي في المتصفح. 
   شغّل `npm run db:local` ثم `npm start`، ثم: npm run e2e -- phone | desktop
   على موقع منشور: URL=https://… CODE=رمز اشتراك للتجربة (دون فحص لوحة الإدارة) */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
let pw;
try { pw = await import('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const { chromium } = pw.chromium ? pw : pw.default;

const ROOT = process.env.URL ?? 'http://localhost:3400';
const kind = process.argv[2] ?? 'phone';
const phone = kind === 'phone';
const view = phone ? { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, colorScheme: 'light' } : { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
const shots = new URL('../shots/', import.meta.url).pathname;
mkdirSync(shots, { recursive: true });

let bad = 0;
const ok = (name, pass, more = '') => { if (!pass) bad++; console.log(`${pass ? '✓' : '✗'} [${kind}] ${name}${pass ? '' : ` ${more}`}`); };
const b = await chromium.launch();
const ctx = await b.newContext({ ...view, deviceScaleFactor: 2 });
// زائر اختار العربية: الموقع يحوّل من هم خارج الدول العربية إلى النسخة الإنجليزية
await ctx.addCookies([{ name: 'lp_lang', value: 'ar', url: ROOT }]);
await ctx.addInitScript(() => { if (!localStorage['libyapro.reg']) localStorage['libyapro.reg'] = 'later'; }); // التسجيل له اختباره: e2e-register.mjs
const p = await ctx.newPage();
p.setDefaultTimeout(8000);
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error' && p.url().includes('/ai') && !/404|503|429|409/.test(m.text())) errs.push(m.text()); });
const go = (u) => p.goto(ROOT + '/ai' + u);
const shot = (n) => p.screenshot({ path: `${shots}${kind}-${n}.png` });
const fits = async (n) => ok(`${n}: لا تمرير جانبي`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
const h1 = () => p.locator('h1').first().innerText();
const at = () => p.evaluate(() => location.pathname + location.search);
const idle = () => p.waitForFunction(() => !document.querySelector('form') || [...document.querySelectorAll('form button')].some((x) => x.textContent === 'إرسال'));
const send = async (t) => { if (t !== undefined) await p.fill('#msg', t); await p.click('form button'); };

// المدير ينشئ اشتراكاً من لوحة الإدارة
let code = process.env.CODE;
const admin = code ? null : await (await b.newContext({ viewport: { width: phone ? 375 : 1280, height: 900 } })).newPage();
if (admin) {
  admin.setDefaultTimeout(8000);
  admin.on('pageerror', (e) => errs.push(e.message));
  admin.on('dialog', (d) => d.accept());
  await admin.goto(ROOT + '/admin'); await admin.fill('[name=password]', process.env.ADMIN_PASSWORD ?? 'local-only'); await admin.click('#login-form button');
  await admin.click('[data-tab=ai]'); await admin.waitForSelector('#ai-kpis .adm-kpi');
  await admin.fill('#ai-new [name=name]', 'سالم التجربة'); await admin.fill('#ai-new [name=phone]', '0912345678'); await admin.click('#ai-new button');
  await admin.waitForSelector('#ai-new-ok:not([hidden])');
  code = /AI-[\w-]+/.exec(await admin.locator('#ai-new-ok').innerText())?.[0];
  ok('المدير ينشئ رمز اشتراك', !!code && (await admin.locator('#ai-subs tbody tr').first().innerText()).includes('50 د.ل'));
  await admin.fill('[name=ai_cap_subs]', '61'); await admin.click('#ai-caps button'); await admin.waitForFunction(() => document.querySelector('#ai-kpis').textContent.includes('$61'));
  await admin.fill('[name=ai_cap_subs]', '60'); await admin.click('#ai-caps button'); await admin.waitForFunction(() => document.querySelector('#ai-kpis').textContent.includes('$60'));
  ok('المدير يعدّل السقف', true);
  ok('لوحة الإدارة: لا تمرير جانبي', await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

// الرئيسية والتنقل
await go('/');
await p.waitForSelector('.today');
await shot('home'); await fits('الرئيسية');
ok('يبدأ بالدرس الأول', (await p.locator('.today h2').innerText()).includes('ما هو'));
for (const [t, h, u] of [['الدروس', 'الدروس', '/ai/lessons'], ['الدردشة', 'الدردشة', '/ai/chat'], ['حسابي', 'حسابي', '/ai/me']]) {
  await p.click(`.nav >> text=${t}`);
  ok(`التنقل: ${t}`, (await h1()) === h && (await at()) === u, await at());
}
await shot('me'); await fits('حسابي');
await p.goBack(); ok('زر الرجوع', (await h1()) === 'الدردشة');
await p.goBack(); await shot('lessons'); await fits('الدروس');
ok('6 دروس و4 مسارات قادمة', (await p.locator('.row').count()) === 6 && (await p.locator('.soon li').count()) === 4);

// كل درس: الأسئلة، ثم التمرين في الدردشة، ثم الاكتمال
await p.click('.brand a');
await p.click('.today .btn');
for (let i = 1; i <= 6; i++) {
  const title = await h1();
  if (i === 1) { await shot('lesson'); await fits('الدرس'); }
  const opts = p.locator('.opt');
  let right = 0;
  for (let k = 0; k < 3; k++) { await opts.nth(k).click(); if ((await p.locator('.fb').innerText()).startsWith('إجابة صحيحة')) right++; }
  ok(`الدرس ${i}: إجابة صحيحة واحدة وتعليق على كل خيار`, right === 1);
  await p.click('.try .btn');
  ok(`الدرس ${i}: التمرين جاهز في الدردشة`, (await p.inputValue('#msg')).length > 20 && (await h1()).includes(title));
  if (i === 6) {
    await send();
    ok('تحذير الخصوصية يوقف الإرسال', (await p.locator('.warn').isVisible()) && (await p.locator('.me').count()) === 0);
    await shot('privacy');
    ok('لا يمكن تجاوز التحذير داخل التمرين', (await p.locator('text=أرسلها كما هي').count()) === 0);
    await p.click('text=أعدّل الرسالة');
    await p.fill('#msg', 'اكتب شكوى للمصرف لأن الصراف سحب بطاقتي. اترك مكاناً فارغاً للاسم ورقم الحساب.');
  }
  await send();
  await p.waitForSelector('.won', { timeout: 15000 });
  if (i === 1) { await shot('chat-lesson'); await fits('الدردشة'); }
  ok(`الدرس ${i}: رد وملاحظة مدرّب`, (await p.locator('.ai').count()) === 1 && (await p.locator('.tip').count()) === 1);
  await p.click('.won .btn');
}
ok('بعد السادس يصل إلى حسابي مكتملاً', (await p.locator('.big').innerText()).startsWith('6'));
await p.reload(); await p.waitForSelector('.big');
ok('التقدّم محفوظ بعد التحديث', (await p.locator('.big').innerText()).startsWith('6'));
await p.click('.brand a'); await shot('home-done');
ok('الرئيسية تعرض الإكمال', (await p.locator('.today').innerText()).includes('أحسنت'));

// حد الخطة المجانية، ثم الاشتراك
await p.click('.nav >> text=الدردشة'); await p.waitForSelector('#msg');
ok('بقي 4 من 10 بعد ستة تمارين', (await p.locator('.head').innerText()).includes('بقي 4 من 10'), await p.locator('.head').innerText());
for (let i = 1; i <= 4; i++) { await send(`سؤال مجاني رقم ${i}`); await p.waitForFunction((n) => document.querySelectorAll('.tip').length === n, i); }
await p.waitForSelector('.full'); await shot('limit');
ok('عند الحد يُغلق الصندوق مع سبب', (await p.locator('#msg').count()) === 0 && (await p.locator('.full').innerText()).includes('حد رسائل اليوم'));
await p.evaluate(() => localStorage.setItem('keep', localStorage['libyapro.v1'])); await p.reload(); await p.waitForSelector('.full'); ok('التحديث لا يعيد الحصة', true);
await p.click('.full a'); ok('الدروس مفتوحة عند الحد', (await h1()) === 'الدروس');
await p.click('.nav >> text=حسابي'); await p.fill('#code', 'AI-AAAA-BBBB-CCCC'); await p.click('.code button');
await p.waitForFunction(() => document.querySelector('.note').textContent.includes('غير صحيح')); ok('رمز خاطئ برسالة واضحة', true);
await p.fill('#code', code.toLowerCase()); await p.click('.code button'); await p.waitForSelector('text=مشترك حتى');
await shot('me-sub'); await fits('حسابي للمشترك');
ok('الاشتراك مفعّل: 100 رسالة و30 متقدمة', (await p.locator('.split').innerText()).includes('100 من 100') && (await p.locator('.split').innerText()).includes('30 من 30'));

// الأسئلة السريعة والوضعان
for (let k = 0; k < 3; k++) { await p.click('.brand a'); await p.locator('.split .stack a').nth(k).click(); ok(`سؤال سريع ${k + 1}`, (await p.inputValue('#msg')).length > 15); }
await send(); await idle(); await p.waitForSelector('.tip');
ok('العنوان يحمل المحادثة', (await at()).includes('?c='));
await p.click('.mode >> text=حرّة'); ok('حرّة تخفي الملاحظات', (await p.locator('.tip').count()) === 0);
await send('وضّح أكثر'); await p.waitForFunction(() => document.querySelectorAll('.ai').length === 2); await idle();
ok('وضع حرّة لا يضيف ملاحظة', (await p.locator('.tip').count()) === 0);
await p.reload(); await p.waitForSelector('.me'); ok('المحادثة محفوظة بعد التحديث', (await p.locator('.me').count()) === 2);
ok('العداد 98 من 100', (await p.locator('.head').innerText()).includes('بقي 98 من 100'), await p.locator('.head').innerText());

// إيقاف وانقطاع وإعادة
const fresh = () => p.click('button:visible:has-text("محادثة جديدة")');
await fresh(); ok('محادثة جديدة فارغة', (await p.locator('.me').count()) === 0 && (await p.inputValue('#msg')) === '');
await send('سؤال سأوقفه'); await p.waitForFunction(() => /\S{3}/.test(document.querySelector('.ai')?.textContent ?? '')); await p.click('text=إيقاف'); await idle();
ok('الإيقاف يحفظ ما وصل', (await p.locator('.ai').count()) === 1);
await fresh();
await p.route('**/api/ai/chat', (r) => r.fulfill({ status: 503, body: 'x' }));
await send('سؤال والشبكة معطّلة'); await p.waitForSelector('.err');
await shot('error');
ok('فشل واضح والرسالة باقية ولا تُحسب', (await p.locator('.me').count()) === 1 && (await p.locator('.head').innerText()).includes('بقي 97 من 100'));
await p.unroute('**/api/ai/chat'); await p.click('text=أعد طلب الرد'); await p.waitForSelector('.tip');
ok('إعادة الطلب تنجح', (await p.locator('.ai').count()) === 1 && (await p.locator('.err').count()) === 0);
await fresh(); await send('كلمة السر: abc12345'); await p.click('text=أرسلها كما هي'); await p.waitForSelector('.tip'); ok('خارج التمرين يمكن الإرسال بعد التحذير', true);
await fresh(); await send('رسالة أغادر الصفحة أثناءها'); await p.waitForSelector('.ai'); await p.click('.nav >> text=الدروس'); await p.waitForTimeout(400); await p.click('.brand a'); await p.click('.split .clip');
ok('المغادرة أثناء الرد لا تضيّع الرسالة', (await p.locator('.me').count()) === 1);
await fresh();
if (phone) {
  const li = p.locator('.past li'); const n = await li.count(); await shot('chat-new'); await fits('محادثات الهاتف');
  await li.first().locator('button').click(); ok('حذف محادثة من الهاتف', n > 5 && (await li.count()) === n - 1);
  await li.first().locator('a').click(); ok('فتح محادثة سابقة من الهاتف', (await p.locator('.me').count()) === 1); await fresh();
}
if (!phone) { await p.fill('#msg', 'سطر'); await p.press('#msg', 'Shift+Enter'); ok('Shift+Enter سطر جديد', (await p.inputValue('#msg')).includes('\n')); await p.press('#msg', 'Enter'); await p.waitForSelector('.me'); ok('Enter يرسل', true); await p.waitForSelector('.tip'); await shot('chat');
  const n = await p.locator('.convs li').count(); await p.locator('.convs li').nth(1).locator('a').click(); await p.locator('.convs li.on button').click(); ok('حذف محادثة مفتوحة', (await p.locator('.convs li').count()) === n - 1 && (await p.locator('.me').count()) === 0); }

// الرد المتقدم وفصل الجهاز
await fresh(); await p.check('.adv input'); await send('سؤال متقدم عن خطة عمل'); await p.waitForSelector('.tip'); await p.waitForFunction(() => document.querySelector('.head').textContent.includes('بقي 29 متقدمة'));
await shot('chat-adv'); await fits('الرد المتقدم'); ok('الرد المتقدم يُحسب وحده', true);
await p.click('.nav >> text=حسابي'); await p.click('text=فصل الاشتراك'); await p.waitForSelector('#code'); ok('فصل الجهاز يعيده إلى المجاني', (await p.locator('.split').innerText()).includes('0 من 10'));
if (admin) {
  await admin.click('[data-tab=ai]'); await admin.waitForTimeout(500); await admin.screenshot({ path: `${shots}${kind}-admin.png`, fullPage: true });
  await admin.locator('[data-ai=cancel]').first().click(); await admin.waitForFunction(() => document.querySelector('#ai-subs tbody tr').textContent.includes('موقوف'));
  await p.fill('#code', code); await p.click('.code button'); await p.waitForFunction(() => document.querySelector('.note').textContent.includes('غير صحيح')); ok('رمز أوقفه المدير لا يعمل', true);
}

// الحذف والإعادة
await p.click('.nav >> text=حسابي');
await p.click('text=حذف كل محادثاتي'); await p.click('text=إلغاء'); ok('الإلغاء لا يحذف', !(await p.locator('button:has-text("حذف كل محادثاتي")').innerText()).includes('(0)'));
await p.click('text=حذف كل محادثاتي'); await p.click('text=تأكيد'); ok('حذف المحادثات', (await p.locator('button:has-text("حذف كل محادثاتي")').innerText()).includes('(0)') && (await p.locator('.big').innerText()).startsWith('6'));
await p.click('text=إعادة الدروس'); await p.click('text=تأكيد'); ok('إعادة التقدّم', (await p.locator('.big').innerText()).startsWith('0'));

// الروابط الخارجة إلى موقع الشركة، والصفحات المباشرة، والبيانات التالفة
await p.click('.more >> text=افتح أكاديمية'); await p.waitForLoadState(); ok('رابط الأكاديمية', (await p.title()).includes('أكاديمية ليبيا برو'), await p.title());
await go('/lessons/privacy'); await p.waitForSelector('.quiz'); ok('رابط درس مباشر', (await h1()) === 'احمِ خصوصيتك');
await p.click('text=السابق:'); ok('السابق', (await h1()).includes('كيف تكتب')); await p.click('text=التالي:'); ok('التالي', (await h1()) === 'احمِ خصوصيتك');
const r = await go('/lessons/xyz'); await p.waitForSelector('.page'); ok('رابط خاطئ', r.status() === 404 && (await h1()) === 'الصفحة غير موجودة');
await go('/chat?c=nope'); await p.waitForSelector('.empty'); ok('محادثة محذوفة', (await p.locator('.empty').innerText()).includes('غير موجودة'));
await p.evaluate(() => { localStorage['libyapro.v1'] = '{تالف'; }); await go('/me'); await p.waitForSelector('.big'); ok('بيانات تالفة لا توقف التطبيق', (await p.locator('.big').innerText()).startsWith('0'));
ok('لا أخطاء ولا مخالفات أمان في المتصفح', errs.length === 0, errs.join(' | ').slice(0, 600));
await b.close();
console.log(bad ? `[${kind}] ${bad} فشل` : `[${kind}] كل شيء ناجح`);
process.exit(bad ? 1 : 0);
