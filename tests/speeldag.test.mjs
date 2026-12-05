// Run: node tests/speeldag.test.mjs  (meer wedstrijden op één dag herkennen en samenvoegen tot een speeldag)
import assert from 'node:assert/strict';
import { demoTeam } from '../js/store.js';
import { dayCandidates, mergeDay, markSolo, suggestLuik } from '../js/speeldag.js';
import { duties, viewEntry, upcomingOf, planSeason, tasksOf } from '../js/taken.js';

const S = '2026-2027';
const base = { ...demoTeam('demo'), type: 'zaal' };
const ids = base.players.filter((p) => p.active !== false).map((p) => p.id);
const mk = (id, date, time, extra = {}) => ({ id, opponent: 'Club ' + id, home: true, date, time, meet: '', field: 'Sporthal', season: S, keeperId: '', absent: [], tasks: {}, custom: false, ...extra });
const from = '2026-12-01';

assert.equal(suggestLuik(2), 3);
assert.equal(suggestLuik(3), 4);
assert.equal(suggestLuik(6), 5);

// twee losse wedstrijden op één dag = vragen; één = niet; voorbij of gespeeld = niet
const team = { ...base, schedule: [
  mk('a', '2026-12-19', '11:15', { home: false, absent: [ids[1]], tasks: { fruit: [ids[2]] } }),
  mk('b', '2026-12-19', '10:00', { absent: [ids[0]], tasks: { fruit: [ids[3]], rijden: [] }, keeperId: ids[4] }),
  mk('c', '2026-12-26', '10:00'),
  mk('d', '2026-11-28', '10:00'), mk('e', '2026-11-28', '11:00')
] };
let c = dayCandidates(team, [], from);
assert.deepEqual(c.map((x) => x.date), ['2026-12-19']);
assert.deepEqual(c[0].games.map((g) => g.id), ['b', 'a'], 'op tijd');
assert.equal(dayCandidates(team, [{ finished: true, scheduleId: 'a' }], from).length, 0, 'gespeeld telt niet');

// samenvoegen: eerste op tijd wordt gi 0 met de taken; namen van de ander vullen open plekken, de rest vervalt
const { schedule, dropped } = mergeDay(team, '2026-12-19', 3);
const g0 = schedule.find((e) => e.id === 'b'), g1 = schedule.find((e) => e.id === 'a');
assert.equal(g0.gi, 0); assert.equal(g1.gi, 1);
assert.equal(g0.group, g1.group); assert.equal(g0.luik, 3);
assert.deepEqual(g0.absent.sort(), [ids[0], ids[1]].sort(), 'afgemeld: samen');
assert.equal(g1.keeperId, ids[4], 'keeper gedeeld');
assert.equal(g1.home, false, 'thuisteam/uitteam per wedstrijd');
assert.deepEqual(g1.tasks, {}, 'tweede: geen eigen taken');
assert.equal(g0.tasks.fruit[0], ids[3], 'fruit van de bron blijft');
assert.deepEqual(dropped.map((d) => [d[0], d[1], d[2].id]), [[ids[2], 'fruit', 'a']], 'dubbele fruit vervalt');
const t2 = { ...team, schedule };
assert.equal(dayCandidates(t2, [], from).length, 0, 'samengevoegd: niet meer vragen');
assert.deepEqual(upcomingOf(t2, S, new Set(), from).map((e) => e.id), ['b', 'c'], 'planner: één keer');

// een wedstrijd erbij op dezelfde dag: weer vragen; toevoegen aan de bestaande speeldag (zelfde groep, taken blijven)
const t3 = { ...t2, schedule: t2.schedule.concat([mk('f', '2026-12-19', '12:30')]) };
c = dayCandidates(t3, [], from);
assert.equal(c.length, 1);
assert.ok(c[0].group && c[0].group.id === 'b', 'bestaande speeldag gevonden');
const m3 = mergeDay(t3, '2026-12-19', 4).schedule;
const day = m3.filter((e) => e.date === '2026-12-19').sort((a, b) => a.gi - b.gi);
assert.deepEqual(day.map((e) => e.id), ['b', 'a', 'f']);
assert.ok(day.every((e) => e.group === g0.group && e.luik === 4));
assert.equal(day[0].tasks.fruit[0], ids[3]);

// losse wedstrijden: niet meer vragen, tot er een wedstrijd bij komt
const solo = { ...team, schedule: markSolo(team, '2026-12-19') };
assert.equal(dayCandidates(solo, [], from).length, 0);
assert.equal(dayCandidates({ ...solo, schedule: solo.schedule.concat([mk('g', '2026-12-19', '13:00')]) }, [], from).length, 1);

// taken plannen na samenvoegen: één keer per dag
const planned = planSeason({ ...t2, taskNeeds: { zaal: { rijden: 2 } } }, S, { from });
const pb = planned.find((e) => e.id === 'b'), pa = planned.find((e) => e.id === 'a');
assert.ok(duties(pb).length > 0 && !duties(pa).length && !tasksOf(viewEntry(t2, pa)).length);

console.log('Speeldagtest geslaagd');
