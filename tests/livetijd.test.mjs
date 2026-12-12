// Run: node tests/livetijd.test.mjs  (speeltijd en beurten tijdens de wedstrijd: overzicht achter 'Bank')
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const store = await import('../js/store.js');
const M = await import('../js/match.js');
const { liveData, whenText, barParts, levelOf, moreTxt, shortIds, barMax } = await import('../js/playtime.js');
const { matchRules } = await import('../js/profiles.js');

let fakeNow = 9_000_000;
Date.now = () => fakeNow;
const at = (m, t, sec) => { fakeNow += sec * 1000; return M.gameTime(m, t); };
const live = (m, t, pending = false) => { const T = M.gameTime(m, t); const d = M.derive(m, t, T); return { T, d, x: liveData(m, t, T, d, pending) }; };
const sum = (ids, f) => ids.reduce((a, id) => a + f(id), 0);

// zaal met 12 spelers (keeper + 11 veldspelers), per speler wisselen
function zaal12() {
  const t = store.demoTeam('demo');
  t.type = 'zaal';
  t.rules.ploegen = false;
  const kp = t.players.find((p) => p.main === 'K');
  const field = t.players.filter((p) => p !== kp);
  const extra = [['sem', 'Sem'], ['noor', 'Noor'], ['mila', 'Mila'], ['finn', 'Finn'], ['lot', 'Lot'], ['bo', 'Bo']];
  for (const [k, n] of extra) if (field.length < 11) { const b = { id: 'nl-' + k, name: n, nick: n, kracht: 50, main: null, prefs: ['M'], flex: true, strengths: [], active: true }; t.players.push(b); field.push(b); }
  while (field.length > 11) field.pop();
  const present = [kp.id].concat(field.map((p) => p.id));
  const m = M.createMatch(t, { present, keeperId: kp.id, priority: 'eerlijk', rules: matchRules(t, present, kp.id) });
  return { t, m, kp, field };
}

