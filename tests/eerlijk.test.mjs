// Run: node tests/eerlijk.test.mjs
// Afspraak met Raymond (3 dec 2026): bij afrondingen mag een betere speler de extra minuut krijgen, maar het mag niet
// elke week hetzelfde kind zijn door zijn naam of plek in de lijst. Bij gelijke kracht beslist het lot, per wedstrijd.
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const store = await import('../js/store.js');
const M = await import('../js/match.js');
const { matchRules } = await import('../js/profiles.js');

let seed = 5;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const NAMES = ['Ada', 'Bas', 'Cas', 'Dex', 'Eva', 'Fay', 'Gijs', 'Huub', 'Ivy', 'Jens', 'Kai', 'Liv', 'Max', 'Nina'];

function team(n, type, perMoment, ploegen, kracht) {
  const t = store.demoTeam('demo');
  t.type = type; t.rules.ploegen = ploegen; t.rules.perMoment = perMoment;
  const kp = t.players.find((p) => p.main === 'K');
  const field = [];
  for (let i = 0; i < n; i++) {
    const L = ['V', 'M', 'A'];
    const a = L[i % 3], b = L[(i + 1) % 3];
    field.push({ id: 'p-' + NAMES[i].toLowerCase(), name: NAMES[i], nick: NAMES[i], kracht: kracht ? kracht(i) : 50, main: null, prefs: [a, b], flex: true, strengths: [], active: true });
  }
  t.players = [kp].concat(field);
  return { t, kp, field, present: [kp.id].concat(field.map((p) => p.id)) };
}
const make = (t, present, kp, date) => M.createMatch(t, { present, keeperId: kp.id, priority: 'eerlijk', rules: matchRules(t, present, kp.id), date });
const DATES = ['2026-12-06', '2026-12-13', '2026-12-20', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31', '2027-02-07'];

// 1. Even goede kinderen: wie het minst speelt wisselt per wedstrijd (niet steeds dezelfde naam), en de ploeg die
//    begint ook
for (const [label, n, type, per, pl] of [['zaal ploegen 11', 11, 'zaal', 5, true], ['zaal ploegen 9', 9, 'zaal', 5, true], ['veld 11', 11, 'veld', 1, false], ['zaal zonder ploegen 11', 11, 'zaal', 5, false]]) {
  const { t, kp, field, present } = team(n, type, per, pl, null);
  const least = new Set(), starts = new Set();
  for (const date of DATES) {
    const m = make(t, present, kp, date);
    const mins = field.map((p) => ({ id: p.id, s: m.plan.finalPlayed[p.id] }));
    const low = Math.min(...mins.map((x) => x.s));
    for (const x of mins) if (x.s === low) least.add(x.id);
    if (m.ploegen) starts.add(M.ploegStartOf(m, m.ploegen, 5));
    // binnen één wedstrijd: plan en lot liggen vast (zelfde datum, zelfde uitkomst)
    const again = make(t, present, kp, date);
    assert.deepEqual(again.plan.finalPlayed, m.plan.finalPlayed, label + ': zelfde wedstrijd, zelfde plan');
  }
  assert.ok(least.size >= 3, label + ': het minst spelen wisselt per wedstrijd (' + least.size + ' verschillende kinderen)');
  // bij 9 spelers (5 + 4) begint altijd de volle ploeg; anders wisselt het
  if (pl && n !== 9) assert.equal(starts.size, 2, label + ': soms begint ploeg A, soms ploeg B');
}

// 2. Verschillende kracht: wie meer speelt is eerder een betere speler (nooit stelselmatig de zwakkeren)
const KR = [37.5, 50, 50, 62.5, 62.5, 75, 87.5];
for (const [label, n, type, per, pl] of [['zaal ploegen 9', 9, 'zaal', 5, true], ['zaal ploegen 11', 11, 'zaal', 5, true], ['zaal ploegen 12', 12, 'zaal', 5, true], ['veld 11', 11, 'veld', 1, false], ['zaal zonder ploegen 11', 11, 'zaal', 5, false]]) {
  let top = 0, bot = 0;
  for (let k = 0; k < 12; k++) {
    const { t, kp, field, present } = team(n, type, per, pl, () => pick(KR));
    const m = make(t, present, kp, DATES[k % DATES.length]);
    const byK = field.slice().sort((a, b) => b.kracht - a.kracht);
    for (const p of byK.slice(0, 3)) top += m.plan.finalPlayed[p.id];
    for (const p of byK.slice(-3)) bot += m.plan.finalPlayed[p.id];
  }
  assert.ok(top >= bot - 12 * 3 * 15, label + ': betere spelers krijgen niet minder (' + Math.round(top / 36 / 6) / 10 + ' tegen ' + Math.round(bot / 36 / 6) / 10 + ' min)');
}

console.log('eerlijk: ok');
