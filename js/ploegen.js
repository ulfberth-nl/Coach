// Vaste ploegen in de zaal (v0.43): twee (of drie) ploegen die om de beurt spelen, met jokers die in elke ploeg
// meedraaien (v0.43.2). Pure functies zonder DOM, zodat ze ook in Node getest kunnen worden.
//
// Autopilot deelt in: kracht gelijk verdeeld, dragende spelers verdeeld, elke ploeg kan elke linie bezetten, en als
// joker liefst iemand die op meer plekken kan spelen. Met een vorige indeling (seed) blijft zoveel mogelijk staan:
// kinderen wennen aan hun ploeg.
import { assignLines, lineupScore, KEY_KRACHT } from './planner.js';

export const PLOEG_NAMES = ['A', 'B', 'C'];
export const ploegName = (i) => 'Ploeg ' + (PLOEG_NAMES[i] || i + 1);

// Hoe ziet de indeling eruit bij n veldspelers en F plekken in het veld? null = geen ploegen (per speler wisselen).
// - 2F−1 (9): ploegen van F en F−1; bij de kleine ploeg springt telkens iemand van de andere ploeg bij
// - 2F t/m 2F+3 (10–13): twee ploegen van F plus 0–3 jokers
// - 3F−1 t/m 3F+3 (14–18): drie ploegen (de laatste één kleiner bij 3F−1), plus 0–3 jokers
export function ploegShape(n, F) {
  if (F < 2 || n < 2 * F - 1) return null;
  const k = n >= 3 * F - 1 ? 3 : 2;
  if (n > k * F + 3) return null;
  const short = n === k * F - 1;
  return { k, sizes: Array.from({ length: k }, (_, i) => (short && i === k - 1 ? F - 1 : F)), jokers: short ? 0 : n - k * F };
}
export const ploegCount = (n, F) => { const s = ploegShape(n, F); return s ? s.k : 0; };

const kr = (players, id) => (players[id] && players[id].kracht != null ? players[id].kracht : 50);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const prefsOf = (p) => (p && (p.fp || p.prefs) ? (p.fp || p.prefs).filter((x) => x !== 'K') : []);
// joker: liefst iemand die op meer plekken kan spelen (hij vult telkens een andere plek in)
function jokerPenalty(p) {
  if (!p) return 0;
  return (prefsOf(p).length >= 2 ? 0 : 5) + (p.main && p.main !== 'K' && p.flex === false ? 15 : 0);
}

// Hoe goed past een indeling? Lager is beter.
function cost(groups, jokers, players, lines, seedOf) {
  const avgs = groups.map((g) => mean(g.map((id) => kr(players, id))));
  const spread = Math.max(...avgs) - Math.min(...avgs);
  const keys = groups.map((g) => g.filter((id) => kr(players, id) >= KEY_KRACHT).length);
  const keyDiff = Math.max(...keys) - Math.min(...keys);
  // elke ploeg moet zelf een goede opstelling kunnen maken (linies, voorkeursposities)
  let fit = 0;
  for (const g of groups) fit += lineupScore(assignLines(g, lines, players), players);
  let jk = 0;
  for (const id of jokers) jk += jokerPenalty(players[id]);
  let moved = 0;
  if (seedOf) {
    groups.forEach((g, i) => { for (const id of g) if (seedOf[id] != null && seedOf[id] !== i) moved++; });
    for (const id of jokers) if (seedOf[id] != null && seedOf[id] !== 'J') moved++;
  }
  return spread * 1 + keyDiff * 10 + fit * 0.15 + jk + moved * 3;
}

