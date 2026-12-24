// Hoe het veld verschijnt (Raymond 24 dec, keuze B en C uit vier opties; v0.47.10 samengevoegd tot één opbouw).
//
// Raymond (v0.47.9): 'de opbouw lijkt wel 2× de glas glinster, zonder de spelers opkomst'. Het veld werd wazig én
// helder tegelijk scherp en daarna gleed er los een lichtstreep overheen: twee keer licht. Nu één beweging:
// B · glas wordt scherp: over het veld ligt matglas; een schuine lichtrand veegt van links naar rechts en achter de
//     rand is het veld scherp. Kort (± 0,6 s).
// C · opkomst van de bank: terwijl de rand over het veld gaat lopen de spelers in een boogje vanaf de bank naar
//     hun plek. Ook als de opstelling opnieuw ontstaat (Autopilot is klaar met rekenen), dan zonder glas.
//
// Beide met WAAPI, dus ze stoppen netjes als het scherm weggaat. Bij Minder beweging roept niemand ze aan.
// v0.47.12 (Raymond: 'het stottert nog steeds'): alleen transform en opacity (geen blur onder het glas, geen schaduw-
// filter op de spelers): die lopen op de grafische kaart, ook als de telefoon druk is met het scherm opbouwen. En als er
// nog een schermovergang loopt, wachten ze tot die klaar is (delay), zodat er nooit twee zware dingen tegelijk spelen.

const EASE = 'cubic-bezier(.2,.8,.2,1)';
const WIPE = 'cubic-bezier(.3,.15,.25,1)';
const TAN = Math.tan((14 * Math.PI) / 180);

export function glassIn(field, { dur = 760, delay = 0 } = {}) {
  if (!field || typeof field.animate !== 'function') return () => {};
  const W = field.clientWidth, H = field.clientHeight;
  if (!W || !H) return () => {};
  const s = Math.round(H * TAN);
  const veil = document.createElement('span');
  veil.className = 'glass-veil';
  veil.setAttribute('aria-hidden', 'true');
  const edge = document.createElement('span');
  edge.className = 'glass-edge';
  edge.setAttribute('aria-hidden', 'true');
  // het matglas is een schuine plaat die naar rechts van het veld af schuift (transform: soepel, ook op de iPhone;
  // een bewegende clip-path onder backdrop-filter bleef in Chrome in één keer wazig staan)
  veil.style.width = `${W + s + 24}px`;
  field.append(veil, edge);
  const ew = edge.offsetWidth || 90;
  // a = waar de schuine lijn de bovenkant raakt: van 0 (alles bedekt) tot W + s (niets meer bedekt)
  const plate = (a) => `translateX(${(a - s / 2).toFixed(1)}px) skewX(-14deg)`;
  const at = (a) => `translateX(${(a - s / 2 - ew / 2).toFixed(1)}px) skewX(-14deg)`;
  const opt = { duration: dur, delay, easing: WIPE, fill: 'both' };
  const a = veil.animate([{ transform: plate(0) }, { transform: plate(W + s) }], opt);
  const b = edge.animate([{ transform: at(0), opacity: 0.6 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.8 }, { transform: at(W + s), opacity: 0 }], opt);
  const end = () => { veil.remove(); edge.remove(); };
  b.onfinish = end;
  return () => { try { a.cancel(); b.cancel(); } catch (e) { /* al klaar */ } end(); };
}

// zone: het vlak met veld en bank. Alleen de veldspelers lopen op; de keeper staat al.
export function walkOn(zone, { delay = 40, dur = 780, step = 75 } = {}) {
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
      { opacity: 0, transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(.82)` },
      { opacity: 1, offset: 0.14 },
      { transform: `translate(${(dx * 0.38).toFixed(1)}px, ${(dy * 0.38 - lift).toFixed(1)}px) scale(1.08)`, offset: 0.62 },
      { transform: 'translate(0, 2px) scale(1.03, .96)', offset: 0.86 },
      { opacity: 1, transform: 'none' },
    ], { duration: dur, delay: delay + k * step, easing: EASE, fill: 'backwards' });
  });
  return () => anims.forEach((x) => { try { x.cancel(); } catch (e) { /* al klaar */ } });
}
