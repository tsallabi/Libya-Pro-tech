import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// مكتبة TWA تضبط هاتين الشاشتين عند الفتح: غيابهما من الملف يُعطّل التطبيق على أندرويد 7.1 فما فوق
it.each(['ManageDataLauncherActivity', 'FocusActivity'])('تطبيق أندرويد يسجّل %s', (name) => {
  const xml = readFileSync(new URL('../../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  expect(xml).toContain(`com.google.androidbrowserhelper.trusted.${name}"`);
});
