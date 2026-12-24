// Taken voor ouders: wat er per wedstrijd nodig is, wie wat doet, en eerlijk verdelen over het seizoen.
// Alleen rekenwerk (geen scherm), zodat het te testen is. In de taken staan speler-ids: 'Pirmin' = een ouder van Pirmin.
//
// Indeling (wens Raymond, v0.44.7), per soort wedstrijd:
// - veld: teamtaken (fruit; invalcoach via Backup coach), thuis fluiten 0–3, uit fluiten 0–3;
// - zaal: teamtaken, en alleen bij zaalwacht (thuis of uit maakt niet uit) fluiten 0–3, scorebord, gastheer/-vrouw;
// - bardienst (beide, per wedstrijd aan te zetten; e.clubtaken): 1–4 ouders. v0.47.11 (wens Raymond): bar en wedstrijdtafel
//   zijn één taak; de club verdeelt wie er dienst heeft over bar en tafel. Oude wedstrijden met tafel tellen als bardienst;
// - zaalwacht: wedstrijdbord en gastheer/-vrouw elk 0–2 (v0.47.11, was vast 1);
// - rijden als je elders speelt (0–4): eerst de vaste coaches, de invalcoaches en de fluiters, dan eerlijk aangevuld.
// Vaste coaches (team.taskCoaches = speler-ids) doen verder alleen fruit en rijden.
// Waar je speelt (e.elders, voor rijden en veld thuis/uit) staat los van thuis- of uitteam in het schema (e.home):
// in de zaal speel je soms als thuisteam in een andere zaal (wens Raymond, v0.44.8).
// Speeldag (drie-, vier- of vijfluik, e.group/e.gi/e.luik): elke wedstrijd is een eigen programma-item,
// de taken staan één keer bij de eerste (gi 0).
import { seasonOf, todayISO } from './season.js';

export const ALL_TASKS = [
  { key: 'fruit', label: 'Fruit', short: 'fruit', emoji: '🍎', max: 1 },
  // v0.47.12 (wens Raymond): bidons vullen en keepershulp (helpt de keeper met aankleden), standaard uit
  { key: 'bidons', label: 'Bidons', short: 'bidons', emoji: '💧', max: 2 },
  // keepershulp neemt ook de ballentas en de cornermaskers mee (Raymond): dat staat in het bericht achter de naam van de taak
  { key: 'keepershulp', label: 'Keepershulp', short: 'keepershulp', emoji: '🥅', max: 1, also: 'ballentas en cornermaskers' },
  { key: 'fluiten', label: 'Fluiten', short: 'fluiten', emoji: '🟨', max: 3 },
  { key: 'scorebord', label: 'Wedstrijdbord', short: 'wedstrijdbord', emoji: '🔢', max: 2 },
  { key: 'gastheer', label: 'Gastheer/-vrouw', short: 'gastheer/-vrouw', emoji: '🤝', max: 2 },
  { key: 'bar', label: 'Bardienst', short: 'bardienst', emoji: '☕', max: 4 },
  { key: 'rijden', label: 'Rijden', short: 'rijden', emoji: '🚗', max: 4 }
];
export const taskByKey = (k) => ALL_TASKS.find((t) => t.key === k);
export const ZAAL_TASKS = [taskByKey('scorebord'), taskByKey('gastheer')];
export const CLUB_TASKS = [taskByKey('bar')];
// wat een vaste coach mag doen
export const COACH_OK = ['fruit', 'rijden'];

