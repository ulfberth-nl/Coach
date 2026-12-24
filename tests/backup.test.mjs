// Run: node tests/backup.test.mjs  (een back-up van een ander wordt gecontroleerd: geen adressen van internet, alleen kleurcodes)
import assert from 'node:assert/strict';
import { cleanImport, demoTeam } from '../js/store.js';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const base = () => {
  const t = demoTeam('demo');
  return { version: 1, teams: [t], activeTeamId: t.id, matches: [], currentMatchId: null, pinHash: null };
};

// een gewone back-up blijft precies gelijk (ook een logo dat de app zelf maakte)
const ok = base();
ok.teams[0].logo = jpg;
ok.clubColors = { hdm: ['#E30613', '#FFFFFF'] };
ok.pinHash = 'a'.repeat(64);
const before = JSON.stringify(ok);
assert.equal(JSON.stringify(cleanImport(JSON.parse(before))), before, 'eigen back-up ongewijzigd');

// een logo van internet (verklikker) of iets anders dan een plaatje gaat eruit
for (const bad of ['https://voorbeeld.invalid/pixel.png', '//voorbeeld.invalid/x.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', { src: 'x' }]) {
  const s = base();
  s.teams[0].logo = bad;
  assert.equal(cleanImport(s).teams[0].logo, undefined, 'logo geweigerd: ' + JSON.stringify(bad));
}
{ const s = base(); s.teams[0].logo = png; assert.equal(cleanImport(s).teams[0].logo, png, 'png blijft'); }

// schildkleuren: alleen kleurcodes
{
  const s = base();
  s.clubColors = { a: ['#123', '#abcdef'], b: ['red; background:url(https://voorbeeld.invalid/x)'], c: 'rood', d: ['url(#x)', '#fff'] };
  assert.deepEqual(cleanImport(s).clubColors, { a: ['#123', '#abcdef'] });
}

// namen zijn altijd tekst; kapotte onderdelen vallen weg
{
  const s = base();
  s.teams[0].players[0].name = { type: 'img', props: { src: 'x' } };
  s.teams[0].players[0].nick = 12;
  s.teams.push(null, 'x');
  s.matches = [null, { id: 'm' }];
  const c = cleanImport(s);
  assert.equal(typeof c.teams[0].players[0].name, 'string');
  assert.equal(c.teams[0].players[0].nick, '12');
  assert.equal(c.teams.length, 1);
  assert.equal(c.matches.length, 1);
}

// geen herkenbare back-up
for (const bad of [null, [], { version: 2, teams: [] }, { version: 1, teams: [] }, { version: 1, teams: [null] }]) {
  assert.throws(() => cleanImport(bad), /herken ik niet/);
}
{ const s = base(); s.pinHash = '1234'; assert.equal(cleanImport(s).pinHash, null, 'rare pincode-hash telt niet'); }

console.log('Back-uptest geslaagd');

// v0.47.2: een kwaadaardige back-up mag de app niet laten vastlopen
{
  const s = base();
  const t = s.teams[0];
  t.periods = 1e9; t.periodMin = -5; t.lines = { A: 9999, M: 1, V: 2 };
  t.rules.perMoment = 1e6; t.rules.maxBench = 1e12;
  t.taskNeeds = { veld: { fruit: 5e8, fluitenThuis: 2 }, club: { bar: -3 } };
  t.name = 'x'.repeat(100000);
  t.players[0].name = 'y'.repeat(5000);
  t.schedule = [{ id: 'a', date: '2026-12-24\nBEGIN:VEVENT', time: '10:00' }, { id: 'b', date: '2026-12-24', time: 'nu\nX', note: 'n'.repeat(9000) }, 'rommel'];
  const evil = JSON.parse('{"__proto__": {"hacked": true}, "x": 1}');
  t.extra = evil;
  s.matches = [{ id: 'm', events: 'kapot' }, { id: 'm2', events: [1, { type: 'lineup' }] }];
  const c = cleanImport(JSON.parse(JSON.stringify(s)));
  const ct = c.teams[0];
  assert.equal(ct.periods, 4, 'helften binnen de grens');
  assert.equal(ct.periodMin, 1, 'minuten binnen de grens');
  assert.equal(ct.lines.A, 10, 'linie binnen de grens');
  assert.equal(ct.rules.perMoment, 12);
  assert.equal(ct.taskNeeds.veld.fruit, 6); assert.equal(ct.taskNeeds.club.bar, 0);
  assert.ok(ct.name.length <= 80 && ct.players[0].name.length <= 80, 'geen reuzennamen');
  assert.deepEqual(ct.schedule.map((e) => e.id), ['b'], 'wedstrijd met kapotte datum eruit');
  assert.equal(ct.schedule[0].time, '', 'kapotte tijd leeg');
  assert.equal(ct.schedule[0].note.length, 500, 'mededeling ingekort');
  assert.equal(({}).hacked, undefined, 'geen prototype-vervuiling');
  assert.ok(!Object.prototype.hasOwnProperty.call(ct.extra, '__proto__'), '__proto__ eruit');
  assert.deepEqual(c.matches.map((m) => m.id), ['m2'], 'wedstrijd zonder gebeurtenissenlijst eruit');
  assert.equal(c.matches[0].events.length, 1, 'alleen echte gebeurtenissen');
}
// het vangnet: terugzetten kan ongedaan worden gemaakt
{
  const mem = {};
  globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const st = await import('../js/store.js?vangnet');
  const mine = st.getState();
  const other = base(); other.teams[0].name = 'Andere club';
  assert.equal(st.hasPrevious(), false);
  st.importData(JSON.stringify(other));
  assert.equal(st.getState().teams[0].name, 'Andere club');
  assert.equal(st.hasPrevious(), true, 'oude gegevens bewaard');
  assert.equal(st.restorePrevious(), true);
  assert.equal(st.getState().teams[0].name, mine.teams[0].name, 'eigen gegevens terug');
  assert.equal(st.hasPrevious(), false);
  assert.throws(() => st.importData('x'.repeat(26e6)), /te groot/);
}
console.log('Back-upvangnet geslaagd');
