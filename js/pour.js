// Het veld als water (Zacht, Raymond 24 dec): bij het openen van het Wedstrijd-scherm valt er een druppel in, die
// klotst even na en stroomt dan uit naar de vorm van het veld. Niet overal tegelijk: sommige kanten bereikt het water
// eerder, en over de rand lopen nog wat golfjes. Daarna komen de lijnen tevoorschijn en ploppen de spelers erop.
//
// Techniek: één clip-path (path) op het veld, per beeld opnieuw berekend (rAF). Rond het middelpunt liggen N punten;
// hun afstand is eerst die van een druppel (vallen, klotsen), daarna loopt een ronde golf naar buiten tot de rand
// van het veld (iets voorbij, zodat het helemaal dekt). Een vloeiende lijn door de punten (Catmull-Rom). Aan het
// eind gaat de clip-path eraf; het veld veert nog even na zoals water dat tot rust komt.

const N = 56;
const TAU = Math.PI * 2;

// afstand van (cx, cy) tot de rand van een afgeronde rechthoek (w × h, hoeken R) in richting a
function edge(cx, cy, w, h, R, a) {
  const dx = Math.cos(a), dy = Math.sin(a);
  const inside = (x, y) => {
    if (x < 0 || y < 0 || x > w || y > h) return false;
    const qx = x < R ? R - x : x > w - R ? x - (w - R) : 0;
    const qy = y < R ? R - y : y > h - R ? y - (h - R) : 0;
    return qx * qx + qy * qy <= R * R;
  };
  let lo = 0, hi = Math.hypot(w, h);
  for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (inside(cx + dx * m, cy + dy * m)) lo = m; else hi = m; }
  return lo;
}

const easeIn = (t) => t * t;

