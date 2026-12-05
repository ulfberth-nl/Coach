import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam, uid, getState } from '../store.js';
import { dayCandidates } from '../speeldag.js';
import { DayCheckSheet } from './dagcheck.js';
import * as M from '../match.js';
import { Icon, Sheet, Seg, Switch, Confirm, toast, POS_COLORS, OpponentInput, ShieldColors, OppBadge } from '../ui.js';
import { TeamChip } from '../teamswitch.js';
import { todayISO, seasonOf, shiftSeason, seasonShort, seasonLabel, seasonStartDate } from '../season.js';
import { SeasonCard, NewSeasonSheet, seasonTarget } from '../newseason.js';
import { ZAAL_TASKS, tasksOf, setZaalwacht, setClubtaken, coachesOf, setBackupCoach, fillTasks, viewEntry, taskTally, duties, upcomingOf, openCount, hasNames, isCustom, slotsFor, wantOf, taskByKey, travelOf, isFollower, LUIK, groupOf } from '../taken.js';
import { TakenPlanner } from './takenplanner.js';

export { todayISO, seasonOf };
export { ZAAL_TASKS, tasksOf, setZaalwacht, setClubtaken, coachesOf, setBackupCoach };

// standaard verzamelen: een half uur voor aanvang
export function minus30(t) {
  if (!t || !/^\d{1,2}:\d{2}/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  const x = (h * 60 + m - 30 + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
}
// regel voor bericht, overzicht en agenda; aan maar nog niemand gekozen = gezocht
const coachLine = (team, e, sep = ', ') => {
  if (!e.backupCoach) return '';
  const n = coachesOf(e).map((id) => firstName(team, id));
  return n.length ? 'Backup coach: ' + (n.length > 1 ? n.join(sep) : n[0]) : 'Backup coach gezocht';
};
// voornaam, of de volledige naam als een andere speler dezelfde voornaam heeft
const firstName = (team, id) => {
  const p = team.players.find((x) => x.id === id);
  if (!p) return '?';
  const full = p.name || p.nick;
  const first = full.split(' ')[0];
  return team.players.some((q) => q.id !== id && (q.name || q.nick).split(' ')[0] === first) ? full : first;
};
// waar: in de zaal eigen of andere zaal, op het veld thuis of uit (e zoals viewEntry hem geeft)
export const whereOf = (e) => (e.zaal ? (travelOf(e) ? 'Andere zaal' : 'Eigen zaal') : travelOf(e) ? 'Uit' : 'Thuis');
// de wedstrijden van een speeldag (in het venster: e.games, anders uit het programma); null = gewone wedstrijd
export function gamesOf(team, e) {
  if (e.games) return e.games;
  if (!e.group) return null;
  return groupOf(team.schedule, e).map((g) => ({ id: g.id, opponent: g.opponent, time: g.time, home: g.home !== false }));
}
const vsLine = (team, g) => (g.home === false ? `${g.opponent || 'Tegenstander'} – ${team.name}` : `${team.name} – ${g.opponent || 'Tegenstander'}`);
// naam van de speeldag: het gekozen luik, anders volgens het aantal wedstrijden
const luikName = (e, games) => LUIK[e.luik] || LUIK[games.length + 1] || 'speeldag';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const longDate = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };

// Eerstvolgende wedstrijd uit het programma (vandaag of later, nog niet gespeeld)
export function nextScheduled(team, matches) {
  const today = todayISO();
  const played = new Set(matches.filter((m) => m.finished && m.scheduleId).map((m) => m.scheduleId));
  return (team.schedule || []).filter((e) => e.date >= today && !played.has(e.id))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0] || null;
}

export function buildMessage(team, raw) {
  const e = viewEntry(team, raw);
  const games = gamesOf(team, raw);
  const names = (ids) => { const n = (ids || []).filter(Boolean).map((id) => firstName(team, id)); return n.length > 1 ? n.slice(0, -1).join(', ') + ' en ' + n[n.length - 1] : n[0] || ''; };
  // *tekst* is vet in WhatsApp
  const lines = [games ? `*${team.name} · ${luikName(e, games)}*` : `*${vsLine(team, e)}*`, longDate(e.date)];
  if (games) { if (e.meet) lines.push('Verzamelen ' + e.meet); }
  else if (e.time || e.meet) lines.push(`${e.time ? 'Aanvang ' + e.time : ''}${e.time && e.meet ? ' · ' : ''}${e.meet ? (e.time ? 'verzamelen ' : 'Verzamelen ') + e.meet : ''}`);
  lines.push(`📍 ${whereOf(e)}${e.field ? ' · ' + e.field : ''}`);
  if (games) for (const g of games) lines.push(`🏑 ${g.time ? g.time + ' · ' : ''}${vsLine(team, g)}`);
  if (e.zaalwacht) lines.push('🏟️ Wij hebben zaalwacht');
  if (e.keeperId) lines.push(`🧤 Keeper: ${firstName(team, e.keeperId)}`);
  if (e.backupCoach) lines.push('📋 ' + coachLine(team, e, ' en '));
  if ((e.absent || []).length) lines.push(`🙋 Afgemeld: ${names(e.absent)}`);
  const tasks = tasksOf(e).filter((t) => (e.tasks && e.tasks[t.key] || []).filter(Boolean).length);
  if (tasks.length) {
    lines.push('', '*Taken*');
    for (const t of tasks) lines.push(`${t.emoji} ${t.label}: ${names(e.tasks[t.key])}`);
  }
  lines.push('', `Succes ${team.name}! 💪🧡💙`);
  return lines.join('\n');
}

