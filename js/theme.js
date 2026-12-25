// Licht of donker, vóór het eerste beeld (dus geen witte flits bij het openen).
// Gewoon script in <head>, geen module: modules draaien pas na het tekenen.
// Keuze per telefoon in de apparaatvoorkeuren (theme: 'auto' | 'light' | 'dark'); Automatisch volgt de telefoon.
// Daarnaast de stijl (style: 'strak' | 'zacht'): Zacht zet data-style="soft" en css/soft.css doet de rest.
// Sinds v0.47.14 is Zacht de standaard (wens Raymond); wie zelf Strak koos, houdt Strak.
(function () {
  var KEY = 'spabo-coach-device';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var current = null;
  function prefs() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  // standaard licht (v0.47.14, keuze Raymond); Automatisch kies je zelf
  function pref() { return prefs().theme || 'light'; }
  function apply(p) {
    if (p) current = p;
    var choice = current || pref();
    var dark = choice === 'dark' || (choice !== 'light' && !!(mq && mq.matches));
    var soft = prefs().style !== 'strak';
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (soft) document.documentElement.setAttribute('data-style', 'soft'); else document.documentElement.removeAttribute('data-style');
    // clubkleur van het actieve team (v0.47.29), bewaard als apparaatvoorkeur zodat hij er meteen staat
    var acc = prefs().accent;
    if (acc && /^[a-z]{3,10}$/.test(acc)) document.documentElement.setAttribute('data-accent', acc); else document.documentElement.removeAttribute('data-accent');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', soft ? (dark ? '#1A2029' : '#E3E8EF') : dark ? '#0D1322' : '#1F3C88');
  }
  apply();
  if (mq) {
    var onChange = function () { apply(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }
  window.spaboTheme = apply;
  // Tekstgrootte van de telefoon (v0.47.23, 'Dynamic Type' op de iPhone): de kleine teksten en labels groeien mee.
  // iOS geeft de gekozen grootte door via de systeemletter -apple-system-body (17 px is standaard). Andere telefoons
  // houden 1. Opnieuw meten als je terugkomt in de app (je kunt de grootte intussen hebben aangepast).
  function textScale() {
    try {
      if (!(window.CSS && CSS.supports && CSS.supports('font', '-apple-system-body'))) return;
      var el = document.createElement('span');
      el.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden;pointer-events:none';
      el.textContent = 'x';
      document.documentElement.appendChild(el);
      var px = parseFloat(getComputedStyle(el).fontSize) || 17;
      el.parentNode.removeChild(el);
      var k = Math.min(1.3, Math.max(0.94, px / 17));
      document.documentElement.style.setProperty('--fs', k.toFixed(3));
    } catch (e) { /* geen meting: standaard */ }
  }
  textScale();
  if (document.addEventListener) document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') textScale(); });
})();
