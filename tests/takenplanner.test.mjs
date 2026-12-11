// Run: node tests/takenplanner.test.mjs  (takenplanner: alle komende wedstrijden in één keer eerlijk verdelen, rijden, ruilen)
import assert from 'node:assert/strict';
import { demoTeam } from '../js/store.js';
import { planSeason, viewEntry, taskTally, swapOptions, swapSlots, assignSlot, openCount, upcomingOf, tasksOf, duties, setBackupCoach } from '../js/taken.js';
import { buildTaskOverview, fairTasks } from '../js/screens/seizoen.js';

const S = '2026-2027';
const base = { ...demoTeam('demo'), type: 'veld' };
const pool = base.players.filter((p) => !p.guest && p.active !== false).map((p) => p.id);
const N = pool.length;
assert.ok(N >= 8, 'demoteam heeft genoeg spelers');
const day = (n) => { const d = new Date('2026-12-12T12:00:00'); d.setDate(d.getDate() + 7 * n); return d.toISOString().slice(0, 10); };
const mk = (n, extra = {}) => ({ id: 'w' + n, opponent: 'Club ' + n, home: n % 2 === 0, date: day(n), time: '10:00', meet: '09:30', field: '', season: S, keeperId: '', absent: [], tasks: {}, custom: false, ...extra });
const opts = { from: '2026-12-01' };
const spread = (team, sch, who = pool) => { const t = taskTally({ ...team, schedule: sch }, S); const c = who.map((id) => t[id] || 0); return [Math.min(...c), Math.max(...c), c]; };
const of = (sch, id, key) => sch.filter((e) => duties(e).some((d) => d[0] === id && d[1] === key)).length;

// 12 wedstrijden in één keer (veld: fruit en fluiten, thuis en uit)
const team = { ...base, schedule: Array.from({ length: 12 }, (_, n) => mk(n)) };
assert.equal(openCount(team, upcomingOf(team, S, new Set(), '2026-12-01')), 24);
let sch = planSeason(team, S, opts);
for (const e of sch) {
  const all = tasksOf(e).flatMap((t) => e.tasks[t.key]);
  assert.ok(all.every(Boolean), 'alles gevuld ' + e.id);
  assert.equal(new Set(all).size, all.length, 'één taak per ouder per wedstrijd ' + e.id);
}
let [lo, hi, c] = spread(team, sch);
assert.ok(hi - lo <= 1, 'eerlijk: verschil hooguit 1 (' + c.join(',') + ')');
const ordered = sch.slice().sort((a, b) => a.date.localeCompare(b.date));
let back2back = 0;
for (let i = 1; i < ordered.length; i++) { const a = new Set(duties(ordered[i - 1]).map((d) => d[0])); back2back += duties(ordered[i]).filter((d) => a.has(d[0])).length; }
assert.equal(back2back, 0, 'niemand twee keer achter elkaar');

// wie fluit: maar drie ouders; zij fluiten, de rest doet fruit; het totaal blijft eerlijk
const fluiters = pool.slice(0, 3);
const t2 = { ...team, taskSkip: { fluiten: pool.filter((id) => fluiters.indexOf(id) === -1) } };
sch = planSeason(t2, S, opts);
for (const e of sch) assert.ok(e.tasks.fluiten.every((id) => fluiters.indexOf(id) !== -1), 'alleen fluiters fluiten');
for (const id of fluiters) assert.equal(of(sch, id, 'fruit'), 0, 'fluiters krijgen geen fruit erbij');
const others = pool.filter((id) => fluiters.indexOf(id) === -1).map((id) => of(sch, id, 'fruit'));
assert.ok(Math.max(...others) - Math.min(...others) <= 1, 'fruit eerlijk over de rest (' + others.join(',') + ')');
// met clubtaken erbij (bardienst) blijft het totaal eerlijk: fluiters 4, de rest 3
const t2b = { ...t2, schedule: t2.schedule.map((e) => (e.home ? { ...e, clubtaken: true } : e)), taskNeeds: { club: { bar: 2 } } };
sch = planSeason(t2b, S, opts);
[lo, hi, c] = spread(t2b, sch);
assert.ok(hi - lo <= 1, 'met beperking en clubtaken eerlijk (' + c.join(',') + ')');

