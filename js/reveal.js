// Het startscherm gaat open met een slag (v0.48.0, Raymond): de quote krimpt tot een hockeybal, de bal wordt weggeslagen,
// en elke baan waar hij doorheen schiet, scheurt open langs zijn eigen richting. Erachter veert de app naar voren.
// Alles op één canvas (dus geen stapel grote lagen op de telefoon); tekenen is een zuivere functie van de tijd.
import { SPRING, haptic } from './motion.js';

export const HIT = 330;          // hier wordt de bal geraakt
const SHOT = 260;                // zo lang is hij onderweg naar de bovenrand
const OPEN = 760;                // zo lang schuift een halve baan weg
export const REVEAL_MS = HIT + SHOT + OPEN;
const GLOW = '#C9D8FF';

const clamp = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, p) => a + (b - a) * p;
const outQ = (p) => 1 - (1 - p) ** 2.4;
const inOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

// cols: de kleuren van de banen, of plate: een canvas met de clubplaat (even groot als het scherm)
export function makeReveal(cv, { W, H, cols, plate, card, step, slope, count }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  const m = (slope * H) / 200 / W;                       // hoeveel een baan stijgt per pixel naar rechts
  const len = Math.hypot(1, m), ux = 1 / len, uy = -m / len;
  const from = { x: card.x + card.w / 2, y: card.y + card.h / 2 }, to = { x: W * 0.76, y: -70 };
  const k = (to.x - from.x) / (to.y - from.y);           // de baan van de bal, ook onder het trefpunt doorgetrokken
  const cross = (A) => { const x = (from.x + k * (A - from.y)) / (1 + k * m); return { x, y: A - m * x }; };
  const halves = [];
  for (let i = 0; i < count; i++) {
    const A = ((i - 0.5) * step * H) / 200, B = A + (step * H) / 200;
    const p = cross(A), q = cross(B);
    const at = HIT + SHOT * clamp((from.y - (p.y + q.y) / 2) / (from.y - to.y));
    for (const side of [-1, 1]) {
      const far = side < 0 ? -W : 2 * W;
      const edge = side < 0 ? Math.max(p.x, q.x) + 30 : W - Math.min(p.x, q.x) + 30;
      halves.push({ i, side, at, p, q, a: { x: far, y: A - m * far }, b: { x: far, y: B - m * far }, dist: (Math.max(edge, 60) / ux) * 1.25 });
    }
  }
  // opspattend water: vaste druppels, zodat elke tik hetzelfde mooie beeld geeft
  const drops = Array.from({ length: 34 }, (_, n) => {
    const s = (n * 0.618034) % 1, r = (n * 0.754878) % 1, side = n % 2 ? 1 : -1;
    return { born: s * 0.92, vx: side * (50 + r * 190), vy: -140 - s * 60 + r * 150, size: 1.5 + r * 3.4, life: 380 + s * 260 };
  });
  const along = (p) => ({ x: mix(from.x, to.x, p), y: mix(from.y, to.y, p) });

  function half(h, t) {
    const d = outQ(clamp((t - h.at) / OPEN)) * h.dist * h.side;
    const e = t < h.at ? 0.7 : 0;                        // dichte banen iets laten overlappen: geen haarlijntjes
    g.save();
    g.translate(d * ux, d * uy);
    g.beginPath();
    g.moveTo(h.a.x, h.a.y - e); g.lineTo(h.p.x + (e * -h.side), h.p.y - e); g.lineTo(h.q.x + (e * -h.side), h.q.y + e); g.lineTo(h.b.x, h.b.y + e); g.closePath();
    if (plate) { g.save(); g.clip(); g.drawImage(plate, 0, 0, W, H); g.restore(); } else { g.fillStyle = cols[h.i % cols.length]; g.fill(); }
    // de scheur licht even op
    const lit = t < h.at ? 0 : 1 - clamp((t - h.at) / 420);
    if (lit > 0) {
      g.lineCap = 'round'; g.strokeStyle = GLOW;
      g.beginPath(); g.moveTo(h.p.x, h.p.y); g.lineTo(h.q.x, h.q.y);
      g.globalAlpha = lit * 0.28; g.lineWidth = 16; g.stroke();
      g.globalAlpha = lit; g.lineWidth = 3; g.stroke();
    }
    g.restore();
  }

  function ball(x, y, r, sx = 1, sy = 1, spin = 0) {
    g.save(); g.translate(x, y); g.scale(sx, sy);
    const s = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    s.addColorStop(0, '#FFFFFF'); s.addColorStop(0.62, '#EEF2FA'); s.addColorStop(1, '#AEBBD6');
    g.fillStyle = s; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
    g.rotate(spin); g.fillStyle = 'rgba(70,86,125,.26)';
    for (let n = 0; n < 7; n++) { const a = n * 1.047, d = n === 6 ? 0 : r * 0.56; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.12, 0, 7); g.fill(); }
    g.restore();
  }

  return function draw(t) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    for (const h of halves) half(h, t);
    const R = 21;
    if (t < HIT) {
      // de quote krimpt tot bal, zakt even door (de uithaal) en wordt geraakt
      const p = inOut(clamp(t / 230)), wind = Math.sin(clamp((t - 200) / (HIT - 200)) * Math.PI);
      const w = mix(card.w, R * 2, p), h = mix(card.h, R * 2, p);
      if (p < 1) {
        const c = [9, 14, 32].map((v, n) => Math.round(mix(v, [238, 242, 250][n], p ** 2.5)));
        g.fillStyle = `rgba(${c},${mix(card.alpha, 1, p)})`;
        g.beginPath(); g.roundRect(from.x - w / 2, from.y - h / 2, w, h, Math.min(w, h, mix(56, R * 2, p)) / 2); g.fill();
      } else ball(from.x, from.y + wind * 12, R, 1 + wind * 0.12, 1 - wind * 0.12);
    }
    if (t >= HIT) {
      const ring = clamp((t - HIT) / 420);
      if (ring < 1) {
        g.strokeStyle = GLOW; g.globalAlpha = (1 - ring) ** 1.5; g.lineWidth = mix(9, 1, ring);
        g.beginPath(); g.arc(from.x, from.y, mix(18, W * 0.42, outQ(ring)), 0, 7); g.stroke(); g.globalAlpha = 1;
      }
      const p = (t - HIT) / SHOT, tail = clamp((t - HIT - SHOT * 0.62) / 330);
      const head = along(Math.min(p, 1.05)), end = along(mix(0, 1.05, tail));
      if (tail < 1) {
        const dx = to.x - from.x, dy = to.y - from.y, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
        const s = g.createLinearGradient(end.x, end.y, head.x, head.y);
        s.addColorStop(0, 'rgba(201,216,255,0)'); s.addColorStop(1, 'rgba(255,255,255,.95)');
        g.fillStyle = s; g.beginPath(); g.moveTo(end.x, end.y);
        g.lineTo(head.x + nx * 13, head.y + ny * 13); g.lineTo(head.x - nx * 13, head.y - ny * 13); g.closePath(); g.fill();
      }
      g.fillStyle = GLOW;
      for (const d of drops) {
        const age = t - HIT - d.born * SHOT;
        if (age < 0 || age > d.life) continue;
        const o = along(d.born), s = age / 1000;
        g.globalAlpha = 1 - (age / d.life) ** 2;
        g.beginPath(); g.arc(o.x + d.vx * s, o.y + d.vy * s + 620 * s * s, d.size, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
      if (p < 1.05) ball(head.x, head.y, mix(R, 14, clamp(p)), 0.86, 1.22, p * 9);
    }
  };
}

