// Taken voor ouders: wat er per wedstrijd nodig is, wie wat doet, en eerlijk verdelen over het seizoen.
// Alleen rekenwerk (geen scherm), zodat het te testen is. In de taken staan speler-ids: 'Pirmin' = een ouder van Pirmin.
import { seasonOf, todayISO } from './season.js';

export const TASKS = [
  { key: 'fluiten', label: 'Fluiten', short: 'fluiten', emoji: '🟨', max: 2 },
  { key: 'fruit', label: 'Fruit', short: 'fruit', emoji: '🍎', max: 1 },
  { key: 'bar', label: 'Bar / wedstrijdtafel', short: 'bar', emoji: '☕', max: 2 }
];
// Zaalwacht (wens Raymond, v0.44.4): per wedstrijd aan te zetten bij een zaalteam; dan komen er twee taken bij.
// Uitzetten bewaart wat er al ingevuld was (weer aan = terug), maar telt dan nergens mee.
export const ZAAL_TASKS = [
  { key: 'scorebord', label: 'Scorebord', short: 'scorebord', emoji: '🔢', max: 1 },
  { key: 'gastheer', label: 'Gastheer/-vrouw', short: 'gastheer/-vrouw', emoji: '🤝', max: 1 }
];
export const ALL_TASKS = TASKS.concat(ZAAL_TASKS);
// de taken van één wedstrijd
export const tasksOf = (e) => (e && e.zaalwacht ? ALL_TASKS : TASKS);
// zaalwacht aan of uit; aan = beide taken met één plek (leeg), tenzij er al iets stond
export function setZaalwacht(e, on) {
  const tasks = { ...(e.tasks || {}) };
  if (on) for (const t of ZAAL_TASKS) if (!(tasks[t.key] || []).length) tasks[t.key] = [''];
  return { ...e, zaalwacht: !!on, tasks };
}

// Backup coach (wens Raymond, v0.44.5): per wedstrijd aan te zetten als de vaste coaches er niet zijn; 1 of 2 ouders.
// Uitzetten bewaart de keuze (weer aan = terug), maar dan staat hij nergens en telt hij niet mee.
export const coachesOf = (e) => (e && e.backupCoach ? (e.coaches || []).filter(Boolean) : []);
export function setBackupCoach(e, on) {
  const coaches = (e.coaches || []).slice(0, 2);
  return { ...e, backupCoach: !!on, coaches: on && !coaches.length ? [''] : coaches };
}

// Wat er standaard nodig is (v0.44.6): één keer instellen voor thuis en uit. Geldt voor wedstrijden waar nog niemand
// is ingevuld en waar de coach de aantallen niet zelf heeft aangepast (custom).
export const DEFAULT_NEEDS = { thuis: { fluiten: 1, fruit: 1, bar: 1 }, uit: { fluiten: 1, fruit: 1, bar: 0 } };
export function needsOf(team) {
  const n = team.taskNeeds || {};
  return { thuis: { ...DEFAULT_NEEDS.thuis, ...(n.thuis || {}) }, uit: { ...DEFAULT_NEEDS.uit, ...(n.uit || {}) } };
}
const namesIn = (e, key) => ((e.tasks || {})[key] || []).filter(Boolean);
// staat er al iemand bij een taak?
export const hasNames = (e) => ALL_TASKS.some((t) => namesIn(e, t.key).length > 0);
// zelf aangepast? Oudere wedstrijden (van vóór v0.44.6) zonder vlag: alleen als er aantallen stonden
export const isCustom = (e) => (e.custom != null ? !!e.custom : TASKS.some((t) => ((e.tasks || {})[t.key] || []).length > 0));
// de plekken van een wedstrijd: nog niemand ingevuld en niet zelf aangepast = volgens thuis/uit
export function slotsFor(team, e) {
  const tasks = { ...(e.tasks || {}) };
  if (!isCustom(e) && !hasNames(e)) {
    const need = needsOf(team)[e.home === false ? 'uit' : 'thuis'];
    for (const t of TASKS) tasks[t.key] = Array.from({ length: Math.max(0, Math.min(t.max, need[t.key] || 0)) }, () => '');
  }
  return tasks;
}
// een wedstrijd zoals hij in het venster of de takenplanner staat (met custom-vlag en plekken)
export const viewEntry = (team, e) => ({ ...e, custom: isCustom(e), tasks: slotsFor(team, e) });

