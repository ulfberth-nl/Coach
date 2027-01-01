// Run: node tests/taken.test.mjs  (taken per soort wedstrijd: veld/zaal, zaalwacht, clubtaken, backup coach, berichten)
import assert from 'node:assert/strict';
import { demoTeam } from '../js/store.js';
import { tasksOf, setZaalwacht, setClubtaken, fairTasks, buildMessage, buildTaskOverview, buildICS, ZAAL_TASKS, coachesOf, setBackupCoach } from '../js/screens/seizoen.js';
import { viewEntry, norm, needsOf, pickOptions, swapPick, putAt, clearAbsent, slotList } from '../js/taken.js';

const zaal = { ...demoTeam('demo'), type: 'zaal' };
const veld = { ...demoTeam('demo'), type: 'veld' };
const ids = zaal.players.filter((p) => p.active !== false).map((p) => p.id);
const entry = (id, extra = {}) => ({ id, opponent: 'HC Voorbeeld', home: true, date: '2026-12-12', time: '10:00', meet: '09:30', field: 'Sporthal', season: '2026-2027', keeperId: '', absent: [], tasks: {}, custom: false, ...extra });
const keys = (e) => tasksOf(e).map((t) => t.key);
const unfold = (s) => s.replace(/\r\n /g, '');

// veld: thuis en uit fruit en fluiten; rijden alleen bij uit en alleen als het is ingesteld
assert.deepEqual(keys(viewEntry(veld, entry('a'))), ['fruit', 'fluiten']);
assert.deepEqual(viewEntry(veld, entry('a')).tasks.fluiten, ['']);
assert.deepEqual(keys(viewEntry(veld, entry('a', { home: false }))), ['fruit', 'fluiten', 'rijden']);
assert.deepEqual(viewEntry(veld, entry('a', { home: false })).tasks.rijden, [], 'rijden staat standaard uit');
const veld3 = { ...veld, taskNeeds: { veld: { fluitenUit: 2, rijden: 3 } } };
assert.deepEqual(viewEntry(veld3, entry('a', { home: false })).tasks, { fruit: [''], bidons: [], keepershulp: [], fluiten: ['', ''], scorebord: [], gastheer: [], bar: ['', ''], rijden: ['', '', ''] });
// zaal zonder zaalwacht: alleen fruit; met zaalwacht fluiten, scorebord, gastheer/-vrouw (thuis of uit maakt niet uit)
assert.deepEqual(keys(viewEntry(zaal, entry('a'))), ['fruit']);
let e = setZaalwacht(viewEntry(zaal, entry('a')), true, zaal);
assert.deepEqual(keys(e), ['fruit', 'fluiten', 'scorebord', 'gastheer']);
assert.deepEqual([e.tasks.fluiten, e.tasks.scorebord, e.tasks.gastheer], [[''], [''], ['']]);
assert.deepEqual(keys(setZaalwacht(viewEntry(zaal, entry('b', { home: false })), true, zaal)), ['fruit', 'fluiten', 'scorebord', 'gastheer', 'rijden']);
// bardienst (v0.47.11: bar en wedstrijdtafel samen), bij veld en zaal
assert.deepEqual(keys(setClubtaken(viewEntry(veld, entry('c')), true, veld)), ['fruit', 'fluiten', 'bar']);
assert.deepEqual(keys(setClubtaken(e, true, zaal)), ['fruit', 'fluiten', 'scorebord', 'gastheer', 'bar']);
assert.deepEqual(setClubtaken(viewEntry(veld, entry('c')), true, veld).tasks.bar, ['', ''], 'standaard 2 ouders bardienst');
// oude wedstrijd met wedstrijdtafel: telt als bardienst, de namen blijven
const oud = viewEntry(veld, { ...entry('t'), custom: true, clubtaken: true, tasks: { fruit: [''], fluiten: [''], bar: [ids[1], ''], tafel: [ids[2]] } });
assert.deepEqual(oud.tasks.bar, [ids[1], ids[2], '']);
assert.equal(oud.tasks.tafel, undefined);
assert.equal(needsOf({ taskNeeds: { club: { bar: 2, tafel: 1 } } }).club.bar, 3, 'oude instelling: bar + tafel');
assert.equal(needsOf({ taskNeeds: { club: { tafel: 0 } } }).club.bar, 1);
// zaalwacht: aantal voor wedstrijdbord en gastheer/-vrouw
const zaal2 = { ...zaal, taskNeeds: { zaal: { scorebord: 2, gastheer: 0 } } };
const zw = setZaalwacht(viewEntry(zaal2, entry('w')), true, zaal2);
assert.deepEqual([zw.tasks.scorebord, zw.tasks.gastheer], [['', ''], []]);
// oudere wedstrijd (vóór v0.44.7): bar met een naam = clubtaken (bardienst)
assert.equal(norm(veld, { ...entry('o'), custom: undefined, tasks: { fluiten: ['x'], fruit: [], bar: [ids[0]] } }).clubtaken, true);
// instelling uit v0.44.6 wordt overgenomen
assert.equal(needsOf({ taskNeeds: { thuis: { fluiten: 2, fruit: 1, bar: 1 }, uit: { fluiten: 1 } } }).veld.fluitenThuis, 2);