// speelt de onthulling af over het startscherm heen; geeft een functie om op te ruimen
export function playReveal(root, opts) {
  const cv = document.createElement('canvas');
  cv.className = 'sp-cv'; cv.setAttribute('aria-hidden', 'true');
  root.appendChild(cv);
  const draw = makeReveal(cv, opts);
  draw(0);
  let raf = 0; const t0 = performance.now();
  const tick = (now) => { const t = Math.max(0, now - t0); draw(t); if (t < REVEAL_MS) raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  const hit = setTimeout(() => haptic('success'), HIT);
  // de app staat iets naar achteren en veert naar voren zodra de bal geraakt is
  const o = `50% ${Math.round(window.scrollY + opts.H / 2)}px`;
  const main = document.querySelector('#app > .route > main'), bar = document.querySelector('.tabbar');
  const spring = { duration: 820, delay: HIT + 60, easing: SPRING.soft, fill: 'backwards' };
  if (main && main.animate) main.animate([{ scale: 0.86, translate: '0 26px', transformOrigin: o }, { scale: 1, translate: '0 0', transformOrigin: o }], spring);
  if (bar && bar.animate) bar.animate([{ translate: '0 110px' }, { translate: '0 0' }], { ...spring, delay: HIT + 200 });
  return () => { cancelAnimationFrame(raf); clearTimeout(hit); cv.remove(); };
}
