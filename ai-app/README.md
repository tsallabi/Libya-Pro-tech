# ليبيا برو AI

تطبيق تعليم استخدام الذكاء الاصطناعي، يظهر في الموقع على `/ai/`. التصميم والمراحل: `docs/ai/DESIGN.md`.

- الدروس: `src/content/lessons.ts`
- الشاشات: `src/components/`
- الرد التجريبي: `src/lib/provider.ts`، ودالة الموقع `functions/api/ai/chat.ts`

الموقع يُنشر دون خطوة بناء، لذلك يُحفظ ناتج البناء (`/ai/`) في المستودع. **بعد أي تعديل هنا شغّل البناء وأضف `/ai/` إلى الدفعة.**

```
npm ci
npm run check           # الأنواع والاختبارات والبناء
npm start               # http://localhost:3400/ai/
npm run e2e -- phone    # تجربة كاملة في المتصفح، ثم: -- desktop
```

التجربة تحتاج Playwright وChromium على الجهاز.
الصفحات مخفية عن محركات البحث في `_headers` حتى الإطلاق.