// vaste coaches: alleen fruit (om de beurt met de rest) en rijden
const coaches = [pool[7], pool[8 % N]];
const t3 = { ...team, taskCoaches: coaches };
sch = planSeason(t3, S, opts);
for (const id of coaches) assert.ok(sch.every((e) => duties(e).every((d) => d[0] !== id || d[1] === 'fruit')), 'coach alleen fruit');
const fruit = pool.map((id) => of(sch, id, 'fruit'));
assert.ok(Math.max(...fruit) - Math.min(...fruit) <= 1, 'fruit om de beurt, ook coaches (' + fruit.join(',') + ')');
const rest = pool.filter((id) => coaches.indexOf(id) === -1);
[lo, hi, c] = spread(t3, sch, rest);
assert.ok(hi - lo <= 1, 'zonder coaches eerlijk (' + c.join(',') + ')');

// rijden bij uit: eerst de vaste coaches, dan invalcoach en fluiters, dan anderen; uitzetten en 'nooit' tellen
const t4 = { ...t3, taskNeeds: { veld: { rijden: 4 } }, taskSkip: { rijden: [pool[0]] },
  schedule: team.schedule.map((e, n) => (n === 1 ? { ...setBackupCoach(e, true), coaches: [pool[2]] } : n === 3 ? { ...e, noDrive: [coaches[0]] } : n === 5 ? { ...e, absent: [coaches[1]] } : e)) };
sch = planSeason(t4, S, opts);
for (const e of sch.filter((x) => x.home === false)) {
  const r = e.tasks.rijden;
  assert.equal(r.length, 4, 'vier chauffeurs ' + e.id);
  assert.ok(r.every(Boolean), 'alle chauffeurs gevuld ' + e.id);
  assert.equal(new Set(r).size, 4);
  assert.ok(r.indexOf(pool[0]) === -1, 'wie nooit rijdt, rijdt niet');
  const fl = e.tasks.fluiten[0];
  if (fl !== pool[0]) assert.ok(r.indexOf(fl) !== -1, 'fluiter rijdt ' + e.id);
  const want = coaches.filter((id) => (e.noDrive || []).indexOf(id) === -1 && (e.absent || []).indexOf(id) === -1);
  for (const id of want) assert.ok(r.indexOf(id) !== -1, 'coach rijdt eerst ' + e.id);
  if (e.id === 'w1') assert.ok(r.indexOf(pool[2]) !== -1, 'invalcoach rijdt');
  if (e.id === 'w3') assert.ok(r.indexOf(coaches[0]) === -1, 'deze keer niet = niet');
}
assert.ok(sch.filter((x) => x.home !== false).every((e) => !(e.tasks.rijden || []).length), 'thuis geen rijden');
// rijden telt alleen als je die dag niets anders doet en geen coach bent
const w1 = sch.find((e) => e.id === 'w1');
const tl = taskTally({ ...t4, schedule: [w1] }, S);
assert.equal(tl[w1.tasks.fluiten[0]], 1, 'fluiter die rijdt: één taak');
assert.ok(!tl[coaches[0]] || duties(w1).some((d) => d[0] === coaches[0] && d[1] === 'fruit'), 'coach die rijdt: telt niet');

// wat al ingevuld is blijft staan; opnieuw verdelen haalt namen weg maar laat de backup coach staan
const fixed = { ...team, schedule: team.schedule.map((e, n) => (n === 0 ? { ...e, tasks: { fluiten: [pool[5]], fruit: [''] }, custom: true } : n === 1 ? { ...setBackupCoach(e, true), coaches: [pool[5]] } : e)) };
sch = planSeason(fixed, S, opts);
assert.equal(sch[0].tasks.fluiten[0], pool[5], 'ingevuld blijft');
const fresh = planSeason({ ...fixed, schedule: sch }, S, { ...opts, fresh: true });
assert.deepEqual(fresh[1].coaches, [pool[5]], 'backup coach blijft');
assert.ok(fresh.every((e) => tasksOf(e).every((t) => e.tasks[t.key].every(Boolean))), 'opnieuw: weer alles gevuld');

