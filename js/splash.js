// Startscherm: één keer per dag de clubplaat met de quote van de dag. Nooit in de weg: tik ergens en hij is weg,
// anders blijft hij lang genoeg staan om rustig te lezen (8 tot 12 s). Niet tijdens een lopende wedstrijd, niet de
// allereerste keer (dan komt 'Goed om te weten'), en uit te zetten bij Instellingen → Deze telefoon.
// Aankleding in de stijl van de plaat: snelheidsstrepen bij binnenkomst, pixelblokjes die opspatten en twinkelen,
// een glans over de plaat, het label als stempel, de quote woord voor woord met een markeerstift onder de laatste
// zin, en weg met een schuine veeg. Alles op transform/opacity; bij Minder beweging alleen een fade.
import { html, useEffect, useRef, useState, useMemo } from '../vendor/preact-htm.js';
import { quoteOfDay, dayKey } from './quotes.js';
import { devicePrefs, setDevicePref, reduced, haptic } from './motion.js';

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

export function Splash({ onDone }) {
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
    setOut(true);
    setTimeout(onDone, reduced() ? 0 : 620);
  };
  useEffect(() => {
    markSplashSeen();
    const t = setTimeout(close, ms);
    const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') close(); };
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); window.removeEventListener('keydown', key); };
  }, []);
  return html`<div class=${'splash' + (out ? ' out' : '') + (img ? ' loaded' : '')} role="dialog" aria-modal="true" aria-label=${'Quote van de dag: ' + q + ' ' + by}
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
    <figure class="sp-q" aria-hidden="true">
      <span class="sp-kick">Quote van de dag</span>
      <blockquote>${words.map((w, k) => html`<span class=${'w' + (k >= hlFrom ? ' hl' : '')} style=${'--i:' + k}>${w}</span>${' '}`)}</blockquote>
      <figcaption>— ${by}</figcaption>
    </figure>
    <div class="sp-foot" aria-hidden="true"><span class="sp-bar"><i></i></span><span class="sp-tap">tik om te beginnen</span></div>
  </div>`;
}
