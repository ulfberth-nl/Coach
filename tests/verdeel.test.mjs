// Run: node tests/verdeel.test.mjs  (Verdeel eerlijk over een heel seizoen met alle taken aan, v0.47.13)
import assert from 'node:assert/strict';
import { demoTeam } from '../js/store.js';
import { planSeason, tasksOf, norm, duties, skipOf, coachKidsOf, taskTally } from '../js/taken.js';

const base = demoTeam('demo');
const ids = base.players.filter((p) => !p.guest && p.active !== false).map((p) => p.id);
const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ id: 'm' + i, date: new Date(Date.UTC(2026, 8, 5 + i * 7)).toISOString().slice(0, 10), opponent: 'T' + i, home: i % 2 === 0, time: '10:00', season: '2026-2027', keeperId: '', absent: [], tasks: {}, custom: false, ...f(i) }));
function run(extra, sched) {
  const team = { ...base, type: 'veld', ...extra };
  team.schedule = sched;
  const res = planSeason(team, '2026-2027', { from: '2026-09-01' });
  const t2 = { ...team, schedule: res };
  let open = 0;
  for (const raw of res) {
    const e = norm(t2, raw);
    const seen = {};
    for (const [id, key] of duties(e)) {
      assert.ok(!(e.absent || []).includes(id), 'afgemeld kind krijgt geen taak');
      if (key !== 'coach') assert.ok(!skipOf(t2, key).includes(id), `${key}: niet bij wie het niet doet`);
      if (key !== 'rijden') { seen[id] = (seen[id] || 0) + 1; assert.ok(seen[id] < 2, 'per wedstrijd hooguit één taak per gezin (rijden mag erbij)'); }
    }
    for (const t of tasksOf(e)) open += (e.tasks[t.key] || []).filter((x) => !x).length;
  }
  const tally = taskTally(t2, '2026-2027');
  const coach = new Set(coachKidsOf(t2));
  const tot = ids.filter((id) => !coach.has(id)).map((id) => tally[id] || 0);
  return { open, spread: Math.max(...tot) - Math.min(...tot), tally, res };
}
// alles aan, één vaste coach, fluiten maar vier ouders, af en toe bardienst en afmeldingen
const a = run({ taskNeeds: { veld: { fruit: 1, bidons: 1, keepershulp: 1, fluitenThuis: 2, fluitenUit: 1, rijden: 3 }, club: { bar: 2 } }, taskCoaches: [ids[0]], taskSkip: { fluiten: ids.slice(0, 5) } },
  mk(14, (i) => ({ clubtaken: i % 4 === 0, absent: i % 3 === 1 ? [ids[(i * 2) % 9]] : [] })));
assert.equal(a.open, 0, 'alles gevuld');
assert.ok(a.spread <= 2, 'eerlijk: hooguit 2 taken verschil, was ' + a.spread);
// vaste coach die ook fluit: krijgt fluiten, maar minder dan een gewoon gezin met evenveel kandidaten
const c = run({ taskNeeds: { veld: { fruit: 1, bidons: 1, keepershulp: 1, fluitenThuis: 1, fluitenUit: 1, rijden: 2 } }, taskCoaches: [ids[0]], taskCoachDo: { fluiten: [ids[0]] }, taskSkip: { fluiten: ids.slice(1, 7) } }, mk(12, () => ({})));
const fl = (id) => c.res.reduce((n, x) => n + ((x.tasks.fluiten || []).filter((y) => y === id).length), 0);
assert.ok(fl(ids[0]) > 0 && fl(ids[0]) < fl(ids[7]) + fl(ids[8]), 'coach fluit mee, niet het meest');
assert.equal(c.open, 0);
console.log('Verdeeltest geslaagd');