// Indeling maken. ids: de veldspelers (zonder keeper). seed: { groups, jokers } van een eerdere indeling (of een lijst
// van lijsten). Geeft { groups, jokers } terug, of null als er bij dit aantal geen ploegen zijn.
export function splitPloegen(ids, players, lines, seed = null) {
  const F = (lines.A || 0) + (lines.M || 0) + (lines.V || 0);
  const shape = ploegShape(ids.length, F);
  if (!shape) return null;
  const pool = ids.slice().sort();
  const sg = Array.isArray(seed) ? { groups: seed, jokers: [] } : seed || null;
  const seedOf = {};
  if (sg) {
    (sg.groups || []).forEach((g, i) => { if (i < shape.k) for (const id of g) if (pool.indexOf(id) !== -1) seedOf[id] = i; });
    for (const id of sg.jokers || []) if (pool.indexOf(id) !== -1) seedOf[id] = 'J';
  }
  const groups = Array.from({ length: shape.k }, () => []);
  const jokers = [];
  // eerst wie al een plek had (zolang er ruimte is)
  for (const id of pool) {
    const i = seedOf[id];
    if (i === 'J' && jokers.length < shape.jokers) jokers.push(id);
    else if (i != null && i !== 'J' && groups[i].length < shape.sizes[i]) groups[i].push(id);
  }
  let rest = pool.filter((id) => jokers.indexOf(id) === -1 && groups.every((g) => g.indexOf(id) === -1));
  // jokers: wie op de meeste plekken kan spelen, dan wie het dichtst bij het gemiddelde zit
  const avgAll = mean(pool.map((id) => kr(players, id)));
  const jOrder = rest.slice().sort((a, b) => (jokerPenalty(players[a]) - jokerPenalty(players[b])) || (Math.abs(kr(players, a) - avgAll) - Math.abs(kr(players, b) - avgAll)) || (a < b ? -1 : 1));
  while (jokers.length < shape.jokers && jOrder.length) jokers.push(jOrder.shift());
  rest = rest.filter((id) => jokers.indexOf(id) === -1).sort((a, b) => (kr(players, b) - kr(players, a)) || (a < b ? -1 : 1));
  // de rest: sterkste eerst, telkens naar de ploeg met de minste kracht per plek die nog ruimte heeft
  for (const id of rest) {
    const open = groups.map((g, i) => i).filter((i) => groups[i].length < shape.sizes[i]);
    const per = (i) => groups[i].reduce((s, x) => s + kr(players, x), 0) / Math.max(1, shape.sizes[i]);
    groups[open.sort((a, b) => (per(a) - per(b)) || (a - b))[0]].push(id);
  }
  return improve(groups, jokers, players, lines, sg ? seedOf : null);
}

// Telkens de beste ruil (tussen twee ploegen, of een ploeg en de jokers), tot niets meer helpt.
function improve(g0, j0, players, lines, seedOf) {
  const bins = g0.map((g) => g.slice()).concat([j0.slice()]);
  const J = bins.length - 1;
  const score = () => cost(bins.slice(0, J), bins[J], players, lines, seedOf);
  let cur = score();
  for (let it = 0; it < 40; it++) {
    let best = null;
    for (let a = 0; a < bins.length; a++) for (let b = a + 1; b < bins.length; b++) {
      for (let i = 0; i < bins[a].length; i++) for (let j = 0; j < bins[b].length; j++) {
        const x = bins[a][i], y = bins[b][j];
        bins[a][i] = y; bins[b][j] = x;
        const c = score();
        bins[a][i] = x; bins[b][j] = y;
        if (c < cur - 0.01 && (!best || c < best.c)) best = { a, b, i, j, c };
      }
    }
    if (!best) break;
    const x = bins[best.a][best.i];
    bins[best.a][best.i] = bins[best.b][best.j];
    bins[best.b][best.j] = x;
    cur = best.c;
  }
  const order = (g) => g.slice().sort((p, q) => (kr(players, q) - kr(players, p)) || (p < q ? -1 : 1));
  return { groups: bins.slice(0, J).map(order), jokers: order(bins[J]) };
}

