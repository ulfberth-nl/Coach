// Opslag op de telefoon zelf (localStorage). Stap 2 vervangt dit door Firebase met offline-sync.
import { useEffect, useState } from '../vendor/preact-htm.js';
import { seasonOf, todayISO } from './season.js';
import { ZONES } from './zones.js';

const KEY = 'spabo-coach-v1';
const listeners = new Set();

export const uid = () => Math.random().toString(36).slice(2, 10);

export function defaultRules() {
  return {
    evenOften: true,
    equalTime: true,
    marge: 5,
    keeperCounts: false,
    priority: 'eerlijk',
    autoStand: true,
    standAchter: 'verdedigen',
    standGelijk: 'balans',
    standVoor: 'balans',
    newLineupAtBreak: true,
    maxBenchOn: true,
    maxBench: 10,
    turnsPerPeriod: 0,
    perMoment: 1,
    minInterval: 2,
    profile: 'balans'
  };
}

function samplePlayers() {
  const base = [
    [70, ['A', 'M']], [90, ['M', 'V']], [70, ['V', 'M']], [75, ['M', 'A']], [30, ['A']],
    [50, ['A', 'V']], [35, ['A', 'V']], [50, ['V']], [30, ['V', 'A']]
  ];
  return base.map(([kracht, prefs], i) => ({
    id: uid(),
    name: 'Speler ' + (i + 1),
    nick: 'Speler ' + (i + 1),
    kracht,
    prefs,
    strengths: [],
    active: true
  }));
}

export function newTeam(name = 'Mijn team', withSamples = true) {
  return {
    id: uid(),
    name,
    short: withSamples ? 'SB' : '',
    type: 'veld',
    keeper: true,
    formation: '2-1-2',
    lines: { A: 2, M: 1, V: 2 },
    periods: 2,
    periodMin: 25,
    rules: defaultRules(),
    schedule: [],
    season: seasonOf(todayISO()),
    players: withSamples ? samplePlayers() : []
  };
}

// Demoteam om de app mee uit te proberen: voornamen uit de Oranje-selecties, met hun plek op het veld.
// De kracht verschilt alleen zodat Autopilot iets te verdelen heeft; het zegt niets over de echte spelers.
// Altijd een van de 9 niveaus (stappen van 12,5), net als met de schuif: 62,5 Vaste Waarde, 75 Bepalende Speler,
// 87,5 Motor van het Team, 100 Draagt Het Hele Team.
const DEMO_PLAYERS = [
  ['pirmin', 'Pirmin', 75, 'K', ['K', 'A']],
  ['lisa', 'Lisa', 75, 'A', ['A', 'M']],
  ['jip', 'Jip', 87.5, 'A', ['A', 'M']],
  ['pien', 'Pien', 62.5, 'M', ['M', 'A']],
  ['yibbi', 'Yibbi', 87.5, 'M', ['M', 'A']],
  ['jorrit', 'Jorrit', 100, 'M', ['M', 'V']],
  ['guusje', 'Guusje', 62.5, 'V', ['V', 'M']],
  ['duco', 'Duco', 87.5, 'V', ['V']],
  ['thierry', 'Thierry', 75, 'V', ['V', 'M']]
];
// demoteams uit v0.33.0 hadden krachtwaarden tussen de niveaus in: rechtzetten
function fixDemo(s) {
  // teams van voor v0.40 kennen hun seizoen nog niet: dat is het huidige
  for (const t of s.teams) if (!t.season) t.season = seasonOf(todayISO());
  for (const t of s.teams) {
    if (!t.demo) continue;
    for (const p of t.players) {
      const d = DEMO_PLAYERS.find((x) => 'nl-' + x[0] === p.id);
      if (d && p.kracht % 12.5 !== 0) p.kracht = d[2];
    }
  }
  return s;
}
export const DEMO_NAME = 'Demoteam Oranje';

export function demoTeam(id) {
  const t = newTeam(DEMO_NAME, false);
  if (id) t.id = id;
  t.demo = true;
  t.short = 'NL';
  t.players = DEMO_PLAYERS.map(([k, name, kracht, main, prefs]) => ({ id: 'nl-' + k, name, nick: name, kracht, main, flex: true, prefs, strengths: [], active: true }));
  return t;
}

