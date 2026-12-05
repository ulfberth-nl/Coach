// Run: node tests/takenplanner.test.mjs  (takenplanner: alle komende wedstrijden in één keer eerlijk verdelen, ruilen)
import assert from 'node:assert/strict';
import { demoTeam } from '../js/store.js';
import { planSeason, viewEntry, needsOf, slotsFor, isCustom, taskTally, swapSlots, swapOptions, assignSlot, openCount, upcomingOf, tasksOf, duties, setBackupCoach } from '../js/taken.js';
import { buildTaskOverview, fairTasks } from '../js/screens/seizoen.js';

const base = demoTeam('demo');
const pool = base.players.filter((p) => !p.guest && p.active !== false).map((p) => p.id);
const N = pool.length;
assert.ok(N >= 8, 'demoteam heeft genoeg spelers');
const day = (n) => { const d = new Date('2026-12-12T12:00:00'); d.setDate(d.getDate() + 7 * n); return d.toISOString().slice(0, 10); };
const mk = (n, extra = {}) => ({ id: 'w' + n, opponent: 'Club ' + n, home: n % 2 === 0, date: day(n), time: '10:00', meet: '09:30', field: '', season: '2026-2027', keeperId: '', absent: [], tasks: {}, custom: false, ...extra });
const opts = { from: '2026-12-01' };

// standaard: thuis fluiten, fruit, bar; uit fluiten en fruit
assert.deepEqual(needsOf(base), { thuis: { fluiten: 1, fruit: 1, bar: 1 }, uit: { fluiten: 1, fruit: 1, bar: 0 } });
assert.deepEqual(slotsFor(base, mk(0)), { fluiten: [''], fruit: [''], bar: [''] });
assert.deepEqual(slotsFor(base, mk(1)), { fluiten: [''], fruit: [''], bar: [] });
// oudere wedstrijd met eigen aantallen blijft zoals hij was; zonder aantallen volgt hij thuis/uit
assert.equal(isCustom({ tasks: { fluiten: ['', ''], fruit: [], bar: [] } }), true);
assert.equal(isCustom({ tasks: { fluiten: [], fruit: [], bar: [] } }), false);
assert.deepEqual(slotsFor(base, { home: true, tasks: { fluiten: ['', ''], fruit: [], bar: [] } }).fluiten, ['', '']);
// eigen standaard
assert.deepEqual(slotsFor({ ...base, taskNeeds: { uit: { fluiten: 2, bar: 1 } } }, mk(1)), { fluiten: ['', ''], fruit: [''], bar: [''] });

// 12 wedstrijden in één keer
const team = { ...base, schedule: Array.from({ length: 12 }, (_, n) => mk(n)) };
assert.equal(openCount(team, upcomingOf(team, '2026-2027', new Set(), '2026-12-01')), 6 * 3 + 6 * 2);
let sch = planSeason(team, '2026-2027', opts);
const t1 = { ...team, schedule: sch };
for (const e of sch) {
  const all = tasksOf(e).flatMap((t) => e.tasks[t.key]);
  assert.ok(all.every(Boolean), 'alles gevuld ' + e.id);
  assert.equal(new Set(all).size, all.length, 'één taak per ouder per wedstrijd ' + e.id);
}
const tally = taskTally(t1, '2026-2027');
const counts = pool.map((id) => tally[id] || 0);
assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, 'eerlijk: verschil hooguit 1 (' + counts.join(',') + ')');
// spreiding: niemand twee wedstrijden achter elkaar (er zijn genoeg ouders)
const ordered = sch.slice().sort((a, b) => a.date.localeCompare(b.date));
let back2back = 0;
for (let i = 1; i < ordered.length; i++) { const a = new Set(duties(ordered[i - 1]).map((d) => d[0])); back2back += duties(ordered[i]).filter((d) => a.has(d[0])).length; }
assert.equal(back2back, 0, 'niemand twee keer achter elkaar');
// afwisseling: niemand alleen maar dezelfde taak als het anders kan
assert.ok(pool.filter((id) => tally[id] >= 3).every((id) => new Set(sch.flatMap((e) => duties(e).filter((d) => d[0] === id).map((d) => d[1]))).size >= 2), 'afwisselende taken');

// afgemeld = geen taak die dag; wie niet fluit krijgt geen fluiten; backup coach krijgt er niets bij
const fluiters = pool.slice(0, 3);
const t2 = { ...team, taskSkip: { fluiten: pool.filter((id) => fluiters.indexOf(id) === -1) },
  schedule: team.schedule.map((e, n) => (n === 2 ? { ...e, absent: [pool[0], pool[1]] } : n === 3 ? { ...setBackupCoach(e, true), coaches: [pool[4]] } : e)) };
sch = planSeason(t2, '2026-2027', opts);
for (const e of sch) assert.ok(e.tasks.fluiten.every((id) => fluiters.indexOf(id) !== -1), 'alleen fluiters fluiten');
const e2 = sch.find((e) => e.id === 'w2');
assert.ok(!duties(e2).some((d) => d[0] === pool[0] || d[0] === pool[1]), 'afgemeld = geen taak');
const e3 = sch.find((e) => e.id === 'w3');
assert.equal(duties(e3).filter((d) => d[0] === pool[4]).length, 1, 'backup coach alleen coach');
// de fluiters doen meer fluiten, dus minder andere taken: totaal blijft eerlijk
const tal2 = taskTally({ ...t2, schedule: sch }, '2026-2027');
const c2 = pool.map((id) => tal2[id] || 0);
assert.ok(Math.max(...c2) - Math.min(...c2) <= 1, 'met beperking nog eerlijk (' + c2.join(',') + ')');

