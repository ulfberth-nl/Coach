// Run: node tests/quotes.test.mjs  (quote van de dag: elke quote één keer per ronde, zelfde dag = zelfde quote)
import assert from 'node:assert/strict';
const { QUOTES, quoteOfDay, dayKey } = await import('../js/quotes.js');
assert.ok(QUOTES.length >= 60, 'genoeg quotes voor een seizoen');
assert.ok(QUOTES.every(([q, by]) => q && by && q.length <= 110), 'elke quote heeft een bron en past op een klein scherm');
const seen = new Set();
for (let k = 0; k < QUOTES.length; k++) seen.add(quoteOfDay(new Date(2026, 10, 29 + k))[0]);
assert.equal(seen.size, QUOTES.length, 'pas na de hele lijst een herhaling');
assert.equal(quoteOfDay(new Date(2026, 10, 29, 7))[0], quoteOfDay(new Date(2026, 10, 29, 22))[0], 'de hele dag dezelfde');
assert.notEqual(quoteOfDay(new Date(2026, 10, 29))[0], quoteOfDay(new Date(2026, 10, 30))[0], 'morgen een andere');
assert.equal(dayKey(new Date(2026, 10, 29, 23, 59)), '2026-11-29');
console.log('Quotetest geslaagd');
