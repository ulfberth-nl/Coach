// Wedstrijdplan als één veld dat meebeweegt: veeg over het veld of sleep het oranje bolletje
// over de tijdlijn. Spelers glijden naar hun nieuwe plek; daaronder uitklapbaar het rooster per speler.
import { html, useState, useMemo, useRef, useEffect, useLayoutEffect } from '../vendor/preact-htm.js';
import * as M from './match.js';
import { LINE_NAMES } from './planner.js';
import { Field, Icon, Neon, POS_COLORS, useDragSwap, BenchScroll, accentFor, CallStory } from './ui.js';
import { haptic, reduced } from './motion.js';

const BENCH = '#DCE2EE';

export function changes(cards, i) {
  if (i === 0) return { in: [], out: [], shift: null };
  const c = cards[i], prev = cards[i - 1];
  return {
    in: Object.keys(c.pos).filter((id) => !(id in prev.pos)),
    out: Object.keys(prev.pos).filter((id) => !(id in c.pos)),
    shift: c.shift || null
  };
}

export function useAnimatedF(initial, maxF) {
  const [f, setFState] = useState(initial);
  const fr = useRef(initial);
  const raf = useRef(0);
  const setF = (v, animate) => {
    const target = Math.max(0, Math.min(maxF(), v));
    cancelAnimationFrame(raf.current);
    if (!animate) { fr.current = target; setFState(target); return; }
    const from = fr.current;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 320);
      fr.current = from + (target - from) * (1 - Math.pow(1 - k, 3));
      setFState(fr.current);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  return [f, setF, () => fr.current];
}

// Wissels van en naar de bank bij het bladeren: wie eruit gaat vliegt in een boog van het veld naar zijn plek op
// de bank, de invaller tegelijk van de bank naar het veld. Veld en bank zijn twee aparte vlakken, dus een kopie
// van de pil vliegt over beide heen en de echte pil verschijnt pas als de kopie geland is (FLIP).
// Zonder haperen: alleen bij één stap tegelijk, niet als de stappen elkaar snel opvolgen (vlot vegen), niet bij
// Minder beweging. Gemeten wordt alleen op het moment dat de stap valt (geen metingen per beeldje tijdens het vegen),
// en de vlucht zelf is één WAAPI-animatie op transform (compositor), zonder layout.
const FLY_MS = 650; // v0.35.1: was 420 (Raymond: te snel); iets langer dan het glijden binnen het veld (.55 s)
const FLY_GAP = 170; // sneller achter elkaar = vlot vegen: dan springen
const PHASE_MS = FLY_MS + 60; // v0.42.5: eruit, schuiven, erin echt na elkaar: de volgende vertrekt pas als de vorige geland is
const FLY_CSS = ['display', 'alignItems', 'justifyContent', 'gap', 'boxSizing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
  'backgroundColor', 'backgroundImage', 'color', 'fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'textTransform', 'whiteSpace', 'boxShadow',
  'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'marginLeft', 'marginRight', 'opacity', 'transform', 'translate', 'textAlign', 'verticalAlign'];
function snapshot(src) {
  const dst = src.cloneNode(true);
  const a = [src, ...src.querySelectorAll('*')], b = [dst, ...dst.querySelectorAll('*')];
  for (let k = 0; k < a.length; k++) {
    const cs = getComputedStyle(a[k]);
    for (const p of FLY_CSS) b[k].style[p] = cs[p];
    b[k].removeAttribute('class');
    b[k].removeAttribute('data-pid');
  }
  return dst;
}
// Gemeten wordt de plek waar een pil uitkomt (layout), niet waar hij nu getekend wordt: een doorschuiver die nog
// glijdt (transition) of een bankpil die nog opzij schuift (FLIP) staat zo al op zijn eindplek.
function offIn(el, root) {
  let x = 0, y = 0, n = el;
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return { x, y };
}
function measureSpots(zone) {
  const map = {};
  const field = zone.querySelector('.field');
  const sc = zone.querySelector('.benchrow .scroll') || zone.querySelector('.benchrow');
  if (field) {
    const fr = field.getBoundingClientRect();
    for (const sp of field.querySelectorAll('.spot[data-pid]:not(.keeperspot)')) {
      const id = sp.dataset.pid;
      if (!id || id.indexOf(':') !== -1) continue;
      const p = sp.querySelector('.pill');
      if (!p) continue;
      const L = parseFloat(sp.style.left), T = parseFloat(sp.style.top);
      if (!isFinite(L) || !isFinite(T)) continue;
      const o = offIn(p, sp);
      const wd = p.offsetWidth, ht = p.offsetHeight;
      // de plek staat met translate (bijv. -50% -50%) om zijn punt heen; die verschuiving rekenen we mee
      const tr = (getComputedStyle(sp).translate || '').split(' ');
      const tv = (v, size) => (!v || v === 'none' ? 0 : v.slice(-1) === '%' ? (parseFloat(v) / 100) * size : parseFloat(v) || 0);
      const tx = tv(tr[0], sp.offsetWidth), ty = tv(tr[1], sp.offsetHeight);
      map[id] = { w: 'f', cx: (L / 100) * fr.width + tx + o.x + wd / 2, cy: (T / 100) * fr.height + ty + o.y + ht / 2, wd, ht, el: p, sp };
    }
  }
  if (sc) {
    for (const p of sc.querySelectorAll('[data-pid]')) {
      const id = p.dataset.pid;
      if (!id) continue;
      const o = offIn(p, sc); // .scroll staat relative: de bankplek binnen de rij, los van het scrollen
      const wd = p.offsetWidth, ht = p.offsetHeight;
      map[id] = { w: 'b', cx: o.x + wd / 2, cy: o.y + ht / 2, wd, ht, el: p };
    }
  }
  return map;
}
// Zwevers (wie straks erin komt, schuin boven een pil) als losse kopieën, zodat ze bij een wissel kunnen vervagen
// terwijl de echte invaller van de bank aan komt vliegen (de zwever zelf is dan al uit het veld verdwenen).
// De kopie wordt gemaakt zolang de zwever er nog is (bij de wissel is hij al weg); opnieuw alleen als er iets verandert.
function ghostShots(zone, old) {
  const out = [];
  for (const g of zone.querySelectorAll('.field .ghost')) {
    const r = g.getBoundingClientRect();
    if (!r.width) continue;
    const sig = g.textContent + '|' + g.className + '|' + Math.round(r.left) + ',' + Math.round(r.top);
    const prev = old.find((x) => x.sig === sig);
    out.push(prev || { r, sig, c: snapshot(g) });
  }
  return out;
}
function fadeGhosts(list, wait = 0) {
  for (const { r, c } of list) {
    Object.assign(c.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', zIndex: '59', pointerEvents: 'none', translate: 'none', transform: 'none' });
    document.body.appendChild(c);
    try {
      const a = c.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.86) translateY(6px)' }], { duration: FLY_MS * 0.8, delay: wait, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' });
      a.onfinish = () => c.remove();
      a.oncancel = () => c.remove();
    } catch (e) { c.remove(); }
  }
}