// Balans in woorden, zonder cijfers: 'ok' (in balans), 'bijna' of 'scheef'. stronger = index van de sterkste ploeg
// (alleen te tonen achter de pincode). Jokers tellen niet mee: die spelen in elke ploeg.
export function ploegBalance(groups, players, lines) {
  if (!groups || groups.length < 2) return null;
  const avgs = groups.map((g) => mean(g.map((id) => kr(players, id))));
  const spread = Math.max(...avgs) - Math.min(...avgs);
  const keys = groups.map((g) => g.filter((id) => kr(players, id) >= KEY_KRACHT).length);
  const keyDiff = Math.max(...keys) - Math.min(...keys);
  // kan elke ploeg alle linies bezetten zonder dat iemand ver buiten zijn plek speelt?
  const fits = groups.map((g) => lineupScore(assignLines(g, lines, players), players));
  const worstFit = Math.max(...fits);
  const state = spread <= 6.25 && keyDiff <= 1 && worstFit < 60 ? 'ok' : spread <= 12.5 && keyDiff <= 2 ? 'bijna' : 'scheef';
  const stronger = spread > 3 ? avgs.indexOf(Math.max(...avgs)) : null;
  return { state, stronger, spread };
}

// Klopt de indeling nog met wie er is? (iedereen precies één keer, de juiste maten, het juiste aantal jokers)
export function validPloegen(groups, jokers, ids, F) {
  const shape = ploegShape(ids.length, F);
  if (!shape || !Array.isArray(groups) || groups.length !== shape.k) return false;
  const js = jokers || [];
  if (js.length !== shape.jokers) return false;
  const want = shape.sizes.slice().sort().join();
  if (groups.map((g) => (Array.isArray(g) ? g.length : -1)).sort().join() !== want) return false;
  // de kleine ploeg (bij 2F−1) staat achteraan: ploeg A begint altijd met een volle ploeg
  if (groups[0].length !== F) return false;
  const seen = new Set();
  for (const id of groups.flat().concat(js)) { if (seen.has(id) || ids.indexOf(id) === -1) return false; seen.add(id); }
  return seen.size === ids.length;
}

// Zaal zonder ploegen (bijv. 8 spelers, of een invaller op halve tijd): wie begint? Niet de sterksten samen, maar een
// startgroep in balans met wie op de bank zit, die zelf een goede opstelling kan maken.
export function balancedStart(ids, players, lines, F) {
  if (ids.length <= F) return ids.slice();
  const sorted = ids.slice().sort((a, b) => (kr(players, b) - kr(players, a)) || (a < b ? -1 : 1));
  // om en om: 1e, 3e, 5e … naar de start (dan de rest erbij als dat er te weinig zijn)
  let start = sorted.filter((_, i) => i % 2 === 0).slice(0, F);
  for (const id of sorted) if (start.length < F && start.indexOf(id) === -1) start.push(id);
  let bench = sorted.filter((id) => start.indexOf(id) === -1);
  const score = (s, b) => {
    const d = Math.abs(mean(s.map((id) => kr(players, id))) - mean(b.map((id) => kr(players, id))));
    const ks = s.filter((id) => kr(players, id) >= KEY_KRACHT).length, kb = b.filter((id) => kr(players, id) >= KEY_KRACHT).length;
    return d + Math.abs(ks / s.length - kb / b.length) * 10 + lineupScore(assignLines(s, lines, players), players) * 0.15;
  };
  let cur = score(start, bench);
  for (let it = 0; it < 30; it++) {
    let best = null;
    for (let i = 0; i < start.length; i++) for (let j = 0; j < bench.length; j++) {
      const s2 = start.slice(), b2 = bench.slice();
      s2[i] = bench[j]; b2[j] = start[i];
      const c = score(s2, b2);
      if (c < cur - 0.01 && (!best || c < best.c)) best = { s2, b2, c };
    }
    if (!best) break;
    start = best.s2; bench = best.b2; cur = best.c;
  }
  return start;
}