// speelt het team elders (rijden)? Zonder eigen keuze volgt het thuis/uit
export const travelOf = (e) => (e.elders != null ? !!e.elders : e.home === false);
// speeldag: wedstrijd 2, 3… van een luik (zonder eigen taken)
export const isFollower = (e) => !!e.group && (e.gi || 0) > 0;
export const LUIK = { 3: 'drieluik', 4: 'vierluik', 5: 'vijfluik' };
export const groupOf = (schedule, e) => (e.group ? (schedule || []).filter((x) => x.group === e.group).sort((a, b) => (a.gi || 0) - (b.gi || 0)) : [e]);
// soort wedstrijd: vastgelegd bij het maken (e.zaal), anders volgens het team
export const isZaal = (team, e) => (e.zaal != null ? !!e.zaal : team.type === 'zaal');
const namesIn = (e, key) => ((e.tasks || {})[key] || []).filter(Boolean);
// oude wedstrijden (vóór v0.47.11): wedstrijdtafel hoort bij de bardienst; wie er stond blijft staan, ingevulde plekken eerst
export function mergeTafel(tasks) {
  if (!tasks || !Array.isArray(tasks.tafel)) return tasks;
  const t = { ...tasks };
  const all = (Array.isArray(t.bar) ? t.bar : []).concat(t.tafel);
  t.bar = all.filter(Boolean).concat(all.filter((x) => !x)).slice(0, taskByKey('bar').max);
  delete t.tafel;
  return t;
}
// een wedstrijd met zijn soort en de clubtaken-vlag (oudere wedstrijden: bar met namen = clubtaken)
export function norm(team, e) {
  const tasks = mergeTafel(e.tasks);
  const x = tasks === e.tasks ? e : { ...e, tasks };
  return { ...x, zaal: isZaal(team, e), clubtaken: e.clubtaken != null ? !!e.clubtaken : namesIn(x, 'bar').length > 0 };
}
// de taken van één wedstrijd (e zoals norm of viewEntry hem geeft)
export function tasksOf(e) {
  if (isFollower(e)) return [];
  return ALL_TASKS.filter((t) => {
    if (t.key === 'fruit') return true;
    // bidons en keepershulp (v0.47.12) staan er alleen als er plekken voor zijn
    if (t.key === 'bidons' || t.key === 'keepershulp') return ((e.tasks || {})[t.key] || []).length > 0;
    if (t.key === 'fluiten') return e.zaal ? !!e.zaalwacht : true;
    if (t.key === 'scorebord' || t.key === 'gastheer') return !!e.zaalwacht;
    if (t.key === 'bar') return !!e.clubtaken;
    return travelOf(e); // rijden
  });
}

// Wat er standaard nodig is: één keer instellen bij Teamtaken → Aantallen. Fluiten mag ook 0 (geen scheidsrechter), fruit 0
// (v0.44.11: oudere jeugdteams doen geen fruit). Bardienst 1–4, wedstrijdbord en gastheer/-vrouw 0–2 (v0.47.11).
export const DEFAULT_NEEDS = {
  veld: { fruit: 1, bidons: 0, keepershulp: 0, fluitenThuis: 1, fluitenUit: 1, rijden: 0 },
  zaal: { fruit: 1, bidons: 0, keepershulp: 0, fluiten: 1, scorebord: 1, gastheer: 1, rijden: 0 },
  club: { bar: 2 }
};
export function needsOf(team) {
  const n = team.taskNeeds || {};
  // instelling uit v0.44.6 (thuis/uit) overnemen
  const old = {};
  if (n.thuis && n.thuis.fluiten) old.fluitenThuis = n.thuis.fluiten;
  if (n.uit && n.uit.fluiten) old.fluitenUit = n.uit.fluiten;
  // bar + wedstrijdtafel (vóór v0.47.11) samen als bardienst
  const club = { ...(n.club || {}) };
  if (club.tafel != null) { club.bar = (club.bar != null ? club.bar : 1) + (club.tafel || 0); delete club.tafel; }
  return { veld: { ...DEFAULT_NEEDS.veld, ...old, ...(n.veld || {}) }, zaal: { ...DEFAULT_NEEDS.zaal, ...(n.zaal || {}) }, club: { ...DEFAULT_NEEDS.club, ...club } };
}
const blanks = (n, max) => Array.from({ length: Math.max(0, Math.min(max, n || 0)) }, () => '');
// zaalwacht aan of uit; aan = fluiten, scorebord en gastheer/-vrouw krijgen plekken (als ze die nog niet hadden).
// Uitzetten bewaart wat er al ingevuld was (weer aan = terug), maar telt dan nergens mee.
export function setZaalwacht(e, on, team = null) {
  const n = team ? needsOf(team).zaal : DEFAULT_NEEDS.zaal;
  const tasks = { ...(e.tasks || {}) };
  if (on) for (const k of ['fluiten', 'scorebord', 'gastheer']) if (!(tasks[k] || []).length) tasks[k] = blanks(n[k], taskByKey(k).max);
  return { ...e, zaalwacht: !!on, tasks };
}
// bardienst aan of uit, net als zaalwacht
export function setClubtaken(e, on, team = null) {
  const n = team ? needsOf(team).club : DEFAULT_NEEDS.club;
  const tasks = { ...(mergeTafel(e.tasks) || {}) };
  if (on && !(tasks.bar || []).length) tasks.bar = blanks(n.bar, taskByKey('bar').max);
  return { ...e, clubtaken: !!on, tasks };
}

