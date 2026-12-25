// Installeerpagina (v0.47.26): op Android meteen de Android-stappen, en blokken die binnenkomen als je scrolt.
// Zonder script werkt alles ook: iPhone staat open en alles is gewoon te zien.
(function () {
  try { if (/Android/i.test(navigator.userAgent)) { var a = document.getElementById('os-and'); if (a) a.checked = true; } } catch (e) { /* niets */ }
  var els = document.querySelectorAll('.rv');
  if (!('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('js');
  var io = new IntersectionObserver(function (list) {
    list.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  els.forEach(function (el) { io.observe(el); });
})();