// De bank houdt de plek vrij van wie het veld in gaat, tot hij echt opstijgt: zonder dat schuift de buurman al onder
// hem door terwijl hij nog op zijn beurt wacht. Bij een wissel (sig verandert) blijft wie de bank verliet als lege
// plek op zijn oude plaats staan (held); useBenchFly zegt via onHold hoe lang (tot de invaller vertrekt). Daarna sluit
// de rij zich en schuiven de anderen gewoon op (de bank doet dat zelf).
export function useBenchHold(bench, sig, on = true) {
  const st = useRef({ sig, bench, gone: [] });
  const [, bump] = useState(0);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!on) st.current = { sig, bench, gone: [] };
  else if (st.current.sig !== sig) {
    const old = st.current.bench;
    st.current = { sig, bench, gone: old.filter((id) => bench.indexOf(id) === -1).map((id) => ({ id, k: old.indexOf(id) })) };
  } else st.current.bench = bench;
  const gone = st.current.gone.filter((g) => bench.indexOf(g.id) === -1);
  const list = bench.slice();
  for (const g of gone) list.splice(Math.min(g.k, list.length), 0, g.id);
  const onHold = (ms) => {
    clearTimeout(timer.current);
    const clear = () => { if (st.current.gone.length) { st.current.gone = []; bump((x) => x + 1); } };
    if (ms > 0) timer.current = setTimeout(clear, ms); else clear();
  };
  return { list, held: gone.map((g) => g.id), onHold };
}

// opts.any: ook bij meer stappen tegelijk (live: een groepswissel); opts.track: opnieuw meten bij elke tekening,
// want live verandert de bank (volgorde, scroll) en komen er zwevers bij tussen twee wissels.
export function useBenchFly(zoneRef, i, on, key, opts = {}) {
  const prev = useRef(null);
  const lastI = useRef(i);
  const lastKey = useRef(key);
  const lastAt = useRef(0);
  const live = useRef([]);
  const ghosts = useRef([]);
  const land = () => { for (const x of live.current) x.done(); live.current = []; };
  useEffect(() => land, []);
  useLayoutEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;
    // ander plan of ander veld (bijv. opnieuw doorgerekend, spieken): opnieuw meten, niet vliegen
    if (lastKey.current !== key) { lastKey.current = key; lastI.current = i; prev.current = measureSpots(zone); if (opts.onHold) opts.onHold(0); return; }
    if (lastI.current === i && prev.current) {
      if (opts.track) {
        // alleen tussen wissels opnieuw meten, niet terwijl er nog iets vliegt
        if (!live.current.some((x) => x.fly.isConnected)) prev.current = measureSpots(zone);
        if (opts.ghosts) ghosts.current = ghostShots(zone, ghosts.current);
      }
      return;
    }
    const step = i - lastI.current;
    lastI.current = i;
    const now = performance.now();
    const quick = now - lastAt.current < FLY_GAP;
    lastAt.current = now;
    const before = prev.current;
    const after = measureSpots(zone);
    prev.current = after;
    land();
    const gs = ghosts.current;
    ghosts.current = [];
    if (!on || !before || (opts.any ? step === 0 : Math.abs(step) !== 1) || quick || reduced() || typeof Element.prototype.animate !== 'function') { if (opts.onHold) opts.onHold(0); return; }
    const field = zone.querySelector('.field');
    const sc = zone.querySelector('.benchrow .scroll') || zone.querySelector('.benchrow');
    if (!field || !sc) { if (opts.onHold) opts.onHold(0); return; }
    const fr = field.getBoundingClientRect(), br = sc.getBoundingClientRect();
    const abs = (m) => (m.w === 'f' ? { x: fr.left + m.cx - m.wd / 2, y: fr.top + m.cy - m.ht / 2 } : { x: br.left + sc.clientLeft + m.cx - m.wd / 2 - sc.scrollLeft, y: br.top + sc.clientTop + m.cy - m.ht / 2 });
    let n = 0;
    // naar een andere linie in het veld: de plek wordt in een andere rij gezet, en dan glijdt hij niet (geen
    // transition) maar verschijnt hij op zijn nieuwe plek. Die laten we ook vliegen. Wie wel glijdt, blijft glijden.
    // Hooguit twee, anders (nieuwe opstelling na de rust) wordt het druk.
    const glides = (sp) => { try { return sp.getAnimations().some((x) => x.transitionProperty === 'left' || x.transitionProperty === 'top'); } catch (e) { return true; } };
    const relink = Object.keys(after).filter((id) => {
      const a = before[id], b = after[id];
      return a && a.w === 'f' && b.w === 'f' && Math.hypot(a.cx - b.cx, a.cy - b.cy) > 4 && (a.el !== b.el || !glides(b.sp));
    });
    // Rustig na elkaar, zoals het op het veld gaat: eerst wie eruit gaat naar de bank, dan schuiven in het veld,
    // dan de invaller erin. Bij Ongedaan vanzelf andersom (wie erin kwam gaat eerst terug naar de bank).
    // Een doorschuiver binnen zijn linie (die zou glijden) vliegt nu ook, zodat hij op zijn beurt wacht.
    const moves = Object.keys(after).filter((id) => { const a = before[id], b = after[id]; return a && a.w === 'f' && b.w === 'f' && Math.hypot(a.cx - b.cx, a.cy - b.cy) > 4; });
    const flyMoves = moves.length <= 3 ? moves : relink.length <= 2 ? relink : [];
    const ids = Object.keys(after).filter((id) => {
      const a = before[id], b = after[id];
      if (!a) return false;
      if (a.w === b.w && flyMoves.indexOf(id) === -1) return false;
      // net met de vinger neergezet: die landt al zelf
      return !((b.sp && b.sp.classList.contains('landing')) || zone.dataset.dragId === id);
    });
    const phaseOf = (id) => { const a = before[id], b = after[id]; return a.w === 'f' && b.w === 'b' ? 0 : a.w === b.w ? 1 : 2; };
    const has = [0, 1, 2].map((k) => ids.some((id) => phaseOf(id) === k));
    // start van elke fase: de volgende begint als de vorige bijna geland is; lege fases slaan we over
    const starts = [];
    let at = 0;
    for (let k = 0; k < 3; k++) { starts[k] = at; if (has[k]) at += PHASE_MS; }
    const inPhase = [0, 0, 0];
    ids.sort((x, y) => phaseOf(x) - phaseOf(y));
    // de zwevers van die wissel vervagen terwijl de invaller aan komt vliegen
    if (opts.ghosts && step > 0) fadeGhosts(gs, has[2] ? starts[2] : 0);
    // de bank houdt de plek van wie het veld in gaat vrij tot hij opstijgt (useBenchHold)
    if (opts.onHold) opts.onHold(has[2] ? starts[2] : 0);
    for (const id of ids) {
      const a = before[id], b = after[id];
      const from = abs(a), to = abs(b);
      // bankplek buiten beeld (volle bank): naar de rand van de bank vliegen en daar vervagen
      let fade = false;
      if (b.w === 'b' && (to.x < br.left - 4 || to.x + b.wd > br.right + 4)) { to.x = Math.max(br.left, Math.min(br.right - b.wd, to.x)); fade = true; }
      const out = b.w === 'b' && a.w === 'f';
      const shift = a.w === b.w;
      const fly = snapshot(b.el);
      Object.assign(fly.style, { position: 'fixed', left: to.x + 'px', top: to.y + 'px', width: b.wd + 'px', height: b.ht + 'px', margin: '0', zIndex: '60', pointerEvents: 'none', translate: 'none', transform: 'none', opacity: '1', willChange: 'transform' });
      const ring = shift ? '0 0 0 2px #7FA6FF' : out ? '0 0 0 2.5px #F59E0B' : '0 0 0 2.5px #22C55E';
      const own = fly.style.boxShadow && fly.style.boxShadow !== 'none' ? ', ' + fly.style.boxShadow : '';
      fly.style.boxShadow = ring + ', 0 12px 26px -10px rgba(17,24,39,.55)' + own;
      document.body.appendChild(fly);
      // in het veld de hele plek verbergen (ook de tijd eronder), op de bank de pil
      const hid = b.w === 'f' && b.sp ? b.sp : b.el;
      hid.setAttribute('data-fly', '1');
      // verschil tussen de middens (de pil schaalt om zijn midden van de oude naar de nieuwe maat)
      const dx = (from.x + a.wd / 2) - (to.x + b.wd / 2), dy = (from.y + a.ht / 2) - (to.y + b.ht / 2);
      // gelijk schalen (geen uitgerekte letters): een invaller wacht nu even op de bank tot hij aan de beurt is
      const u = a.ht / b.ht;
      const sx = u, sy = u;
      // lichte boog: halverwege een stukje opzij, weg van het midden van het veld. Een doorschuiver gaat recht,
      // langs de stippellijn die zijn looproute liet zien.
      const bend = shift ? 0 : (from.x + a.wd / 2 < fr.left + fr.width / 2 ? -1 : 1) * Math.min(26, Math.abs(dy) * 0.12);
      const ph = phaseOf(id);
      const delay = starts[ph] + inPhase[ph] * 90;
      inPhase[ph]++;
      n++;
      let anim = null;
      const done = () => {
        if (!fly.isConnected) return;
        try { if (anim) anim.cancel(); } catch (e) { /* al klaar */ }
        fly.remove();
        hid.removeAttribute('data-fly');
      };
      try {
        anim = fly.animate([
          { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 1 },
          { transform: `translate(${dx * 0.45 + bend}px, ${dy * 0.45}px) scale(${(sx + 1) / 2 * 1.06}, ${(sy + 1) / 2 * 1.06})`, opacity: 1, offset: 0.5 },
          { transform: 'translate(0, 0) scale(1, 1)', opacity: fade ? 0 : 1 }
        ], { duration: FLY_MS, delay, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'backwards' });
        anim.onfinish = done;
        anim.oncancel = done;
      } catch (e) { done(); continue; }
      live.current.push({ done, fly });
    }
  });
}

