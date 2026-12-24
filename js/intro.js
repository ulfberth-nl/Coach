// Hoe het veld verschijnt (Raymond 24 dec, keuze B en C uit vier opties).
//
// B · glas wordt scherp: bij het openen van het Wedstrijd-scherm komt het veld wazig en iets te groot binnen en
//     wordt het scherp achter een lichtstreep die eroverheen glijdt. Kort (± 0,8 s), want dit scherm open je vaak.
// C · opkomst van de bank: op het moment dat de opstelling ontstaat (Autopilot is klaar met rekenen, bijvoorbeeld na
//     *Wie zijn er?*) lopen de spelers in een boogje vanaf de bank naar hun plek en landen ze met een schaduw die
//     meekrimpt. Het moment dat iets betekent, mag wat meer tijd krijgen (± 1,2 s).
//
// Beide met WAAPI, dus ze stoppen netjes als het scherm weggaat. Bij Minder beweging roept niemand ze aan.

const EASE = 'cubic-bezier(.2,.8,.2,1)';

export function glassIn(field) {
  if (!field || typeof field.animate !== 'function') return () => {};
  const a = field.animate([
    { filter: 'blur(14px) saturate(1.5) brightness(1.05)', transform: 'scale(1.035)' },
    { filter: 'blur(0px) saturate(1) brightness(1)', transform: 'none' },
  ], { duration: 720, easing: EASE });
  const sh = document.createElement('span');
  sh.className = 'glass-sheen';
  sh.setAttribute('aria-hidden', 'true');
  field.appendChild(sh);
  const b = sh.animate([{ transform: 'translateX(-115%) skewX(-14deg)' }, { transform: 'translateX(115%) skewX(-14deg)' }],
    { duration: 860, delay: 60, easing: 'cubic-bezier(.35,.5,.2,1)', fill: 'both' });
  const end = () => { sh.remove(); };
  b.onfinish = end;
  return () => { try { a.cancel(); b.cancel(); } catch (e) { /* al klaar */ } end(); };
}

// zone: het vlak met veld en bank. Alleen de veldspelers lopen op; de keeper staat al.
export function walkOn(zone) {
  const field = zone && zone.querySelector('.field');
  if (!field || typeof field.animate !== 'function') return () => {};
  const fr = field.getBoundingClientRect();
  const bench = zone.querySelector('.benchrow');
  const br = bench ? bench.getBoundingClientRect() : { left: fr.left + 20, right: fr.right - 20, top: fr.bottom + 10, bottom: fr.bottom + 40 };
  const pills = [...field.querySelectorAll('.spot:not(.keeperspot):not(.exitspot) .sp-in > .pill')];
  if (!pills.length) return () => {};
  // van achter naar voor (de achterste linie staat het dichtst bij de bank), binnen een linie van links naar rechts
  const items = pills.map((el) => ({ el, r: el.getBoundingClientRect() })).sort((x, y) => (y.r.top - x.r.top) || (x.r.left - y.r.left));
  const n = items.length;
  const by = (br.top + br.bottom) / 2;
  const span = Math.max(60, (br.right - br.left) - 80);
  const anims = items.map(({ el, r }, k) => {
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    // vertrek: verspreid over de bank, in dezelfde volgorde als hun plek van links naar rechts
    const sx = br.left + 40 + (n > 1 ? (span * k) / (n - 1) : span / 2);
    const dx = sx - cx, dy = by - cy;
    const lift = Math.min(42, 18 + Math.abs(dy) * 0.12);
    return el.animate([
      { opacity: 0, transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(.82)`, filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.1))' },
      { opacity: 1, offset: 0.14 },
      { transform: `translate(${(dx * 0.38).toFixed(1)}px, ${(dy * 0.38 - lift).toFixed(1)}px) scale(1.08)`, filter: 'drop-shadow(0 14px 9px rgba(0,0,0,.22))', offset: 0.62 },
      { transform: 'translate(0, 2px) scale(1.03, .96)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.12))', offset: 0.86 },
      { opacity: 1, transform: 'none', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' },
    ], { duration: 780, delay: 40 + k * 75, easing: EASE, fill: 'backwards' });
  });
  return () => anims.forEach((x) => { try { x.cancel(); } catch (e) { /* al klaar */ } });
}