// team weghalen met zijn wedstrijden (in een update-draft)
export function dropTeam(d, id) {
  d.matches = d.matches.filter((m) => m.teamId !== id);
  d.teams = d.teams.filter((t) => t.id !== id);
  if (!d.teams.some((t) => t.id === d.activeTeamId)) d.activeTeamId = (d.teams.find((t) => !t.demo && !t.archived) || d.teams.find((t) => !t.demo) || d.teams[0]).id;
  if (d.currentMatchId && !d.matches.some((m) => m.id === d.currentMatchId)) d.currentMatchId = null;
}

// demoteam terug naar het begin: zelfde team, verse spelers en instellingen, oefenwedstrijden weg
export function resetDemo(d, id) {
  const i = d.teams.findIndex((t) => t.id === id);
  if (i === -1) return;
  d.matches = d.matches.filter((m) => m.teamId !== id);
  if (d.currentMatchId && !d.matches.some((m) => m.id === d.currentMatchId)) d.currentMatchId = null;
  d.teams[i] = demoTeam(id);
}

// Invaller: een kind van een ander team dat een wedstrijd meedoet. Staat bij de spelers van het team met guest: true
// en active: false (dus niet in de selectie, de tegel of de seizoenscijfers). saved = bewaard voor een volgende keer.
// Kracht: het gemiddelde van je eigen spelers op een niveau, nooit 'dragend' (hooguit Vaste Waarde).
export function guestKracht(team) {
  const own = team.players.filter((p) => !p.guest && p.active !== false && p.kracht != null);
  const avg = own.length ? own.reduce((a, p) => a + p.kracht, 0) / own.length : 50;
  return Math.min(62.5, Math.max(12.5, Math.round(avg / 12.5) * 12.5));
}
export function makeGuest(team, o) {
  return { id: 'g' + uid(), name: o.name, nick: o.name, guest: true, active: false, saved: o.saved !== false, main: o.main || null, prefs: (o.prefs || []).slice(), flex: true, kracht: guestKracht(team), strengths: [] };
}

// Nieuw seizoen (in een update-draft). Twee manieren:
// - 'nieuw': er wordt opnieuw ingedeeld. Een nieuw team met de spelers die meegaan (kracht en rollen als startpunt,
//   met 'nakijken'), zo nodig de spelvorm en instellingen; het oude team gaat met al zijn uitslagen naar het archief.
//   Wedstrijden die al voor het nieuwe seizoen in het programma stonden, verhuizen mee.
// - 'zelfde': hetzelfde team, eventueel een nieuwe naam; vertrekkers gaan uit de selectie (blijven in de uitslagen).
export function startSeason(d, teamId, o) {
  const old = d.teams.find((t) => t.id === teamId);
  if (!old) return null;
  const target = o.target;
  const seasonOfEntry = (e) => e.season || seasonOf(e.date);
  if (o.mode === 'zelfde') {
    if (o.name && o.name.trim()) old.name = o.name.trim();
    old.season = target;
    for (const p of old.players) {
      if ((o.leave || []).indexOf(p.id) !== -1) p.active = false;
      else if (p.active !== false) p.review = true;
    }
    return old;
  }
  const t = newTeam(o.name.trim(), false);
  t.season = target;
  if (o.copySettings !== false) {
    for (const k of ['type', 'keeper', 'formation', 'lines', 'periods', 'periodMin', 'rules', 'defaultProfile']) if (old[k] !== undefined) t[k] = JSON.parse(JSON.stringify(old[k]));
  }
  // clublogo en afkorting horen bij de club, niet bij het team
  if (old.logo) t.logo = old.logo;
  if (old.short) t.short = old.short;
  const keep = o.keep || [];
  t.players = old.players.filter((p) => keep.indexOf(p.id) !== -1).map((p) => ({ ...JSON.parse(JSON.stringify(p)), active: true, review: true }));
  const has = (id) => keep.indexOf(id) !== -1;
  const moving = (old.schedule || []).filter((e) => seasonOfEntry(e) >= target);
  old.schedule = (old.schedule || []).filter((e) => seasonOfEntry(e) < target);
  t.schedule = moving.map((e) => {
    const n = JSON.parse(JSON.stringify(e));
    n.absent = (n.absent || []).filter(has);
    if (n.keeperId && !has(n.keeperId)) n.keeperId = '';
    if (n.tasks) for (const k of Object.keys(n.tasks)) n.tasks[k] = (n.tasks[k] || []).filter(has);
    return n;
  });
  old.archived = true;
  d.teams.push(t);
  d.activeTeamId = t.id;
  const m = d.matches.find((x) => x.id === d.currentMatchId);
  if (m && m.teamId === old.id && !m.started) d.currentMatchId = null;
  return t;
}