// Backup coach (wens Raymond, v0.44.5): per wedstrijd aan te zetten als de vaste coaches er niet zijn; 1 of 2 ouders.
// Uitzetten bewaart de keuze (weer aan = terug), maar dan staat hij nergens en telt hij niet mee.
export const coachesOf = (e) => (e && e.backupCoach ? (e.coaches || []).filter(Boolean) : []);
export function setBackupCoach(e, on) {
  const coaches = (e.coaches || []).slice(0, 2);
  return { ...e, backupCoach: !!on, coaches: on && !coaches.length ? [''] : coaches };
}

// staat er al iemand bij een taak?
export const hasNames = (e) => ALL_TASKS.some((t) => namesIn(e, t.key).length > 0);
// zelf aangepast? Oudere wedstrijden (van vóór v0.44.6) zonder vlag: alleen als er aantallen stonden
export const isCustom = (e) => (e.custom != null ? !!e.custom : ['fluiten', 'fruit', 'bar'].some((k) => ((e.tasks || {})[k] || []).length > 0));
// wat er volgens de standaard nodig is voor deze wedstrijd
export function wantOf(team, e) {
  const N = needsOf(team);
  const zaal = isZaal(team, e);
  const k = zaal ? N.zaal : N.veld;
  const away = travelOf(e);
  return {
    fruit: k.fruit,
    bidons: k.bidons,
    keepershulp: k.keepershulp,
    fluiten: zaal ? k.fluiten : away ? k.fluitenUit : k.fluitenThuis,
    scorebord: zaal ? k.scorebord : 0,
    gastheer: zaal ? k.gastheer : 0,
    bar: N.club.bar,
    rijden: away ? k.rijden : 0
  };
}
// de plekken van een wedstrijd: nog niemand ingevuld en niet zelf aangepast = volgens de standaard
export function slotsFor(team, e) {
  const tasks = { ...(mergeTafel(e.tasks) || {}) };
  if (!isCustom(e) && !hasNames(e)) {
    const want = wantOf(team, e);
    for (const t of ALL_TASKS) tasks[t.key] = blanks(want[t.key], t.max);
  }
  return tasks;
}
// een wedstrijd zoals hij in het venster of de takenplanner staat (soort, vlaggen, plekken)
export const viewEntry = (team, e) => { const n = norm(team, e); return { ...n, custom: isCustom(e), tasks: slotsFor(team, n) }; };

// wie doet mee: team.taskSkip[key] = ids die die taak niet doen; vaste coaches doen alleen fruit en rijden
export const poolOf = (team) => team.players.filter((p) => !p.guest && p.active !== false).map((p) => p.id);
export const coachKidsOf = (team) => (team.taskCoaches || []).filter((id) => team.players.some((p) => p.id === id));
// Vaste coaches doen andere taken alleen als je ze daar zelf bij zet (team.taskCoachDo[key], v0.47.11, wens Raymond:
// 'vader coacht en moeder gaat fluiten').
export const coachDoes = (team, key, id) => COACH_OK.indexOf(key) !== -1 || ((team.taskCoachDo && team.taskCoachDo[key]) || []).indexOf(id) !== -1;
export function skipOf(team, key) {
  const own = (team.taskSkip && team.taskSkip[key]) || [];
  return COACH_OK.indexOf(key) !== -1 ? own : own.concat(coachKidsOf(team).filter((id) => own.indexOf(id) === -1 && !coachDoes(team, key, id)));
}