// horizontaal vegen verandert f; pillen blijven sleepbaar als dat aan staat
export function useScrub(ref, fns) {
  const cur = useRef(fns);
  cur.current = fns;
  // opnieuw binden als het vlak een nieuw element is geworden (anders werkt vegen niet meer)
  const [node, setNode] = useState(null);
  useLayoutEffect(() => { if (ref.current !== node) setNode(ref.current); });
  useEffect(() => {
    const el = node;
    if (!el) return undefined;
    let st = null;
    const down = (e) => {
      if (cur.current.skipPills() && e.target.closest('[data-pid]')) return;
      // de pijlknoppen bij de keeper stappen zelf door de tijd
      if (e.target.closest('.fstep')) return;
      // een volle bank scrollt zelf opzij
      if (e.target.closest('.scroll.ovf')) return;
      st = { x: e.clientX, y: e.clientY, f0: cur.current.get(), active: false };
    };
    const move = (e) => {
      if (!st) return;
      // spieken (vinger stil op het veld) of slepen van een speler: dan niet door de momenten vegen
      if (el.dataset.peek || el.classList.contains('dragging')) { st = null; return; }
      const dx = e.clientX - st.x;
      if (!st.active) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - st.y)) return;
        st.active = true;
      }
      e.preventDefault();
      cur.current.set(st.f0 - dx / 120, false);
    };
    const up = (e) => {
      if (!st) return;
      if (st.active) {
        const dx = e.clientX - st.x;
        let target = Math.round(cur.current.get());
        if (Math.abs(dx) > 30 && target === Math.round(st.f0)) target += dx < 0 ? 1 : -1;
        cur.current.set(target, true);
        el.dataset.justDragged = '1';
        setTimeout(() => { delete el.dataset.justDragged; }, 60);
      }
      st = null;
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [node]);
}

// Wie er bij het volgende moment verandert, als zwevers achter de spelers (zelfde taal als live).
const LORD = { V: 0, M: 1, A: 2 };
export function ghostsFor(next, pos, nick) {
  const g = {};
  if (!next || next.kind !== 'swap') return g;
  for (const p of next.pairs || [{ out: next.out, in: next.in, shift: next.shift }]) {
    const extra = next.pinned ? ' pinned' : '';
    if (p.shift && p.shift.id in pos) {
      const from = pos[p.shift.id], to = p.shift.to;
      g[p.out] = { name: nick(p.shift.id), kind: 'shift' + extra, dir: LORD[to] < LORD[from] ? '↑' : LORD[to] > LORD[from] ? '↓' : '↔' };
      g[p.shift.id] = { name: nick(p.in), kind: 'in' + extra };
    } else g[p.out] = { name: nick(p.in), kind: 'in' + extra };
  }
  return g;
}

