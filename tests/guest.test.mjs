// Run: node tests/guest.test.mjs  (invallers: normaal, half, reserve)
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const store = await import('../js/store.js');
const M = await import('../js/match.js');
const { matchRules } = await import('../js/profiles.js');

let fakeNow = 5_000_000;
Date.now = () => fakeNow;
const team = store.newTeam();
team.players = team.players.slice(0, 8); // 7 veldspelers + keeper
const ids = team.players.map((p) => p.id);
const keeperId = ids[ids.length - 1];
const guest = { id: 'g1', name: 'Max', nick: 'Max', guest: true, active: false, main: 'M', prefs: ['M', 'V'], flex: true, kracht: 50, strengths: [] };
team.players.push(guest);
const present = ids.concat(['g1']);
const make = (mode) => M.createMatch(team, { present, keeperId, priority: 'eerlijk', rules: matchRules(team, present, keeperId), guests: { g1: mode } });
const played = (m) => m.plan.finalPlayed;
const avgOwn = (m) => { const v = ids.filter((id) => id !== keeperId).map((id) => played(m)[id]); return v.reduce((a, b) => a + b, 0) / v.length; };

// normaal: speelt ongeveer evenveel
const n = make('normaal');
assert.ok(n.plan.ok, 'normaal: plan binnen de regels');
assert.ok(Math.abs(played(n).g1 - avgOwn(n)) <= 6 * 60, `normaal: ${played(n).g1 / 60} vs ${avgOwn(n) / 60}`);

// half: ongeveer de helft, eigen spelers blijven binnen de regels
const h = make('half');
const ratio = played(h).g1 / avgOwn(h);
assert.ok(ratio > 0.3 && ratio < 0.75, 'half: ongeveer de helft (' + ratio.toFixed(2) + ')');
assert.ok(h.plan.ok, 'half: plan binnen de regels voor de eigen spelers');
const ownSpread = (m) => { const v = ids.filter((id) => id !== keeperId).map((id) => played(m)[id]); return Math.max(...v) - Math.min(...v); };
assert.ok(ownSpread(h) <= (M.effRules(h, team).marge || 5) * 60 + 1, 'half: eigen spelers binnen de marge');

// half: na de rust niet meer in het veld, ook zonder nieuwe opstelling in de rust
for (const nl of [true, false]) {
  const t2 = JSON.parse(JSON.stringify(team));
  t2.rules.newLineupAtBreak = nl;
  const m2 = M.createMatch(t2, { present, keeperId, priority: 'eerlijk', rules: matchRules(t2, present, keeperId), guests: { g1: 'half' } });
  const cards = M.timeline(m2, t2).cards;
  const H = M.halfAt(t2);
  const late = cards.filter((c) => c.t >= H + 1 && c.pos && 'g1' in c.pos);
  // zonder nieuwe opstelling mag hij hooguit tot de eerste wissel na de rust blijven staan
  if (nl) assert.equal(late.length, 0, 'half: na de rust niet meer in het veld');
  else assert.ok(late.length <= 1, 'half: na de eerste wissel na de rust eruit');
  assert.ok((m2.plan.finalPlayed.g1 || 0) > 0, 'half: speelt wel in de eerste helft');
}

// reserve: begint op de bank, speelt niet, eigen spelers zoals zonder invaller
const r = make('reserve');
assert.equal(played(r).g1 || 0, 0, 'reserve speelt niet');
assert.ok(r.events[0].bench.indexOf('g1') !== -1, 'reserve begint op de bank');
assert.ok(!('g1' in r.events[0].pos), 'reserve niet in de basis');
const solo = M.createMatch(team, { present: ids, keeperId, priority: 'eerlijk', rules: matchRules(team, ids, keeperId) });
const sw = (m) => m.plan.steps.filter((s) => s.type === 'swap').length;
assert.equal(sw(r), sw(solo), 'reserve verandert het schema van de eigen spelers niet');
// inzetten tijdens de wedstrijd: daarna doet hij mee
M.startClock(r); r.started = true;
fakeNow += 20 * 60 * 1000;
M.enablePlayer(r, team, 'g1');
const after = r.plan.finalPlayed.g1 || 0;
assert.ok(after > 0, 'ingezette reserve speelt mee');
assert.ok(r.plan.ok || r.plan.relaxed, 'na inzetten nog een geldig plan');

// fairSkip en guestMode
assert.deepEqual(M.fairSkip(h), ['g1']);
assert.equal(M.guestMode(n, 'g1'), 'normaal');
console.log('Invallertest geslaagd');
