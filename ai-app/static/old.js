/* متصفح قديم أو تعذّر التحميل: رسالة واضحة بدل صفحة بيضاء. صيغة قديمة عمداً ليفهمها كل متصفح. */
(function () {
  function show(text) {
    var b = document.querySelector('#root .boot');
    if (b) b.textContent = text;
  }
  var OLD = 'متصفح هذا الهاتف قديم ولا يستطيع فتح التطبيق. حدّث المتصفح، وعلى أندرويد حدّث أيضاً Android System WebView من المتجر، ثم افتحه من جديد.';
  if (!('noModule' in document.createElement('script')) || !Array.prototype.at) {
    document.addEventListener('DOMContentLoaded', function () { show(OLD); });
    return;
  }
  addEventListener('load', function () {
    setTimeout(function () { show('تعذّر فتح التطبيق. تحقّق من الإنترنت ثم أعد فتحه.'); }, 8000);
  });
})();
