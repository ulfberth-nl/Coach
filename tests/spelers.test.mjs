// Run: node tests/spelers.test.mjs  (posities als vakken op het veld, v0.47.16)
import assert from 'node:assert/strict';
import { toggleZone, bestZone, zonesOf, sideFit, zoneLine } from '../js/zones.js';
import { makeSlots, reslot, sideShifts, playersMap, spreadAdj, SPREAD_MIN } from '../js/match.js';
import { FIT_W } from '../js/planner.js';
import { POS_NAMES } from '../js/ui.js';

// tikken zet aan en uit; de beste plek kies je apart (v0.47.17)
let p = { main: null, flex: true, prefs: [] };
p = toggleZone(p, 'MR'); assert.deepEqual([p.zmain, p.zprefs, p.main, p.prefs], [null, ['MR'], null, ['M']], 'tik: aan (graag)');
p = toggleZone(p, 'MR'); assert.deepEqual([p.zmain, p.zprefs, p.prefs], [null, [], []], 'nog eens tikken: uit');
p = toggleZone(toggleZone(p, 'MR'), 'VL');
p = bestZone(p, 'MR'); assert.deepEqual([p.zmain, p.main], ['MR', 'M'], 'ster: beste plek');
p = bestZone(p, 'VC'); assert.deepEqual([p.zmain, p.main, p.zprefs.includes('MR'), p.zprefs.includes('VC')], ['VC', 'V', true, true], 'ster op een leeg vak: aan en beste plek, de vorige blijft graag');
p = bestZone(p, 'VC'); assert.deepEqual([p.zmain, p.main, p.zprefs.includes('VC')], [null, null, true], 'ster op de beste plek: terug naar graag');
p = { ...bestZone(p, 'VL'), flex: false };
p = toggleZone(p, 'VL'); assert.deepEqual([p.zmain, p.main, p.flex, p.zprefs.includes('VL')], [null, null, true, false], 'beste plek uittikken: weg, vergrendeling eraf');
p = bestZone({ main: null, prefs: [] }, 'LM'); assert.deepEqual([p.main, p.prefs], ['A', ['A']], 'laatste man telt als achter');
p = bestZone({ main: 'A', prefs: ['A'] }, 'K'); assert.deepEqual([p.main, p.prefs.includes('A'), p.zprefs.includes('AL')], ['K', true, true], 'vaste keeper, achter blijft graag');

// oude spelers: linie wordt de hele linie (graag) en het midden (beste plek), pas bewaard na een tik
const old = { main: 'M', prefs: ['M', 'V'], flex: true };
const zs = zonesOf(old);
assert.deepEqual([zs.zmain, zs.zprefs.length, zs.derived], ['MC', 6, true]);
assert.equal(zoneLine(old, POS_NAMES), 'Midden · ook voor', 'oude omschrijving blijft');
assert.equal(zoneLine({ zmain: 'MR', zprefs: ['MR', 'VL', 'VC', 'VR', 'K'] }, POS_NAMES), 'Rechtsmidden · ook voor · wil keepen');
assert.equal(sideFit({ main: 'M', prefs: ['M'] }, 'M', 'L'), 0, 'zonder vakken telt de kant niet');

// plekken binnen de linie: wie rechts wil staan, staat rechts
const team = { players: [
  { id: 'a', kracht: 90, main: 'V', prefs: ['V'], zmain: 'VL', zprefs: ['VL'] },
  { id: 'b', kracht: 40, main: 'V', prefs: ['V'] },
  { id: 'c', kracht: 70, main: 'V', prefs: ['V'], zmain: 'VR', zprefs: ['VR'] },
  { id: 'd', kracht: 60, main: 'M', prefs: ['M'] },
  { id: 'e', kracht: 50, main: 'V', prefs: ['V'], zmain: 'VR', zprefs: ['VR'] }
] };
const players = playersMap(team);
let sl = makeSlots({ a: 'V', b: 'V', c: 'V', d: 'M' }, { V: 3, M: 1 }, players);
assert.deepEqual([sl.V0, sl.V1, sl.V2], ['a', 'b', 'c'], 'links, midden, rechts naar voorkeur');
const plain = makeSlots({ b: 'V', d: 'M' }, { V: 1, M: 1 }, players);
assert.deepEqual([plain.V0, plain.M0], ['b', 'd'], 'zonder vakken zoals altijd');
const sl2 = makeSlots({ a: 'V', b: 'V', d: 'M' }, { V: 2, M: 1 }, playersMap({ players: team.players.map((x) => ({ ...x, zmain: undefined, zprefs: undefined })) }));
assert.deepEqual([sl2.V0, sl2.V1], ['a', 'b'], 'oude volgorde: de sterkste eerst in het midden');
// nieuw in de linie: liefst op zijn kant
const rs = reslot({ V0: 'a', V1: 'b', V2: null, M0: 'd' }, { a: 'V', c: 'V', d: 'M', e: 'V' }, { V: 3, M: 1 }, players);
assert.equal(rs.V0, 'a', 'wie blijft, houdt zijn plek');
assert.ok(rs.V2 === 'c' || rs.V2 === 'e', 'nieuwe speler naar rechts');

