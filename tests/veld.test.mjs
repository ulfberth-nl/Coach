// Run: node tests/veld.test.mjs  (live veld: ruimte boven de voorste linie voor de zwevende wissel)
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const { roomSpan } = await import('../js/ui.js');

const centers = (n, fh, [S, E]) => Array.from({ length: n }, (_, r) => ((S + ((r + 0.5) * (E - S)) / n) * fh) / 100);
let ok = 0;
const t = (name, fn) => { fn(); ok++; };

t('zonder meting of met één linie: gewone stand', () => {
  assert.deepEqual(roomSpan(3, 0), [5, 78]);
  assert.deepEqual(roomSpan(1, 328), [5, 78]);
});

t('iPhone 13 (328 px): voorste linie zakt naar 74 px, achterste houdt lucht boven de keeper', () => {
  const c = centers(3, 328, roomSpan(3, 328));
  const old = centers(3, 328, [5, 78]);
  assert.ok(Math.abs(c[0] - 74) < 0.01);
  assert.ok(c[0] > old[0] + 15);
  assert.ok(c[2] > old[2] && c[2] <= 328 - 99 + 0.01);
  assert.ok(c[1] - c[0] >= 60 && Math.abs((c[1] - c[0]) - (c[2] - c[1])) < 0.01);
});

t('groot veld (384 px): zakt alleen wat nodig is, achterste even ver', () => {
  const c = centers(3, 384, roomSpan(3, 384));
  const old = centers(3, 384, [5, 78]);
  assert.ok(Math.abs(c[0] - 74) < 0.01);
  assert.ok(Math.abs((c[2] - old[2]) - (c[0] - old[0])) < 0.01);
});

t('heel groot veld: verandert niets', () => {
  const [S, E] = roomSpan(3, 600);
  assert.ok(Math.abs(S - 5) < 1e-9 && Math.abs(E - 78) < 1e-9);
});

t('te kort veld (iPhone SE 1e generatie, 232 px): gewone stand, linies niet op elkaar', () => {
  const c = centers(3, 232, roomSpan(3, 232));
  const old = centers(3, 232, [5, 78]);
  assert.ok(Math.abs(c[0] - old[0]) < 0.01 && Math.abs(c[2] - old[2]) < 0.01);
});

t('nooit hoger dan de gewone stand', () => {
  for (let fh = 150; fh <= 700; fh += 7) for (const n of [2, 3]) {
    const c = centers(n, fh, roomSpan(n, fh));
    const old = centers(n, fh, [5, 78]);
    assert.ok(c[0] >= old[0] - 1e-9, `fh ${fh} n ${n}`);
    assert.ok(c[n - 1] >= old[n - 1] - 1e-9, `fh ${fh} n ${n}`);
  }
});

console.log(`veld: ${ok} tests ok`);