// eerlijk verdelen bij zaalwacht en clubtaken: alles gevuld, één taak per ouder, niet voor afgemelde spelers
e = setClubtaken({ ...e, absent: [ids[0]] }, true, zaal);
e = { ...e, tasks: { ...e.tasks, fluiten: ['', ''], bar: ['', ''] } };
const f = fairTasks(zaal, [], e);
const filled = tasksOf(f).flatMap((t) => f.tasks[t.key]);
assert.equal(filled.length, 7);
assert.ok(filled.every(Boolean), 'alle plekken gevuld');
assert.equal(new Set(filled).size, 7, 'niemand twee taken');
assert.ok(!filled.includes(ids[0]), 'afgemeld = geen taak');

// in het bericht, het overzicht en de agenda
const name = (id) => zaal.players.find((p) => p.id === id).name;
const msg = buildMessage(zaal, f);
assert.match(msg, /🏟️ Wij hebben zaalwacht/);
assert.ok(msg.includes(`🔢 Wedstrijdbord: ${name(f.tasks.scorebord[0])}`));
assert.ok(msg.includes('☕ Bardienst: '));
assert.match(buildTaskOverview(zaal, [f], '2026-2027'), /🏟️ Zaalwacht/);
assert.match(unfold(buildICS(zaal, [f])), /Gastheer\/-vrouw: /);
// uit: niets meer in bericht of overzicht, maar de namen blijven bewaard (weer aan = terug)
const off = setClubtaken(setZaalwacht(f, false, zaal), false, zaal);
assert.equal(off.tasks.scorebord[0], f.tasks.scorebord[0]);
assert.ok(!/zaalwacht|Wedstrijdbord|Gastheer|Fluiten|Bardienst/i.test(buildMessage(zaal, off)), 'uit = niet in het bericht');
assert.equal(setZaalwacht(off, true, zaal).tasks.scorebord[0], f.tasks.scorebord[0], 'weer aan: de naam is terug');
assert.equal(ZAAL_TASKS.length, 2);

// backup coach: aan = één leeg veld; nog niemand gekozen = 'gezocht'
let c = setBackupCoach(viewEntry(veld, entry('c')), true);
assert.deepEqual(c.coaches, ['']);
assert.deepEqual(coachesOf(c), []);
assert.match(buildMessage(veld, c), /📋 Backup coach gezocht/);
assert.match(buildTaskOverview(veld, [c], '2026-2027'), /📋 Backup coach gezocht/);
assert.match(unfold(buildICS(veld, [c])), /Backup coach gezocht/);
c = { ...c, coaches: [ids[4], ids[5]] };
assert.ok(buildMessage(veld, c).includes(`📋 Backup coach: ${name(ids[4])} en ${name(ids[5])}`));
const cf = fairTasks(veld, [], c);
assert.ok(!tasksOf(cf).flatMap((t) => cf.tasks[t.key]).some((id) => id === ids[4] || id === ids[5]), 'backup coach krijgt geen taak erbij');
const coff = setBackupCoach(cf, false);
assert.ok(!/Backup coach/.test(buildMessage(veld, coff)));
assert.deepEqual(setBackupCoach(coff, true).coaches, [ids[4], ids[5]]);

