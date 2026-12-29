/* شاشة الدخول: تظهر مرة واحدة عند كل فتح للتطبيق، والنقر عليها يتجاوزها. */
(function () {
  var root = document.documentElement;
  try { if (sessionStorage.getItem('intro')) return; sessionStorage.setItem('intro', '1'); } catch (e) { return; }
  root.classList.add('intro-on');
  function end() {
    root.classList.add('intro-out');
    setTimeout(function () { root.classList.remove('intro-on', 'intro-out'); }, 350);
  }
  document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('intro').addEventListener('click', end);
    setTimeout(end, 2000);
  });
})();
