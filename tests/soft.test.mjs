// Run: node tests/soft.test.mjs  (stijl Zacht: een keuze naast de vertrouwde stijl, die er niets aan verandert)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const raw = rd('css/soft.css').replace(/\/\*[\s\S]*?\*\//g, '');
// eigen bewegingen heten sf…, zodat ze geen bestaande animatie van de app overschrijven
const kf = [...raw.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
for (const k of kf) assert.ok(/^sf[A-Z]/.test(k), 'eigen naam voor animatie: ' + k);
const css = raw.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');

// elke regel geldt alleen met data-style=soft: wie Strak kiest, ziet niets veranderen
const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter(Boolean);
assert.ok(selectors.length > 40, 'er staat een stijl in');
for (const sel of selectors) {
  if (sel.startsWith('@')) continue;
  for (const part of sel.split(',')) {
    const p = part.trim();
    assert.ok(/^html\[data-style=soft\]|^html\[data-theme=dark\]\[data-style=soft\]/.test(p), 'alleen onder Zacht: ' + p);
  }
}
// licht en donker allebei
assert.match(css, /html\[data-theme=dark\]\[data-style=soft\]\s*\{[^}]*--sf:/, 'eigen donkere tinten');
assert.match(css, /html\[data-style=soft\]\s*\{[^}]*--sf:/, 'eigen lichte tinten');

// geladen na de gewone stijl, en ook offline
const index = rd('index.html');
assert.ok(index.indexOf('css/soft.css') > index.indexOf('css/app.css'), 'soft.css na app.css');
assert.ok(rd('sw.js').includes("'css/soft.css'"), 'soft.css in de offline-opslag');

// theme.js zet de stijl vóór het eerste beeld
function run(prefs) {
  const attrs = {};
  const doc = { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } }, querySelector: () => null };
  const win = { matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const ctx = { window: win, document: doc, localStorage: { getItem: () => JSON.stringify(prefs) } };
  vm.runInNewContext(rd('js/theme.js'), ctx);
  return { attrs, win };
}
assert.equal(run({}).attrs['data-style'], undefined, 'standaard: de vertrouwde stijl');
assert.equal(run({ style: 'strak' }).attrs['data-style'], undefined);
assert.equal(run({ style: 'zacht' }).attrs['data-style'], 'soft', 'Zacht zet data-style');
assert.equal(run({ style: 'zacht', theme: 'dark' }).attrs['data-theme'], 'dark', 'Zacht werkt ook in donker');

// de keuze staat in Instellingen
const team = rd('js/screens/team.js');
assert.match(team, /label="Stijl"[^\n]*\['strak', 'Strak'\], \['zacht', 'Zacht'\]/);
assert.match(rd('js/motion.js'), /key === 'style'[^\n]*spaboTheme\(\)/, 'meteen toepassen bij wisselen');

// v0.47.8: de kleurnamen van Zacht (--sf, --sf-hi …) mogen nergens anders een andere betekenis krijgen
// (het schuiven in het wisseleiland gebruikte --sf voor de schuif-stand: daardoor werd het eiland doorzichtig)
const appCss = rd('css/app.css');
assert.doesNotMatch(appCss, /--sf(-[a-z]+)?\s*:/, 'app.css zet geen --sf-variabelen');
assert.doesNotMatch(appCss, /var\(--sf[-)]/, 'app.css gebruikt geen --sf-variabelen');
for (const f of ['js/screens/wedstrijd.js', 'js/ui.js', 'js/planview.js', 'js/intro.js']) assert.doesNotMatch(rd(f), /setProperty\('--sf['-]/, f + ' zet geen --sf');
console.log('soft: alles goed');
