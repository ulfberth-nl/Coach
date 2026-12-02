// Run: node tests/ploegen.test.mjs  (vaste ploegen in de zaal)
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const store = await import('../js/store.js');
const M = await import('../js/match.js');
const P = await import('../js/ploegen.js');
const { matchRules } = await import('../js/profiles.js');

let fakeNow = 5_000_000;
Date.now = () => fakeNow;

function zaalTeam(nField) {
  const t = store.demoTeam('demo');
  t.type = 'zaal';
  t.rules.ploegen = true;
  t.rules.perMoment = 5;
  const kp = t.players.find((p) => p.main === 'K');
  const field = t.players.filter((p) => p !== kp);
  const extra = [['sem', 'Sem', 50, ['A', 'M']], ['noor', 'Noor', 37.5, ['V']], ['mila', 'Mila', 62.5, ['M']], ['finn', 'Finn', 75, ['V', 'M']], ['lot', 'Lot', 50, ['A']], ['bo', 'Bo', 62.5, ['A', 'V']], ['ties', 'Ties', 37.5, ['M']]];
  for (const [k, n, kr, pr] of extra) if (field.length < nField) { const b = { id: 'nl-' + k, name: n, nick: n, kracht: kr, main: null, prefs: pr, flex: true, strengths: [], active: true }; t.players.push(b); field.push(b); }
  while (field.length > nField) field.pop();
  return { t, kp, field, present: [kp.id].concat(field.map((p) => p.id)) };
}
const make = (t, present, kp, extra = {}) => M.createMatch(t, { present, keeperId: kp.id, priority: 'eerlijk', rules: matchRules(t, present, kp.id), ...extra });
const groupsOf = (m) => { const out = []; let cur = null; for (const s of m.plan.steps) { if (s.type !== 'swap') { cur = null; continue; } if (!cur || cur.t !== s.t) out.push(cur = { t: s.t, ins: [], outs: [], shift: false }); cur.ins.push(s.in); cur.outs.push(s.out); if (s.shift) cur.shift = true; } return out; };

// 10 veldspelers: twee ploegen van 5, in balans, ploeg A begint op zijn eigen plekken
{
  const { t, kp, field, present } = zaalTeam(10);
  const m = make(t, present, kp);
  assert.equal(m.ploegen.length, 2, 'twee ploegen');
  assert.deepEqual(m.ploegen.flat().sort(), field.map((p) => p.id).sort(), 'iedereen precies één keer, zonder keeper');
  const bal = P.ploegBalance(m.ploegen, M.playersMap(t), t.lines);
  assert.equal(bal.state, 'ok', 'in balans (' + bal.spread + ')');
  const start = m.events[0];
  assert.deepEqual(Object.keys(start.pos).sort(), m.ploegen[0].slice().sort(), 'ploeg A begint');
  // elk wisselmoment: de hele ploeg, niemand schuift door, en om en om
  const gs = groupsOf(m);
  assert.ok(gs.length >= 2, 'er wordt gewisseld');
  for (const g of gs) {
    assert.equal(g.ins.length, 5, 'hele ploeg erin');
    assert.ok(!g.shift, 'niemand schuift door');
    assert.notEqual(M.ploegIndex(m.ploegen, g.ins), -1, 'wie erin komt is één ploeg');
    assert.notEqual(M.ploegIndex(m.ploegen, g.outs), -1, 'wie eruit gaat is één ploeg');
  }
  // iedereen ongeveer even lang
  const v = field.map((p) => m.plan.finalPlayed[p.id]);
  assert.ok(Math.max(...v) - Math.min(...v) <= 60, 'gelijke speeltijd: ' + v.map((x) => Math.round(x / 60)).join(','));
  assert.ok(m.plan.ok, 'binnen de regels');
  // de invaller neemt de plek van zijn tegenhanger: in het live-verloop blijft elke ploeg op dezelfde plekken
  const lus = M.ploegLineups(m.ploegen, t.lines, t);
  const slotOf = {};
  for (const g of lus) for (const k in g.slots) slotOf[g.slots[k]] = k;
  for (const s of m.plan.steps.filter((x) => x.type === 'swap')) assert.equal(slotOf[s.in], slotOf[s.out], 'tegenhanger op dezelfde plek: ' + s.out + '>' + s.in);

  // dezelfde indeling blijft staan als hij nog klopt; een eigen ruil van de coach blijft ook staan
  const swapped = [m.ploegen[0].slice(), m.ploegen[1].slice()];
  const a = swapped[0][0];
  swapped[0][0] = swapped[1][0];
  swapped[1][0] = a;
  const m2 = make(t, present, kp, { ploegen: swapped });
  assert.deepEqual(m2.ploegen, swapped, 'indeling van de coach blijft');

  // live: wissel uitvoeren, daarna is de andere ploeg aan de beurt
  const first = M.nextGroup(m, t);
  fakeNow += 10;
  M.startClock(m);
  m.clock.startedAt = Date.now() - first[0].t * 1000;
  M.doSwapGroup(m, t, first.map((s) => ({ out: s.out, in: s.in, shift: s.shift })));
  const next = M.nextGroup(m, t);
  assert.equal(next.length, 5, 'volgende wissel weer de hele ploeg');
  assert.equal(M.ploegIndex(m.ploegen, next.map((s) => s.in)), 0, 'daarna komt ploeg A weer');
}

// seed: de vorige indeling blijft zoveel mogelijk staan, ook als er iemand anders bij is
{
  const { t, kp, present } = zaalTeam(10);
  const m = make(t, present, kp);
  t.lastPloegen = m.ploegen;
  const again = make(t, present, kp);
  assert.deepEqual(again.ploegen, m.ploegen, 'zelfde spelers: zelfde ploegen als vorige keer');
}

// 15 veldspelers: drie ploegen
{
  const { t, kp, field, present } = zaalTeam(15);
  assert.equal(field.length, 15);
  const m = make(t, present, kp);
  assert.equal(m.ploegen.length, 3, 'drie ploegen');
  for (const g of groupsOf(m)) assert.notEqual(M.ploegIndex(m.ploegen, g.ins), -1, 'drie ploegen: telkens een hele ploeg');
}

// 8 en 9 veldspelers: geen ploegen (deze keer per speler wisselen)
for (const n of [8, 9]) {
  const { t, kp, present } = zaalTeam(n);
  const m = make(t, present, kp);
  assert.equal(m.ploegen, null, n + ' veldspelers: geen ploegen');
  assert.equal(M.ploegInfo(m, t).reason, 'aantal');
}

// op het veld (geen zaal) of met het vinkje uit: nooit ploegen
{
  const { t, kp, present } = zaalTeam(10);
  t.type = 'veld';
  assert.equal(make(t, present, kp).ploegen, null, 'veld: geen ploegen');
  t.type = 'zaal';
  t.rules.ploegen = false;
  assert.equal(make(t, present, kp).ploegen, null, 'vinkje uit: geen ploegen');
}

// validPloegen
assert.ok(!P.validPloegen([['a', 'b'], ['c']], ['a', 'b', 'c'], 2), 'ongelijke ploegen');
assert.ok(P.validPloegen([['a', 'b'], ['c', 'd']], ['a', 'b', 'c', 'd'], 2), 'klopt');
assert.ok(!P.validPloegen([['a', 'b'], ['c', 'a']], ['a', 'b', 'c', 'd'], 2), 'dubbel');

console.log('ploegen: ok');