// wissel: e (wil rechts) komt erin voor a (links); b staat rechts zonder voorkeur → b schuift naar links
const steps = [{ type: 'swap', t: 300, out: 'a', in: 'e', pos: { e: 'V', b: 'V', d: 'M' } }];
sideShifts(steps, { V0: 'a', V1: 'b', M0: 'd' }, players, { V: 2, M: 1 });
assert.deepEqual(steps[0].shift, { id: 'b', to: 'V', side: true }, 'schuif binnen de linie');
// staat er iemand die zelf rechts wil (c), dan geen schuif
const steps2 = [{ type: 'swap', t: 300, out: 'a', in: 'e', pos: { e: 'V', c: 'V', d: 'M' } }];
sideShifts(steps2, { V0: 'a', V1: 'c', M0: 'd' }, players, { V: 2, M: 1 });
assert.equal(steps2[0].shift, undefined, 'de ander gaat er niet op achteruit');
// vastgezette wissel blijft zoals de coach hem zette
const steps3 = [{ type: 'swap', t: 300, out: 'a', in: 'e', pinned: true, pos: { e: 'V', b: 'V', d: 'M' } }];
sideShifts(steps3, { V0: 'a', V1: 'b', M0: 'd' }, players, { V: 2, M: 1 });
assert.equal(steps3[0].shift, undefined, 'speldje: geen schuif');
// iedereen eens op een andere plek (v0.47.29): straf op de vaste linie, bonus waar hij weinig stond
{
  const w = FIT_W.eerlijk;
  const sp = spreadAdj({ A: 0, M: 3000, V: 0 }, { main: 'M', prefs: ['M', 'A'], flex: true }, w);
  assert.ok(sp.M > 0 && sp.A < 0 && sp.V < 0, 'vaste linie kost, de andere krijgen bonus');
  assert.ok(Math.abs(sp.A) > Math.abs(sp.V), 'meer bonus waar hij ook graag staat');
  assert.ok(w.dom + sp.A < sp.M, 'een andere linie waar hij graag staat wordt goedkoper dan zijn vaste linie');
  assert.ok(w.dom + w.pref + sp.V > sp.M, 'een linie waar hij niet graag staat blijft duurder');
  const bz = spreadAdj({ A: 0, M: 3000, V: 0 }, { main: 'M', prefs: ['M', 'A'] }, FIT_W.bezetting);
  assert.ok(FIT_W.bezetting.dom + FIT_W.bezetting.pref + bz.V > bz.M, 'ook bij beste bezetting');
  assert.equal(spreadAdj({ A: 0, M: 3000, V: 0 }, { main: 'M', prefs: ['M'], flex: false }, w), null, 'altijd op zijn plek: doet niet mee');
  assert.equal(spreadAdj({ A: 0, M: SPREAD_MIN - 1, V: 0 }, { main: 'M', prefs: ['M'] }, w), null, 'te weinig gespeeld');
  const even = spreadAdj({ A: 1000, M: 1200, V: 1100 }, { main: 'M', prefs: ['M'] }, w);
  assert.deepEqual([even.A, even.M, even.V], [0, 0, 0], 'al gespreid: niets');
  assert.equal(spreadAdj({ A: 'x', M: 1e9 }, { main: 'M', prefs: ['M'] }, w).M > 0, true, 'rare waarden: geen fout');
}
// op zijn voorkeur, ook als die plek in de opstelling niet bestond (v0.47.30)
{
  const { onPref, splitZN } = await import('../js/zones.js');
  const ok = [['VC', 'VL', 2], ['VC', 'VR', 2], ['ML', 'MC', 1], ['MR', 'MC', 1], ['AC', 'LM', 1], ['LM', 'AC', 3], ['LM', 'AR', 2], ['AL', 'LM', 1], ['VL', 'VL', 3], ['K', 'K', 1]];
  const nee = [['VC', 'VL', 3], ['VC', 'VL', 4], ['ML', 'MC', 3], ['ML', 'MR', 3], ['VC', 'MC', 1], ['VL', 'VR', 2], ['AC', 'AL', 3], ['VC', 'VL', 0]];
  for (const [p, z, n] of ok) assert.equal(onPref(p, z, n), true, `${p} telt ${z} bij ${n}`);
  for (const [p, z, n] of nee) assert.equal(onPref(p, z, n), false, `${p} telt ${z} bij ${n} niet`);
  assert.deepEqual(splitZN('VL2'), ['VL', 2]); assert.deepEqual(splitZN('LM1'), ['LM', 1]); assert.deepEqual(splitZN('K1'), ['K', 1]);
}
console.log('Spelerstest geslaagd');
