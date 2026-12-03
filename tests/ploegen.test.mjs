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

// blessure tijdens de wedstrijd: 'Klaar' → zijn ploeg speelt verder met iemand die bijspringt; daarna opnieuw verdelen
{
  const { t, kp, field, present } = zaalTeam(10);
  const m = make(t, present, kp);
  fakeNow += 10;
  M.startClock(m);
  const first = M.nextGroup(m, t);
  m.clock.startedAt = Date.now() - first[0].t * 1000;
  M.doSwapGroup(m, t, first.map((s) => ({ out: s.out, in: s.in, shift: s.shift })));
  // een speler van de ploeg die nu staat raakt geblesseerd: eruit voor de minst gespeelde van de bank, en klaar
  const d0 = M.derive(m, t, M.gameTime(m, t));
  const hurt = Object.keys(d0.state.pos).find((id) => id !== kp.id);
  const sub = d0.state.bench.slice().sort((a, b) => d0.state.played[a] - d0.state.played[b])[0];
  m.clock.startedAt -= 60_000;
  M.doSwap(m, t, hurt, sub, null);
  M.disablePlayer(m, t, hurt, 'wedstrijd');
  assert.ok(M.ploegenOf(m, t), 'ploegen blijven gelden na een blessure');
  assert.deepEqual(M.outForGood(m), [hurt]);
  const short = M.ploegShort(m, t, M.derive(m, t, M.gameTime(m, t)).state);
  assert.equal(short.length, 1, 'één ploeg mist iemand');
  assert.equal(short[0].missing, 1);
  // het plan zet de geblesseerde nergens meer in, en elk moment brengt nog steeds een ploeg erin
  const later = m.plan.steps.filter((s) => s.type === 'swap' && s.t > M.gameTime(m, t));
  assert.ok(later.length > 0, 'er wordt verder gewisseld');
  assert.ok(!later.some((s) => s.in === hurt), 'de geblesseerde komt er niet meer in');
  const tl = M.timeline(m, t).cards.filter((c) => c.t > M.gameTime(m, t));
  for (const c of tl) { const ids = Object.values(c.slots).filter(Boolean); assert.equal(ids.length, 5, 'vijf in het veld'); assert.ok(ids.indexOf(hurt) === -1, 'geblesseerde niet in het veld'); }
  // opnieuw verdelen zonder hem: 9 spelers → ploegen van 5 en 4, en dat blijft gelden
  const r = M.autoPloegen(m, t, { groups: m.ploegen, jokers: m.jokers }, true);
  assert.deepEqual(r.groups.map((g) => g.length).sort(), [4, 5], 'opnieuw verdeeld: 5 en 4');
  assert.ok(r.groups.flat().indexOf(hurt) === -1, 'zonder de geblesseerde');
  m.ploegen = r.groups; m.jokers = r.jokers;
  M.replan(m, t);
  assert.ok(M.ploegenOf(m, t), 'nieuwe indeling geldt');
  const later2 = m.plan.steps.filter((s) => s.type === 'swap' && s.t > M.gameTime(m, t));
  assert.ok(!later2.some((s) => s.in === hurt), 'ook daarna niet meer erin');
}

// laatkomer: bij 10 spelers wordt hij joker (11), bij 9 gaat hij in de kleine ploeg (10); Ongedaan zet het terug
for (const n of [9, 10]) {
  const { t, kp, field, present } = zaalTeam(n);
  const late = { id: 'nl-laat', name: 'Laat', nick: 'Laat', kracht: 50, main: null, prefs: ['M', 'A'], flex: true, strengths: [], active: true };
  t.players.push(late);
  const m = make(t, present, kp);
  fakeNow += 10;
  M.startClock(m);
  m.clock.startedAt = Date.now() - 200 * 1000;
  const before = JSON.stringify([m.ploegen, m.jokers]);
  M.joinPlayer(m, t, late.id);
  assert.ok(M.ploegenOf(m, t), n + '+1: ploegen blijven gelden');
  if (n === 10) assert.deepEqual(m.jokers, [late.id], '10+1: laatkomer wordt joker');
  else assert.ok(m.ploegen.every((g) => g.length === 5) && m.ploegen.some((g) => g.indexOf(late.id) !== -1), '9+1: laatkomer gaat in de kleine ploeg');
  M.undo(m, t);
  assert.equal(JSON.stringify([m.ploegen, m.jokers]), before, n + '+1: Ongedaan zet de indeling terug');
  assert.ok(M.ploegenOf(m, t), n + '+1: na Ongedaan gelden de ploegen weer');
}

// validPloegen
assert.ok(P.validPloegen([['a', 'b'], ['c']], [], ['a', 'b', 'c'], 2), '3 bij 2 plekken: ploegen van 2 en 1');
assert.ok(P.validPloegen([['c'], ['a', 'b']], [], ['a', 'b', 'c'], 2), 'kleine ploeg mag ook vooraan (wie begint kiest een volle ploeg)');
assert.equal(M.ploegStartOf({ teamId: 'x', date: '2026-12-06' }, [['c'], ['a', 'b']], 2), 1, 'een volle ploeg begint');
assert.ok(P.validPloegen([['a', 'b'], ['c', 'd']], [], ['a', 'b', 'c', 'd'], 2), 'klopt');
assert.ok(P.validPloegen([['a', 'b', 'c'], ['d', 'e', 'f']], ['g'], ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 3), 'met joker');
assert.ok(!P.validPloegen([['a', 'b'], ['c', 'a']], [], ['a', 'b', 'c', 'd'], 2), 'dubbel');
assert.deepEqual(P.ploegShape(8, 5), null);
assert.deepEqual(P.ploegShape(9, 5), { k: 2, sizes: [5, 4], jokers: 0 });
assert.deepEqual(P.ploegShape(11, 5), { k: 2, sizes: [5, 5], jokers: 1 });
assert.deepEqual(P.ploegShape(14, 5), { k: 3, sizes: [5, 5, 4], jokers: 0 });

// v0.43.9: standaard aan in de zaal bij meer dan 8 spelers; een eigen keuze blijft staan
{
  const z = (nField, val) => { const { t, kp, field } = zaalTeam(nField); t.players = [kp].concat(field); if (val === undefined) delete t.rules.ploegen; else t.rules.ploegen = val; return t; };
  assert.equal(M.ploegenOn(z(10)), true, 'zaal, 11 spelers, nooit ingesteld: aan');
  assert.equal(M.ploegenOn(z(7)), false, 'zaal, 8 spelers: uit');
  assert.equal(M.ploegenOn(z(8)), true, 'zaal, 9 spelers: aan');
  assert.equal(M.ploegenOn(z(10, false)), false, 'zelf uitgezet: blijft uit');
  assert.equal(M.ploegenOn(z(7, true)), true, 'zelf aangezet: blijft aan');
  const v = z(10); v.type = 'veld';
  assert.equal(M.ploegenOn(v), false, 'veld: nooit');
  const g = z(7); g.players.push({ id: 'inv', name: 'Inv', nick: 'Inv', kracht: 50, guest: true, active: false, prefs: ['M'] });
  assert.equal(M.ploegenOn(g), false, 'invallers tellen niet mee voor de standaard');
  // een nieuwe wedstrijd van een team dat het nooit instelde, krijgt meteen ploegen
  const { t, kp, present } = zaalTeam(10); delete t.rules.ploegen;
  assert.equal(make(t, present, kp).ploegen.length, 2, 'meteen twee ploegen');
}

console.log('ploegen: ok');