function pathOf(cx, cy, r) {
  const pts = r.map((v, i) => { const a = (i / N) * TAU; return [cx + Math.cos(a) * v, cy + Math.sin(a) * v]; });
  const p = (i) => pts[(i + N) % N];
  let d = `M${p(0)[0].toFixed(1)},${p(0)[1].toFixed(1)}`;
  for (let i = 0; i < N; i++) {
    const p0 = p(i - 1), p1 = p(i), p2 = p(i + 1), p3 = p(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return `path('${d}Z')`;
}

// tijden in ms
const FALL = 340, SLOSH = 520, SPREAD = 760;
export const POUR_MS = FALL + SLOSH + SPREAD;

export function pour(field) {
  if (!field || typeof requestAnimationFrame !== 'function') return () => {};
  const w = field.clientWidth, h = field.clientHeight;
  if (w < 60 || h < 60) return () => {};
  const R = parseFloat(getComputedStyle(field).borderTopLeftRadius) || 24;
  const cx = w / 2, cy = h * 0.44;
  const r0 = Math.max(20, Math.min(w, h) * 0.085);
  const ph = Math.random() * TAU, ph2 = Math.random() * TAU;
  // tot waar het water mag: net voorbij de rand van het veld, zodat het helemaal dekt
  const far = Array.from({ length: N }, (_, i) => edge(cx, cy, w, h, R, (i / N) * TAU) + 10);
  const reach = Math.max(...far);
  // glans op het water: een lichte vlek linksboven op de druppel, die meegroeit en dan wegvloeit
  const shine = (x, y, size, a) => { field.style.setProperty('--wx', x.toFixed(0) + 'px'); field.style.setProperty('--wy', y.toFixed(0) + 'px'); field.style.setProperty('--ws', size.toFixed(0) + 'px'); field.style.setProperty('--wa', a.toFixed(2)); };
  field.classList.add('pouring');
  let raf = 0, t0 = 0, done = false, shown = false;
  // lijnen en spelers: zodra het water het meeste van het veld bedekt (de hoeken lopen nog vol)
  const reveal = () => {
    if (shown) return;
    shown = true;
    field.classList.remove('pouring');
    if (!field.animate) return;
    for (const el of field.querySelectorAll('.lines, .arc')) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out', fill: 'backwards' });
    // de spelers ploppen erop: van achter naar voor, de keeper eerst
    const spots = [...field.querySelectorAll('.spot:not(.exitspot)')].sort((x, y) => y.getBoundingClientRect().top - x.getBoundingClientRect().top);
    // met een schaduw die meekrimpt: van hoog (groot en zacht) naar geland (weg; de pil heeft zijn eigen schaduw)
    spots.forEach((el, k) => el.animate([
      { opacity: 0, scale: 0.4, filter: 'drop-shadow(0 12px 10px rgba(0,0,0,.22))' },
      { opacity: 1, scale: 1.08, offset: 0.7, filter: 'drop-shadow(0 3px 4px rgba(0,0,0,.1))' },
      { opacity: 1, scale: 1, filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' }],
      { duration: 420, delay: 60 + k * 55, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' }));
  };
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    reveal();
    field.style.clipPath = '';
    for (const k of ['--wx', '--wy', '--ws', '--wa']) field.style.removeProperty(k);
    // water komt tot rust: nog één zachte golf door het hele veld
    if (field.animate) field.animate([{ transform: 'scale(1.01, .988)' }, { transform: 'scale(.997, 1.005)', offset: 0.45 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
  };
  const frame = (now) => {
    if (!t0) t0 = now;
    const t = now - t0;
    const r = new Array(N);
    let y = cy;
    if (t < FALL) {
      // vallen: rond, iets uitgerekt in de valrichting
      const p = easeIn(t / FALL);
      y = -r0 * 2 + (cy + r0 * 2) * p;
      // druppelvorm: bovenkant iets spitser, onderkant rond
      const st = 0.22 * p;
      for (let i = 0; i < N; i++) { const a = (i / N) * TAU; const up = Math.sin(a) < 0 ? -Math.sin(a) : 0; r[i] = r0 * (1 + st * Math.abs(Math.sin(a)) - st * 0.6 * Math.abs(Math.cos(a)) + 0.35 * p * up * up * up); }
      shine(cx - r0 * 0.35, y - r0 * 0.4, r0 * 0.9, 0.85);
    } else if (t < FALL + SLOSH) {
      // klotsen: platgedrukt bij de landing, dan heen en weer (steeds minder), en al wat groter
      const u = (t - FALL) / SLOSH;
      // bij de landing breed en plat, dan hoog (hij veert iets op), dan weer breed: anderhalf keer heen en weer
      const osc = Math.cos(u * TAU * 1.5);
      const amp = 0.5 * Math.exp(-2.2 * u) * osc * Math.min(1, u / 0.12);
      const grow = 1 + 0.7 * u * u;
      y = cy - r0 * 0.5 * Math.max(0, -amp);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        r[i] = r0 * grow * (1 + amp * Math.cos(2 * a) + 0.08 * Math.exp(-2 * u) * Math.sin(3 * a + u * 11 + ph));
      }
      shine(cx - r0 * grow * (0.35 + amp * 0.25), y - r0 * grow * (0.4 - amp * 0.3), r0 * grow * 0.9, 0.85);
    } else {
      // uitstromen: het water loopt als een ronde golf naar buiten (eerst snel, dan trager), raakt eerst de
      // dichtstbijzijnde randen, loopt daarlangs verder en vult de hoeken het laatst. De rand golft een beetje.
      const u = (t - FALL - SLOSH) / SPREAD;
      const rb = r0 * 1.8;
      const e = 1 - Math.pow(1 - Math.min(1, u), 1.9);
      if (e > 0.72) reveal();
      const front = rb + (reach - rb) * e;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const wob = 1 + (1 - e) * (0.06 * Math.sin(5 * a + u * 7 + ph) + 0.04 * Math.sin(3 * a - u * 5 + ph2));
        r[i] = Math.min(far[i], front * wob);
      }
      shine(cx - front * 0.3, cy - front * 0.35, Math.max(r0 * 1.6, front * 0.7), 0.85 * (1 - e));
      if (u >= 1) { finish(); return; }
    }
    field.style.clipPath = pathOf(cx, y, r);
    raf = requestAnimationFrame(frame);
  };
  field.style.clipPath = pathOf(cx, -r0 * 2, new Array(N).fill(r0));
  raf = requestAnimationFrame(frame);
  return finish;
}
