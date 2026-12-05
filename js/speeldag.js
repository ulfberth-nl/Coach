// Speeldagen herkennen en samenvoegen (wens Raymond, v0.44.9): staan er op één dag meer wedstrijden, dan vraagt de app
// of het een drie-, vier- of vijfluik is. Bij het opslaan van een wedstrijd en één keer per dag bij het openen.
// Alleen rekenwerk; het venster staat in js/screens/dagcheck.js.
import { todayISO } from './season.js';
import { uid } from './store.js';
import { ALL_TASKS, viewEntry, norm, duties, travelOf } from './taken.js';

const byTime = (a, b) => (a.time || '99:99').localeCompare(b.time || '99:99');
const playedOf = (matches) => new Set((matches || []).filter((m) => m.finished && m.scheduleId).map((m) => m.scheduleId));
// standaard: zoveel wedstrijden + 1 teams (2 wedstrijden = drieluik), tussen 3 en 5
export const suggestLuik = (games) => Math.min(5, Math.max(3, games + 1));

// Dagen (vanaf `from`) met meer wedstrijden die nog geen speeldag zijn. Een dag waarvan de coach zei 'losse wedstrijden'
// (e.solo) komt pas terug als er een nieuwe wedstrijd bij komt.
export function dayCandidates(team, matches = [], from = todayISO()) {
  const played = playedOf(matches);
  const days = new Map();
  for (const e of team.schedule || []) {
    if (!e.date || e.date < from || played.has(e.id)) continue;
    if (!days.has(e.date)) days.set(e.date, []);
    days.get(e.date).push(e);
  }
  const out = [];
  for (const [date, list] of days) {
    const singles = list.filter((e) => !e.group);
    const groups = new Set(list.filter((e) => e.group).map((e) => e.group));
    if (!singles.some((e) => !e.solo) || singles.length + groups.size < 2) continue;
    const group = list.find((e) => e.group && !(e.gi > 0)) || null;
    out.push({ date, games: list.slice().sort(byTime), group });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Alle (nog niet gespeelde) wedstrijden van een dag samenvoegen tot één speeldag. De taken komen van de bestaande
// speeldag of van de wedstrijd met de meeste namen; namen van de andere vullen open plekken aan, de rest vervalt
// (dropped: [id, taak, wedstrijd]). De eerste wedstrijd (op tijd) wordt gi 0 en krijgt de taken.
export function mergeDay(team, date, luik, matches = []) {
  const played = playedOf(matches);
  const sch = team.schedule || [];
  const games = sch.filter((e) => e.date === date && !played.has(e.id)).sort(byTime);
  if (games.length < 2) return { schedule: sch, dropped: [] };
  const gid = (games.find((e) => e.group) || {}).group || uid();
  const named = (e) => duties(norm(team, e)).filter((d) => d[1] !== 'coach').length;
  const oldLead = games.find((e) => e.group && !(e.gi > 0));
  const src = oldLead || games.slice().sort((a, b) => named(b) - named(a) || byTime(a, b))[0];
  const views = new Map(games.map((g) => [g.id, viewEntry(team, g)]));
  const sv = views.get(src.id);
  const any = (k) => games.some((g) => views.get(g.id)[k]);
  const zaalwacht = any('zaalwacht'), clubtaken = any('clubtaken');
  const tasks = {};
  for (const t of ALL_TASKS) tasks[t.key] = (sv.tasks[t.key] || []).slice();
  // komt een schakelaar (zaalwacht, bardienst) alleen van een andere wedstrijd, dan ook zijn plekken
  for (const g of games) if (g.id !== src.id) for (const t of ALL_TASKS) {
    const o = views.get(g.id).tasks[t.key] || [];
    if (!tasks[t.key].length && o.length) tasks[t.key] = o.map(() => '');
  }
  const used = new Set(duties({ ...sv, zaalwacht, clubtaken, tasks }).map((d) => d[0]));
  const dropped = [];
  for (const g of games) {
    if (g.id === src.id) continue;
    for (const [id, key] of duties(views.get(g.id))) {
      if (key === 'coach') continue;
      const arr = tasks[key] || [];
      const i = arr.indexOf('');
      if (i !== -1 && !used.has(id)) { arr[i] = id; used.add(id); } else dropped.push([id, key, g]);
    }
  }
  const coachFrom = sv.backupCoach ? sv : games.map((g) => views.get(g.id)).find((v) => v.backupCoach);
  const union = (k) => Array.from(new Set(games.flatMap((g) => g[k] || [])));
  const first = (k) => (games.find((g) => g[k]) || {})[k] || '';
  const shared = {
    date, season: src.season || games[0].season, meet: games[0].meet || src.meet || '', field: src.field || first('field'),
    zaal: sv.zaal, elders: travelOf(sv), absent: union('absent'), keeperId: src.keeperId || first('keeperId'), group: gid, luik
  };
  const lead = { tasks, custom: sv.custom, zaalwacht, clubtaken, backupCoach: !!coachFrom, coaches: coachFrom ? (coachFrom.coaches || []).slice() : [], noDrive: union('noDrive') };
  const strip = (g) => { const x = { ...g }; for (const k of ['tasks', 'custom', 'zaalwacht', 'clubtaken', 'backupCoach', 'coaches', 'noDrive', 'solo', 'gi', 'group', 'luik', 'elders']) delete x[k]; return x; };
  const items = new Map(games.map((g, k) => [g.id, { ...strip(g), ...shared, gi: k, home: g.home !== false, ...(k === 0 ? lead : { tasks: {}, custom: true }) }]));
  return { schedule: sch.map((e) => items.get(e.id) || e), dropped };
}

// 'Losse wedstrijden': niet meer vragen voor deze dag (tot er een wedstrijd bij komt)
export const markSolo = (team, date) => (team.schedule || []).map((e) => (e.date === date && !e.group ? { ...e, solo: true } : e));
