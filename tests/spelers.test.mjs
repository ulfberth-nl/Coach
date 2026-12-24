// Run: node tests/spelers.test.mjs  (posities als vakken op het veld, v0.47.16)
import assert from 'node:assert/strict';
import { nextZone, zonesOf, sideFit, zoneLine } from '../js/zones.js';
import { makeSlots, reslot, sideShifts, playersMap } from '../js/match.js';
import { POS_NAMES } from '../js/ui.js';

// tikken: leeg → graag → beste plek → leeg; de linies volgen
let p = { main: null, flex: true, prefs: [] };
p = nextZone(p, 'MR'); assert.deepEqual([p.zmain, p.zprefs, p.main, p.prefs], [null, ['MR'], null, ['M']], '1× tik: graag');
p = nextZone(p, 'MR'); assert.deepEqual([p.zmain, p.main], ['MR', 'M'], '2× tik: beste plek');
p = nextZone(p, 'VL'); p = nextZone(p, 'VL'); assert.deepEqual([p.zmain, p.main], ['VL', 'V'], 'nieuwe beste plek');
assert.ok(p.zprefs.includes('MR') && p.prefs.includes('M'), 'de vorige beste plek blijft graag');
p = { ...p, flex: false };
p = nextZone(p, 'VL'); assert.deepEqual([p.zmain, p.main, p.flex, p.prefs], [null, null, true, ['M']], '3× tik: leeg, vergrendeling eraf');
p = nextZone(nextZone({ main: null, prefs: [] }, 'LM'), 'LM'); assert.deepEqual([p.main, p.prefs], ['A', ['A']], 'laatste man telt als achter');
p = nextZone(nextZone({ main: 'A', prefs: ['A'] }, 'K'), 'K'); assert.deepEqual([p.main, p.prefs.includes('A'), p.zprefs.includes('AL')], ['K', true, true], 'vaste keeper, achter blijft graag');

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
console.log('Spelerstest geslaagd');
