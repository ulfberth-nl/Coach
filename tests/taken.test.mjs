// Run: node tests/taken.test.mjs  (taken voor ouders, met zaalwacht: scorebord en gastheer/-vrouw; backup coach)
import assert from 'node:assert/strict';
import { demoTeam } from '../js/store.js';
import { tasksOf, setZaalwacht, fairTasks, taskCounts, buildMessage, buildTaskOverview, buildICS, ZAAL_TASKS, coachesOf, setBackupCoach } from '../js/screens/seizoen.js';

const team = demoTeam('demo');
team.type = 'zaal';
const ids = team.players.filter((p) => p.active !== false).map((p) => p.id);
const entry = (id, extra = {}) => ({ id, opponent: 'HC Voorbeeld', home: true, date: '2026-12-12', time: '10:00', meet: '09:30', field: 'Sporthal', season: '2026-2027', keeperId: '', absent: [], tasks: { fluiten: [], fruit: [], bar: [] }, ...extra });

// zonder zaalwacht: de drie vaste taken
assert.deepEqual(tasksOf(entry('a')).map((t) => t.key), ['fluiten', 'fruit', 'bar']);

// aan: twee taken erbij, elk met één lege plek
let e = setZaalwacht(entry('a'), true);
assert.equal(e.zaalwacht, true);
assert.deepEqual(tasksOf(e).map((t) => t.key), ['fluiten', 'fruit', 'bar', 'scorebord', 'gastheer']);
assert.deepEqual(e.tasks.scorebord, ['']);
assert.deepEqual(e.tasks.gastheer, ['']);

// eerlijk verdelen vult ook de zaaltaken, één taak per ouder, niet voor afgemelde spelers
e = { ...e, absent: [ids[0]], tasks: { ...e.tasks, fluiten: ['', ''], fruit: [''], bar: ['', ''] } };
const f = fairTasks(team, [], e);
const filled = tasksOf(f).flatMap((t) => f.tasks[t.key]);
assert.equal(filled.length, 7);
assert.ok(filled.every(Boolean), 'alle plekken gevuld (genoeg ouders)');
assert.equal(new Set(filled).size, 7, 'niemand twee taken in één wedstrijd');
assert.ok(!filled.includes(ids[0]), 'afgemelde speler krijgt geen taak');

// wie vaker scorebord deed, is later aan de beurt; zaaltaken van een wedstrijd zonder zaalwacht tellen niet mee
const t2 = { ...team, schedule: [
  { ...entry('x'), zaalwacht: true, tasks: { scorebord: [ids[1]], gastheer: [ids[2]] } },
  { ...entry('y'), zaalwacht: false, tasks: { scorebord: [ids[3]], gastheer: [ids[3]] } }
] };
assert.deepEqual(taskCounts(t2, entry('z'), 'scorebord'), { [ids[1]]: 1 });
assert.deepEqual(taskCounts(t2, entry('z'), 'gastheer'), { [ids[2]]: 1 });
const only = { ...setZaalwacht(entry('z'), true), tasks: { scorebord: [''], gastheer: [''] } };
const g = fairTasks(t2, [], only);
assert.notEqual(g.tasks.scorebord[0], ids[1], 'wie al scorebord deed niet als eerste');
assert.notEqual(g.tasks.gastheer[0], ids[2], 'wie al gastheer was niet als eerste');

// in het bericht, het overzicht en de agenda
const name = (id) => team.players.find((p) => p.id === id).name;
const msg = buildMessage(team, f);
assert.match(msg, /🏟️ Wij hebben zaalwacht/);
assert.ok(msg.includes(`🔢 Scorebord: ${name(f.tasks.scorebord[0])}`));
assert.ok(msg.includes(`🤝 Gastheer/-vrouw: ${name(f.tasks.gastheer[0])}`));
const ov = buildTaskOverview(team, [f], '2026-2027');
assert.match(ov, /🏟️ Zaalwacht/);
assert.match(ov, /🔢 Scorebord: /);
const ics = buildICS(team, [f]);
assert.match(ics, /Zaalwacht/);
assert.match(ics, /Gastheer\/-vrouw: /);

// uit: niets meer in bericht of overzicht, maar de namen blijven bewaard (weer aan = terug)
const off = setZaalwacht(f, false);
assert.equal(off.tasks.scorebord[0], f.tasks.scorebord[0]);
const msgOff = buildMessage(team, off);
assert.ok(!/zaalwacht|Scorebord|Gastheer/i.test(msgOff), 'uit = niet in het bericht');
assert.ok(!/Scorebord/.test(buildTaskOverview(team, [off], '2026-2027')));
assert.ok(!/Scorebord/.test(buildICS(team, [off])));
assert.equal(setZaalwacht(off, true).tasks.scorebord[0], f.tasks.scorebord[0], 'weer aan: de naam is terug');
assert.equal(ZAAL_TASKS.length, 2);

// backup coach: aan = één leeg veld; nog niemand gekozen = 'gezocht' in bericht, overzicht en agenda
let c = setBackupCoach(entry('c'), true);
assert.equal(c.backupCoach, true);
assert.deepEqual(c.coaches, ['']);
assert.deepEqual(coachesOf(c), []);
assert.match(buildMessage(team, c), /📋 Backup coach gezocht/);
assert.match(buildTaskOverview(team, [c], '2026-2027'), /📋 Backup coach gezocht/);
assert.match(buildICS(team, [c]).replace(/\r\n /g, ''), /Backup coach gezocht/);
// twee coaches gekozen: allebei in het bericht, en eerlijk verdelen geeft ze geen taak erbij
c = { ...c, coaches: [ids[4], ids[5]], tasks: { fluiten: ['', ''], fruit: [''], bar: ['', ''] } };
const cm = buildMessage(team, c);
assert.ok(cm.includes(`📋 Backup coach: ${name(ids[4])} en ${name(ids[5])}`), cm);
assert.ok(buildTaskOverview(team, [c], '2026-2027').includes(`📋 Backup coach: ${name(ids[4])}, ${name(ids[5])}`));
const cf = fairTasks(team, [], c);
const cfilled = tasksOf(cf).flatMap((t) => cf.tasks[t.key]);
assert.ok(cfilled.every(Boolean), 'taken gevuld');
assert.ok(!cfilled.includes(ids[4]) && !cfilled.includes(ids[5]), 'backup coach krijgt geen taak erbij');
assert.deepEqual(cf.coaches, [ids[4], ids[5]], 'eerlijk verdelen laat de coaches staan');
// geen schakelaar aan: niets in het bericht
assert.ok(!/Backup coach/.test(buildMessage(team, entry('d'))));
// uit: weg uit bericht en agenda, keuze bewaard, telt niet mee bij eerlijk verdelen; weer aan = terug
const coff = setBackupCoach(c, false);
assert.deepEqual(coff.coaches, [ids[4], ids[5]]);
assert.ok(!/Backup coach/.test(buildMessage(team, coff)));
assert.ok(!/Backup coach/.test(buildICS(team, [coff])));
assert.deepEqual(coachesOf(coff), []);
assert.deepEqual(setBackupCoach(coff, true).coaches, [ids[4], ids[5]]);

console.log('Takentest geslaagd');