// Overzicht van alle taken voor de groepsapp (WhatsApp kent geen tabellen): kort verhaaltje, per wedstrijd een blokje,
// onderaan per kind wanneer zijn ouders aan de beurt zijn (wens Raymond, v0.44.6), en hoe ruilen werkt
export function buildTaskOverview(team, entries, season) {
  const short = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const day = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '');
  const slots = (e, key) => (e.tasks && e.tasks[key]) || [];
  const out = [`*${team.name} · taken ${seasonLabel(season).replace('Seizoen ', 'seizoen ')}*`,
    'Hoi allemaal! 👋 Hieronder de taken voor de komende wedstrijden. We hebben ze zo eerlijk mogelijk verdeeld.'];
  const per = {};
  for (const raw of entries.filter((x) => !isFollower(x))) {
    const e = viewEntry(team, raw);
    const games = gamesOf(team, raw);
    out.push('', games
      ? `*${short(e.date)} · ${luikName(e, games)} (${whereOf(e).toLowerCase()})*`
      : `*${short(e.date)}${e.time ? ' · ' + e.time : ''} · ${e.opponent || 'Tegenstander'} (${whereOf(e).toLowerCase()})*`);
    if (games) out.push(games.map((g) => `${g.time ? g.time + ' ' : ''}${g.opponent || 'Tegenstander'}`).join(' · '));
    if (e.zaalwacht) out.push('🏟️ Zaalwacht');
    if (e.keeperId) out.push(`🧤 Keeper: ${firstName(team, e.keeperId)}`);
    if (e.backupCoach) out.push('📋 ' + coachLine(team, e));
    for (const t of tasksOf(e)) {
      const s = slots(e, t.key);
      if (!s.length) continue;
      const names = s.filter(Boolean).map((id) => firstName(team, id));
      const open = s.length - names.length;
      out.push(`${t.emoji} ${t.label}: ${names.concat(open ? [open > 1 ? open + '× nog open' : 'nog open'] : []).join(', ')}`);
    }
    // per kind per dag: '19 dec fluiten + rijden'
    for (const [id, key] of duties(e)) { const m = per[id] || (per[id] = new Map()); const d = day(e.date); m.set(d, (m.get(d) || []).concat([key === 'coach' ? 'backup coach' : taskByKey(key).short])); }
  }
  const kids = Object.keys(per).filter((id) => team.players.some((p) => p.id === id)).sort((a, b) => firstName(team, a).localeCompare(firstName(team, b), 'nl'));
  if (kids.length) {
    out.push('', '*Per kind*');
    for (const id of kids) out.push(`${firstName(team, id)}: ${Array.from(per[id]).map(([d, l]) => d + ' ' + l.join(' + ')).join(' · ')}`);
  }
  out.push('', '*Kun je niet?* Ruil zelf met een andere ouder en laat het de coach even weten. 🙏', 'Bedankt voor jullie hulp! 🧡💙');
  return out.join('\n');
}