// wat al ingevuld is blijft staan; opnieuw verdelen haalt namen weg maar laat de backup coach staan
const fixed = { ...team, schedule: team.schedule.map((e, n) => (n === 0 ? { ...e, tasks: { fluiten: [pool[8 % N]], fruit: [''], bar: [''] } } : n === 1 ? { ...setBackupCoach(e, true), coaches: [pool[5]] } : e)) };
sch = planSeason(fixed, '2026-2027', opts);
assert.equal(sch[0].tasks.fluiten[0], pool[8 % N], 'ingevuld blijft');
const fresh = planSeason({ ...fixed, schedule: sch }, '2026-2027', { ...opts, fresh: true });
assert.deepEqual(fresh[1].coaches, [pool[5]], 'backup coach blijft');
assert.ok(fresh.every((e) => tasksOf(e).every((t) => e.tasks[t.key].every(Boolean))), 'opnieuw: weer alles gevuld');

// gespeelde of voorbije wedstrijden worden niet aangeraakt, maar tellen wel mee voor de stand
const past = { ...mk(-3), id: 'oud', date: '2026-11-21', tasks: { fluiten: [pool[0]], fruit: [pool[1]], bar: [pool[2]] }, custom: false };
const t3 = { ...team, schedule: [past].concat(team.schedule) };
sch = planSeason(t3, '2026-2027', opts);
assert.deepEqual(sch[0], past, 'voorbij: niet aangeraakt');
assert.equal(taskTally({ ...t3, schedule: sch }, '2026-2027')[pool[0]] >= 1, true);

// ruilen: Pirmin (plek A) en Lisa (plek B) ruilen; overnemen
sch = planSeason(team, '2026-2027', opts);
const ents = sch.map((e) => viewEntry(team, e));
const A = { id: 'w0', key: 'fluiten', i: 0 };
const x = ents[0].tasks.fluiten[0];
// zoek iemand die in w0 niets doet en later wel een taak heeft
const y = pool.find((id) => id !== x && !duties(ents[0]).some((d) => d[0] === id) && sch.some((e) => e.id !== 'w0' && duties(e).some((d) => d[0] === id)));
const o = swapOptions(team, ents, A, y);
assert.ok(o.take, 'overnemen kan');
const B = o.swaps.find((b) => b.id !== 'w0');
if (B) {
  const after = swapSlots(sch, A, B);
  assert.equal(after.find((e) => e.id === 'w0').tasks.fluiten[0], y);
  assert.equal(after.find((e) => e.id === B.id).tasks[B.key][B.i], x);
  // geen ruil aangeboden als de ander die dag al iets doet
  for (const b of o.swaps) { const eb = ents.find((e) => e.id === b.id); assert.ok(b.id === 'w0' || !duties(eb).some((d) => d[0] === x), 'ruil zonder dubbele taak'); }
}
assert.equal(assignSlot(sch, A, '').find((e) => e.id === 'w0').tasks.fluiten[0], '', 'leegmaken');
// iemand die in dezelfde wedstrijd al een taak heeft kan niet overnemen, wel van taak ruilen
const z = ents[0].tasks.fruit[0];
const oz = swapOptions(team, ents, A, z);
assert.equal(oz.take, false);
assert.ok(oz.swaps.some((b) => b.id === 'w0' && b.key === 'fruit'), 'binnen de wedstrijd van taak ruilen');

// eerlijk verdelen in één wedstrijd telt de rest van het seizoen mee
const half = { ...team, schedule: planSeason(team, '2026-2027', opts) };
const extra = viewEntry(half, mk(20, { id: null }));
const f = fairTasks(half, [], extra);
const tl = taskTally(half, '2026-2027');
const minLoad = Math.min(...pool.map((id) => tl[id] || 0));
assert.ok(duties(f).every(([id]) => (tl[id] || 0) <= minLoad + 1), 'nieuwe wedstrijd: wie het minst deed');

// bericht voor de groepsapp: verhaaltje, per wedstrijd, per kind, ruilen
const msg = buildTaskOverview(half, half.schedule.slice(0, 3), '2026-2027');
assert.match(msg, /Hoi allemaal/);
assert.match(msg, /\*Per kind\*/);
assert.match(msg, /Kun je niet\?\* Ruil zelf met een andere ouder en laat het de coach even weten/);
const someone = half.schedule[0].tasks.fluiten[0];
const nm = base.players.find((p) => p.id === someone).name.split(' ')[0];
assert.ok(new RegExp('\\n' + nm + ': \\d+ \\S+ fluiten').test(msg), 'per kind: ' + nm);
const openMsg = buildTaskOverview(team, team.schedule.slice(0, 1).map((e) => viewEntry(team, e)), '2026-2027');
assert.match(openMsg, /🟨 Fluiten: nog open/);
assert.ok(!/Per kind/.test(openMsg), 'niemand ingedeeld: geen lijst per kind');

console.log('Takenplannertest geslaagd');