// Zelfde badges als live: oranje omlaag op wie eruit gaat, blauw op de doorschuiver (in de planner zonder dimmen)
export function swapsFor(next, pos) {
  if (!next || next.kind !== 'swap') return null;
  const marks = {}, involved = [];
  for (const p of next.pairs || [{ out: next.out, in: next.in, shift: next.shift }]) {
    marks[p.out] = { k: 'out' }; involved.push(p.out);
    if (p.shift && p.shift.id in pos) { marks[p.shift.id] = { k: 'sh' }; involved.push(p.shift.id); }
  }
  return { marks, involved, links: [], focus: false };
}

// Paren van een moment na slepen in de planner: het nieuwe paar komt erbij, paren met dezelfde spelers vervallen.
export function pairsAfterDrag(next, out, inn, perMoment) {
  const cur = (next && next.pairs) || [];
  let list = cur.filter((p) => p.out !== out && p.in !== inn && p.out !== inn && p.in !== out).map((p) => ({ out: p.out, in: p.in }));
  list.push({ out, in: inn });
  while (list.length > Math.max(1, perMoment)) list.shift();
  return list;
}

const SPARK = 'M12 3.5l1.9 5.2 5.6 1.8-5.6 1.8L12 17.5l-1.9-5.2-5.6-1.8 5.6-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z';
// Netwerk tijdens het doorrekenen: licht dat over de belijning loopt, en lijntjes tussen spelers die naast elkaar staan.
function runNet(svg) {
  const f = svg.closest('.field');
  const NS = 'http://www.w3.org/2000/svg';
  const anims = [];
  let iv = null;
  const clear = () => { anims.forEach((a) => { try { a.cancel(); } catch (e) { /* al weg */ } }); while (svg.firstChild) svg.removeChild(svg.firstChild); };
  const stop = () => { if (iv) clearInterval(iv); iv = null; };
  if (!f || typeof svg.animate !== 'function') return { stop, clear };
  const fr = f.getBoundingClientRect();
  if (!fr.width) return { stop, clear };
  svg.setAttribute('viewBox', `0 0 ${fr.width.toFixed(1)} ${fr.height.toFixed(1)}`);
  const mk = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); svg.appendChild(e); return e; };
  const rel = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - fr.left, y: r.top - fr.top, w: r.width, h: r.height }; };
  const COL = ['#67E8F9', '#A78BFA', '#86EFAC'];
  const runs = [];
  const ln = f.querySelector('.lines');
  if (ln) { const r = rel(ln); runs.push(mk('rect', { x: r.x + 1, y: r.y + 1, width: Math.max(0, r.w - 2), height: Math.max(0, r.h - 2), rx: 6 })); }
  f.querySelectorAll('.arc').forEach((a) => {
    const r = rel(a);
    runs.push(mk('path', { d: a.classList.contains('top') ? `M${r.x + 1} ${r.y} A${r.w / 2 - 1} ${r.h - 1} 0 0 0 ${r.x + r.w - 1} ${r.y}` : `M${r.x + 1} ${r.y + r.h} A${r.w / 2 - 1} ${r.h - 1} 0 0 1 ${r.x + r.w - 1} ${r.y + r.h}` }));
  });
  runs.forEach((el, i) => {
    el.setAttribute('class', 'nw-run'); el.setAttribute('pathLength', '100'); el.setAttribute('stroke', COL[i % 3]);
    anims.push(el.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 1400 + i * 260, iterations: Infinity }));
  });
  const pts = [...f.querySelectorAll('.spot:not(.keeperspot):not(.exitspot):not(.empty)')].map((s) => { const r = rel(s.querySelector('.sp-in') || s); return [r.x + r.w / 2, r.y + r.h / 2]; });
  const pairs = [];
  pts.forEach((a, i) => {
    pts.map((b, j) => [j, Math.hypot(a[0] - b[0], a[1] - b[1])]).filter((x) => x[0] !== i).sort((x, y) => x[1] - y[1]).slice(0, 2)
      .forEach(([j]) => { if (!pairs.some((p) => (p[0] === i && p[1] === j) || (p[0] === j && p[1] === i))) pairs.push([i, j]); });
  });
  const tick = () => {
    pairs.slice().sort(() => Math.random() - 0.5).slice(0, 3).forEach(([i, j], q) => {
      const a = pts[i], b = pts[j];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const l = mk('line', { x1: a[0].toFixed(1), y1: a[1].toFixed(1), x2: b[0].toFixed(1), y2: b[1].toFixed(1), stroke: COL[q], class: 'nw-link' });
      l.style.strokeDasharray = len;
      const an = l.animate([{ strokeDashoffset: len, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: 0.5 }, { strokeDashoffset: -len, opacity: 0 }], { duration: 560, easing: 'ease-in-out' });
      an.onfinish = () => l.remove();
    });
  };
  if (pairs.length) { setTimeout(tick, 280); iv = setInterval(tick, 240); }
  return { stop, clear };
}