// geen scheidsrechter nodig (bijv. uit fluit de tegenstander)
const geen = { ...veld, taskNeeds: { veld: { fluitenThuis: 1, fluitenUit: 0 }, club: { bar: 2 } } };
assert.deepEqual(viewEntry(geen, entry('g', { home: false })).tasks.fluiten, [], 'uit: geen fluiter');
assert.deepEqual(viewEntry(geen, entry('g')).tasks.fluiten, [''], 'thuis: wel');
const bd = setClubtaken(viewEntry(geen, entry('g')), true, geen);
assert.deepEqual(bd.tasks.bar, ['', ''], 'bardienst 2');
const bdt = setClubtaken({ ...viewEntry(veld, entry('h')), tasks: {} , custom: true }, true, { ...veld, taskNeeds: { club: { bar: 3 } } });
const fb = fairTasks(veld, [], { ...bdt, tasks: { ...bdt.tasks, fruit: [''], fluiten: [''] } });
assert.equal(new Set(fb.tasks.bar).size, 3, 'bardienst: drie verschillende ouders');

// zaal: thuisteam in een andere zaal = rijden; uitteam in de eigen zaal = niet rijden
const ride = { ...zaal, taskNeeds: { zaal: { rijden: 2 } } };
const a1 = viewEntry(ride, entry('z1', { home: true, elders: true }));
assert.deepEqual(a1.tasks.rijden, ['', ''], 'thuisteam elders: rijden');
assert.ok(tasksOf(a1).some((t) => t.key === 'rijden'));
const a2 = viewEntry(ride, entry('z2', { home: false, elders: false }));
assert.ok(!tasksOf(a2).some((t) => t.key === 'rijden'), 'uitteam in eigen zaal: niet rijden');
assert.match(buildMessage(ride, a1), /📍 Andere zaal/);
assert.match(buildMessage(ride, a1), /^\*Demoteam Oranje – HC Voorbeeld\*/, 'titel volgt thuisteam');
assert.match(buildMessage(ride, a2), /📍 Eigen zaal/);
assert.match(buildMessage(ride, a2), /^\*HC Voorbeeld – Demoteam Oranje\*/);

// drie scheidsrechters (v0.44.10): standaard en eerlijk verdelen
const drie = { ...veld, taskNeeds: { veld: { fluitenThuis: 3, fluitenUit: 3 } } };
const e3 = viewEntry(drie, entry('f3'));
assert.deepEqual(e3.tasks.fluiten, ['', '', '']);
const f3 = fairTasks(drie, [], e3);
assert.ok(f3.tasks.fluiten.every(Boolean) && new Set(f3.tasks.fluiten).size === 3, 'drie verschillende fluiters');
assert.equal(new Set(tasksOf(f3).flatMap((t) => f3.tasks[t.key])).size, 4, 'fruit is een ander gezin');
const fn = f3.tasks.fluiten.map(name);
assert.ok(buildMessage(drie, f3).includes(`🟨 Fluiten: ${fn[0]}, ${fn[1]} en ${fn[2]}`), 'drie namen in het bericht');
assert.deepEqual(viewEntry({ ...zaal, taskNeeds: { zaal: { fluiten: 3 } } }, setZaalwacht(entry('z3'), true)).tasks.fluiten.length, 3);

// kiezer voor één plek (v0.45.0): vrij, doet al iets (ruilen), niet beschikbaar
const kz = { ...veld, taskCoaches: [ids[8]], taskSkip: { fluiten: [ids[6]] }, taskNeeds: { veld: { fluitenThuis: 2 } } };
let k = viewEntry(kz, entry('k', { absent: [ids[5]] }));
k = { ...k, tasks: { ...k.tasks, fruit: [ids[0]], fluiten: [ids[1], ''] } };
const F2 = { kind: 'task', key: 'fluiten', i: 1 };
const po = pickOptions(kz, k, F2);
const ofIds = (list) => list.map((x) => x.id);
assert.ok(ofIds(po.busy).includes(ids[0]), 'fruit-ouder: ruilen');
assert.ok(!ofIds(po.free).includes(ids[0]) && !ofIds(po.free).includes(ids[1]), 'niet dubbel bij vrij');
assert.deepEqual(po.out.find((x) => x.id === ids[5]).why, 'afgemeld');
assert.deepEqual(po.out.find((x) => x.id === ids[6]).why, 'doet dit niet');
assert.deepEqual(po.out.find((x) => x.id === ids[8]).why, 'vaste coach');
assert.deepEqual(po.out.find((x) => x.id === ids[1]).why, 'doet dit al');
// ruilen: fruit-ouder gaat fluiten, plek fruit komt open (de lege plek had niemand); met iemand erop ruilen ze echt
let r = swapPick(kz, k, F2, ids[0], po.busy.find((x) => x.id === ids[0]).slot);
assert.deepEqual([r.tasks.fluiten[1], r.tasks.fruit[0]], [ids[0], '']);
r = swapPick(kz, putAt(k, F2, ids[2]), F2, ids[0], { kind: 'task', key: 'fruit', i: 0 });
assert.deepEqual([r.tasks.fluiten[1], r.tasks.fruit[0]], [ids[0], ids[2]], 'echt ruilen');
// afgemelde huidige gaat niet naar de andere plek
r = swapPick(kz, putAt(k, F2, ids[5]), F2, ids[0], { kind: 'task', key: 'fruit', i: 0 });
assert.equal(r.tasks.fruit[0], '', 'afgemeld: plek open');
// rijden: wie al iets doet kan ook rijden; deze keer niet = niet beschikbaar
const ku = { ...viewEntry({ ...kz, taskNeeds: { veld: { rijden: 2 } } }, entry('u', { home: false })), noDrive: [ids[3]] };
const pr = pickOptions(kz, { ...ku, tasks: { ...ku.tasks, fluiten: [ids[1]] } }, { kind: 'task', key: 'rijden', i: 0 });
assert.ok(pr.free.some((x) => x.id === ids[1] && x.also === 'fluiten'), 'fluiter kan rijden');
assert.equal(pr.out.find((x) => x.id === ids[3]).why, 'rijdt deze keer niet');
// vul open plekken: afgemelde eruit
assert.deepEqual(clearAbsent({ absent: [ids[1]], tasks: { fluiten: [ids[1], ids[2]] } }).tasks.fluiten, ['', ids[2]]);
// backup coach is ook een plek
assert.ok(slotList({ ...k, backupCoach: true, coaches: [''] }).some((x) => x.kind === 'coach'));

