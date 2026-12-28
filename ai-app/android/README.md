# تطبيق أندرويد «ليبيا برو AI»

غلاف رسمي (Trusted Web Activity) يفتح `https://libyaprotech.com/ai/` بملء الشاشة. أي تحديث في الموقع يصل إلى المستخدمين دون تحديث التطبيق.

- المعرّف: `com.libyaprotech.ai`. أقل إصدار: أندرويد 7 (API 24).
- إثبات أن الموقع والتطبيق لصاحب واحد: `/.well-known/assetlinks.json` في جذر الموقع، وفيه بصمة مفتاح التوقيع. بدونه يظهر شريط العنوان داخل التطبيق.
- **مفتاح التوقيع خارج المستودع.** ضياعه يعني أن من ثبّت التطبيق من الموقع لن يستطيع تحديثه.

## البناء

```sh
export ANDROID_HOME=…            # Android SDK: platforms;android-36 و build-tools;36.0.0
export LPAI_KEYSTORE=…/libyapro-ai.jks
export LPAI_KEYSTORE_PASS=…
gradle assembleRelease bundleRelease          # Gradle 8.14
cp app/build/outputs/apk/release/app-release.apk ../static/libyapro-ai.apk
cd .. && npm run build                        # ينسخ الملف إلى /ai/libyapro-ai.apk
```

ملف متجر Google Play: `app/build/outputs/bundle/release/app-release.aab`. ارفع `versionCode` في `app/build.gradle` قبل كل إصدار جديد.
بعد أول رفع إلى Google Play أضف بصمة «App signing key» التي يعرضها المتجر إلى `assetlinks.json` بجانب البصمة الحالية.

## التجربة قبل النشر

جرّب على أندرويد 7.1 أو أحدث وفيه متصفح يدعم Trusted Web Activity (مثل Chrome). التجربة على أندرويد 7.0 أو على جهاز بلا Chrome لا تكفي: تمرّ في طريق آخر داخل المكتبة.
