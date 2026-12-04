// Run: node tests/theme.test.mjs  (dark mode: geen vaste kleuren die niet meedoen, elke kleurnaam ook in donker)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length));

// ---- kleur → OKLCH-lichtheid en chroma ----
function parse(c) {
  c = c.trim().toLowerCase();
  if (c === 'white') return [255, 255, 255, 1];
  if (c === 'black') return [0, 0, 0, 1];
  if (c[0] === '#') {
    let h = c.slice(1);
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  const m = c.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
  if (!m) return null;
  const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return [+m[1], +m[2], +m[3], a];
}
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function oklch([r, g, b]) {
  [r, g, b] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B) };
}

// ---- declaraties met hun selector ----
const decls = [];
{
  const stack = []; let start = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') { stack.push(css.slice(start, i).trim()); start = i + 1; }
    else if (ch === ';' || ch === '}') {
      const d = css.slice(start, i); const m = d.match(/^\s*(-{0,2}[a-zA-Z][a-zA-Z0-9-]*)\s*:([\s\S]*)$/);
      if (m && stack.length) decls.push({ sel: stack[stack.length - 1], ctx: stack.slice(0, -1).join(' '), prop: m[1].toLowerCase(), val: m[2] });
      if (ch === '}') stack.pop();
      start = i + 1;
    }
  }
}
const COLOR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^)]*\)|(?<![-\w])(?:white|black)(?![-\w])/g;
const BG = new Set(['background', 'background-color', 'background-image']);
const LINE = /^(border(-(top|bottom|left|right))?(-color)?|outline(-color)?|box-shadow|text-decoration-color)$/;
const themed = (d) => /data-theme/.test(d.sel) || /data-theme/.test(d.ctx);

const bad = [];
for (const d of decls) {
  if (d.prop.startsWith('--') || /mask/.test(d.prop) || themed(d)) continue;
  for (const c of d.val.match(COLOR) || []) {
    const p = parse(c); if (!p) continue;
    const { L } = oklch(p);
    let role = BG.has(d.prop) ? 'bg' : LINE.test(d.prop) ? 'line' : d.prop === 'color' ? 'text' : (d.prop === 'fill' || d.prop === 'stroke') ? (L >= 0.8 ? 'bg' : 'text') : null;
    if ((role === 'bg' || role === 'line') && L >= 0.8 && p[3] >= 0.5) bad.push(`${d.sel} { ${d.prop}: … ${c} }  → lichte kleur: gebruik een kleurnaam`);
    if (role === 'text' && L <= 0.62) bad.push(`${d.sel} { ${d.prop}: … ${c} }  → donkere tekst: gebruik een kleurnaam`);
  }
}
// eigen kleurvariabelen van een onderdeel (--pt, --pc …) volgen dezelfde regels
for (const d of decls) {
  if (!d.prop.startsWith('--') || themed(d) || d.sel.startsWith(':root')) continue;
  for (const c of d.val.match(COLOR) || []) {
    const p = parse(c); if (!p) continue;
    const { L, C } = oklch(p);
    if ((L >= 0.8 && C < 0.085 && p[3] >= 0.5) || L <= 0.55) bad.push(`${d.sel} { ${d.prop}: ${c} }  → gebruik een kleurnaam`);
  }
}
assert.deepEqual(bad, [], 'vaste kleuren die niet meedoen in dark mode:\n' + bad.join('\n'));

// ---- elke kleurnaam heeft een donkere waarde ----
const block = (re) => { const m = css.match(re); assert.ok(m, 'blok niet gevonden: ' + re); return new Set([...m[1].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((x) => x[1])); };
const light = block(/:root, html\[data-theme=dark\] \.field \{([\s\S]*?)\n\}/);
const dark = block(/\nhtml\[data-theme=dark\] \{([\s\S]*?)\n\}/);
const ALWAYS_LIGHT = new Set(['--knob']);
const missing = [...light].filter((n) => !dark.has(n) && !ALWAYS_LIGHT.has(n));
assert.deepEqual(missing, [], 'kleurnamen zonder donkere waarde');
const extra = [...dark].filter((n) => !light.has(n));
assert.deepEqual(extra, [], 'donkere waarden zonder kleurnaam');
// elke gebruikte kleurnaam bestaat
const used = new Set([...css.matchAll(/var\((--(?:bg|ln|tx)-[a-z]+-\d+)\)/g)].map((x) => x[1]));
const undef = [...used].filter((n) => !light.has(n));
assert.deepEqual(undef, [], 'kleurnaam gebruikt maar niet gedefinieerd');

// ---- het thema staat vóór het eerste beeld ----
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(index.indexOf('src="js/theme.js"') > 0 && index.indexOf('src="js/theme.js"') < index.indexOf('css/app.css'), 'theme.js vóór de stylesheet');
assert.ok(!/type="module"[^>]*theme\.js/.test(index), 'theme.js is een gewoon script');
assert.ok(readFileSync(new URL('../sw.js', import.meta.url), 'utf8').includes("'js/theme.js'"), 'theme.js in de offline-opslag');

console.log(`Thematest geslaagd (${light.size} kleurnamen)`);
