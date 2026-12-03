// Run: node tests/quotes.test.mjs  (quote van de dag: per seizoen elke quote één keer per ronde, zelfde dag = zelfde quote)
import assert from 'node:assert/strict';
const { QUOTES, SEASONS, inSeason, quoteOfDay, dayKey } = await import('../js/quotes.js');
assert.ok(QUOTES.length >= 60, 'genoeg quotes voor een seizoen');
assert.ok(QUOTES.every(([q, by, t]) => q && by && q.length <= 110 && (!t || SEASONS[t])), 'elke quote heeft een bron, past op een klein scherm en een bekend seizoen');
assert.equal(new Set(QUOTES.map((q) => q[0])).size, QUOTES.length, 'geen dubbele quotes');

// binnen een maand: geen herhaling, en alleen quotes van dat seizoen
for (const [y, m] of [[2026, 6], [2026, 11], [2027, 0], [2027, 3], [2026, 8]]) {
  const days = new Date(y, m + 1, 0).getDate();
  const seen = new Set();
  for (let k = 1; k <= days; k++) {
    const d = new Date(y, m, k);
    const q = quoteOfDay(d);
    assert.ok(inSeason(q, d), `${dayKey(d)}: quote past bij het seizoen`);
    seen.add(q[0]);
  }
  assert.equal(seen.size, days, `${y}-${m + 1}: elke dag een andere quote`);
}
// zomer: geen regen, kou of zaal; winter: geen zomer
const tagsIn = (y, m) => new Set(Array.from({ length: 31 }, (_, k) => quoteOfDay(new Date(y, m, k + 1))[2]).filter(Boolean));
for (const m of [4, 5, 6, 7]) for (const t of ['nat', 'koud', 'winter', 'zaal']) assert.ok(!tagsIn(2026, m).has(t), `maand ${m + 1}: geen ${t}`);
for (const m of [11, 0]) assert.ok(!tagsIn(2026, m).has('zomer'), `maand ${m + 1}: geen zomer`);
// een heel seizoen in de zomer: alle quotes van dat seizoen komen langs voor er een terugkomt
const summer = QUOTES.filter((q) => inSeason(q, new Date(2026, 6, 1)));
const seen = new Set();
for (let k = 0; k < summer.length; k++) seen.add(quoteOfDay(new Date(2026, 4, 1 + k))[0]);
assert.equal(seen.size, summer.length, 'zomer: pas na de hele zomerlijst een herhaling');
// over een jaar komt elke quote een keer langs
const year = new Set();
for (let k = 0; k < 366; k++) year.add(quoteOfDay(new Date(2026, 0, 1 + k))[0]);
assert.equal(year.size, QUOTES.length, 'binnen een jaar komt elke quote langs');

assert.equal(quoteOfDay(new Date(2026, 10, 29, 7))[0], quoteOfDay(new Date(2026, 10, 29, 22))[0], 'de hele dag dezelfde');
assert.notEqual(quoteOfDay(new Date(2026, 10, 29))[0], quoteOfDay(new Date(2026, 10, 30))[0], 'morgen een andere');
assert.equal(dayKey(new Date(2026, 10, 29, 23, 59)), '2026-11-29');
console.log('Quotetest geslaagd');