// eigen mededeling: eigen alinea onder datum en plaats, ook in de agenda
const nm = buildMessage(veld, { ...viewEntry(veld, entry('n')), note: 'Neem een donker shirt mee', keeperId: ids[0] });
assert.ok(/📍 [^\n]+\n\nNeem een donker shirt mee\n\n🧤 Keeper/.test(nm), nm);
assert.ok(!/\n\n\n/.test(buildMessage(veld, { ...viewEntry(veld, entry('n2')), note: 'Alleen dit' })), 'geen dubbele witregel');
assert.match(unfold(buildICS(veld, [{ ...entry('n3'), note: 'Neem een donker shirt mee' }])), /DESCRIPTION:Neem een donker shirt mee/);

console.log('Takentest geslaagd');

// v0.47.11: twee taken voor één gezin met de hand (Erbij), vaste coach toch voor een taak, eigen vorm van het bericht
{
  const { skipOf, coachDoes } = await import('../js/taken.js');
  const { msgCfgOf } = await import('../js/screens/seizoen.js');
  const ct = { ...veld, taskCoaches: [ids[0]], taskCoachDo: { fluiten: [ids[0]] } };
  assert.ok(skipOf(ct, 'fluiten').indexOf(ids[0]) === -1, 'coach die fluit: niet overgeslagen bij fluiten');
  assert.ok(skipOf(ct, 'bar').indexOf(ids[0]) !== -1, 'maar wel bij bardienst');
  assert.ok(coachDoes(ct, 'rijden', ids[0]) && coachDoes(ct, 'fluiten', ids[0]) && !coachDoes(ct, 'bar', ids[0]));
  // kiezer: een coach die het niet doet is 'toch' te kiezen; wie al iets doet staat bij busy (ruilen of erbij)
  const pe = { ...viewEntry(veld, entry('p')), tasks: { fruit: [ids[1]], fluiten: [''] } };
  const o = pickOptions({ ...veld, taskCoaches: [ids[2]] }, pe, { kind: 'task', key: 'fluiten', i: 0 });
  assert.ok(o.out.some((x) => x.id === ids[2] && x.force), 'vaste coach: toch te kiezen');
  assert.ok(o.busy.some((x) => x.id === ids[1]), 'doet al fruit: ruilen of erbij');
  const both = putAt(pe, { kind: 'task', key: 'fluiten', i: 0 }, ids[1]);
  assert.deepEqual([both.tasks.fruit[0], both.tasks.fluiten[0]], [ids[1], ids[1]], 'erbij: allebei');
  // Verdeel eerlijk laat een handmatige dubbele taak staan
  const kept = fairTasks(veld, [], { ...both, tasks: { ...both.tasks, fruit: [ids[1]], fluiten: [ids[1], ''] } });
  assert.equal(kept.tasks.fluiten[0], ids[1]);
  // bericht: openingszin, eigen slotzin, onderdelen uit
  const mt = { ...veld, msgCfg: { open: 'Hoi allemaal!', close: 'Tot zaterdag, {team}!', off: ['plek', 'taken'] } };
  const m = buildMessage(mt, { ...pe, tasks: { fruit: [ids[1]], fluiten: [''] } });
  assert.match(m, /^Hoi allemaal!\n\n\*/);
  assert.match(m, /Tot zaterdag, Demoteam Oranje!$/);
  assert.ok(!/📍|\*Taken\*/.test(m), 'plek en taken uit');
  assert.ok(buildMessage(veld, pe).endsWith('Succes Demoteam Oranje! 💪🧡💙'), 'standaard slotzin');
  const ov = buildTaskOverview({ ...veld, msgCfg: { ovOpen: '', perKind: false } }, [both], '2026-2027');
  assert.ok(!/Hoi allemaal|\*Per kind\*/.test(ov), 'overzicht zonder inleiding en per kind');
  assert.equal(msgCfgOf({ msgCfg: { close: '' } }).close, '', 'lege slotzin = geen slotzin');
}
// v0.47.12: bidons en keepershulp, standaard uit; aan = taak bij elke wedstrijd
{
  const bk = { ...veld, taskNeeds: { veld: { bidons: 2, keepershulp: 1 } } };
  assert.deepEqual(keys(viewEntry(veld, entry('k'))), ['fruit', 'fluiten'], 'standaard uit');
  const v = viewEntry(bk, entry('k'));
  assert.deepEqual(keys(v), ['fruit', 'bidons', 'keepershulp', 'fluiten']);
  assert.deepEqual([v.tasks.bidons, v.tasks.keepershulp], [['', ''], ['']]);
  const fv = fairTasks(bk, [], v);
  const all = tasksOf(fv).flatMap((t) => fv.tasks[t.key]);
  assert.ok(all.every(Boolean) && new Set(all).size === all.length, 'verdeeld, iedereen één taak');
  assert.match(buildMessage(bk, fv), /💧 Bidons: .+\n🥅 Keepershulp \(\+ ballentas en cornermaskers\): /);
}
console.log('Taken v0.47.11 geslaagd');