// wie doet mee aan een taak (wens Raymond: niet iedere ouder kan bijvoorbeeld fluiten). team.taskSkip[key] = ids die niet meedoen
export const poolOf = (team) => team.players.filter((p) => !p.guest && p.active !== false).map((p) => p.id);
export const skipOf = (team, key) => (team.taskSkip && team.taskSkip[key]) || [];

const seasonOfEntry = (e) => e.season || seasonOf(e.date);
const asc = (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '');
// alle namen in een wedstrijd: [id, taak] (backup coach telt mee als taak)
export function duties(e) {
  const out = [];
  for (const t of tasksOf(e)) for (const id of namesIn(e, t.key)) out.push([id, t.key]);
  for (const id of coachesOf(e)) out.push([id, 'coach']);
  return out;
}
// hoeveel taken heeft ieder dit seizoen (programma, ook al gespeelde wedstrijden)
export function taskTally(team, season, exceptId = null) {
  const c = {};
  for (const x of team.schedule || []) {
    if (x.id === exceptId || seasonOfEntry(x) !== season) continue;
    for (const [id] of duties(x)) c[id] = (c[id] || 0) + 1;
  }
  return c;
}
// kleine, vaste spreiding bij gelijke stand (niet steeds dezelfde voorop)
const jitter = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 97) / 97; };

// Lege plekken eerlijk vullen in de wedstrijden met een id uit targets (in volgorde van datum).
// - wie dit seizoen de minste taken heeft is eerst aan de beurt (backup coach telt mee);
// - liever niet twee wedstrijden achter elkaar, en liever een taak die je nog niet vaak deed;
// - per wedstrijd hooguit één taak per ouder; niet als je kind is afgemeld; niet als je die taak niet doet;
// - doen maar een paar ouders een taak (bijvoorbeeld fluiten), dan telt hun komende beurt daarvoor alvast mee,
//   zodat zij nu geen fruit of bar krijgen en het totaal eerlijk blijft;
// - wat al ingevuld is blijft staan.
// Geeft het nieuwe programma terug.
export function fillTasks(team, schedule, targets, season) {
  const pool = poolOf(team);
  const inSeason = schedule.filter((x) => seasonOfEntry(x) === season).slice().sort(asc);
  const pos = new Map(inSeason.map((x, i) => [x.id, i]));
  const load = {}, type = {}, at = {};
  for (const x of inSeason) for (const [id, key] of duties(x)) {
    load[id] = (load[id] || 0) + 1;
    (type[id] = type[id] || {})[key] = (type[id][key] || 0) + 1;
    (at[id] = at[id] || new Set()).add(pos.get(x.id));
  }
  const want = new Set(targets);
  const done = new Map();
  // vooruitkijken bij taken die niet iedereen doet: open plekken nog te gaan, verdeeld over wie het doet
  const rem = {}, allowed = {};
  for (const t of ALL_TASKS) {
    const n = pool.filter((id) => skipOf(team, t.key).indexOf(id) === -1).length;
    if (n < pool.length && n > 0) allowed[t.key] = n;
  }
  for (const x of inSeason) if (want.has(x.id)) for (const t of tasksOf(x)) if (allowed[t.key]) rem[t.key] = (rem[t.key] || 0) + ((x.tasks || {})[t.key] || []).filter((id) => !id).length;
  const reserve = (id) => Object.keys(allowed).reduce((a, k) => a + (skipOf(team, k).indexOf(id) === -1 ? (rem[k] || 0) / allowed[k] : 0), 0);
  for (const x of inSeason) {
    if (!want.has(x.id)) continue;
    const i = pos.get(x.id);
    const tasks = { ...(x.tasks || {}) };
    const used = new Set(duties(x).map((d) => d[0]).concat(x.absent || []));
    const free = (key) => pool.filter((id) => !used.has(id) && skipOf(team, key).indexOf(id) === -1);
    // taken met de minste kandidaten eerst (bijvoorbeeld fluiten als maar een paar ouders dat doen)
    const order = tasksOf(x).slice().sort((a, b) => free(a.key).length - free(b.key).length);
    for (const t of order) {
      tasks[t.key] = (tasks[t.key] || []).map((id) => {
        if (id) return id;
        if (allowed[t.key]) rem[t.key] -= 1;
        const cands = free(t.key);
        if (!cands.length) return '';
        const score = (id) => {
          const s = at[id];
          const near = s && (s.has(i - 1) || s.has(i + 1)) ? 60 : 0;
          return ((load[id] || 0) + reserve(id)) * 100 + near + ((type[id] || {})[t.key] || 0) * 10 + jitter(x.id + id) * 5;
        };
        const pick = cands.slice().sort((a, b) => score(a) - score(b))[0];
        used.add(pick);
        load[pick] = (load[pick] || 0) + 1;
        (type[pick] = type[pick] || {})[t.key] = (type[pick][t.key] || 0) + 1;
        (at[pick] = at[pick] || new Set()).add(i);
        return pick;
      });
    }
    done.set(x.id, { ...x, tasks });
  }
  return schedule.map((x) => done.get(x.id) || x);
}