// Agenda-bestand (.ics), op de telefoon gemaakt; tijden zonder tijdzone = lokale tijd
export function buildICS(team, entries) {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const fold = (line) => { const ch = Array.from(line); const parts = []; for (let i = 0; i < ch.length; i += 60) parts.push(ch.slice(i, i + 60).join('')); return parts.join('\r\n '); };
  const dt = (date, time) => date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
  const addMin = (time, min) => { const [h, m] = time.split(':').map(Number); const t = h * 60 + m + min; return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const dur = team.periods * team.periodMin + 15;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SpaBo Coach//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc('Hockey ' + team.name)];
  for (const raw of entries.filter((x) => !isFollower(x))) {
    const e = viewEntry(team, raw);
    // speeldag: één afspraak voor de hele dag, met de wedstrijden in de omschrijving
    const games = gamesOf(team, raw);
    const title = games ? `${team.name} ${luikName(e, games)}: ${games.map((g) => g.opponent || 'Tegenstander').join(', ')}` : vsLine(team, e);
    const times = games ? games.map((g) => g.time).filter(Boolean).sort() : [];
    const first = games ? times[0] : e.time, last = games ? times[times.length - 1] : e.time;
    const desc = (games ? games.map((g) => `${g.time ? g.time + ' ' : ''}${vsLine(team, g)}`) : [e.time ? 'Aanvang ' + e.time : '']).concat([e.meet ? 'Verzamelen ' + e.meet : '', e.zaalwacht ? 'Zaalwacht' : '', e.keeperId ? 'Keeper: ' + firstName(team, e.keeperId) : '', coachLine(team, e)])
      .concat(tasksOf(e).map((t) => { const l = ((e.tasks && e.tasks[t.key]) || []).filter(Boolean).map((id) => firstName(team, id)).join(', '); return l ? `${t.label}: ${l}` : ''; })).filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', 'UID:' + e.id + '@spabo-coach', 'DTSTAMP:' + stamp);
    const start = e.meet || first;
    if (start) { lines.push('DTSTART:' + dt(e.date, start), 'DTEND:' + dt(e.date, addMin(last || start, dur))); }
    else { const d = e.date.replace(/-/g, ''); lines.push('DTSTART;VALUE=DATE:' + d); }
    lines.push(fold('SUMMARY:' + esc('🏑 ' + title)), fold('LOCATION:' + esc(whereOf(e) + (e.field ? ', ' + e.field : ''))), fold('DESCRIPTION:' + esc(desc)), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export async function shareFile(name, text, type) {
  const file = new File([text], name, { type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (err) { if (err && err.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function copyText(text, what = 'Bericht gekopieerd · plak het in de teamapp') {
  try { await navigator.clipboard.writeText(text); toast(what); return true; }
  catch (e) { return false; }
}

export function Seizoen({ state }) {
  const team = activeTeam(state);
  const [edit, setEdit] = useState(null);
  const schedAll = team.schedule || [];
  const seasonOfMatch = (m) => m.season || (schedAll.find((e) => e.id === m.scheduleId) || {}).season || seasonOf(m.date);
  const seasonOfEntry = (e) => e.season || seasonOf(e.date);
  const allFinished = state.matches.filter((m) => m.teamId === team.id && m.finished);
  const current = seasonOf(todayISO());
  // vanaf mei staat het komende seizoen er ook bij: dan wordt ingedeeld en kun je vooruit plannen
  const month = Number(todayISO().slice(5, 7));
  const home = team.season && team.season > current ? team.season : current;
  const extra = [current, home].concat(month >= 5 && month <= 7 && !team.archived ? [shiftSeason(current, 1)] : []);
  const seasons = Array.from(new Set(extra.concat(schedAll.map(seasonOfEntry), allFinished.map(seasonOfMatch)))).sort().reverse();
  const tag = (s) => (s === current ? '' : s > current ? 'komend' : 'archief');
  const start = team.archived && team.season ? team.season : home;
  const [pick, setSeason] = useState(start);
  // ander team gekozen: begin bij zijn eigen seizoen
  const seen = useRef(team.id);
  useEffect(() => { if (seen.current !== team.id) { seen.current = team.id; setSeason(start); } }, [team.id]);
  const [prep, setPrep] = useState(false);
  // ander team gekozen zonder dit seizoen: terug naar het huidige
  const season = seasons.indexOf(pick) !== -1 ? pick : start;
  const finished = allFinished.filter((m) => seasonOfMatch(m) === season);
  const data = useMemo(() => {
    const per = {};
    let w = 0, g = 0, l = 0, gf = 0, ga = 0;
    const res = {};
    for (const m of finished) {
      const s = M.summary(m, team);
      res[m.id] = s;
      gf += s.score.us; ga += s.score.them;
      if (s.score.us > s.score.them) w++; else if (s.score.us === s.score.them) g++; else l++;
      for (const id of m.present) {
        const p = per[id] || (per[id] = { matches: 0, sec: 0, goals: 0, keeper: 0, lt: { A: 0, M: 0, V: 0 } });
        p.matches += 1;
        const isK = id === m.keeperId;
        p.sec += (s.state.played[id] || 0) + (isK && team.rules.keeperCounts && s.lineTime[id] ? s.lineTime[id].K : 0);
        p.goals += s.goals[id] || 0;
        if (isK) p.keeper += 1;
        if (s.lineTime[id]) for (const k of ['A', 'M', 'V']) p.lt[k] += s.lineTime[id][k];
      }
    }
    return { per, res, w, g, l, gf, ga };
  }, [state.matches, team, season]);

  // programma: nog te spelen, dichtstbij eerst (niet gespeelde wedstrijden uit het verleden onderaan)
  const today = todayISO();
  const schedule = schedAll.filter((e) => seasonOfEntry(e) === season);
  const playedIds = new Set(allFinished.map((m) => m.scheduleId).filter(Boolean));
  const asc = (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '');
  const groupOpen = new Set(schedule.filter((e) => e.group && !playedIds.has(e.id)).map((e) => e.group));
  const open = schedule.filter((e) => !isFollower(e) && (e.group ? groupOpen.has(e.group) : !playedIds.has(e.id)));
  const upcoming = open.filter((e) => e.date >= today).sort(asc).concat(open.filter((e) => e.date < today).sort((a, b) => asc(b, a)));
  // wedstrijd of speeldag openen in het venster (speeldag: de eerste wedstrijd met alle wedstrijden erbij)
  const openEntry = (e) => { const lead = e.group ? groupOf(team.schedule, e)[0] : e; const v = viewEntry(team, lead); const games = gamesOf(team, lead); return games ? { ...v, games } : v; };
  // uitslagen: nieuwste eerst
  const results = finished.slice().sort((a, b) => asc(b, a));
  const [moreP, setMoreP] = useState(false);
  const [moreR, setMoreR] = useState(false);
  const [openRes, setOpenRes] = useState(null);
  const SHOW = 4;
  // ander seizoen gekozen: begin bij de start van dat seizoen in plaats van vandaag
  const newEntry = () => setEdit(viewEntry(team, { id: null, opponent: '', home: true, date: season === current ? todayISO() : seasonStartDate(season), time: '', meet: '', field: '', season, keeperId: '', absent: [], tasks: {}, custom: false }));
  const [plan, setPlan] = useState(false);
  // na het opslaan van een wedstrijd: staan er die dag meer wedstrijden? Dan vragen of het een speeldag is
  const [check, setCheck] = useState(null);
  const afterSave = (it) => {
    if (!it || it.group) return;
    const st = getState();
    const t = st.teams.find((x) => x.id === team.id);
    if (t && dayCandidates(t, st.matches, it.date).some((c) => c.date === it.date)) setTimeout(() => setCheck([{ teamId: team.id, date: it.date }]), 450);
  };
  const openTasks = openCount(team, upcomingOf(team, season, playedIds));

  const players = team.players.filter((p) => !p.guest && (data.per[p.id] || p.active !== false));
  const avgs = players.map((p) => (data.per[p.id] && data.per[p.id].matches ? data.per[p.id].sec / data.per[p.id].matches : 0));
  const maxAvg = Math.max(1, ...avgs);

  const dateBadge = (iso) => { const d = new Date(iso + 'T12:00:00'); return html`<span class="mdate"><b>${d.getDate()}</b><span>${d.toLocaleDateString('nl-NL', { month: 'short' }).replace('.', '')}</span></span>`; };
  const planRow = (e) => {
    const v = viewEntry(team, e);
    const games = gamesOf(team, e);
    const name = games ? `${cap(luikName(e, games))}: ${games.map((g) => g.opponent || 'Tegenstander').join(', ')}` : e.opponent || 'Tegenstander';
    const time = games ? games.map((g) => g.time).filter(Boolean).sort()[0] : e.time;
    const slots = tasksOf(v).reduce((a, t) => a + (v.tasks[t.key] || []).length, 0);
    const taskCount = tasksOf(v).reduce((a, t) => a + (v.tasks[t.key] || []).filter(Boolean).length, 0);
    return html`<div class=${'mrow' + (e.date < today ? ' stale' : '')} key=${e.id}>
      ${dateBadge(e.date)}
      <button type="button" class="mmain" onClick=${() => setEdit(openEntry(e))}>
        <span class="mname"><${OppBadge} name=${games ? games[0].opponent : e.opponent} size=${22} /> ${name}</span>
        <span class="msub">${whereOf(v)}${time ? ' · ' + time : ''}${e.field ? ' · ' + e.field : ''}${e.zaalwacht ? ' · zaalwacht' : ''}${e.clubtaken ? ' · bardienst' : ''}${e.backupCoach ? ' · backup coach' : ''}${e.date < today ? ' · niet gespeeld' : !slots ? '' : taskCount === slots ? ` · ${taskCount} ${taskCount === 1 ? 'taak' : 'taken'}` : taskCount ? ` · ${taskCount} van ${slots} taken` : ' · taken nog open'}</span>
      </button>
      <button type="button" class="iconbtn" aria-label="Bericht kopiëren" onClick=${() => copyText(buildMessage(team, e)).then((ok) => { if (!ok) setEdit({ ...openEntry(e), showText: true }); })}><${Icon} name="copy" size=${20} /></button>
    </div>`;
  };
  // uitslag met uitklapbare details: wie scoorde, wie speelde hoe lang en waar
  const resultRow = (m) => {
    const s = data.res[m.id];
    const res = s.score.us > s.score.them ? 'win' : s.score.us === s.score.them ? 'draw' : 'loss';
    const isOpen = openRes === m.id;
    const scorers = Object.keys(s.goals || {}).filter((id) => s.goals[id] > 0).sort((a, b) => s.goals[b] - s.goals[a]);
    const unknown = s.score.us - scorers.reduce((a, id) => a + s.goals[id], 0);
    // keeper: tijd in het doel telt hier mee als speeltijd (groen)
    const ltOf = (id) => { const lt = { A: 0, M: 0, V: 0, K: 0, ...((s.lineTime && s.lineTime[id]) || {}) }; if (id === m.keeperId && !lt.K && !(s.state.played[id] > 0)) lt.K = s.T || 0; return lt; };
    const timeOf = (id) => (s.state.played[id] || 0) + (s.state.played[id] > 0 ? 0 : ltOf(id).K);
    const present = m.present.slice().sort((a, b) => timeOf(b) - timeOf(a));
    const maxP = Math.max(1, ...present.map(timeOf));
    const nick = (id) => M.nickOf(team, id);
    return html`<div class=${'resrow' + (isOpen ? ' open' : '')} key=${m.id}>
      <button type="button" class="mrow resmain" aria-expanded=${isOpen ? 'true' : 'false'} onClick=${() => setOpenRes(isOpen ? null : m.id)}>
        ${dateBadge(m.date)}
        <span class="mmain">
          <span class="mname"><${OppBadge} name=${m.opponent} size=${22} /> ${m.opponent || 'Tegenstander'}</span>
          <span class="msub">${scorers.length ? scorers.map((id) => nick(id) + (s.goals[id] > 1 ? ' ' + s.goals[id] + '×' : '')).join(', ') : s.score.us ? 'doelpunten zonder naam' : 'geen doelpunten'}</span>
        </span>
        <span class=${'mscore ' + res} data-hero=${'m-' + m.id}>${s.score.us} : ${s.score.them}</span>
      </button>
      <div class=${'collapse' + (isOpen ? ' open' : '')}><div>
        <div class="resdetail">
          <div class="resgoals">
            <span class="label">Doelpunten</span>
            <div class="wrap">${scorers.map((id) => html`<span class="goalchip">${nick(id)}${s.goals[id] > 1 ? html` <b>${s.goals[id]}×</b>` : ''}</span>`)}
              ${unknown > 0 && html`<span class="goalchip muted">onbekend${unknown > 1 ? ' ' + unknown + '×' : ''}</span>`}
              ${!s.score.us && html`<span class="small">Geen doelpunten van ons</span>`}</div>
          </div>
          <span class="label">Speeltijd en posities</span>
          ${present.map((id) => {
            const lt = ltOf(id);
            const tot = lt.A + lt.M + lt.V + lt.K || 1;
            const p = timeOf(id);
            return html`<div class="prow res">
              <span class="pname">${nick(id)}${id === m.keeperId ? html`<span class="kbadge">K</span>` : ''}</span>
              <span class="pbar"><span style=${`width:${(p / maxP) * 100}%`}>
                ${['A', 'M', 'V', 'K'].map((k) => (lt[k] ? html`<i style=${`flex:${lt[k] / tot} 1 0;background:${k === 'K' ? '#14652A' : POS_COLORS[k]}`}></i>` : null))}
              </span></span>
              <span class="pnum num">${M.mins(p)}′</span>
              <span class=${'pchip' + (s.goals[id] ? ' on' : '')}>${s.goals[id] || 0}</span>
            </div>`;
          })}
          <a class="btn plain block" style="min-height:44px;margin-top:6px" href=${'#/afloop/' + m.id}>Volledig overzicht</a>
        </div>
      </div></div>
    </div>`;
  };

  return html`<main class="screen with-tabs">
    <div class="topbar"><${TeamChip} team=${team} state=${state} /></div>
    <div class="szn-title">
      <h1 class="h1">Seizoen</h1>
      <label class=${'szn-chip' + (tag(season) === 'archief' ? ' old' : tag(season) === 'komend' ? ' next' : '')}>
        <span>${seasonShort(season)}${tag(season) ? ' · ' + tag(season) : ''}</span>
        <span class="szn-chev" aria-hidden="true"><${Icon} name="chev" size=${14} /></span>
        <select aria-label="Seizoen kiezen" value=${season} onChange=${(e) => setSeason(e.target.value)}>
          ${seasons.map((s) => html`<option value=${s}>${seasonLabel(s)}${tag(s) ? ' (' + tag(s) + ')' : ''}</option>`)}
        </select>
      </label>
    </div>

    <${SeasonCard} team=${team} state=${state} />

    <section class="kpis">
      <div><b class="num">${finished.length}</b><span>gespeeld</span></div>
      <div><b class="num"><span style="color:var(--tx-green-7) !important">${data.w}</span>-${data.g}-<span style="color:#E08A00 !important">${data.l}</span></b><span>w-g-v</span></div>
      <div><b class="num">${data.gf}–${data.ga}</b><span>doelpunten</span></div>
    </section>

    <section class="card" style="gap:4px">
      <span class="h2">Programma</span>
      ${schedule.length > 0 && html`<div class="row" style="margin:4px 0 6px">
        <button type="button" class=${'btn grow ' + (openTasks ? 'soft' : 'plain')} style="min-height:40px;font-size:14px" onClick=${() => setPlan(true)}><${Icon} name="team" size=${16} /> Taken verdelen${openTasks ? html` <span class="tp-badge">${openTasks}</span>` : ''}</button>
        <button type="button" class="btn plain grow" style="min-height:40px;font-size:14px" onClick=${() => shareFile(`hockey-${team.name.replace(/[^A-Za-z0-9]+/g, '-')}-${season}.ics`, buildICS(team, schedule.slice().sort((a, b) => a.date.localeCompare(b.date))), 'text/calendar')}><${Icon} name="calendar" size=${16} /> Agenda</button>
      </div>`}
      ${!upcoming.length && html`<span class="sub">Geen wedstrijden meer gepland.</span>`}
      ${(moreP ? upcoming : upcoming.slice(0, SHOW)).map(planRow)}
      ${upcoming.length > SHOW && html`<button type="button" class="morebtn" onClick=${() => setMoreP(!moreP)}>${moreP ? 'Minder tonen' : `Laat meer zien… (${upcoming.length - SHOW})`}</button>`}
      <button type="button" class="addtile" onClick=${newEntry}><${Icon} name="plus" size=${20} /> Wedstrijd toevoegen</button>
    </section>

    <section class="card" style="gap:4px">
      <span class="h2">Uitslagen</span>
      ${!results.length && html`<span class="sub">Nog geen gespeelde wedstrijden dit seizoen.</span>`}
      ${(moreR ? results : results.slice(0, SHOW)).map(resultRow)}
      ${results.length > SHOW && html`<button type="button" class="morebtn" onClick=${() => setMoreR(!moreR)}>${moreR ? 'Minder tonen' : `Laat meer zien… (${results.length - SHOW})`}</button>`}
    </section>

    <section class="card" style="gap:2px">
      <div class="between"><span class="h2">Spelers</span>${results.length > 0 && html`<span class="small">gem. min · goals · keeper</span>`}</div>
      ${!results.length && html`<span class="sub">Na de eerste wedstrijd zie je hier per speler de speeltijd, posities, goals en keepbeurten.</span>`}
      ${results.length > 0 && players.map((p) => {
        const d = data.per[p.id] || { matches: 0, sec: 0, goals: 0, keeper: 0, lt: { A: 0, M: 0, V: 0 } };
        const avg = d.matches ? d.sec / d.matches : 0;
        const tot = d.lt.A + d.lt.M + d.lt.V || 1;
        return html`<div class="prow">
          <span class="pname">${p.nick || p.name}<span class="small">${d.matches}×</span></span>
          <span class="pbar" title="gemiddelde speeltijd, gekleurd naar positie">
            <span style=${`width:${(avg / maxAvg) * 100}%`}>
              ${['A', 'M', 'V'].map((k) => html`<i style=${`flex:${d.lt[k] / tot} 1 0;background:${POS_COLORS[k]}`}></i>`)}
            </span>
          </span>
          <span class="pnum num">${M.mins(avg)}′</span>
          <span class=${'pchip' + (d.goals ? ' on' : '')}>${d.goals}</span>
          <span class=${'pchip k' + (d.keeper ? ' on' : '')}>${d.keeper}</span>
        </div>`;
      })}
      ${results.length > 0 && html`<div class="legend" style="margin-top:6px"><span><i style="background:var(--pos-A)"></i>Achter</span><span><i style="background:var(--pos-M)"></i>Midden</span><span><i style="background:var(--pos-V)"></i>Voor</span></div>`}
    </section>

    ${!team.demo && !team.archived && html`<button type="button" class="link" style="align-self:center" onClick=${() => setPrep(true)}>${seasonTarget(team) === current ? 'Nieuw seizoen instellen' : 'Volgend seizoen voorbereiden'}</button>`}

    ${edit && html`<${ScheduleSheet} team=${team} matches=${state.matches} entry=${edit} onClose=${() => setEdit(null)} onSaved=${afterSave} />`}
    ${check && !edit && html`<${DayCheckSheet} state=${state} items=${check} onClose=${() => setCheck(null)} />`}
    ${plan && html`<${TakenPlanner} team=${team} matches=${state.matches} season=${season} onClose=${() => setPlan(false)} />`}
    ${prep && html`<${NewSeasonSheet} team=${team} state=${state} onClose=${() => setPrep(false)} />`}
  </main>`;
}

// hoe vaak iemand dit seizoen keepte (programma en losse wedstrijden)
export function keeperCounts(team, matches, e) {
  const c = {};
  for (const x of team.schedule || []) if (x.id !== e.id && x.keeperId && seasonOf(x.date) === seasonOf(e.date)) c[x.keeperId] = (c[x.keeperId] || 0) + 1;
  for (const m of matches) if (m.teamId === team.id && m.finished && m.keeperId && !m.scheduleId && seasonOf(m.date) === seasonOf(e.date)) c[m.keeperId] = (c[m.keeperId] || 0) + 1;
  return c;
}
// lege plekken eerlijk vullen: keeper (als die nog niet gekozen is), dan de taken, met hetzelfde rekenwerk als de
// takenplanner (js/taken.js): wie dit seizoen de minste taken heeft eerst, één taak per ouder per wedstrijd,
// niet voor afgemelde spelers, niet als je die taak niet doet; een backup coach kies je zelf en krijgt er geen taak bij
export function fairTasks(team, matches, e) {
  const active = team.players.filter((p) => p.active !== false);
  const absent = e.absent || [];
  let keeperId = e.keeperId;
  if (team.keeper && !keeperId) {
    const kc = keeperCounts(team, matches, e);
    const pool = active.filter((p) => absent.indexOf(p.id) === -1);
    const wants = pool.filter((p) => p.main === 'K' || (p.prefs || []).indexOf('K') !== -1);
    const pick = (wants.length ? wants : pool).slice().sort((a, b) => (kc[a.id] || 0) - (kc[b.id] || 0))[0];
    keeperId = pick ? pick.id : '';
  }
  const id = e.id || '__nieuw';
  const season = e.season || seasonOf(e.date);
  const others = (team.schedule || []).filter((x) => x.id !== e.id);
  const filled = fillTasks(team, others.concat([{ ...e, id }]), [id], season).find((x) => x.id === id);
  return { ...e, tasks: filled.tasks, keeperId };
}

function ScheduleSheet({ team, matches, entry, onClose, onSaved = null }) {
  const [e, setE] = useState(entry);
  const [confirm, setConfirm] = useState(false);
  const [showText, setShowText] = useState(!!entry.showText);
  const set = (k, v) => setE((x) => ({ ...x, [k]: v }));
  const active = team.players.filter((p) => p.active !== false);
  // aantal plekken zelf aangepast: deze wedstrijd volgt dan niet meer de standaard voor thuis/uit
  const setCount = (key, n) => setE((x) => {
    const cur = ((x.tasks || {})[key] || []).slice(0, n);
    while (cur.length < n) cur.push('');
    return { ...x, custom: true, tasks: { ...(x.tasks || {}), [key]: cur } };
  });
  // na een wijziging in waar je speelt: plekken volgens de standaard (zolang niemand is ingevuld), rijden erbij als dat nodig is
  const relayout = (y) => {
    if (!isCustom(y) && !hasNames(y)) return { ...y, tasks: slotsFor(team, y) };
    const n = wantOf(team, y).rijden;
    if (travelOf(y) && n && !((y.tasks || {}).rijden || []).length) return { ...y, tasks: { ...(y.tasks || {}), rijden: Array.from({ length: n }, () => '') } };
    return y;
  };
  const games = e.games || null;
  // veld, één wedstrijd: thuis/uit is ook waar je speelt
  const setHome = (v) => setE((x) => relayout({ ...x, home: v === 'thuis' }));
  // zaal: thuisteam of uitteam in het schema staat los van de zaal (waar blijft staan)
  const setTeamSide = (v) => setE((x) => ({ ...x, elders: travelOf(x), home: v === 'thuis' }));
  const setWhere = (v) => setE((x) => relayout({ ...x, elders: v === 'elders' }));
  // speeldag: drie-, vier- of vijfluik = 2, 3 of 4 wedstrijden op één dag, taken één keer
  const setLuik = (n) => setE((x) => {
    if (n === 2) {
      if (!x.games) return x;
      const g = x.games[0] || {};
      const y = { ...x, opponent: g.opponent || '', time: g.time || '', home: g.home !== false };
      delete y.games; delete y.luik;
      return y;
    }
    // het aantal wedstrijden volgt het luik (2, 3 of 4), maar ingevulde wedstrijden blijven staan; zelf aanpassen kan
    const g = (x.games || [{ id: x.id || null, opponent: x.opponent || '', time: x.time || '', home: x.home !== false }]).slice();
    while (g.length < n - 1) g.push({ id: null, opponent: '', time: '', home: true });
    while (g.length > n - 1 && !(g[g.length - 1].opponent || '').trim() && !g[g.length - 1].time) g.pop();
    return { ...x, games: g, luik: n, elders: travelOf(x) };
  });
  const addGame = () => setE((x) => ({ ...x, games: x.games.concat([{ id: null, opponent: '', time: '', home: true }]) }));
  const dropGame = (i) => setE((x) => ({ ...x, games: x.games.filter((_, j) => j !== i) }));
  const setGame = (i, k, v) => setE((x) => {
    const g = x.games.map((y, j) => (j === i ? { ...y, [k]: v } : y));
    let meet = x.meet;
    if (k === 'time') {
      const first = (list) => list.map((y) => y.time).filter(Boolean).sort()[0] || '';
      if (first(g) && (!x.meet || x.meet === minus30(first(x.games)))) meet = minus30(first(g));
    }
    return { ...x, games: g, meet };
  });
  // rijden: iemand rijdt deze keer niet (geen auto, alleen heen…); Eerlijk verdelen slaat hem dan over
  const noDrive = e.noDrive || [];
  const skipDrive = (i, id) => setE((x) => { const r = ((x.tasks || {}).rijden || []).slice(); r[i] = ''; return { ...x, noDrive: (x.noDrive || []).filter((y) => y !== id).concat([id]), tasks: { ...(x.tasks || {}), rijden: r } }; });
  const undoDrive = (id) => setE((x) => ({ ...x, noDrive: (x.noDrive || []).filter((y) => y !== id) }));
  const setSlot = (key, i, id) => setE((x) => {
    const cur = ((x.tasks || {})[key] || []).slice();
    cur[i] = id;
    return { ...x, tasks: { ...(x.tasks || {}), [key]: cur } };
  });
  const absent = e.absent || [];
  const coaches = e.coaches || [];
  const setCoaches = (fn) => setE((x) => ({ ...x, coaches: fn((x.coaches || []).slice()) }));
  const toggleAbsent = (id) => setE((x) => { const a = x.absent || []; return { ...x, absent: a.indexOf(id) !== -1 ? a.filter((y) => y !== id) : a.concat([id]), keeperId: x.keeperId === id ? '' : x.keeperId }; });
  const keeperCount = keeperCounts(team, matches, e);
  const onDate = (ev) => { const v = ev.target.value; setE((x) => (x.date === v ? x : { ...x, date: v, season: !x.season || x.season === seasonOf(x.date) ? seasonOf(v) : x.season })); };
  const onTime = (ev) => { const v = ev.target.value; setE((x) => (x.time === v ? x : { ...x, time: v, meet: v && (!x.meet || x.meet === minus30(x.time)) ? minus30(v) : x.meet })); };
  const fairFill = () => setE(fairTasks(team, matches, e));
  // opslaan; een speeldag wordt één programma-item per wedstrijd (op tijd), met de taken bij de eerste
  const save = (close = true) => {
    const base = { ...e, field: (e.field || '').trim(), season: e.season || seasonOf(e.date) };
    delete base.showText;
    // andere dag: opnieuw vragen of het een speeldag is
    if (entry.date !== base.date) delete base.solo;
    let items = [];
    update((d) => {
      const t = activeTeam(d);
      t.schedule = t.schedule || [];
      const old = e.group ? t.schedule.filter((x) => x.group === e.group).map((x) => x.id) : [];
      if (base.games) {
        const gid = base.group || uid();
        const n = base.games.length + 1;
        const order = base.games.map((g, i) => ({ g, i })).sort((a, b) => (a.g.time || '99:99').localeCompare(b.g.time || '99:99') || a.i - b.i).map((x) => x.g);
        const shared = { ...base };
        const own = ['tasks', 'custom', 'zaalwacht', 'clubtaken', 'backupCoach', 'coaches', 'noDrive'];
        for (const k of ['games', 'opponent', 'time', 'home', 'id', 'gi'].concat(own)) delete shared[k];
        const lead = {};
        for (const k of own) if (base[k] !== undefined) lead[k] = base[k];
        items = order.map((g, k) => ({ ...shared, group: gid, luik: n, gi: k, id: g.id || (k === 0 && base.id) || uid(), opponent: (g.opponent || '').trim(), time: g.time || '', home: g.home !== false,
          ...(k === 0 ? lead : { tasks: {}, custom: true }) }));
      } else {
        const one = { ...base, opponent: (base.opponent || '').trim(), id: base.id || uid() };
        delete one.group; delete one.gi; delete one.luik;
        items = [one];
      }
      const gone = new Set(items.map((x) => x.id).concat(old));
      t.schedule = t.schedule.filter((x) => !gone.has(x.id)).concat(items);
      // een klaargezette (nog niet begonnen) wedstrijd voor dit programma-item meenemen
      const m = d.matches.find((x) => x.id === d.currentMatchId);
      const it = m && !m.started && items.find((x) => x.id === m.scheduleId);
      if (it) Object.assign(m, { opponent: it.opponent, date: it.date, time: it.time, field: it.field, meet: it.meet, home: it.home });
    });
    if (close) { toast('Opgeslagen'); onClose(); }
    if (onSaved) onSaved(items[0]);
    const lead = { ...base, ...items[0] };
    return base.games ? { ...lead, games: items.map((g) => ({ id: g.id, opponent: g.opponent, time: g.time, home: g.home })) } : lead;
  };
  const copy = async () => {
    const saved = save(false);
    setE(saved);
    const ok = await copyText(buildMessage(team, saved));
    if (!ok) setShowText(true);
  };
  const tasks = e.tasks || {};
  const [counts, setCounts] = useState(false);
  const nameOf = (id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  // keuzelijst met het aantal taken dit seizoen, zodat je ziet wie aan de beurt is
  const load = taskTally(team, e.season || seasonOf(e.date), e.id);
  const opt = (p) => html`<option value=${p.id}>${p.name || p.nick} · ${load[p.id] || 0}×</option>`;
  const own = tasksOf(e);
  const rows = own.filter((t) => (tasks[t.key] || []).length);
  const none = own.filter((t) => !(tasks[t.key] || []).length);
  // vervanger voor één plek (de rest even als bezet), met hetzelfde rekenwerk als Eerlijk verdelen
  const suggest = (key, i) => {
    const t2 = {};
    for (const t of own) t2[t.key] = (tasks[t.key] || []).map((id, j) => (t.key === key && j === i ? '' : id || '#'));
    return fairTasks(team, matches, { ...e, tasks: t2, keeperId: e.keeperId || '#' }).tasks[key][i];
  };
  const slotRow = (t, i, id) => {
    const warn = id && absent.indexOf(id) !== -1;
    const alt = warn ? suggest(t.key, i) : '';
    return html`<div class="col" style="gap:4px" key=${t.key + i}>
      <div class="trow"><span class="tlab">${i === 0 ? html`${t.emoji} ${t.label}` : ''}</span>
        <select class=${'input tsel' + (warn ? ' warn' : '')} aria-label=${t.label + ' ' + (i + 1)} value=${id || ''} onChange=${(ev) => setSlot(t.key, i, ev.target.value)}>
          <option value="">Nog open</option>
          ${active.map(opt)}
        </select>
        ${t.key === 'rijden' && id && html`<button type="button" class="iconbtn tnodrive" aria-label=${nameOf(id) + ' rijdt deze keer niet'} onClick=${() => skipDrive(i, id)}><${Icon} name="x" size=${16} /></button>`}</div>
      ${warn && html`<div class="twarn"><span>${nameOf(id)} is afgemeld</span>${alt && html`<button type="button" class="chip tp-chip" onClick=${() => setSlot(t.key, i, alt)}>Vervang door ${nameOf(alt)}</button>`}</div>`}
    </div>`;
  };
  // wegtikken of omlaag vegen bewaart wat je invulde (een lege nieuwe wedstrijd verdwijnt gewoon)
  const keep = useRef(false);
  const dismiss = () => {
    const a = { ...e }, b = { ...entry };
    delete a.showText; delete b.showText;
    if (JSON.stringify(a) === JSON.stringify(b)) return true;
    if (!e.id && !(games ? games.some((g) => (g.opponent || '').trim()) : (e.opponent || '').trim())) return true;
    keep.current = true;
    return true;
  };
  return html`<${Sheet} onClose=${() => (keep.current ? save(true) : onClose())} onDismiss=${dismiss} label="Wedstrijd">
    <span class="h2" style="font-size:22px">${games ? cap(luikName(e, games)) : e.id ? 'Wedstrijd' : 'Nieuwe wedstrijd'}</span>
    <${Seg} label="Wedstrijd of speeldag" value=${games ? e.luik || games.length + 1 : 2} onChange=${setLuik} options=${[[2, 'Wedstrijd'], [3, 'Drieluik'], [4, 'Vierluik'], [5, 'Vijfluik']]} />
    ${!games && html`<div class="col"><label class="label" for="s-opp">Tegenstander</label><${OpponentInput} id="s-opp" value=${e.opponent || ''} onChange=${(v) => set('opponent', v)} /></div>
      ${(e.opponent || '').trim() && html`<${ShieldColors} name=${e.opponent} />`}`}
    ${!games && !e.zaal && html`<${Seg} label="Thuis of uit" value=${e.home === false ? 'uit' : 'thuis'} onChange=${setHome} options=${[['thuis', 'Thuis'], ['uit', 'Uit']]} />`}
    ${!games && e.zaal && html`<div class="col"><span class="label">In het schema</span>
      <${Seg} label="Thuisteam of uitteam" value=${e.home === false ? 'uit' : 'thuis'} onChange=${setTeamSide} options=${[['thuis', 'Thuisteam'], ['uit', 'Uitteam']]} /></div>`}
    ${(games || e.zaal) && html`<div class="col"><span class="label">Waar spelen jullie?</span>
      <${Seg} label="Waar" value=${travelOf(e) ? 'elders' : 'eigen'} onChange=${setWhere} options=${e.zaal ? [['eigen', 'Eigen zaal'], ['elders', 'Andere zaal']] : [['eigen', 'Eigen club'], ['elders', 'Andere club']]} /></div>`}
    ${games && games.map((g, i) => html`<div class="taskblock" key=${'g' + i}>
      <div class="between"><span class="t" style="font-weight:800">Wedstrijd ${i + 1}</span>
        ${games.length > 2 && html`<button type="button" class="link" style="min-height:32px" onClick=${() => dropGame(i)}>Weghalen</button>`}</div>
      <div class="row">
        <div class="col" style="width:118px"><label class="label" for=${'g-time' + i}>Aanvang</label><input id=${'g-time' + i} type="time" class="input" value=${g.time || ''} onInput=${(ev) => setGame(i, 'time', ev.target.value)} onChange=${(ev) => setGame(i, 'time', ev.target.value)} /></div>
        <div class="col grow" style="min-width:0"><label class="label" for=${'g-opp' + i}>Tegenstander</label><${OpponentInput} id=${'g-opp' + i} value=${g.opponent || ''} onChange=${(v) => setGame(i, 'opponent', v)} /></div>
      </div>
      <${Seg} small label=${'Wedstrijd ' + (i + 1) + ': thuisteam of uitteam'} value=${g.home === false ? 'uit' : 'thuis'} onChange=${(v) => setGame(i, 'home', v === 'thuis')} options=${[['thuis', 'Thuisteam'], ['uit', 'Uitteam']]} />
    </div>`)}
    ${games && games.length < 4 && html`<button type="button" class="addtile" style="min-height:44px;margin-top:0" onClick=${addGame}><${Icon} name="plus" size=${18} /> Wedstrijd toevoegen aan deze dag</button>`}
    <div class="col"><label class="label" for="s-season">Seizoen</label>
      <select id="s-season" class="input" value=${e.season || seasonOf(e.date)} onChange=${(ev) => set('season', ev.target.value)}>
        ${[-1, 0, 1].map((n) => shiftSeason(seasonOf(todayISO()), n)).concat(e.season ? [e.season] : []).filter((v, i, a) => a.indexOf(v) === i).sort().map((s) => html`<option value=${s}>${seasonLabel(s)}</option>`)}
      </select></div>
    <div class="row">
      <div class="col grow"><label class="label" for="s-date">Datum</label><input id="s-date" type="date" class="input" value=${e.date} onInput=${onDate} onChange=${onDate} /></div>
      ${!games && html`<div class="col" style="width:118px"><label class="label" for="s-time">Aanvang</label><input id="s-time" type="time" class="input" value=${e.time} onInput=${onTime} onChange=${onTime} /></div>`}
    </div>
    <div class="row">
      <div class="col" style="width:118px"><label class="label" for="s-meet">Verzamelen</label><input id="s-meet" type="time" class="input" value=${e.meet} onInput=${(ev) => set('meet', ev.target.value)} onChange=${(ev) => set('meet', ev.target.value)} /></div>
      <div class="col grow"><label class="label" for="s-field">Veld / locatie</label><input id="s-field" class="input" value=${e.field} placeholder="Bijv. veld 3" onInput=${(ev) => set('field', ev.target.value)} /></div>
    </div>

    <span class="h2 sheet-sec">Spelers</span>
    <div class="col">
      <span class="label">Wie is er niet? ${absent.length ? `(${absent.length})` : ''}</span>
      <div class="wrap">${active.map((p) => html`<button type="button" class="chip warm" aria-pressed=${absent.indexOf(p.id) !== -1 ? 'true' : 'false'} onClick=${() => toggleAbsent(p.id)}>${p.nick || p.name}</button>`)}</div>
    </div>
    ${team.keeper && html`<div class="col">
      <label class="label" for="s-keeper">Keeper</label>
      <select id="s-keeper" class="input" value=${e.keeperId || ''} onChange=${(ev) => set('keeperId', ev.target.value)}>
        <option value="">Nog niet gekozen</option>
        ${active.filter((p) => absent.indexOf(p.id) === -1).map((p) => html`<option value=${p.id}>${p.nick || p.name} · ${keeperCount[p.id] || 0}× dit seizoen</option>`)}
      </select>
    </div>`}
    <div class="between sheet-sec"><span class="h2">Ouders</span><button type="button" class="link" onClick=${fairFill}>Eerlijk verdelen</button></div>
    <div class="taskblock">
      <div class="between" style="gap:12px">
        <span class="col" style="gap:1px"><span class="t" style="font-weight:800">📋 Backup coach</span><span class="small">${e.backupCoach ? 'Een of twee ouders vallen in als coach.' : 'Zijn de coaches er niet? Zet een of twee ouders in die invallen.'}</span></span>
        <${Switch} label="Backup coach" on=${!!e.backupCoach} onChange=${(v) => setE((x) => setBackupCoach(x, v))} />
      </div>
      ${e.backupCoach && html`<div class="between"><span class="small">Aantal</span>
        <div style="width:120px"><${Seg} small label="Aantal backup coaches" value=${coaches.length} onChange=${(n) => setCoaches((c) => { c = c.slice(0, n); while (c.length < n) c.push(''); return c; })} options=${[[1, '1'], [2, '2']]} /></div></div>
        ${coaches.map((id, i) => html`<select class="input" style="height:44px" aria-label=${'Backup coach ' + (i + 1)} value=${id || ''} onChange=${(ev) => setCoaches((c) => { c[i] = ev.target.value; return c; })}>
          <option value="">Ouder van…</option>
          ${active.map(opt)}
        </select>`)}
        ${coaches.some((id) => id && absent.indexOf(id) !== -1) && html`<div class="twarn"><span>${coaches.filter((id) => id && absent.indexOf(id) !== -1).map(nameOf).join(' en ')} is afgemeld: kies een andere backup coach</span></div>`}`}
    </div>
    ${(e.zaal || e.zaalwacht) && html`<div class="taskblock">
      <div class="between" style="gap:12px">
        <span class="col" style="gap:1px"><span class="t" style="font-weight:800">🏟️ Zaalwacht</span><span class="small">${e.zaalwacht ? 'Fluiten, scorebord en gastheer/-vrouw komen erbij.' : 'Heeft jullie team zaalwacht? Dan komen fluiten, scorebord en gastheer/-vrouw erbij.'}</span></span>
        <${Switch} label="Zaalwacht" on=${!!e.zaalwacht} onChange=${(v) => setE((x) => setZaalwacht(x, v, team))} />
      </div>
    </div>`}
    <div class="taskblock">
      <div class="between" style="gap:12px">
        <span class="col" style="gap:1px"><span class="t" style="font-weight:800">☕ Bardienst</span><span class="small">${e.clubtaken ? 'Bar en wedstrijdtafel komen erbij.' : 'Heeft de club jullie ingedeeld voor de bardienst? Dan komen bar en wedstrijdtafel erbij.'}</span></span>
        <${Switch} label="Bardienst" on=${!!e.clubtaken} onChange=${(v) => setE((x) => setClubtaken(x, v, team))} />
      </div>
    </div>
    <div class="taskblock">
      ${counts
        ? own.map((t) => { const seg = html`<${Seg} small label=${t.label} value=${(tasks[t.key] || []).length} onChange=${(v) => setCount(t.key, v)} options=${[[0, 'Geen']].concat(Array.from({ length: t.max }, (_, n) => [n + 1, String(n + 1)]))} />`;
            return t.max > 2
              ? html`<div class="col" style="gap:6px" key=${t.key}><span class="t" style="font-weight:800">${t.emoji} ${t.label}</span>${seg}</div>`
              : html`<div class="between" key=${t.key}><span class="t" style="font-weight:800">${t.emoji} ${t.label}</span><div style="width:${t.max > 1 ? 170 : 120}px">${seg}</div></div>`; })
        : rows.map((t) => (tasks[t.key] || []).map((id, i) => slotRow(t, i, id)))}
      ${!counts && travelOf(e) && noDrive.length > 0 && html`<div class="twarn" style="color:var(--muted)"><span>Rijdt deze keer niet:</span>
        <span class="wrap">${noDrive.map((id) => html`<button type="button" class="chip tp-chip" aria-label=${nameOf(id) + ' kan toch rijden'} onClick=${() => undoDrive(id)}>${nameOf(id)} ↺</button>`)}</span></div>`}
      ${!counts && !rows.length && html`<span class="small">Geen taken bij deze wedstrijd.</span>`}
      <div class="between">
        <span class="small">${counts ? 'Wijkt deze wedstrijd af van de standaard? Pas het hier aan.' : none.length ? 'Niet nodig: ' + none.map((t) => t.short).join(', ') : ''}</span>
        <button type="button" class="link" onClick=${() => setCounts(!counts)}>${counts ? 'Klaar' : 'Aantallen'}</button>
      </div>
    </div>

    ${showText && html`<textarea class="input" style="height:180px;padding:10px;font-size:14px;font-weight:600" readonly value=${buildMessage(team, e)} onFocus=${(ev) => ev.target.select()}></textarea>
      <span class="small">Kopiëren lukte niet automatisch: houd de tekst vast en kies Kopieer.</span>`}
    <div class="row">
      <button type="button" class="btn soft grow" onClick=${copy}><${Icon} name="copy" size=${18} /> Bericht</button>
      <button type="button" class="btn soft grow" onClick=${() => { const saved = save(false); setE(saved); shareFile('hockey-' + (saved.opponent || 'wedstrijd').replace(/[^A-Za-z0-9]+/g, '-') + '.ics', buildICS(team, [saved]), 'text/calendar'); }}><${Icon} name="calendar" size=${18} /> In agenda</button>
    </div>
    <button type="button" class="btn primary block" onClick=${() => save(true)}>Opslaan</button>
    <div class="row">
      ${e.id && html`<button type="button" class="btn danger grow" onClick=${() => setConfirm(true)}>Verwijderen</button>`}
      <button type="button" class="btn plain grow" onClick=${onClose}>Annuleren</button>
    </div>
    ${confirm && html`<${Confirm} title=${games ? 'Speeldag uit het programma halen?' : 'Wedstrijd uit het programma halen?'} text=${games ? 'Alle wedstrijden van deze dag gaan eruit.' : ''} yes="Verwijderen" danger
      onYes=${() => { update((d) => { const t = activeTeam(d); t.schedule = (t.schedule || []).filter((x) => x.id !== e.id && !(e.group && x.group === e.group)); }); toast('Verwijderd'); onClose(); }} onClose=${() => setConfirm(false)} />`}
  </${Sheet}>`;
}
