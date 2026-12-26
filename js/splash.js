// Startscherm: één keer per dag de clubplaat met de quote van de dag. Nooit in de weg: tik ergens en hij is weg,
// anders blijft hij lang genoeg staan om rustig te lezen (8 tot 12 s). Niet tijdens een lopende wedstrijd, niet de
// allereerste keer (dan komt 'Goed om te weten'), en uit te zetten bij Instellingen → Deze telefoon.
// Aankleding in de stijl van de plaat: snelheidsstrepen bij binnenkomst, pixelblokjes die opspatten en twinkelen,
// een glans over de plaat, het label als stempel, de quote woord voor woord met een markeerstift onder de laatste
// zin, en weg met een slag (js/reveal.js): de quote wordt een bal die de banen openscheurt. Alles op transform/opacity; bij Minder beweging alleen een fade.
import { html, useEffect, useRef, useState, useMemo } from '../vendor/preact-htm.js';
import { quoteOfDay, dayKey } from './quotes.js';
import { devicePrefs, setDevicePref, reduced, haptic } from './motion.js';
import { teamColors, DEFAULT_COLORS, CLUB_COLORS } from './ui.js';
import { playReveal, REVEAL_MS } from './reveal.js';

const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const PIX = ['#F2701F', '#F5A524', '#FDE047', '#22C55E', '#14B8A6', '#2B57C9', '#FFFFFF'];

// moet het startscherm vandaag nog komen?
export function splashDue(state) {
  const p = devicePrefs();
  if (p.splash === false || !p.seenTerms || p.splashDay === dayKey() || navigator.webdriver) return false;
  const cur = state && state.matches.find((x) => x.id === state.currentMatchId);
  return !(cur && cur.started && !cur.finished);
}
export const markSplashSeen = () => setDevicePref('splashDay', dayKey());

// vaste 'toeval' per dag: elke dag een ander patroon van blokjes, maar op één dag steeds hetzelfde
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Strepen in clubkleuren (v0.47.34, Raymond): met twee of drie clubkleuren vervangen dikke diagonale banen de
// plaat. De quote staat op een rustig donker vlak eroverheen, zodat hij op elke kleur leesbaar blijft. Lichte
// beweging: de banen schuiven bij binnenkomst langs hun eigen richting naar binnen, één glans eroverheen.
const lum = (hex) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
// Altijd strepen (v0.48.2, Raymond: 'bij 1 kleur zie ik nu het oude plaatje'): één kleur = die kleur met een
// donkerder tint ervan (bij zwart en navy een lichtere); geen kleuren = navy en oranje.
const tone = (hex) => {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const dark = lum(hex) < 0.06;
  return '#' + rgb.map((c) => Math.round(dark ? c + (255 - c) * 0.16 : c * 0.72).toString(16).padStart(2, '0')).join('');
};
export function stripeColors(team) {
  let cols = teamColors(team).map((c) => c.c);
  if (!cols.length) cols = DEFAULT_COLORS.map((k) => CLUB_COLORS.find((x) => x.k === k).c);
  if (cols.length === 1) cols = [cols[0], tone(cols[0])];
  return cols;
}
const rgba = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
function stripeStyle(cols) {
  const light = cols.find((c) => lum(c) >= 0.3) || '#F5A524';
  return `--ss0:${cols[0]};--ss-k:${cols[0]};--ss-kt:${lum(cols[0]) > 0.45 ? '#0B1736' : '#FFFFFF'};--ss-l:${light};--ss-hl:${rgba(light, 0.5)};--ss-bar:linear-gradient(90deg, ${cols.map((c) => (lum(c) < 0.04 ? light : c)).join(', ')})`;
}
// zes banen; bij twee kleuren om en om, bij drie in volgorde
const BANDS = 6, SLOPE = 55, STEP = (200 + SLOPE) / BANDS;

