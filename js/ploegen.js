// Vaste ploegen in de zaal (v0.43): twee (of drie) ploegen van een hele veldbezetting die om de beurt spelen.
// Pure functies zonder DOM, zodat ze ook in Node getest kunnen worden.
//
// Autopilot deelt in: kracht gelijk verdeeld, dragende spelers verdeeld, elke ploeg kan elke linie bezetten.
// Met een vorige indeling (seed) blijft zoveel mogelijk staan: kinderen wennen aan hun ploeg.
import { assignLines, lineupScore, KEY_KRACHT } from './planner.js';

export const PLOEG_NAMES = ['A', 'B', 'C'];
export const ploegName = (i) => 'Ploeg ' + (PLOEG_NAMES[i] || i + 1);

// Hoeveel ploegen bij n veldspelers en F plekken in het veld? 0 = geen ploegen (deze keer per speler wisselen).
// Stap 1: alleen als het precies uitkomt (2F of 3F). 9 (bijspringen) en 11–13 (jokers) volgen later.
export function ploegCount(n, F) {
  if (F < 1) return 0;
  if (n === 2 * F) return 2;
  if (n === 3 * F) return 3;
  return 0;
}

const kr = (players, id) => (players[id] && players[id].kracht != null ? players[id].kracht : 50);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// Hoe goed past een indeling? Lager is beter.
function cost(groups, players, lines, seedOf) {
  const avgs = groups.map((g) => mean(g.map((id) => kr(players, id))));
  const spread = Math.max(...avgs) - Math.min(...avgs);
  const keys = groups.map((g) => g.filter((id) => kr(players, id) >= KEY_KRACHT).length);
  const keyDiff = Math.max(...keys) - Math.min(...keys);
  // elke ploeg moet zelf een goede opstelling kunnen maken (linies, voorkeursposities)
  let fit = 0;
  for (const g of groups) fit += lineupScore(assignLines(g, lines, players), players);
  let moved = 0;
  if (seedOf) groups.forEach((g, i) => { for (const id of g) if (seedOf[id] != null && seedOf[id] !== i) moved++; });
  return spread * 1 + keyDiff * 10 + fit * 0.15 + moved * 3;
}

// Indeling maken. ids: de veldspelers (zonder keeper), k ploegen van F. seed: een eerdere indeling (lijst van lijsten).
export function splitPloegen(ids, players, lines, k, seed = null) {
  const F = ids.length / k;
  const pool = ids.slice().sort();
  const seedOf = {};
  if (seed) seed.forEach((g, i) => { if (i < k) for (const id of g) if (pool.indexOf(id) !== -1) seedOf[id] = i; });
  const groups = Array.from({ length: k }, () => []);
  // eerst wie al een ploeg had (zolang er plek is), dan de rest om en om op kracht (slangetje)
  for (const id of pool) { const i = seedOf[id]; if (i != null && groups[i].length < F) groups[i].push(id); }
  const rest = pool.filter((id) => groups.every((g) => g.indexOf(id) === -1)).sort((a, b) => (kr(players, b) - kr(players, a)) || (a < b ? -1 : 1));
  for (const id of rest) {
    // sterkste eerst, telkens naar de ploeg met de minste kracht die nog plek heeft
    const open = groups.map((g, i) => i).filter((i) => groups[i].length < F);
    const sum = (i) => groups[i].reduce((s, x) => s + kr(players, x), 0);
    groups[open.sort((a, b) => (sum(a) - sum(b)) || (a - b))[0]].push(id);
  }
  return improve(groups, players, lines, seed ? seedOf : null);
}

// Telkens de beste ruil tussen twee ploegen, tot niets meer helpt.
function improve(start, players, lines, seedOf) {
  const groups = start.map((g) => g.slice());
  let cur = cost(groups, players, lines, seedOf);
  for (let it = 0; it < 40; it++) {
    let best = null;
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      for (let i = 0; i < groups[a].length; i++) for (let j = 0; j < groups[b].length; j++) {
        const x = groups[a][i], y = groups[b][j];
        groups[a][i] = y; groups[b][j] = x;
        const c = cost(groups, players, lines, seedOf);
        groups[a][i] = x; groups[b][j] = y;
        if (c < cur - 0.01 && (!best || c < best.c)) best = { a, b, i, j, c };
      }
    }
    if (!best) break;
    const x = groups[best.a][best.i];
    groups[best.a][best.i] = groups[best.b][best.j];
    groups[best.b][best.j] = x;
    cur = best.c;
  }
  return groups.map((g) => g.slice().sort((p, q) => (kr(players, q) - kr(players, p)) || (p < q ? -1 : 1)));
}

// Balans in woorden, zonder cijfers: 'ok' (in balans), 'bijna' of 'scheef'. stronger = index van de sterkste ploeg
// (alleen te tonen achter de pincode).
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

// Klopt de indeling nog met wie er is? (iedereen precies één keer, elke ploeg F spelers)
export function validPloegen(groups, ids, F) {
  if (!Array.isArray(groups) || !groups.length) return false;
  const k = ploegCount(ids.length, F);
  if (!k || groups.length !== k) return false;
  const seen = new Set();
  for (const g of groups) {
    if (!Array.isArray(g) || g.length !== F) return false;
    for (const id of g) { if (seen.has(id) || ids.indexOf(id) === -1) return false; seen.add(id); }
  }
  return seen.size === ids.length;
}
