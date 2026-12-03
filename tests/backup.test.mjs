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