// wat de onthulling nodig heeft: de maten, de plek van de quote en de banen (of de plaat zoals hij nu in beeld staat)
function revealOpts(el, cols) {
  const W = el.clientWidth, H = el.clientHeight;
  const box = el.querySelector(cols ? '.stp-card' : '.sp-q').getBoundingClientRect(), at = el.getBoundingClientRect();
  const card = { x: box.left - at.left, y: box.top - at.top, w: box.width, h: box.height, alpha: cols ? 0.87 : 0 };
  let plate = null;
  if (!cols) {
    plate = document.createElement('canvas');
    const d = Math.min(2, window.devicePixelRatio || 1);
    plate.width = Math.round(W * d); plate.height = Math.round(H * d);
    const g = plate.getContext('2d'); g.scale(d, d);
    g.fillStyle = getComputedStyle(el).backgroundColor; g.fillRect(0, 0, W, H);
    // in Zacht is de plaat een kaart met ronde hoeken, in Strak vult hij het scherm
    const pl = el.querySelector('.sp-plate'), b = pl.getBoundingClientRect(), x = b.left - at.left, y = b.top - at.top;
    g.beginPath(); g.roundRect(x, y, b.width, b.height, parseFloat(getComputedStyle(pl).borderTopLeftRadius) || 0); g.clip();
    const im = el.querySelector('.sp-img');
    if (im && im.complete && im.naturalWidth) {
      const r = im.getBoundingClientRect(), f = Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight);
      const w = im.naturalWidth * f, h = im.naturalHeight * f, pos = parseFloat(getComputedStyle(im).objectPosition.split(' ')[1]) / 100;
      g.drawImage(im, r.left - at.left + (r.width - w) / 2, r.top - at.top + (r.height - h) * pos, w, h);
    }
    {
      const soft = document.documentElement.dataset.style === 'soft'; // zelfde waas als .sp-shade in de css
      const s = g.createLinearGradient(0, y, 0, y + b.height);
      (soft ? [[0.55, 0], [1, 0.28]] : [[0, 0.6], [0.16, 0], [0.4, 0], [0.66, 0.78], [1, 0.96]]).forEach(([p, a]) => s.addColorStop(p, `rgba(8,14,40,${a})`));
      g.fillStyle = s; g.fillRect(x, y, b.width, b.height);
    }
  }
  return { W, H, cols, plate, card, step: STEP, slope: SLOPE, count: BANDS + 1 };
}

