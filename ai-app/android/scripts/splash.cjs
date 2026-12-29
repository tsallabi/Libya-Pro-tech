/* يصنع صورة البداية لأندرويد من شاشة الدخول نفسها: npm start ثم NODE_PATH=$(npm root -g) node android/scripts/splash.cjs */
const { chromium } = require('playwright');
const { join } = require('node:path');
(async () => {
  const b = await chromium.launch();
  for (const [d, n] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const p = await b.newPage({ bypassCSP: true, viewport: { width: 400, height: 600 }, deviceScaleFactor: n });
    await p.goto('http://localhost:3400/ai/');
    await p.evaluate(() => document.fonts.ready);
    await p.addStyleTag({ content: 'html,body,.intro{background:transparent!important}#root{display:none}' });
    await p.locator('.intro > div').screenshot({ path: join(__dirname, `../app/src/main/res/drawable-${d}/splash.png`), omitBackground: true });
    await p.close();
  }
  await b.close();
})();