const seasonOfEntry = (e) => e.season || seasonOf(e.date);
const asc = (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '');
// alle namen in een wedstrijd: [id, taak] (backup coach = 'coach')
export function duties(e) {
  const out = [];
  for (const t of tasksOf(e)) for (const id of namesIn(e, t.key)) out.push([id, t.key]);
  for (const id of coachesOf(e)) out.push([id, 'coach']);
  return out;
}
// wat meetelt voor de stand: rijden alleen als je die dag niets anders doet en geen vaste coach bent (je ging toch al)
export function countedDuties(team, e) {
  const all = duties(e);
  const other = new Set(all.filter((d) => d[1] !== 'rijden').map((d) => d[0]));
  const coach = new Set(coachKidsOf(team));
  return all.filter((d) => d[1] !== 'rijden' || (!other.has(d[0]) && !coach.has(d[0])));
}
// hoeveel taken heeft ieder dit seizoen (programma, ook al gespeelde wedstrijden)
export function taskTally(team, season, exceptId = null) {
  const c = {};
  for (const x of team.schedule || []) {
    if (x.id === exceptId || seasonOfEntry(x) !== season) continue;
    for (const [id] of countedDuties(team, norm(team, x))) c[id] = (c[id] || 0) + 1;
  }
  return c;
}
// kleine, vaste spreiding bij gelijke stand (niet steeds dezelfde voorop)
const jitter = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 97) / 97; };