// komende wedstrijden van een seizoen (vandaag of later, nog niet gespeeld), op datum
export function upcomingOf(team, season, played = new Set(), from = todayISO()) {
  return (team.schedule || []).filter((x) => seasonOfEntry(x) === season && !played.has(x.id) && x.date >= from).sort(asc);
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
// kan deze ouder in deze wedstrijd een (extra) taak doen? except = de plek die hij daarvoor opgeeft
export function canTake(e, pid, except = null) {
  if ((e.absent || []).indexOf(pid) !== -1) return false;
  for (const t of tasksOf(e)) {
    const arr = (e.tasks || {})[t.key] || [];
    for (let i = 0; i < arr.length; i++) if (arr[i] === pid && !(except && except.key === t.key && except.i === i)) return false;
  }
  return coachesOf(e).indexOf(pid) === -1;
}
export const assignSlot = (schedule, s, pid) => setAt(schedule, s, pid);
export function swapSlots(schedule, a, b) {
  const x = holder(schedule, a), y = holder(schedule, b);
  return setAt(setAt(schedule, a, y), b, x);
}
// Wat kan ouder pid doen met plek s (van een ander)? take = overnemen; swaps = zijn eigen komende plekken om mee te ruilen
export function swapOptions(team, entries, s, pid) {
  const byId = new Map(entries.map((x) => [x.id, x]));
  const e = byId.get(s.id);
  const from = holder(entries, s);
  if (!e || pid === from) return { take: false, swaps: [] };
  const take = canTake(e, pid, null);
  const swaps = [];
  if (!from) return { take, swaps };
  for (const x of entries) for (const t of tasksOf(x)) {
    const arr = (x.tasks || {})[t.key] || [];
    arr.forEach((id, i) => {
      if (id !== pid) return;
      const b = { id: x.id, key: t.key, i };
      // pid neemt s, from neemt b; in dezelfde wedstrijd ruilen ze gewoon van taak
      const okA = x.id === e.id ? true : canTake(e, pid, null);
      const okB = x.id === e.id ? true : canTake(x, from, null);
      if (okA && okB && skipOf(team, s.key).indexOf(pid) === -1 && skipOf(team, t.key).indexOf(from) === -1) swaps.push(b);
    });
  }
  return { take: take && skipOf(team, s.key).indexOf(pid) === -1, swaps };
}