export function PlanView({ match, team, editable = false, onSwap, initialIndex = 0, nowIndex = -1, compact = false, liveT = null, onSwapNow = null, planner = false, onPin = null, onUnpin = null, onIndex = null, children = null, onPinHere = null, onLocked = null, onTour = null, onBreakSwap = null, thinking = null }) {
  const nick = (id) => M.nickOf(team, id);
  const END = M.matchEnd(team);
  const L = M.periodLen(team);
  const { cards } = useMemo(() => M.timeline(match, team), [match, team]);
  const maxF = () => cards.length - 1;
  const [f, setF, getF] = useAnimatedF(Math.min(initialIndex, cards.length - 1), maxF);
  const [roster, setRoster] = useState(false);
  const zone = useRef(null);
  const track = useRef(null);
  const i = Math.max(0, Math.min(cards.length - 1, Math.round(f)));
  const c0 = cards[i];
  // doorrekenen (Autopilot): het veld loopt vol met de AI-kleuren en de spelers ploppen daarna op hun plek (alleen css)
  const c = c0;
  const ch = changes(cards, i);
  const canEdit = !planner && editable && i === 0;
  // homescherm: bij een later wisselmoment = dit moment vastzetten (speldje), net als in de planner
  const canPinHere = !planner && editable && !!onPinHere && i > 0 && c.kind === 'swap' && !c.past;
  // homescherm: de opstelling bij de start van een volgende periode (rust) aanpassen = die opstelling vastzetten
  const canBreak = !planner && editable && !!onBreakSwap && i > 0 && c.kind === 'lineup' && !c.past;
  // planner: het volgende moment (achtergrond) plan je door op de voorgrond te slepen
  const nx = i + 1 < cards.length ? cards[i + 1] : null;
  const canPlan = planner && !!onPin && !match.finished && nx && nx.kind === 'swap' && !nx.past && i >= Math.max(0, nowIndex);
  const [peek, setPeek] = useState(false);
  // kleurranden van het volgende moment: oranje = eruit (veld), groen = erin (bank)
  const nxPairs = nx && nx.kind === 'swap' ? nx.pairs || [{ out: nx.out, in: nx.in }] : [];
  // planner: op een opstelling (start van een periode) staat alleen die opstelling, nog zonder zwevers
  const calm = planner && c.kind === 'lineup';
  const nxIns = calm ? [] : nxPairs.map((p) => p.in);
  // klikje bij elk wisselmoment dat je passeert (trillen op Android, klikgeluid op de iPhone)
  const lastI = useRef(i);
  useEffect(() => { if (lastI.current !== i) { lastI.current = i; haptic('select'); setPeek(false); } if (onIndex) onIndex(i); }, [i]);
  const lines = c.lines || M.linesOf(match, team);
  const swapNoOf = (card) => cards.filter((x) => x.kind === 'swap' && x.t <= card.t).length;
  const perMoment = M.effRules(match, team).perMoment || 1;
  const planHint = (a, b) => {
    if (b.slice(0, 5) === 'line:') return null;
    const aF = a in c.pos, bF = b in c.pos;
    if (aF === bF) return null;
    const out = aF ? a : b, inn = aF ? b : a;
    return `${M.nickOf(team, inn)} erin voor ${M.nickOf(team, out)} · wissel ${swapNoOf(nx)}`;
  };
  const planDrop = (a, b) => {
    const aF = a in c.pos;
    const out = aF ? a : b, inn = aF ? b : a;
    onPin(nx.t, pairsAfterDrag(nx, out, inn, perMoment), swapNoOf(nx));
  };
  // dit moment aanpassen (speldje), zoals live: bankspeler op een veldspeler = hij komt erin (kwam die veldspeler
  // net erin, dan neemt de bankspeler zijn beurt over); veld op veld = ruilen van plek of linie; naar een lege
  // plek (+) = andere opstelling vanaf dit moment.
  const herePairs = c.kind === 'swap' ? c.pairs || [{ out: c.out, in: c.in }] : [];
  const herePin = (match.pins || []).find((x) => x.t === c.t);
  const hereMoves = (herePin && herePin.moves) || [];
  const hereMove = (a, b) => {
    if (a === match.keeperId || b === match.keeperId) return null;
    if (b.slice(0, 5) === 'line:') {
      const to = b.split(':')[1];
      if (!(a in c.pos)) return null;
      const n = M.formationAfter(lines, c.pos[a], to);
      return n ? { kind: 'form', move: { a, to }, lines: n } : null;
    }
    const aF = a in c.pos, bF = b in c.pos;
    if (aF && bF) return { kind: c.pos[a] === c.pos[b] ? 'place' : 'line', move: { a, b } };
    if (aF === bF) return null;
    const field = aF ? a : b, inn = aF ? b : a;
    if (herePairs.some((p) => p.out === inn)) return null; // ging net zelf eruit
    const pr = herePairs.find((p) => p.in === field);
    return { kind: 'swap', out: pr ? pr.out : field, in: inn };
  };
  const hereHint = (a, b) => {
    const mv = hereMove(a, b);
    if (!mv) return null;
    const tail = ` · wissel ${swapNoOf(c)} vast`;
    if (mv.kind === 'form') return M.formationLabel(lines, c.pos[a], mv.move.to) + ' vanaf hier';
    if (mv.kind === 'place') return `Ruil van plek met ${M.nickOf(team, b)}${tail}`;
    if (mv.kind === 'line') return `Ruil van linie met ${M.nickOf(team, b)}${tail}`;
    return `${M.nickOf(team, mv.in)} erin voor ${M.nickOf(team, mv.out)}${tail}`;
  };
  const hereDrop = (a, b) => {
    const mv = hereMove(a, b);
    if (!mv) return;
    if (mv.kind === 'swap') onPinHere(c.t, pairsAfterDrag(c, mv.out, mv.in, perMoment), swapNoOf(c), hereMoves);
    else onPinHere(c.t, herePairs, swapNoOf(c), hereMoves.concat([mv.move]), mv.kind);
  };
  // vastgezet (game plan): een speler pakken doet niets, maar zegt wel waarom en waar je het wel aanpast.
  // Vegen opzij door het plan blijft gewoon werken; alleen tikken, vasthouden of omhoog/omlaag slepen telt.
  useEffect(() => {
    const el = zone.current;
    if (!el || !onLocked || planner) return undefined;
    let st = null, said = false;
    const say = (pill) => {
      if (said) return; said = true;
      if (pill) { pill.classList.remove('nope'); void pill.offsetWidth; pill.classList.add('nope'); }
      haptic('no');
      onLocked();
    };
    const down = (e) => {
      const p = e.target.closest('[data-pid]');
      if (!p || !p.dataset.pid) return;
      said = false;
      st = { x: e.clientX, y: e.clientY, p: p.querySelector('.pill') || p, timer: setTimeout(() => say(st && st.p), 420) };
    };
    const move = (e) => {
      if (!st) return;
      const dx = Math.abs(e.clientX - st.x), dy = Math.abs(e.clientY - st.y);
      if (dx > 10 && dx > dy) { clearTimeout(st.timer); st = null; return; } // vegen door het plan
      if (dy > 14) { clearTimeout(st.timer); say(st.p); st = null; }
    };
    const up = () => { if (!st) return; clearTimeout(st.timer); say(st.p); st = null; };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [!!onLocked, planner]);
  // keeper slepen bij de start: van en naar de keeperplek
  const keeperHint = (a, b) => { const k = match.keeperId; const o = a === k ? b : a; return o.slice(0, 5) === 'line:' ? null : `${M.nickOf(team, o)} keept · ${M.nickOf(team, k)} neemt zijn plek`; };
  const breakHint = (a, b) => {
    if (b.slice(0, 5) === 'line:' || a.slice(0, 5) === 'line:') return null;
    const per = M.periodLabel(team, c.period);
    if (!(a in c.pos) && !(b in c.pos)) return null;
    if (a in c.pos && b in c.pos) return `Ruil met ${M.nickOf(team, b)} · ${per} vast`;
    const inn = a in c.pos ? b : a, out = a in c.pos ? a : b;
    return `${M.nickOf(team, inn)} begint de ${per} voor ${M.nickOf(team, out)}`;
  };
  const breakDrop = (a, b) => { if (breakHint(a, b)) onBreakSwap(c.period, c.t, M.swapInLineup({ pos: c.pos, bench: c.bench, slots: c.slots }, a, b)); };
  useDragSwap(zone, canEdit || canPlan || canPinHere || canBreak, (a, b) => (canPlan ? planDrop(a, b) : canPinHere ? hereDrop(a, b) : canBreak ? breakDrop(a, b) : onSwap && onSwap(a, b)), (a, b) => (canPlan ? planHint(a, b) : canPinHere ? hereHint(a, b) : canBreak ? breakHint(a, b)
    : canEdit && match.keeperId && (a === match.keeperId || b === match.keeperId) ? keeperHint(a, b)
    : b.slice(0, 5) === 'line:'
    ? (a in c.pos ? M.formationLabel(lines, c.pos[a], b.split(':')[1]) : null)
    : 'Ruil met ' + M.nickOf(team, b)));
  useScrub(zone, { get: getF, set: setF, skipPills: () => (editable && (Math.round(getF()) === 0 || canPinHere || canBreak)) || canPlan });
  // spieken: vinger stil op een leeg stuk veld = het volgende moment op ware grootte
  useEffect(() => {
    const el = zone.current;
    if (!el || !planner) return undefined;
    let tm = 0, sx = 0, sy = 0;
    const stop = () => { clearTimeout(tm); tm = 0; if (el.dataset.peek) { delete el.dataset.peek; setPeek(false); } };
    const down = (e) => {
      if (e.target.closest('[data-pid], .keeperspot, .benchrow')) return;
      sx = e.clientX; sy = e.clientY;
      tm = setTimeout(() => { el.dataset.peek = '1'; setPeek(true); haptic('select'); }, 380);
    };
    const move = (e) => { if (tm && !el.dataset.peek && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { clearTimeout(tm); tm = 0; } };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => { stop(); el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
  }, [planner]);

  const timeOf = (x) => {
    const k = Math.max(0, Math.min(cards.length - 1, Math.floor(x)));
    const a = cards[k].t, b = k + 1 < cards.length ? cards[k + 1].t : END;
    return a + (b - a) * Math.max(0, Math.min(1, x - k));
  };
  const fOfTime = (t) => {
    let k = 0;
    while (k + 1 < cards.length && cards[k + 1].t <= t) k++;
    const a = cards[k].t, b = k + 1 < cards.length ? cards[k + 1].t : END;
    return k + (b > a ? Math.min(1, (t - a) / (b - a)) : 0);
  };
  const label = (t) => {
    const p = Math.min(team.periods - 1, Math.floor(t / L));
    return M.periodLabel(team, p) + ' ' + M.fmt(t - p * L);
  };

  // slepen over de tijdlijn (en over het rooster)
  useEffect(() => {
    const els = [track.current, zone.current && zone.current.parentElement.querySelector('.rooster .grid')].filter(Boolean);
    let active = null;
    const at = (el, x) => {
      const r = (el.querySelector('.cells') || el).getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (x - r.left) / r.width));
      // tijdlijn: gelijk verdeelde bolletjes; rooster: echte tijd
      setF(el === track.current ? p * (cards.length - 1) : fOfTime(p * END), false);
    };
    const downs = els.map((el) => { const h = (e) => { if (e.target.closest('.tl-pin.tap')) return; active = el; at(el, e.clientX); }; el.addEventListener('pointerdown', h); return [el, h]; });
    const move = (e) => { if (active) { e.preventDefault(); at(active, e.clientX); } };
    const up = () => { if (active) { active = null; setF(Math.round(getF()), true); } };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    return () => { downs.forEach(([el, h]) => el.removeEventListener('pointerdown', h)); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [cards, roster]);

  // speldje wegtikken = dat moment weer aan de app geven (niet bij een game plan: daar is het bord de baas)
  const canUnpin = !!onUnpin && !M.isOwn(match, team);
  const [unpinning, setUnpinning] = useState(null);
  const unpinTap = (t, no) => {
    if (unpinning != null) return;
    haptic('select');
    setUnpinning(t);
    setTimeout(() => { setUnpinning(null); onUnpin(t, no); }, reduced() ? 0 : 200);
  };
  const swapNo = [];
  let n = 0;
  for (const cc of cards) swapNo.push(cc.kind === 'swap' ? ++n : 0);
  const title = c.kind === 'lineup' ? (c.period === 0 ? 'Start' : 'Opstelling ' + M.periodLabel(team, c.period)) : `Wissel ${swapNo[i]} van ${n}`;
  const t = timeOf(f);
  const pct = (t / END) * 100;
  const n1 = Math.max(1, cards.length - 1);
  const dotPct = (k) => (k / n1) * 100;
  const headPct = (f / n1) * 100;
  const kids = match.present.filter((id) => id !== match.keeperId);
  const segs = cards.map((cc, k) => ({ a: cc.t, b: k + 1 < cards.length ? cards[k + 1].t : END, pos: cc.pos }));
  const status = i < nowIndex ? 'Gedaan' : i === nowIndex ? 'Nu' : nowIndex >= 0 ? 'Gepland' : null;
  // tijdens de wedstrijd: waar staan we nu, hoe lang nog tot dit moment
  const live = liveT != null && nowIndex >= 0 && !match.finished;
  const nowPct = live ? (fOfTime(liveT) / n1) * 100 : null;
  const until = live && i > nowIndex ? c.t - liveT : null;
  const pillText = label(t) + (live ? (i < nowIndex ? ' · geweest' : until != null ? (until > 0 ? ' · over ' + M.fmt(until) : ' · nu!') : '') : '');
  const isNext = live && i === nowIndex + 1 && c.kind === 'swap' && onSwapNow;
  const multi = c.kind === 'swap' && c.ins && c.ins.length > 1;
  const swapText = c.kind === 'swap' ? (multi ? `${c.ins.map(nick).join(', ')} erin` : `${nick(c.in)} erin voor ${nick(c.out)}`) : '';

  // thinking: de app rekent het plan door. 'run': de spelers worden Autopilot-icoontjes (✦), de belijning gloeit en er
  // loopt licht overheen, en tussen buren flitsen een paar lijntjes (hooguit drie tegelijk, ook rustig met 11 spelers).
  // 'done': de lijnen doven en de spelers ploppen van achter naar voor terug. Niet na eigen sleepwerk (dan is
  // thinking null) en niet bij Minder beweging.
  const eq = compact && !reduced() ? thinking : null;
  const benchNow = peek && nx ? nx.bench : c.bench;
  const hold = useBenchHold(benchNow, i, !peek && !eq);
  useBenchFly(zone, i, !peek && !eq, peek ? null : cards, { onHold: hold.onHold });
  const eqBelow = useMemo(() => (eq ? () => html`<span class="apx" aria-hidden="true"><svg viewBox="0 0 24 24"><path d=${SPARK} /></svg></span>` : null), [eq]);
  const netRef = useRef(null);
  const netCtl = useRef(null);
  useEffect(() => {
    if (eq !== 'run' || !netRef.current) return;
    const ctl = runNet(netRef.current);
    netCtl.current = ctl;
    return () => { if (netCtl.current === ctl) netCtl.current = null; ctl.stop(); setTimeout(ctl.clear, 500); };
  }, [eq === 'run']);
  return html`<div class=${'planview col' + (compact ? ' compact' : '') + (eq === 'run' ? ' eqrun' : eq === 'done' ? ' eqdone' : '')} style="gap:8px">
    <div class="tl" ref=${track} aria-label="Tijdlijn">
      <span class="tl-line"></span>
      ${cards.map((cc, k) => (k > 0 && cc.kind === 'lineup' ? html`<span class="tl-break" style=${`left:${dotPct(k - 0.5)}%`}><b>${team.periods === 2 ? 'rust' : 'pauze'}</b></span>` : null))}
      ${cards.map((cc, k) => html`<span class=${'tl-dot' + (k < i ? ' past' : k === i ? ' cur' : '') + (cc.kind === 'lineup' ? ' lu' : '') + (cc.pinned ? ' pinned' : '')} style=${`left:${dotPct(k)}%`}></span>`)}
      ${cards.map((cc, k) => (cc.pinned && !cc.past
        ? canUnpin
          ? html`<button type="button" class=${'tl-pin tap' + (unpinning === cc.t ? ' out' : '')} key=${'pin' + cc.t} style=${`left:${dotPct(k)}%`}
              aria-label=${'Speldje bij wissel ' + swapNo[k] + ' weghalen'} onClick=${(e) => { e.stopPropagation(); unpinTap(cc.t, swapNo[k]); }}><${Icon} name="pin" size=${13} /></button>`
          : html`<span class="tl-pin" key=${'pin' + cc.t} style=${`left:${dotPct(k)}%`} aria-label="Vastgezet"><${Icon} name="pin" size=${13} /></span>`
        : null))}
      ${live && html`<span class="tl-now" style=${`left:${nowPct}%`}></span>`}
      <span class="tl-head" style=${`left:${headPct}%`}><span class="tl-time" style=${`transform:translateX(-${headPct}%)`}>${pillText}</span></span>
    </div>
    ${!compact && html`<div class=${'between' + (planner ? ' plnav' : '')}>
      <button type="button" class="iconbtn" aria-label="Vorige" onClick=${() => setF(i - 1, true)} disabled=${i === 0}><span style="transform:rotate(180deg);display:inline-flex"><${Icon} name="chev" /></span></button>
      <div class=${planner ? 'plnav-t' : 'col'} style=${planner ? '' : 'gap:0;align-items:center'}>
        <span class="h2">${planner && live && i === nowIndex ? 'Nu' : title}</span>
        ${planner && live && i !== nowIndex
          ? html`<button type="button" class="tonow" onClick=${() => setF(nowIndex, true)}>terug naar nu</button>`
          : planner ? (status && i !== nowIndex ? html`<span class="small">${status}</span>` : null)
          : html`<span class="small">${label(c.t)}${status && !(planner && i === nowIndex) ? ' · ' + status : ''}</span>`}
      </div>
      <button type="button" class="iconbtn" aria-label="Volgende" onClick=${() => setF(i + 1, true)} disabled=${i === cards.length - 1}><${Icon} name="chev" /></button>
    </div>`}
    ${!compact && !planner && isNext && html`<div class="planlive">
      <span class="col grow" style="gap:0;min-width:0"><b>${until > 0 ? 'Over ' + M.fmt(until) : 'Nu wisselen'}</b><span class="small" style="color:var(--ink)">${swapText}</span></span>
      <button type="button" class="btn primary" style="min-height:44px;padding:0 16px" onClick=${onSwapNow}>Nu wisselen</button>
    </div>`}
    ${compact && html`<div class="fieldcap">${onLocked ? html`<span class="fc-lock" title="Game plan: alleen bekijken"><${Icon} name="lock" size=${13} /></span>` : null}${title}${i > 0 && c.kind === 'swap' ? html` · ${multi ? html`<b>${c.ins.map(nick).join(', ')}</b> erin` : html`<b>${nick(c.in)}</b> erin voor ${nick(c.out)}`}` : ''}</div>`}
    ${!compact && planner && html`<${NextCaption} i=${i} nx=${nx} c=${c} lines=${lines} team=${team} match=${match} nick=${nick} canPlan=${canPlan}
      swapNo=${nx ? swapNoOf(nx) : 0} total=${cards.filter((x) => x.kind === 'swap').length} label=${label} onUnpin=${onUnpin}
      isNow=${live ? i === nowIndex : i === 0} until=${live && nx ? nx.t - liveT : null} />`}
    <div ref=${zone} class="scrubzone">
      <div class=${'fieldbox' + (live && i < nowIndex ? ' past' : '') + (peek ? ' peeking' : '')}>
        ${peek && nx
          ? html`<${Field} slots=${nx.slots} lines=${nx.lines || lines} keeperId=${nx.keeper || match.keeperId} nick=${nick} height=${compact ? 'auto' : 'clamp(380px, 56dvh, 560px)'}
              onTap=${() => {}} neon=${changes(cards, i + 1).in} accent=${accentFor(team)} />`
          : html`<${Field} slots=${c.slots} lines=${lines} animate=${false} formable=${canEdit || canPinHere} keeperDrag=${canEdit && !!match.keeperId} keeperId=${c.keeper || match.keeperId} nick=${nick} height=${compact ? 'auto' : 'clamp(380px, 56dvh, 560px)'}
              onTap=${() => {}} swaps=${planner && !peek && !calm ? swapsFor(nx, c.pos) : null} marked=${planner ? [] : ch.in} dashed=${!planner && ch.shift ? [ch.shift.id] : []} accent=${accentFor(team)} ghosts=${planner && !peek && !calm ? ghostsFor(nx, c.pos, nick) : null} below=${eqBelow}
              deco=${eq ? html`<svg class=${'nwsvg' + (eq === 'done' ? ' off' : '')} ref=${netRef} aria-hidden="true"></svg>` : null} />`}
        ${compact && !peek && cards.length > 1 && html`<button type="button" class=${'fstep prev' + (i === 0 ? ' off' : '')} key="fsp" aria-label="Moment ervoor" disabled=${i === 0}
            onClick=${() => { haptic('select'); setF(Math.round(getF()) - 1, true); }}><${Icon} name="chev" size=${18} /></button>
          <button type="button" class=${'fstep next' + (i === cards.length - 1 ? ' off' : '')} key="fsn" aria-label="Moment erna" disabled=${i === cards.length - 1}
            onClick=${() => { haptic('select'); setF(Math.round(getF()) + 1, true); }}><${Icon} name="chev" size=${18} /></button>`}
        ${planner && peek && nx && html`<span class="peeklabel" role="status"><${Icon} name="eye" size=${15} />${nx.kind === 'lineup' ? 'Opstelling ' + M.periodLabel(team, nx.period) : 'Na wissel ' + swapNoOf(nx)}</span>`}
      </div>
      <div class="benchrow">
        <span class="label">Bank</span>
        <${BenchScroll}>
          ${hold.list.map((id) => {
            if (hold.held.indexOf(id) !== -1) return html`<span class="benchpill hold" key=${'h' + id} aria-hidden="true">${nick(id)}</span>`;
            const ac = accentFor(team)(id); const wo = !planner && ch.out.indexOf(id) !== -1;
            const goesIn = planner && !peek && nxIns.indexOf(id) !== -1;
            const pill = html`<button type="button" class=${'benchpill' + (wo ? ' wasout' : '') + (ac ? ' acc' : '')} style=${ac ? '--acc:' + ac : ''} key=${id} data-pid=${id}>${nick(id)}${M.guestMode(match, id) ? html`<span class="ginv" aria-label="invaller">inv</span>` : ''}${wo ? html`<span class="t">eruit</span>` : goesIn ? html`<span class="t">erin</span>` : M.guestMode(match, id) === 'reserve' ? html`<span class="t">reserve</span>` : M.guestMode(match, id) === 'half' && c.t >= M.halfAt(team) ? html`<span class="t">rust</span>` : ''}</button>`;
            return goesIn ? html`<${Neon} key=${'n' + id}>${pill}</${Neon}>` : pill;
          })}
          ${!c.bench.length && html`<span class="small">niemand</span>`}
        </${BenchScroll}>
      </div>
    </div>
    ${children}
    ${!compact && !planner && (i === 0
      ? html`<span class="sub">${editable ? 'Sleep een speler naar een andere plek of naar de bank om te ruilen. Het plan rekent meteen mee.' : 'Startopstelling.'}</span>`
      : c.kind === 'lineup'
        ? html`<span class="sub" style="color:var(--ink)"><span class="chg in">Erin: ${ch.in.map(nick).join(', ') || '—'}</span> <span class="chg out">Eruit: ${ch.out.map(nick).join(', ') || '—'}</span></span>`
        : multi ? html`<span class="sub" style="color:var(--ink)"><span class="chg in">↑ ${c.ins.map(nick).join(', ')}</span> erin voor <span class="chg out">↓ ${c.outs.map(nick).join(', ')}</span></span>`
        : html`<span class="sub" style="color:var(--ink)"><span class="chg in">↑ ${nick(c.in)}</span> erin voor <span class="chg out">↓ ${nick(c.out)}</span>${c.shift ? html`<br /><span class="chg sh">↔ ${nick(c.shift.id)}</span> schuift naar ${LINE_NAMES[c.shift.to]}` : ''}</span>`)}
    ${!compact && !planner && html`<span class="small">Veeg over het veld of sleep het oranje bolletje.</span>`}

    ${!compact && html`<div class="rooster card" style="box-shadow:none;border:1px solid var(--line);gap:0;padding:0">
      <button type="button" class="between" style="background:none;border:none;min-height:48px;padding:0 12px;width:100%" aria-expanded=${roster ? 'true' : 'false'} onClick=${() => setRoster(!roster)}>
        <span class="h2" style="font-size:15px">Hele wedstrijd per speler</span>
        <span class=${'chev' + (roster ? ' open' : '')}><${Icon} name="chev" size=${18} /></span>
      </button>
      <div class=${'collapse' + (roster ? ' open' : '')}><div>
        <div class="grid table" style="padding:0 12px 12px;display:flex;flex-direction:column;gap:4px;touch-action:pan-y">
          ${kids.map((id) => html`<div class="r">
            <span class="n">${nick(id)}</span>
            <span class="cells" style="position:relative">
              ${segs.map((s) => html`<span style=${`flex:${Math.max(1, s.b - s.a)} 1 0;background:${s.pos[id] ? POS_COLORS[s.pos[id]] : BENCH}`}></span>`)}
              <i class="playline" style=${`left:${pct}%`}></i>
            </span>
            <span class="v num">${M.mins(segs.reduce((a, s) => a + (s.pos[id] ? s.b - s.a : 0), 0))}′</span>
          </div>`)}
          <div class="legend">
            <span><i style="background:var(--pos-A)"></i>Achter</span><span><i style="background:var(--pos-M)"></i>Midden</span>
            <span><i style="background:var(--pos-V)"></i>Voor</span><span><i style=${'background:' + BENCH}></i>Bank</span>
          </div>
        </div>
      </div></div>
    </div>`}
  </div>`;
}

// Planner: het verhaal van het volgende moment, boven het veld. Per paar wie erin komt voor wie, waar hij gaat
// spelen en wie doorschuift (in coachtaal: linksvoor, rechtsachter, …). Met speldje of 'de app kiest'.
function NextCaption({ i, nx, c, lines, team, match, nick, canPlan, swapNo, total, label, onUnpin, isNow, until }) {
  if (match.finished) return null;
  if (!nx) return html`<div class="nextcap story"><span class="nc-when">Hierna</span><span class="nc-what">Geen wissels meer in deze wedstrijd.</span></div>`;
  if (nx.kind === 'lineup') return html`<div class="nextcap story"><span class="nc-when">${M.periodWord(team) === 'helft' ? 'Rust' : 'Pauze'} · ${label(nx.t)}</span><span class="nc-what">Nieuwe opstelling voor de ${M.periodLabel(team, nx.period)}</span></div>`;
  const call = M.callStory(c.slots, lines, nx.pairs || [{ out: nx.out, in: nx.in, shift: nx.shift }], nx.moves || []);
  const when = until != null && isNow
    ? (until > 0 ? `over ${M.fmt(until)}` : until > -1 ? 'nu' : `${M.fmt(-until)} te laat`)
    : label(nx.t);
  return html`<div class=${'nextcap story' + (nx.pinned ? ' pinned' : '') + (until != null && isNow && until <= 60 ? ' soon' : '')} key=${'nc' + nx.t}>
    <span class="nc-when">${isNow ? (match.started ? 'Volgende wissel' : 'Eerste wissel') : 'Daarna'} · ${swapNo} van ${total} · ${when}</span>
    <${CallStory} call=${call} nick=${nick} />
    ${nx.pinned
      ? html`<span class="nc-pin"><span class="pinbadge"><${Icon} name="pin" size=${14} />Vastgezet door jou</span><button type="button" class="linkbtn" onClick=${() => onUnpin && onUnpin(nx.t, swapNo)}>Losmaken</button></span>`
      : canPlan ? html`<span class="nc-hint">Sleep op het veld om het zelf te kiezen.</span>` : null}
  </div>`;
}