// Herinnering voor de dag ervoor (v0.48.8)
{
  const { buildReminder, reminderEntry, dayWord } = await import('../js/screens/seizoen.js');
  assert.equal(dayWord('2026-12-12', '2026-12-11'), 'Morgen');
  assert.equal(dayWord('2026-12-12', '2026-12-12'), 'Vandaag');
  assert.equal(dayWord('2026-12-31', '2026-12-30'), 'Morgen', 'over de jaargrens');
  const f = fairTasks(veld, [], viewEntry(veld, entry('r')));
  const r = buildReminder(veld, f, '2026-12-11');
  assert.match(r, /^⏰ \*Morgen: Demoteam .+ – HC Voorbeeld\*\nAanvang 10:00 · verzamelen 09:30\n📍 Thuis · Sporthal\n\n🍎 Fruit: \w+\n🟨 Fluiten: \w+\n\nKun je niet\?/);
  // open plek en eigen vorm: zonder tijd en plek
  const o = { ...viewEntry(veld, entry('r2')) };
  const r2 = buildReminder({ ...veld, msgCfg: { off: ['tijd', 'plek'] } }, o, '2026-12-12');
  assert.match(r2, /^⏰ \*Vandaag: .+\*\n\n🍎 Fruit: nog open\n🟨 Fluiten: nog open/);
  // wanneer het seintje komt: vandaag of morgen, alleen als iemand al een taak heeft, niet na versturen
  const t = { ...veld, schedule: [f, { ...entry('later'), date: '2026-12-20' }] };
  assert.equal(reminderEntry(t, [], {}, '2026-12-11').id, 'r');
  assert.equal(reminderEntry(t, [], {}, '2026-12-09'), null, 'nog te vroeg');
  assert.equal(reminderEntry(t, [], { remSent: { r: '2026-12-12' } }, '2026-12-11'), null, 'al verstuurd');
  assert.equal(reminderEntry({ ...veld, schedule: [viewEntry(veld, entry('leeg'))] }, [], {}, '2026-12-11'), null, 'niemand ingedeeld');
  assert.equal(reminderEntry(t, [{ finished: true, scheduleId: 'r' }], {}, '2026-12-11'), null, 'al gespeeld');
}
console.log('Herinnering v0.48.8 geslaagd');