// voorbije wedstrijden worden niet aangeraakt, maar tellen wel mee voor de stand
const past = { ...mk(-3), id: 'oud', date: '2026-11-21', tasks: { fluiten: [pool[0]], fruit: [pool[1]] }, custom: false };
sch = planSeason({ ...team, schedule: [past].concat(team.schedule) }, S, opts);
assert.deepEqual(sch[0], past, 'voorbij: niet aangeraakt');

// ruilen en overnemen
sch = planSeason(t4, S, opts);
const ents = sch.map((e) => viewEntry(t4, e));
const A = { id: 'w0', key: 'fluiten', i: 0 };
const x = ents[0].tasks.fluiten[0];
const y = pool.find((id) => id !== x && coaches.indexOf(id) === -1 && !duties(ents[0]).some((d) => d[0] === id) && sch.some((e) => e.id !== 'w0' && duties(e).some((d) => d[0] === id && d[1] !== 'rijden')));
const o = swapOptions(t4, ents, A, y);
assert.ok(o.take, 'overnemen kan');
const B = o.swaps.find((b) => b.id !== 'w0' && b.key !== 'rijden');
assert.ok(B, 'er is een ruil');
const after = swapSlots(sch, A, B);
assert.equal(after.find((e) => e.id === 'w0').tasks.fluiten[0], y);
assert.equal(after.find((e) => e.id === B.id).tasks[B.key][B.i], x);
assert.equal(swapOptions(t4, ents, A, coaches[0]).take, false, 'coach fluit niet');
// rijden naast een taak: wie fruit heeft kan een rit overnemen, maar niet ruilen binnen dezelfde wedstrijd
const w1v = ents.find((e) => e.id === 'w1');
const R = { id: 'w1', key: 'rijden', i: 3 };
const fr = w1v.tasks.fruit[0];
if (w1v.tasks.rijden.indexOf(fr) === -1) {
  const or = swapOptions(t4, ents, R, fr);
  assert.ok(or.take, 'fruit + rijden mag');
  assert.ok(!or.swaps.some((b) => b.id === 'w1'), 'niet ruilen met rijden in dezelfde wedstrijd');
}
assert.equal(assignSlot(sch, A, '').find((e) => e.id === 'w0').tasks.fluiten[0], '', 'leegmaken');

// eerlijk verdelen in één wedstrijd telt de rest van het seizoen mee
const half = { ...team, schedule: planSeason(team, S, opts) };
const f = fairTasks(half, [], viewEntry(half, mk(20, { id: null })));
const tl2 = taskTally(half, S);
const minLoad = Math.min(...pool.map((id) => tl2[id] || 0));
assert.ok(duties(f).every(([id]) => (tl2[id] || 0) <= minLoad + 1), 'nieuwe wedstrijd: wie het minst deed');

// bericht voor de groepsapp: verhaaltje, per wedstrijd, per kind (ook rijden), ruilen
const t5 = { ...t4, schedule: planSeason(t4, S, opts) };
const msg = buildTaskOverview(t5, t5.schedule.slice(0, 4), S);
assert.match(msg, /Hoi allemaal/);
assert.match(msg, /🚗 Rijden: /);
assert.match(msg, /\*Per kind\*/);
assert.match(msg, /: \d+ \S+ rijden/);
assert.match(msg, /Kun je niet\?\* Ruil zelf met een andere ouder en laat het de coach even weten/);
const openMsg = buildTaskOverview(team, team.schedule.slice(0, 1), S);
assert.match(openMsg, /🟨 Fluiten: nog open/);
assert.ok(!/Per kind/.test(openMsg), 'niemand ingedeeld: geen lijst per kind');

