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
  const extra = [['sem', 'Sem', 50, ['A', 'M']], ['noor', 'Noor', 37.5, ['V']], ['mila', 'Mila', 62.5, ['M']], ['finn', 'Finn', 75, ['V', 'M']], ['lot', 'Lot', 50, ['A']], ['bo', 'Bo', 62.5, ['A', 'V']], ['ties', 'Ties', 37.5, ['M']], ['ruby', 'Ruby', 50, ['M', 'V']], ['joep', 'Joep', 62.5, ['A']]];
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
  const s0 = M.ploegStartOf(m, m.ploegen, 5);
  assert.deepEqual(Object.keys(start.pos).sort(), m.ploegen[s0].slice().sort(), 'de ploeg die het lot aanwijst begint');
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
  const m2 = make(t, present, kp, { ploegen: swapped, jokers: [] });
  assert.deepEqual(m2.ploegen, swapped, 'indeling van de coach blijft');

  // live: wissel uitvoeren, daarna is de andere ploeg aan de beurt
  const first = M.nextGroup(m, t);
  fakeNow += 10;
  M.startClock(m);
  m.clock.startedAt = Date.now() - first[0].t * 1000;
  M.doSwapGroup(m, t, first.map((s) => ({ out: s.out, in: s.in, shift: s.shift })));
  const next = M.nextGroup(m, t);
  assert.equal(next.length, 5, 'volgende wissel weer de hele ploeg');
  assert.equal(M.ploegIndex(m.ploegen, next.map((s) => s.in)), s0, 'daarna komt de beginploeg weer');
}

// seed: de vorige indeling blijft zoveel mogelijk staan, ook als er iemand anders bij is
{
  const { t, kp, present } = zaalTeam(10);
  const m = make(t, present, kp);
  t.lastPloegen = m.ploegen;
  t.lastJokers = m.jokers;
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

// 8 veldspelers: geen ploegen (per speler wisselen), maar ook niet de vijf sterksten samen aan het begin
{
  const { t, kp, present } = zaalTeam(8);
  const m = make(t, present, kp);
  assert.equal(m.ploegen, null, '8 veldspelers: geen ploegen');
  assert.equal(M.ploegInfo(m, t).reason, 'aantal');
  const k = (id) => t.players.find((p) => p.id === id).kracht;
  const avg = (a) => a.reduce((x, y) => x + k(y), 0) / a.length;
  const st = m.events[0];
  const field = Object.keys(st.pos), bench = st.bench.filter((id) => id !== kp.id);
  assert.ok(Math.abs(avg(field) - avg(bench)) <= 12.5, 'start in balans met de bank: ' + avg(field) + ' vs ' + avg(bench));
}

// 9 t/m 13 en 14 veldspelers: ploegen met bijspringen of jokers, iedereen ongeveer even lang
for (const n of [9, 11, 12, 13, 14]) {
  const { t, kp, field, present } = zaalTeam(n);
  assert.equal(field.length, n);
  const m = make(t, present, kp);
  const shape = P.ploegShape(n, 5);
  assert.ok(m.ploegen && m.ploegen.length === shape.k, n + ': ' + shape.k + ' ploegen');
  assert.equal((m.jokers || []).length, shape.jokers, n + ': ' + shape.jokers + ' jokers');
  assert.equal(m.ploegen[0].length, 5, n + ': ploeg A is vol');
  const v = field.map((p) => m.plan.finalPlayed[p.id]);
  const spread = Math.max(...v) - Math.min(...v);
  assert.ok(m.plan.ok, n + ': binnen de regels (' + m.plan.why.join(',') + ', verschil ' + Math.round(spread / 60) + ' min)');
  assert.ok(spread <= (M.effRules(m, t).marge || 5) * 60 + 1, n + ': speeltijd binnen de marge: ' + v.map((x) => Math.round(x / 60)).join(','));
  // nooit doorschuiven, en elk moment brengt een ploeg erin
  for (const g of groupsOf(m)) {
    assert.ok(!g.shift, n + ': niemand schuift door');
    assert.notEqual(M.ploegOfMoment(m, t, g.ins.map((id) => ({ in: id }))), -1, n + ': een ploeg erin');
  }
  // live: plekken kloppen (niemand twee keer, geen lege plek)
  const tl = M.timeline(m, t).cards;
  for (const c of tl) { const ids = Object.values(c.slots).filter(Boolean); assert.equal(new Set(ids).size, ids.length, n + ': niemand dubbel op het veld'); assert.equal(ids.length, 5, n + ': vijf in het veld'); }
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
assert.ok(P.validPloegen([['a', 'b'], ['c']], [], ['a', 'b', 'c'], 2), '3 bij 2 plekken: ploegen van 2 en 1');
assert.ok(!P.validPloegen([['c'], ['a', 'b']], [], ['a', 'b', 'c'], 2), 'kleine ploeg niet vooraan');
assert.ok(P.validPloegen([['a', 'b'], ['c', 'd']], [], ['a', 'b', 'c', 'd'], 2), 'klopt');
assert.ok(P.validPloegen([['a', 'b', 'c'], ['d', 'e', 'f']], ['g'], ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 3), 'met joker');
assert.ok(!P.validPloegen([['a', 'b'], ['c', 'a']], [], ['a', 'b', 'c', 'd'], 2), 'dubbel');
assert.deepEqual(P.ploegShape(8, 5), null);
assert.deepEqual(P.ploegShape(9, 5), { k: 2, sizes: [5, 4], jokers: 0 });
assert.deepEqual(P.ploegShape(11, 5), { k: 2, sizes: [5, 5], jokers: 1 });
assert.deepEqual(P.ploegShape(14, 5), { k: 3, sizes: [5, 5, 4], jokers: 0 });

console.log('ploegen: ok');
