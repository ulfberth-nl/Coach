// Nieuw seizoen: nieuw team met meegenomen spelers, of zelfde team met vertrekkers
import assert from 'node:assert/strict';
import { newTeam, startSeason } from '../js/store.js';
import { seasonOf, shiftSeason, seasonStartDate, nextAgeGroup, seasonShort } from '../js/season.js';

assert.equal(seasonOf('2026-07-31'), '2025-2026');
assert.equal(seasonOf('2026-08-01'), '2026-2027');
assert.equal(shiftSeason('2026-2027', 1), '2027-2028');
assert.equal(seasonShort('2026-2027'), '2026/27');
assert.equal(seasonStartDate('2027-2028'), '2027-09-04');
assert.equal(new Date(seasonStartDate('2026-2027') + 'T12:00:00Z').getUTCDay(), 6);
assert.equal(nextAgeGroup('JO9-Wit'), 'JO10');
assert.equal(nextAgeGroup('MO11-2'), 'MO12');
assert.equal(nextAgeGroup('Mijn team'), null);

function base() {
  const t = newTeam('JO9-Wit', true);
  t.season = '2026-2027';
  t.logo = 'data:x';
  t.lines = { A: 2, M: 2, V: 2 };
  t.schedule = [
    { id: 'e1', date: '2027-03-06', opponent: 'A', absent: [t.players[0].id], keeperId: t.players[1].id, tasks: { fluiten: [t.players[2].id] } },
    { id: 'e2', date: '2027-09-11', opponent: 'B', absent: [t.players[0].id, t.players[3].id], keeperId: t.players[3].id, tasks: { fluiten: [t.players[0].id, t.players[3].id], fruit: [] } }
  ];
  const d = { teams: [t], activeTeamId: t.id, matches: [{ id: 'm1', teamId: t.id, started: false }], currentMatchId: 'm1' };
  return { d, t };
}

// nieuw team
{
  const { d, t } = base();
  const keep = [t.players[0].id, t.players[1].id];
  const n = startSeason(d, t.id, { mode: 'nieuw', target: '2027-2028', name: 'JO10-1', keep, copySettings: true });
  assert.equal(d.teams.length, 2);
  assert.equal(d.activeTeamId, n.id);
  assert.equal(n.season, '2027-2028');
  assert.equal(n.name, 'JO10-1');
  assert.deepEqual(n.lines, { A: 2, M: 2, V: 2 });
  assert.equal(n.logo, 'data:x');
  assert.equal(n.players.length, 2);
  assert.ok(n.players.every((p) => p.review && p.active));
  assert.ok(t.archived);
  assert.equal(t.players.length, 9, 'oude team houdt zijn spelers');
  assert.ok(!t.players.some((p) => p.review), 'oude team niet op nakijken');
  // programma van het nieuwe seizoen verhuist mee, met alleen meegenomen spelers
  assert.deepEqual(t.schedule.map((e) => e.id), ['e1']);
  assert.deepEqual(n.schedule.map((e) => e.id), ['e2']);
  assert.deepEqual(n.schedule[0].absent, [keep[0]]);
  assert.equal(n.schedule[0].keeperId, '');
  assert.deepEqual(n.schedule[0].tasks.fluiten, [keep[0]]);
  assert.equal(d.currentMatchId, null, 'klaargezette wedstrijd van het oude team vervalt');
  // een kopie, geen gedeeld object
  n.players[0].kracht = 1;
  assert.notEqual(t.players[0].kracht, 1);
}
// nieuw team zonder instellingen
{
  const { d, t } = base();
  const n = startSeason(d, t.id, { mode: 'nieuw', target: '2027-2028', name: 'JO10-2', keep: [], copySettings: false });
  assert.deepEqual(n.lines, { A: 2, M: 1, V: 2 });
  assert.equal(n.players.length, 0);
}
// zelfde team
{
  const { d, t } = base();
  const leave = [t.players[4].id];
  startSeason(d, t.id, { mode: 'zelfde', target: '2027-2028', name: 'JO10-3', leave });
  assert.equal(d.teams.length, 1);
  assert.equal(t.name, 'JO10-3');
  assert.equal(t.season, '2027-2028');
  assert.equal(t.players.find((p) => p.id === leave[0]).active, false);
  assert.equal(t.players.filter((p) => p.review).length, 8);
  assert.ok(!t.archived);
  assert.equal(d.currentMatchId, 'm1');
}
console.log('Seizoenstest geslaagd');
