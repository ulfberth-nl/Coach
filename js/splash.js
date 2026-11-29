// Startscherm: één keer per dag de clubplaat met de quote van de dag. Nooit in de weg: tik ergens en hij is weg,
// anders verdwijnt hij vanzelf zodra de quote gelezen kan zijn (3,5 tot 6 s). Niet tijdens een lopende wedstrijd,
// niet de allereerste keer (dan komt 'Goed om te weten'), en uit te zetten bij Team → Deze telefoon.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { quoteOfDay, dayKey } from './quotes.js';
import { devicePrefs, setDevicePref, reduced } from './motion.js';

const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

// moet het startscherm vandaag nog komen?
export function splashDue(state) {
  const p = devicePrefs();
  if (p.splash === false || !p.seenTerms || p.splashDay === dayKey() || navigator.webdriver) return false;
  const cur = state && state.matches.find((x) => x.id === state.currentMatchId);
  return !(cur && cur.started && !cur.finished);
}
export const markSplashSeen = () => setDevicePref('splashDay', dayKey());

export function Splash({ onDone }) {
  const [q, by] = quoteOfDay();
  // leestijd: ruim een halve seconde per woord, minimaal 3,5 s, hooguit 6 s
  const ms = Math.round(Math.min(6000, Math.max(3500, 1600 + q.split(/\s+/).length * 230)));
  const [out, setOut] = useState(false);
  const [img, setImg] = useState(false);
  const gone = useRef(false);
  const close = () => {
    if (gone.current) return;
    gone.current = true;
    setOut(true);
    setTimeout(onDone, reduced() ? 0 : 460);
  };
  useEffect(() => {
    markSplashSeen();
    const t = setTimeout(close, ms);
    const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') close(); };
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); window.removeEventListener('keydown', key); };
  }, []);
  const d = new Date();
  return html`<div class=${'splash' + (out ? ' out' : '') + (img ? ' loaded' : '')} role="dialog" aria-modal="true" aria-label="Quote van de dag"
      style=${'--ms:' + ms + 'ms'} onClick=${close}>
    <img class="sp-img" src="img/start.webp" alt="" decoding="async" onLoad=${() => setImg(true)} />
    <div class="sp-shade" aria-hidden="true"></div>
    <div class="sp-top"><b>SpaBo Coach</b><span>${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}</span></div>
    <figure class="sp-q">
      <span class="sp-kick">Quote van de dag</span>
      <blockquote>${q}</blockquote>
      <figcaption>— ${by}</figcaption>
    </figure>
    <div class="sp-foot" aria-hidden="true"><span class="sp-bar"><i></i></span><span class="sp-tap">tik om te beginnen</span></div>
  </div>`;
}