export function Splash({ onDone, team }) {
  const cols = stripeColors(team);
  const striped = cols.length >= 2;
  const [q, by] = quoteOfDay();
  const words = q.split(/\s+/);
  // de laatste zin (bij twee of meer zinnen) krijgt de markeerstift: dat is de knaller
  const parts = q.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [q];
  const hlFrom = parts.length > 1 ? words.length - parts[parts.length - 1].trim().split(/\s+/).length : words.length;
  // lang in beeld: 8 tot 12 s, langer bij een langere quote. Tikken sluit altijd meteen.
  const ms = Math.round(Math.min(12000, Math.max(8000, 4000 + words.length * 450)));
  const wordsDone = 0.55 + words.length * 0.075;
  const [out, setOut] = useState(false);
  const [img, setImg] = useState(false);
  const gone = useRef(false);
  const root = useRef(null);
  const stop = useRef(null);
  const d = new Date();
  const pix = useMemo(() => {
    const r = rng(d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate());
    // blokjes aan de randen van de plaat, waar ook de pixels in de plaat zitten (rechts, links en bovenin), nooit
    // over de spelers; ze waaien naar buiten weg
    const zones = [
      { x: [92, 99], y: [46, 64], dx: 1, n: 11 },
      { x: [1, 14], y: [32, 56], dx: -1, n: 9 },
      { x: [56, 96], y: [2, 12], dx: 1, n: 8 }
    ];
    const out = [];
    for (const z of zones) {
      for (let k = 0; k < z.n; k++) {
        out.push({
          x: z.x[0] + r() * (z.x[1] - z.x[0]), y: z.y[0] + r() * (z.y[1] - z.y[0]),
          s: 6 + Math.round(r() * 3) * 4, c: PIX[Math.floor(r() * PIX.length)],
          dl: (0.15 + r() * 1.4).toFixed(2), dx: Math.round(z.dx * (14 + r() * 30)), dy: Math.round(-12 - r() * 34),
          tw: out.length % 3 === 0 ? (2.2 + r() * 2.5).toFixed(2) : 0
        });
      }
    }
    return out;
  }, []);
  const close = () => {
    if (gone.current) return;
    gone.current = true;
    let played = false;
    if (!reduced()) { try { stop.current = playReveal(root.current, revealOpts(root.current, striped ? cols : null)); played = true; } catch (e) { /* zonder canvas: een fade */ } }
    if (!played) root.current.classList.add('plain');
    setOut(true);
    setTimeout(onDone, reduced() ? 0 : played ? REVEAL_MS : 220);
  };
  useEffect(() => {
    markSplashSeen();
    const t = setTimeout(close, ms);
    const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') close(); };
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); if (stop.current) stop.current(); window.removeEventListener('keydown', key); };
  }, []);
  const quote = html`<figure class="sp-q" aria-hidden="true">
      <span class="sp-kick">Quote van de dag</span>
      <blockquote>${words.map((w, k) => html`<span class=${'w' + (k >= hlFrom ? ' hl' : '')} style=${'--i:' + k}>${w}</span>${' '}`)}</blockquote>
      <figcaption>— ${by}</figcaption>
    </figure>`;
  if (striped) {
    return html`<div ref=${root} class=${'splash stripes' + (out ? ' out' : '')} role="dialog" aria-modal="true" aria-label=${'Quote van de dag: ' + q + ' ' + by}
        style=${`--ms:${ms}ms;--wd:${wordsDone.toFixed(2)}s;` + stripeStyle(cols)} onClick=${() => { haptic('select'); close(); }}>
      <svg class="stp-bg" viewBox="0 0 100 200" preserveAspectRatio="none" aria-hidden="true">
        ${Array.from({ length: BANDS + 1 }, (_, i) => { const a = i * STEP - STEP * 0.5, b = a + STEP;
          return html`<polygon key=${i} class="stp-b" style=${'--i:' + i} fill=${cols[i % cols.length]} points=${`-10,${a + 5.5} 110,${a - SLOPE - 5.5} 110,${b - SLOPE - 5.5} -10,${b + 5.5}`} />`; })}
      </svg>
      <div class="sp-sheen" aria-hidden="true"></div>
      <div class="stp-top" aria-hidden="true"><b>SpaBo Coach</b><span>${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}</span></div>
      <div class="stp-card">
        ${quote}
        <div class="stp-foot" aria-hidden="true"><span class="sp-bar"><i></i></span><span class="sp-tap">tik om te beginnen</span></div>
      </div>
    </div>`;
  }
  return html`<div ref=${root} class=${'splash' + (out ? ' out' : '') + (img ? ' loaded' : '')} role="dialog" aria-modal="true" aria-label=${'Quote van de dag: ' + q + ' ' + by}
      style=${`--ms:${ms}ms;--wd:${wordsDone.toFixed(2)}s`} onClick=${() => { haptic('select'); close(); }}>
    <div class="sp-plate">
    <img class="sp-img" src="img/start.webp" alt="" decoding="async" onLoad=${() => setImg(true)} />
    <div class="sp-sheen" aria-hidden="true"></div>
    <div class="sp-streaks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="sp-pix" aria-hidden="true">${pix.map((p, k) => html`<i key=${k} class=${p.tw ? 'tw' : ''}
      style=${`left:${p.x}%;top:${p.y}%;width:${p.s}px;height:${p.s}px;background:${p.c};--dl:${p.dl}s;--dx:${p.dx}px;--dy:${p.dy}px;--tw:${p.tw}s`}></i>`)}</div>
    <div class="sp-shade" aria-hidden="true"></div>
    </div>
    <div class="sp-top" aria-hidden="true"><b>SpaBo Coach</b><span>${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}</span></div>
    ${quote}
    <div class="sp-foot" aria-hidden="true"><span class="sp-bar"><i></i></span><span class="sp-tap">tik om te beginnen</span></div>
  </div>`;
}
