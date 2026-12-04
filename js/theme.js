// Licht of donker, vóór het eerste beeld (dus geen witte flits bij het openen).
// Gewoon script in <head>, geen module: modules draaien pas na het tekenen.
// Keuze per telefoon in de apparaatvoorkeuren (theme: 'auto' | 'light' | 'dark'); Automatisch volgt de telefoon.
(function () {
  var KEY = 'spabo-coach-device';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var current = null;
  function pref() {
    try { return (JSON.parse(localStorage.getItem(KEY)) || {}).theme || 'auto'; } catch (e) { return 'auto'; }
  }
  function apply(p) {
    if (p) current = p;
    var choice = current || pref();
    var dark = choice === 'dark' || (choice !== 'light' && !!(mq && mq.matches));
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0D1322' : '#1F3C88');
  }
  apply();
  if (mq) {
    var onChange = function () { apply(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }
  window.spaboTheme = apply;
})();