// Lege plekken eerlijk vullen in de wedstrijden met een id uit targets (in volgorde van datum).
// - vaste coaches krijgen fruit op hun beurt (ongeveer even vaak als ieder ander gezin);
// - verder: wie dit seizoen de minste taken heeft eerst (backup coach telt mee);
// - liever niet twee wedstrijden achter elkaar, en liever een taak die je nog niet vaak deed;
// - per wedstrijd hooguit één taak per ouder (rijden mag erbij); niet als je kind is afgemeld; niet als je die taak niet doet;
// - doen maar een paar ouders een taak (bijvoorbeeld fluiten), dan telt hun komende beurt daarvoor alvast mee,
//   zodat zij nu geen fruit of bar krijgen en het totaal eerlijk blijft;
// - rijden: eerst de vaste coaches, de invalcoaches en de fluiters van die wedstrijd (die gaan toch), behalve wie
//   die dag niet rijdt (e.noDrive) of nooit rijdt; daarna wie die dag nog niets doet;
// - wat al ingevuld is blijft staan.
// Geeft het nieuwe programma terug.
export function fillTasks(team, schedule, targets, season) {
  const pool = poolOf(team);
  const coachKids = coachKidsOf(team);
  const nonCoach = pool.filter((id) => coachKids.indexOf(id) === -1);
  const inSeason = schedule.filter((x) => !isFollower(x) && seasonOfEntry(x) === season).map((x) => norm(team, x)).sort(asc);
  const pos = new Map(inSeason.map((x, i) => [x.id, i]));
  const load = {}, type = {}, at = {};
  const count = (id, key, i) => {
    load[id] = (load[id] || 0) + 1;
    (type[id] = type[id] || {})[key] = (type[id][key] || 0) + 1;
    (at[id] = at[id] || new Set()).add(i);
  };
  for (const x of inSeason) for (const [id, key] of countedDuties(team, x)) count(id, key, pos.get(x.id));
  const want = new Set(targets);
  const done = new Map();
  // vooruitkijken bij taken die maar een deel van de (niet-coach) ouders doet
  const rem = {}, allowed = {};
  for (const t of ALL_TASKS) {
    if (t.key === 'fruit' || t.key === 'rijden') continue;
    const n = nonCoach.filter((id) => skipOf(team, t.key).indexOf(id) === -1).length;
    if (n < nonCoach.length && n > 0) allowed[t.key] = n;
  }
  for (const x of inSeason) if (want.has(x.id)) for (const t of tasksOf(x)) if (allowed[t.key]) rem[t.key] = (rem[t.key] || 0) + ((x.tasks || {})[t.key] || []).filter((id) => !id).length;
  const reserve = (id) => Object.keys(allowed).reduce((a, k) => a + (skipOf(team, k).indexOf(id) === -1 ? (rem[k] || 0) / allowed[k] : 0), 0);
  // fruit-beurt van de vaste coaches: bij de k-de fruitplek van het seizoen is een coach aan de beurt als hij minder dan k/N keer fruit had
  let fruitSeen = 0;
  for (const x of inSeason) {
    const fruitHere = tasksOf(x).some((t) => t.key === 'fruit') ? ((x.tasks || {}).fruit || []).length : 0;
    if (!want.has(x.id)) { fruitSeen += fruitHere; continue; }
    const i = pos.get(x.id);
    const near = (id) => { const s = at[id]; return s && (s.has(i - 1) || s.has(i + 1)) ? 60 : 0; };
    const tasks = { ...(x.tasks || {}) };
    const absent = x.absent || [];
    const used = new Set(duties(x).filter((d) => d[1] !== 'rijden').map((d) => d[0]).concat(absent));
    const free = (key) => pool.filter((id) => !used.has(id) && skipOf(team, key).indexOf(id) === -1);
    // taken met de minste kandidaten eerst (bijvoorbeeld fluiten als maar een paar ouders dat doen); rijden als laatste
    const order = tasksOf(x).filter((t) => t.key !== 'rijden').sort((a, b) => free(a.key).length - free(b.key).length);
    for (const t of order) {
      tasks[t.key] = (tasks[t.key] || []).map((id, j) => {
        if (id) return id;
        if (allowed[t.key]) rem[t.key] -= 1;
        const cands = free(t.key);
        if (!cands.length) return '';
        // een vaste coach die deze taak ook doet, telt alsof hij al anderhalve taak meer heeft (hij coacht al)
        const score = (id) => ((load[id] || 0) + reserve(id)) * 100 + near(id) + ((type[id] || {})[t.key] || 0) * 10 + jitter(x.id + id) * 5 + (coachKids.indexOf(id) !== -1 ? 150 : 0);
        let pool2 = cands.filter((id) => coachKids.indexOf(id) === -1 || (t.key !== 'fruit' && coachDoes(team, t.key, id)));
        if (t.key === 'fruit' && coachKids.length) {
          const k = fruitSeen + j + 1;
          const fr = (id) => (type[id] || {}).fruit || 0;
          const due = cands.filter((id) => coachKids.indexOf(id) !== -1 && fr(id) + 1 <= k / pool.length + 0.5).sort((a, b) => fr(a) - fr(b) || near(a) - near(b));
          if (due.length) pool2 = [due[0]];
          else if (!pool2.length) pool2 = cands;
        }
        if (!pool2.length) pool2 = cands;
        const pick = pool2.slice().sort((a, b) => score(a) - score(b))[0];
        used.add(pick);
        count(pick, t.key, i);
        return pick;
      });
    }
    fruitSeen += fruitHere;
    if (tasksOf(x).some((t) => t.key === 'rijden')) {
      const no = (x.noDrive || []).concat(absent, skipOf(team, 'rijden'));
      const drivers = new Set((tasks.rijden || []).filter(Boolean));
      const ok = (id) => pool.indexOf(id) !== -1 && no.indexOf(id) === -1 && !drivers.has(id);
      const first = coachKids.concat(coachesOf(x), (tasks.fluiten || []).filter(Boolean));
      tasks.rijden = (tasks.rijden || []).map((id) => {
        if (id) return id;
        let pick = first.find(ok);
        if (!pick) {
          const cands = pool.filter(ok);
          if (!cands.length) return '';
          const score = (id) => (used.has(id) ? 1000 : 0) + ((load[id] || 0) + reserve(id)) * 100 + near(id) + jitter(x.id + id + 'r') * 5;
          pick = cands.sort((a, b) => score(a) - score(b))[0];
        }
        drivers.add(pick);
        if (!used.has(pick) && coachKids.indexOf(pick) === -1) count(pick, 'rijden', i);
        return pick;
      });
    }
    done.set(x.id, { ...x, tasks });
  }
  return schedule.map((x) => done.get(x.id) || x);
}