{
  const { t, m, kp, field } = zaal12();
  const L = M.periodLen(t), END = t.periods * L;
  const nField = Object.keys(m.events[0].pos).length;
  M.startClock(m);

  // voor de eerste wissel: iedereen staat erin, de keeper niet
  let { x, d } = live(m, t);
  assert.equal(x.ids.length, 11, '11 veldspelers in het overzicht');
  assert.ok(x.ids.indexOf(kp.id) === -1, 'keeper staat er niet tussen');
  assert.ok(Math.abs(sum(x.ids, (id) => x.rows[id].total) - nField * END) <= 2, 'samen precies de hele wedstrijd met ' + nField + ' tegelijk');
  for (const id of x.ids) {
    const r = x.rows[id];
    assert.equal(r.inField, id in d.state.pos, 'in het veld klopt');
    if (r.inField) assert.equal(r.begun, 1, 'wie begint zit in zijn eerste beurt');
    else assert.equal(r.begun, 0, 'bank: nog geen beurt');
    assert.ok(r.n >= 1, 'iedereen krijgt beurten');
  }

  // 3 minuten verder: gespeeld klopt met de klok, de rest volgt het schema
  at(m, t, 180);
  ({ x, d } = live(m, t));
  for (const id of x.ids) assert.equal(x.rows[id].played, d.state.played[id], 'gespeeld komt uit de wedstrijd zelf');
  assert.ok(Math.abs(sum(x.ids, (id) => x.rows[id].played) - nField * Math.min(180, M.gameTime(m, t))) <= 2, 'gespeeld tot nu klopt');
  assert.ok(Math.abs(sum(x.ids, (id) => x.rows[id].total) - nField * END) <= 2, 'totaal blijft de hele wedstrijd');

  // de geplande wissel gebeurt: wie eruit gaat heeft een beurt gehad, wie erin gaat begint er een
  const next = M.nextSwap(m, t);
  fakeNow += Math.max(0, next.t - M.gameTime(m, t)) * 1000;
  const before = live(m, t).x;
  M.doSwap(m, t, next.out, next.in, M.placement(m, t, next.out, next.in).shift);
  ({ x } = live(m, t));
  assert.equal(x.rows[next.out].inField, false, 'wie eruit ging zit op de bank');
  assert.equal(x.rows[next.out].begun, before.rows[next.out].begun, 'zijn beurt telt nog steeds');
  assert.equal(x.rows[next.in].inField, true, 'wie erin ging staat in het veld');
  assert.equal(x.rows[next.in].begun, before.rows[next.in].begun + 1, 'hij zit in een nieuwe beurt');
  assert.ok(x.rows[next.in].outAt > x.T, 'en weet wanneer hij er weer uit gaat');
  if (x.rows[next.out].future > 0) assert.ok(x.rows[next.out].inAt > x.T, 'de bankspeler weet wanneer hij er weer in gaat');

  // de verkeerde gaat erin: de app rekent opnieuw, het totaal blijft kloppen
  const nx2 = M.nextSwap(m, t);
  fakeNow += Math.max(0, nx2.t - M.gameTime(m, t)) * 1000;
  const benchNow = live(m, t).d.state.bench.filter((id) => id !== nx2.in);
  const wrong = benchNow[0];
  M.doSwap(m, t, nx2.out, wrong, M.placement(m, t, nx2.out, wrong).shift);
  ({ x } = live(m, t));
  assert.equal(x.rows[wrong].inField, true, 'de verkeerde staat er nu in');
  assert.ok(Math.abs(sum(x.ids, (id) => x.rows[id].total) - nField * END) <= 2, 'na de vergissing telt het nog steeds op');
  assert.ok(x.marge > 0 && x.avg > 0, 'doel en marge');
  for (const id of x.ids) { const r = x.rows[id]; assert.equal(r.off, r.total < x.band[0] - 30 || r.total > x.band[1] + 30, 'oranje alleen buiten de marge'); }

  // teksten
  const fieldId = x.ids.find((id) => x.rows[id].inField && x.rows[id].outAt != null);
  assert.match(whenText(t, x, x.rows[fieldId].outAt, 'eruit'), /^(eruit over \d+:\d\d|eruit nu|blijft tot de rust|speelt tot het eind)$/);
  const benchId = x.ids.find((id) => !x.rows[id].inField && x.rows[id].inAt != null);
  if (benchId) assert.match(whenText(t, x, x.rows[benchId].inAt, 'erin'), /^(erin over \d+:\d\d|erin nu|begint de 2e helft|erin in de 2e helft)$/);
  assert.equal(whenText(t, { T: 60, L }, L, 'eruit'), 'blijft tot de rust');
  assert.equal(whenText(t, { T: L + 60, L }, END, 'eruit'), 'speelt tot het eind', 'in de laatste helft: tot het eind');
  assert.equal(whenText(t, { T: 60, L }, 150, 'erin'), 'erin over 1:30');
  assert.equal(whenText(t, { T: 60, L }, L, 'erin'), 'begint de 2e helft');
  assert.equal(whenText(t, { T: 60, L }, L + 120, 'erin'), 'erin in de 2e helft');

  // de rust knipt: wie de eerste helft uitspeelt en de tweede begint, heeft twee beurten
  fakeNow += (L - M.gameTime(m, t) + 1) * 1000;
  M.endPeriod(m, t);
  ({ x } = live(m, t, true));
  for (const id of x.ids) assert.equal(x.rows[id].inField, false, 'in de rust staat niemand in het veld');
  for (const id of x.ids) for (const s of x.rows[id].stints) assert.ok(Math.floor(s.a / L) === Math.floor((s.b - 0.001) / L), 'geen beurt over de rust heen');
  assert.ok(Math.abs(sum(x.ids, (id) => x.rows[id].total) - nField * END) <= 2, 'in de rust klopt het totaal');
}

