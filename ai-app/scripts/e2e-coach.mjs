/* ملاحظة المدرّب على المتابعة: npm run db:local ثم npm start ثم node scripts/e2e-coach.mjs phone|desktop */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const k = process.argv[2] ?? 'phone';
const b = await chromium.launch();
const c = await b.newContext({ viewport: k === 'phone' ? { width: 375, height: 740 } : { width: 1280, height: 850 }, deviceScaleFactor: 2 });
await c.addCookies([{ name: 'lp_lang', value: 'ar', url: 'http://localhost:3400' }]);
const p = await c.newPage(); p.setDefaultTimeout(9000);
let bad = 0; const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const ok = (t, v) => { if (!v) bad++; console.log(v ? '✓' : '✗', k, t); };
// ردود ثابتة هنا فقط، لأن الملاحظة تعتمد على نص الرد السابق
const answers = ['تخفيض 20% على كل الملابس في طرابلس.', 'تخفيض 20% في طرابلس!', 'خصم 20% الآن.', 'على الرحب والسعة.', 'أهلاً.'];
let n = 0;
await p.route('**/api/ai/chat', (r) => r.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: answers[n++] }));
const say = async (t) => { const i = n + 1; await p.fill('#msg', t); await p.click('form button:has-text("إرسال")'); await p.waitForFunction((x) => document.querySelectorAll('.ai').length === x && !document.querySelector('form button[type=button]'), i); };
const last = () => p.locator('.log > :nth-last-child(2)').innerText();
try {
  await p.goto('http://localhost:3400/ai/chat'); await p.waitForSelector('#msg');
  await say('عندي محل ملابس في طرابلس. اكتب لي إعلان فيسبوك من سطرين عن تخفيض 20%'); ok('أول رسالة: الملاحظة المعتادة', (await last()).includes('اذكر من أنت'));
  await say('اجعله أقصر، واذكر كلمة طرابلس'); const t = await last(); ok('المتابعة: تشجيع بلا طلب تفاصيل', t.includes('الرد السابق') && !t.includes('أضف تفصيلاً'));
  await p.screenshot({ path: new URL(`../shots/coach-${k}.png`, import.meta.url).pathname });
  await say('حسّنه'); ok('تعديل غامض: يسأل ما الذي تغيّره', (await last()).includes('ما الذي تريد تغييره'));
  await say('شكراً'); ok('الشكر بلا ملاحظة', (await p.locator('.tip').count()) === 3);
  await say('اكتب إعلان'); ok('سؤال جديد قصير: يطلب التفاصيل', (await last()).includes('أضف تفصيلاً'));
  await p.reload(); await p.waitForSelector('.tip'); ok('الملاحظات محفوظة بعد التحديث', (await p.locator('.tip').count()) === 4);
  ok('لا تمرير جانبي', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
} catch (e) { bad++; console.log('✗', e.message.slice(0, 400)); }
ok('لا أخطاء ' + errs, !errs.length);
await b.close(); process.exit(bad ? 1 : 0);