// komende wedstrijden van een seizoen (vandaag of later, nog niet gespeeld), op datum
export function upcomingOf(team, season, played = new Set(), from = todayISO()) {
  return (team.schedule || []).filter((x) => !isFollower(x) && seasonOfEntry(x) === season && !played.has(x.id) && x.date >= from).sort(asc);
}
// open plekken in een rij wedstrijden (zoals ze in de planner staan)
export const openCount = (team, entries) => entries.reduce((a, x) => { const v = viewEntry(team, x); return a + tasksOf(v).reduce((b, t) => b + (v.tasks[t.key] || []).filter((id) => !id).length, 0); }, 0);

// Takenplanner: alle komende wedstrijden in één keer. fresh = eerst de namen in die wedstrijden weghalen (opnieuw verdelen).
export function planSeason(team, season, { played = new Set(), from = todayISO(), fresh = false } = {}) {
  const ids = new Set(upcomingOf(team, season, played, from).map((x) => x.id));
  const schedule = (team.schedule || []).map((x) => {
    if (!ids.has(x.id)) return x;
    const v = viewEntry(team, x);
    if (fresh) for (const t of ALL_TASKS) if (v.tasks[t.key]) v.tasks[t.key] = v.tasks[t.key].map(() => '');
    return v;
  });
  return fillTasks(team, schedule, Array.from(ids), season);
}

// Ruilen en overnemen (ouders ruilen onderling en melden het bij de coach). Plek = { id: wedstrijd-id, key, i }
const holder = (schedule, s) => { const x = schedule.find((y) => y.id === s.id); return x ? ((x.tasks || {})[s.key] || [])[s.i] || '' : ''; };
const setAt = (schedule, s, pid) => schedule.map((x) => {
  if (x.id !== s.id) return x;
  const arr = ((x.tasks || {})[s.key] || []).slice();
  arr[s.i] = pid;
  return { ...x, tasks: { ...(x.tasks || {}), [s.key]: arr } };
});
// kan deze ouder in deze wedstrijd deze taak (erbij) doen? Rijden mag naast een andere taak.
export function canTake(e, pid, key = null) {
  if ((e.absent || []).indexOf(pid) !== -1) return false;
  if (key === 'rijden') return namesIn(e, 'rijden').indexOf(pid) === -1 && (e.noDrive || []).indexOf(pid) === -1;
  for (const t of tasksOf(e)) if (t.key !== 'rijden' && namesIn(e, t.key).indexOf(pid) !== -1) return false;
  return coachesOf(e).indexOf(pid) === -1;
}
export const assignSlot = (schedule, s, pid) => setAt(schedule, s, pid);
export function swapSlots(schedule, a, b) {
  const x = holder(schedule, a), y = holder(schedule, b);
  return setAt(setAt(schedule, a, y), b, x);
}
// Wat kan ouder pid doen met plek s (van een ander)? take = overnemen; swaps = zijn eigen komende plekken om mee te ruilen
export function swapOptions(team, entries, s, pid) {
  const e = entries.find((x) => x.id === s.id);
  const from = holder(entries, s);
  if (!e || pid === from) return { take: false, swaps: [] };
  const allowedFor = (id, key) => skipOf(team, key).indexOf(id) === -1;
  const take = canTake(e, pid, s.key) && allowedFor(pid, s.key);
  const swaps = [];
  if (!from) return { take, swaps };
  for (const x of entries) for (const t of tasksOf(x)) {
    ((x.tasks || {})[t.key] || []).forEach((id, i) => {
      if (id !== pid) return;
      const b = { id: x.id, key: t.key, i };
      if (!allowedFor(pid, s.key) || !allowedFor(from, t.key)) return;
      if (x.id === e.id) {
        // in dezelfde wedstrijd van taak wisselen (niet met rijden: dat doe je naast je taak)
        if (s.key !== 'rijden' && t.key !== 'rijden') swaps.push(b);
        return;
      }
      if (canTake(e, pid, s.key) && canTake(x, from, t.key)) swaps.push(b);
    });
  }
  return { take, swaps };
}