export function addDemo(d) {
  const have = d.teams.find((t) => t.demo);
  if (have) { d.activeTeamId = have.id; return; }
  const t = demoTeam();
  d.teams.push(t);
  d.activeTeamId = t.id;
}

function freshState() {
  const team = demoTeam();
  return { version: 1, teams: [team], activeTeamId: team.id, matches: [], currentMatchId: null, pinHash: null, unlockedUntil: 0 };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.version === 1 && Array.isArray(s.teams) && s.teams.length) return fixDemo(s);
    }
  } catch (e) { /* lege of kapotte opslag: begin opnieuw */ }
  return freshState();
}

let state = load();

// Opslaan gebeurt net na de tik (samengevoegd), zodat tikken niet hoeft te wachten op de opslag.
// Bij wegklikken of vergrendelen wordt er meteen opgeslagen.
let saveTimer = 0;
function writeNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* opslag vol of geblokkeerd */ }
}
function persist() {
  if (typeof window === 'undefined') return;
  // tijdens een schermovergang (data-vt) wat later, zodat het opslaan de beweging niet laat haperen (v0.48.3)
  if (!saveTimer) saveTimer = setTimeout(writeNow, typeof document !== 'undefined' && document.documentElement.dataset.vt ? 900 : 120);
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('pagehide', writeNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') writeNow(); });
}

export function getState() { return state; }

export function update(fn) {
  const draft = JSON.parse(JSON.stringify(state));
  const res = fn(draft);
  state = res || draft;
  persist();
  listeners.forEach((l) => l(state));
}

// stand van nu vastleggen; de teruggegeven functie zet alles terug (Ongedaan na verwijderen, v0.48.5)
export function snapshot() {
  const s = state;
  return () => update(() => s);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useStore() {
  const [s, set] = useState(state);
  // na het aanmelden de laatste stand overnemen: een kind kan in zijn effect al iets hebben aangepast
  useEffect(() => { const off = subscribe(set); set(state); return off; }, []);
  return s;
}

export function activeTeam(s = state) {
  return s.teams.find((t) => t.id === s.activeTeamId) || s.teams[0];
}

export function currentMatch(s = state) {
  return s.matches.find((m) => m.id === s.currentMatchId) || null;
}

export function exportData() {
  return JSON.stringify(state, null, 2);
}

// Een back-up kan van iemand anders komen: alleen wat de app zelf maakt blijft staan.
// Een logo is een eigen plaatje (geen adres op internet), schildkleuren zijn kleurcodes, namen zijn tekst.
const SAFE_IMG = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// Beveiliging (v0.47.2): een back-up kan van iemand anders komen (WhatsApp, mail). Hij mag de app niet laten
// vastlopen. Dus: geen __proto__ e.d., geen reuzenteksten of eindeloze lijsten, en getallen die lussen sturen
// (helften, minuten, linies, taken) binnen de grenzen die de app zelf ook gebruikt. Gewone back-ups blijven gelijk.
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function tame(x, key, depth) {
  if (depth > 12) return undefined;
  if (typeof x === 'string') return key === 'logo' ? x : x.length > 4000 ? x.slice(0, 4000) : x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : 0;
  if (Array.isArray(x)) return (x.length > 20000 ? x.slice(0, 20000) : x).map((v) => tame(v, '', depth + 1)).filter((v) => v !== undefined);
  if (isObj(x)) {
    for (const k of Object.keys(x)) {
      if (BAD_KEYS.has(k)) { delete x[k]; continue; }
      const v = tame(x[k], k, depth + 1);
      if (v === undefined) delete x[k]; else x[k] = v;
    }
    return x;
  }
  return x === null || typeof x === 'boolean' ? x : undefined;
}
const clampN = (o, k, lo, hi, def) => {
  if (!isObj(o) || o[k] == null) return;
  const v = Number(o[k]);
  o[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
};
const capS = (o, k, n) => { if (isObj(o) && typeof o[k] === 'string' && o[k].length > n) o[k] = o[k].slice(0, n); };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

export function cleanImport(s) {
  if (!isObj(s) || s.version !== 1 || !Array.isArray(s.teams)) throw new Error('Dit bestand herken ik niet.');
  tame(s, '', 0);
  s.teams = s.teams.filter(isObj).slice(0, 30);
  if (!s.teams.length) throw new Error('Dit bestand herken ik niet.');
  for (const t of s.teams) {
    if (t.logo != null && !(typeof t.logo === 'string' && SAFE_IMG.test(t.logo))) delete t.logo;
    if (typeof t.name !== 'string') t.name = t.name == null ? 'Mijn team' : String(t.name);
    capS(t, 'name', 80);
    t.players = Array.isArray(t.players) ? t.players.filter(isObj).slice(0, 80) : [];
    for (const p of t.players) {
      for (const k of ['name', 'nick']) if (p[k] != null && typeof p[k] !== 'string') p[k] = String(p[k]); capS(p, 'name', 80); capS(p, 'nick', 40); clampN(p, 'kracht', 0, 100, 50);
      // vakken op het veld (v0.47.16): alleen bekende vakken
      if (p.zmain != null && ZONES.indexOf(p.zmain) === -1) p.zmain = null;
      if (p.zprefs != null) p.zprefs = Array.isArray(p.zprefs) ? p.zprefs.filter((z) => ZONES.indexOf(z) !== -1).slice(0, ZONES.length) : [];
    }
    // seizoenstijd per linie (v0.47.29) rekent de app zelf opnieuw uit
    delete t.seen;
    if (t.accent != null && ['groen', 'rood', 'oranje', 'geel', 'paars', 'turkoois', 'zwart'].indexOf(t.accent) === -1) delete t.accent;
    if (t.colors != null) {
      const ok = ['blauw', 'lichtblauw', 'rood', 'bordeaux', 'oranje', 'geel', 'groen', 'turkoois', 'paars', 'zwart', 'lichtgrijs', 'wit'];
      t.colors = Array.isArray(t.colors) ? [...new Set(t.colors.filter((k) => ok.indexOf(k) !== -1))].slice(0, 3) : [];
    }
    clampN(t, 'periods', 1, 4, 2);
    clampN(t, 'periodMin', 1, 60, 25);
    if (isObj(t.lines)) for (const k of Object.keys(t.lines)) clampN(t.lines, k, 0, 10, 1);
    if (isObj(t.rules)) { clampN(t.rules, 'maxBench', 0, 120, 10); clampN(t.rules, 'turnsPerPeriod', 0, 30, 0); clampN(t.rules, 'perMoment', 1, 12, 1); clampN(t.rules, 'minInterval', 0, 60, 2); clampN(t.rules, 'marge', 0, 60, 5); }
    if (isObj(t.taskNeeds)) for (const g of Object.values(t.taskNeeds)) if (isObj(g)) for (const k of Object.keys(g)) clampN(g, k, 0, 6, 0);
    // eigen vorm van het bericht (v0.47.11): alleen korte tekst en een lijst onderdelen
    if (t.msgCfg != null) {
      if (!isObj(t.msgCfg)) delete t.msgCfg;
      else {
        for (const k of Object.keys(t.msgCfg)) if (['open', 'close', 'ovOpen', 'ovClose', 'off', 'perKind'].indexOf(k) === -1) delete t.msgCfg[k];
        for (const k of ['open', 'close', 'ovOpen', 'ovClose']) { if (t.msgCfg[k] != null && typeof t.msgCfg[k] !== 'string') delete t.msgCfg[k]; capS(t.msgCfg, k, 500); }
        if (t.msgCfg.off != null) t.msgCfg.off = Array.isArray(t.msgCfg.off) ? t.msgCfg.off.filter((x) => typeof x === 'string').slice(0, 20) : [];
        if (t.msgCfg.perKind != null) t.msgCfg.perKind = !!t.msgCfg.perKind;
      }
    }
    if (t.taskCoachDo != null && !isObj(t.taskCoachDo)) delete t.taskCoachDo;
    if (isObj(t.taskCoachDo)) for (const k of Object.keys(t.taskCoachDo)) t.taskCoachDo[k] = Array.isArray(t.taskCoachDo[k]) ? t.taskCoachDo[k].filter((x) => typeof x === 'string').slice(0, 60) : [];
    if (t.schedule != null) {
      t.schedule = Array.isArray(t.schedule) ? t.schedule.filter((e) => isObj(e) && typeof e.date === 'string' && DATE.test(e.date)).slice(0, 600) : [];
      for (const e of t.schedule) {
        for (const k of ['time', 'meet']) if (e[k] != null && !(typeof e[k] === 'string' && (e[k] === '' || TIME.test(e[k])))) e[k] = '';
        capS(e, 'note', 500);
        for (const k of ['opponent', 'location', 'field', 'where']) capS(e, k, 200);
      }
    }
  }
  if (isObj(s.clubColors)) {
    for (const k of Object.keys(s.clubColors)) {
      const v = s.clubColors[k];
      if (!Array.isArray(v) || !v.length || !v.every((c) => typeof c === 'string' && SAFE_COLOR.test(c))) delete s.clubColors[k];
    }
  } else delete s.clubColors;
  s.matches = Array.isArray(s.matches) ? s.matches.filter((m) => isObj(m) && (m.events == null || Array.isArray(m.events))).slice(0, 1000) : [];
  for (const m of s.matches) if (Array.isArray(m.events)) m.events = m.events.filter(isObj);
  for (const m of s.matches) delete m.preStart; // beginpunt voor 'Stoppen' gaat niet mee in een back-up
  if (s.pinHash != null && !(typeof s.pinHash === 'string' && /^[0-9a-f]{64}$/.test(s.pinHash))) s.pinHash = null;
  return s;
}

// Vangnet: wat er stond vóór het terugzetten blijft bewaard, zodat je het ongedaan kunt maken
// (ook vanuit het herstelscherm als een back-up de app toch laat vastlopen).
const PREV = KEY + '-vorige';
export function importData(json) {
  if (typeof json !== 'string' || json.length > 25e6) throw new Error('Dit bestand is te groot voor een back-up.');
  let raw;
  try { raw = JSON.parse(json); } catch (e) { throw new Error('Dit bestand herken ik niet.'); }
  const s = cleanImport(raw);
  try { localStorage.setItem(PREV, JSON.stringify({ at: Date.now(), state })); } catch (e) { /* geen plek: dan zonder vangnet */ }
  state = s;
  writeNow();
  listeners.forEach((l) => l(state));
}
export function hasPrevious() {
  try { return !!localStorage.getItem(PREV); } catch (e) { return false; }
}
export function restorePrevious() {
  let prev = null;
  try { prev = JSON.parse(localStorage.getItem(PREV) || 'null'); } catch (e) { prev = null; }
  if (!prev || !isObj(prev.state) || !Array.isArray(prev.state.teams) || !prev.state.teams.length) return false;
  state = prev.state;
  writeNow();
  try { localStorage.removeItem(PREV); } catch (e) { /* niets */ }
  listeners.forEach((l) => l(state));
  return true;
}
// Ruwe opslag als bestand (herstelscherm): zo raak je niets kwijt, ook als de app niet meer opent.
export const rawSaved = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };

export async function hashPin(pin) {
  const data = new TextEncoder().encode('spabo:' + pin);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