// drieluik: twee wedstrijden op één dag, taken één keer (bij de eerste)
const g1 = { ...mk(30, { id: 'd1', date: '2027-03-06', time: '10:00', home: true, elders: true, group: 'dag', luik: 3, gi: 0 }) };
const g2 = { ...mk(31, { id: 'd2', date: '2027-03-06', time: '11:00', home: false, elders: true, group: 'dag', luik: 3, gi: 1, opponent: 'HC Twee', tasks: {}, custom: true }) };
const t6 = { ...base, taskNeeds: { veld: { rijden: 2 } }, schedule: [mk(29, { date: '2027-02-27' }), g1, g2] };
const up = upcomingOf(t6, S, new Set(), '2026-12-01');
assert.deepEqual(up.map((e) => e.id), ['w29', 'd1'], 'speeldag één keer in de planner');
sch = planSeason(t6, S, opts);
const d1 = sch.find((e) => e.id === 'd1'), d2 = sch.find((e) => e.id === 'd2');
assert.ok(d1.tasks.fruit[0] && d1.tasks.rijden.every(Boolean), 'taken bij de eerste wedstrijd');
assert.ok(!duties(d2).length && !tasksOf(d2).length, 'tweede wedstrijd: geen eigen taken');
const t6b = { ...t6, schedule: sch };
const dm = (await import('../js/screens/seizoen.js')).buildMessage(t6b, d1);
assert.match(dm, /^\*Demoteam Oranje · drieluik\*/);
assert.match(dm, /🏑 10:00 · Demoteam Oranje – Club 30/);
assert.match(dm, /🏑 11:00 · HC Twee – Demoteam Oranje/);
assert.match(dm, /📍 Uit/);
const dov = buildTaskOverview(t6b, upcomingOf(t6b, S, new Set(), '2026-12-01'), S);
assert.match(dov, /\*Za 6 mrt · drieluik \(uit\)\*\n10:00 Club 30 · 11:00 HC Twee/);
const dics = (await import('../js/screens/seizoen.js')).buildICS(t6b, sch).replace(/\r\n /g, '');
assert.equal((dics.match(/BEGIN:VEVENT/g) || []).length, 2, 'agenda: één afspraak voor de speeldag');
assert.match(dics, /SUMMARY:🏑 Demoteam Oranje drieluik: Club 30\\, HC Twee/);

// fruit uit (oudere jeugd, v0.44.11): geen fruitplekken, coaches dan alleen rijden, de rest eerlijk
const geenFruit = { ...base, taskCoaches: [pool[7]], taskNeeds: { veld: { fruit: 0, rijden: 2 } }, schedule: Array.from({ length: 8 }, (_, n) => mk(n)) };
assert.deepEqual(viewEntry(geenFruit, mk(0)).tasks.fruit, [], 'geen fruitplek');
assert.equal(openCount(geenFruit, upcomingOf(geenFruit, S, new Set(), '2026-12-01')), 8 + 4 * 2, 'alleen fluiten en rijden');
sch = planSeason(geenFruit, S, opts);
assert.ok(sch.every((e) => !duties(e).some((d) => d[1] === 'fruit')), 'niemand fruit');
assert.ok(sch.every((e) => duties(e).every((d) => d[0] !== pool[7] || d[1] === 'rijden')), 'coach alleen rijden');
assert.ok(!/Fruit/.test(buildTaskOverview({ ...geenFruit, schedule: sch }, sch.slice(0, 2), S)), 'geen fruit in het bericht');
[lo, hi, c] = spread(geenFruit, sch, pool.filter((id) => id !== pool[7]));
assert.ok(hi - lo <= 1, 'zonder fruit eerlijk (' + c.join(',') + ')');
// zaal apart instelbaar
assert.deepEqual(viewEntry({ ...base, type: 'zaal', taskNeeds: { zaal: { fruit: 0 } } }, mk(0)).tasks.fruit, []);
assert.deepEqual(viewEntry({ ...base, type: 'zaal', taskNeeds: { veld: { fruit: 0 } } }, mk(0)).tasks.fruit, [''], 'veld uit laat zaal staan');

console.log('Takenplannertest geslaagd');
