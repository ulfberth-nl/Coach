// Run: node tests/spelers.test.mjs  (posities door te tikken, v0.47.14)
import assert from 'node:assert/strict';
import { nextPos } from '../js/screens/spelers.js';

let p = { main: null, flex: true, prefs: [] };
p = nextPos(p, 'M'); assert.deepEqual([p.main, p.prefs], [null, ['M']], '1× tik: staat er graag');
p = nextPos(p, 'M'); assert.equal(p.main, 'M', '2× tik: beste plek');
p = nextPos(p, 'V'); p = nextPos(p, 'V'); assert.equal(p.main, 'V', 'nieuwe beste plek');
assert.ok(p.prefs.includes('M'), 'de vorige beste plek blijft graag');
p = { ...p, flex: false };
p = nextPos(p, 'V'); assert.deepEqual([p.main, p.flex, p.prefs.includes('V')], [null, true, false], '3× tik: leeg, vergrendeling eraf');
p = nextPos(nextPos({ main: 'A', prefs: [] }, 'K'), 'K'); assert.deepEqual([p.main, p.prefs.includes('A')], ['K', true], 'vaste keeper, achter blijft graag');
console.log('Spelerstest geslaagd');