// veld (8 tegen 8 demo) met een invaller op reserve: telt niet mee voor het doel
{
  const t = store.demoTeam('demo');
  const kp = t.players.find((p) => p.main === 'K');
  const present = t.players.map((p) => p.id);
  const m = M.createMatch(t, { present, keeperId: kp.id, priority: 'eerlijk', rules: matchRules(t, present, kp.id) });
  M.startClock(m);
  at(m, t, 300);
  const { x } = live(m, t);
  const END = t.periods * M.periodLen(t);
  const nField = Object.keys(m.events[0].pos).length;
  assert.ok(Math.abs(sum(x.ids, (id) => x.rows[id].total) - nField * END) <= 2, 'veld: totaal klopt');
  assert.ok(x.ids.every((id) => x.rows[id].fair), 'zonder invallers telt iedereen mee');
}

// de balk: blokjes per keer erin, op schaal; kleur naar de stand bij het eindsignaal
{
  const { t, m } = zaal12();
  const L = M.periodLen(t);
  M.startClock(m);
  for (let k = 0; k < 4; k++) { const nx = M.nextSwap(m, t); if (!nx) break; fakeNow += Math.max(0, nx.t - M.gameTime(m, t)) * 1000; M.doPlannedMoment(m, t); }
  let { x } = live(m, t);
  for (const id of x.ids) {
    const parts = barParts(x, id);
    const sum = parts.reduce((n, p) => n + p.past + p.fut, 0);
    assert.ok(Math.abs(sum - x.rows[id].total) <= 2, 'de balk eindigt precies op het totaal');
    assert.ok(Math.abs(parts.reduce((n, p) => n + p.past, 0) - x.rows[id].played) <= 1, 'donker = gespeeld');
    const run = parts.filter((p) => p.past >= 1 && p.fut >= 1).length;
    assert.ok(x.rows[id].inField ? run <= 1 : run === 0, 'alleen wie erin staat heeft een doorlopend blokje');
    const r = x.rows[id];
    const more = parts.filter((p) => p.past < 1 && p.fut >= 1).length - (r.inField && run === 0 ? 1 : 0);
    assert.equal(moreTxt(r), more ? `nog ${more}× erin` : r.inField ? 'laatste keer' : 'niet meer erin', 'nog erin telt niet het blokje waar hij nu in staat');
  }
  assert.ok(barMax(x) >= Math.max(...x.ids.map((id) => x.rows[id].total)), 'schaal past de langste balk');
  // na de rust: blokjes uit beide helften, het streepje zit ertussen
  fakeNow += (L - M.gameTime(m, t) + 1) * 1000; M.endPeriod(m, t); M.startClock(m); fakeNow += 120000;
  ({ x } = live(m, t));
  assert.ok(x.ids.some((id) => { const q = barParts(x, id).map((p) => p.q); return q.includes(0) && q.includes(1); }), 'blokjes voor en na de rust');
  for (const id of x.ids) { const q = barParts(x, id).map((p) => p.q); assert.deepEqual(q, q.slice().sort((a, b) => a - b), 'blokjes op volgorde van de helften'); }
  // kleur
  const fake = { band: [900, 1100] };
  const lv = (total, fair = true) => levelOf(fake, { total, fair });
  assert.deepEqual([lv(700), lv(850), lv(1000), lv(1150), lv(1300), lv(1000, false)], ['short', 'low', 'ok', 'up', 'extra', 'na']);
  assert.equal(lv(880), 'ok', 'net onder het vlak (halve minuut) is nog goed');
  assert.equal(lv(1120), 'ok', 'net boven het vlak ook');
  assert.deepEqual(shortIds(x), x.ids.filter((id) => !x.rows[id].dis && ['short', 'low'].includes(levelOf(x, x.rows[id]))), 'bolletje: wie komt tekort (rust telt niet)');
}

console.log('livetijd: alles goed');