// ---- Kiezer voor één plek in het wedstrijdvenster (v0.45.0, wens Raymond: beter handmatig wisselen na de voorzet) ----
// Plek = { kind: 'task' | 'coach', key, i }; backup coach heeft key 'coach'.
export function slotList(e) {
  const out = [];
  for (const t of tasksOf(e)) ((e.tasks || {})[t.key] || []).forEach((id, i) => out.push({ kind: 'task', key: t.key, i, id }));
  if (e.backupCoach) (e.coaches || []).forEach((id, i) => out.push({ kind: 'coach', key: 'coach', i, id }));
  return out;
}
export const slotHolder = (e, s) => (s.kind === 'coach' ? (e.coaches || [])[s.i] : ((e.tasks || {})[s.key] || [])[s.i]) || '';
export function putAt(e, s, id) {
  if (s.kind === 'coach') { const c = (e.coaches || []).slice(); c[s.i] = id; return { ...e, coaches: c }; }
  const arr = ((e.tasks || {})[s.key] || []).slice();
  arr[s.i] = id;
  return { ...e, tasks: { ...(e.tasks || {}), [s.key]: arr } };
}
const sameSlot = (a, b) => a.kind === b.kind && a.key === b.key && a.i === b.i;
// Wie kan deze plek doen? free = vrij die dag (bij rijden mag je ook al iets anders doen: `also`),
// busy = doet al iets anders die dag (ruilen, of erbij: twee taken), out = niet beschikbaar met reden (force = toch te kiezen).
export function pickOptions(team, e, s) {
  const holder = slotHolder(e, s);
  const absent = e.absent || [];
  const ride = s.key === 'rijden';
  const slots = slotList(e);
  const coachKids = coachKidsOf(team);
  const skip = s.kind === 'coach' ? [] : skipOf(team, s.key);
  const free = [], busy = [], out = [];
  for (const id of poolOf(team)) {
    if (id === holder) continue;
    if (absent.indexOf(id) !== -1) { out.push({ id, why: 'afgemeld' }); continue; }
    // niet ingedeeld voor deze taak: wel 'toch' te kiezen (bijvoorbeeld de moeder van een coachkind die fluit)
    if (skip.indexOf(id) !== -1) { out.push({ id, why: coachKids.indexOf(id) !== -1 && COACH_OK.indexOf(s.key) === -1 ? 'vaste coach' : 'doet dit niet', force: true }); continue; }
    if (ride && (e.noDrive || []).indexOf(id) !== -1) { out.push({ id, why: 'rijdt deze keer niet' }); continue; }
    const mine = slots.filter((x) => x.id === id && !sameSlot(x, s));
    if (mine.some((x) => x.kind === s.kind && x.key === s.key)) { out.push({ id, why: ride ? 'rijdt al' : s.kind === 'coach' ? 'is al backup coach' : 'doet dit al' }); continue; }
    const other = mine.find((x) => x.key !== 'rijden');
    if (ride) free.push({ id, also: other ? other.key : null });
    else if (other) busy.push({ id, slot: other });
    else free.push({ id });
  }
  return { holder, free, busy, out };
}
// Ruilen: p neemt plek s, de huidige (als die kan) neemt p's oude plek o; anders komt o open
export function swapPick(team, e, s, p, o) {
  const h = slotHolder(e, s);
  const ok = h && (e.absent || []).indexOf(h) === -1 && (o.kind === 'coach' || skipOf(team, o.key).indexOf(h) === -1);
  return putAt(putAt(e, s, p), o, ok ? h : '');
}
// Vul open plekken: wie is afgemeld maar wel een taak heeft, gaat er eerst uit (backup coach blijft: die kies je zelf)
export function clearAbsent(e) {
  const absent = new Set(e.absent || []);
  const tasks = { ...(e.tasks || {}) };
  for (const k of Object.keys(tasks)) tasks[k] = (tasks[k] || []).map((id) => (absent.has(id) ? '' : id));
  return { ...e, tasks };
}
