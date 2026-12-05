import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam, uid } from '../store.js';
import * as M from '../match.js';
import { Icon, Sheet, Seg, Switch, Confirm, toast, POS_COLORS, OpponentInput, ShieldColors, OppBadge } from '../ui.js';
import { TeamChip } from '../teamswitch.js';
import { todayISO, seasonOf, shiftSeason, seasonShort, seasonLabel, seasonStartDate } from '../season.js';
import { SeasonCard, NewSeasonSheet, seasonTarget } from '../newseason.js';

export { todayISO, seasonOf };

// standaard verzamelen: een half uur voor aanvang
export function minus30(t) {
  if (!t || !/^\d{1,2}:\d{2}/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  const x = (h * 60 + m - 30 + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
}
const TASKS = [
  { key: 'fluiten', label: 'Fluiten', emoji: '🟨', max: 2 },
  { key: 'fruit', label: 'Fruit', emoji: '🍎', max: 1 },
  { key: 'bar', label: 'Bar / wedstrijdtafel', emoji: '☕', max: 2 }
];
// Zaalwacht (wens Raymond, v0.44.4): per wedstrijd aan te zetten bij een zaalteam; dan komen er twee taken bij.
// Uitzetten bewaart wat er al ingevuld was (weer aan = terug), maar telt dan nergens mee.
export const ZAAL_TASKS = [
  { key: 'scorebord', label: 'Scorebord', emoji: '🔢', max: 1 },
  { key: 'gastheer', label: 'Gastheer/-vrouw', emoji: '🤝', max: 1 }
];
// de taken van één wedstrijd
export const tasksOf = (e) => (e && e.zaalwacht ? TASKS.concat(ZAAL_TASKS) : TASKS);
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
const longDate = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };

// Eerstvolgende wedstrijd uit het programma (vandaag of later, nog niet gespeeld)
export function nextScheduled(team, matches) {
  const today = todayISO();
  const played = new Set(matches.filter((m) => m.finished && m.scheduleId).map((m) => m.scheduleId));
  return (team.schedule || []).filter((e) => e.date >= today && !played.has(e.id))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0] || null;
}

export function buildMessage(team, e) {
  const names = (ids) => { const n = (ids || []).filter(Boolean).map((id) => firstName(team, id)); return n.length > 1 ? n.slice(0, -1).join(', ') + ' en ' + n[n.length - 1] : n[0] || ''; };
  const title = e.home === false ? `${e.opponent || 'Tegenstander'} – ${team.name}` : `${team.name} – ${e.opponent || 'Tegenstander'}`;
  // *tekst* is vet in WhatsApp
  const lines = [`*${title}*`, longDate(e.date)];
  if (e.time || e.meet) lines.push(`${e.time ? 'Aanvang ' + e.time : ''}${e.time && e.meet ? ' · ' : ''}${e.meet ? (e.time ? 'verzamelen ' : 'Verzamelen ') + e.meet : ''}`);
  lines.push(`📍 ${e.home === false ? 'Uit' : 'Thuis'}${e.field ? ' · ' + e.field : ''}`);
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

// Overzicht van alle taken per wedstrijd, voor WhatsApp (WhatsApp kent geen tabellen: per wedstrijd een blokje)
export function buildTaskOverview(team, entries, season) {
  const short = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const list = (ids) => (ids || []).filter(Boolean).map((id) => firstName(team, id)).join(', ');
  const out = [`*${team.name} · taken ${seasonLabel(season).replace('Seizoen ', 'seizoen ')}*`];
  for (const e of entries) {
    out.push('', `*${short(e.date)}${e.time ? ' · ' + e.time : ''} · ${e.opponent || 'Tegenstander'} (${e.home === false ? 'uit' : 'thuis'})*`);
    if (e.zaalwacht) out.push('🏟️ Zaalwacht');
    if (e.keeperId) out.push(`🧤 Keeper: ${firstName(team, e.keeperId)}`);
    if (e.backupCoach) out.push('📋 ' + coachLine(team, e));
    for (const t of tasksOf(e)) { const l = list(e.tasks && e.tasks[t.key]); if (l) out.push(`${t.emoji} ${t.label}: ${l}`); }
  }
  out.push('', 'Kun je niet? Ruil zelf en laat het even weten 🙏');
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
  for (const e of entries) {
    const title = e.home === false ? `${e.opponent || 'Tegenstander'} – ${team.name}` : `${team.name} – ${e.opponent || 'Tegenstander'}`;
    const desc = [e.time ? 'Aanvang ' + e.time : '', e.meet ? 'Verzamelen ' + e.meet : '', e.zaalwacht ? 'Zaalwacht' : '', e.keeperId ? 'Keeper: ' + firstName(team, e.keeperId) : '', coachLine(team, e)]
      .concat(tasksOf(e).map((t) => { const l = ((e.tasks && e.tasks[t.key]) || []).filter(Boolean).map((id) => firstName(team, id)).join(', '); return l ? `${t.label}: ${l}` : ''; })).filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', 'UID:' + e.id + '@spabo-coach', 'DTSTAMP:' + stamp);
    const start = e.meet || e.time;
    if (start) { lines.push('DTSTART:' + dt(e.date, start), 'DTEND:' + dt(e.date, addMin(e.time || start, dur))); }
    else { const d = e.date.replace(/-/g, ''); lines.push('DTSTART;VALUE=DATE:' + d); }
    lines.push(fold('SUMMARY:' + esc('🏑 ' + title)), fold('LOCATION:' + esc((e.home === false ? 'Uit' : 'Thuis') + (e.field ? ', ' + e.field : ''))), fold('DESCRIPTION:' + esc(desc)), 'END:VEVENT');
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
  const open = schedule.filter((e) => !playedIds.has(e.id));
  const upcoming = open.filter((e) => e.date >= today).sort(asc).concat(open.filter((e) => e.date < today).sort((a, b) => asc(b, a)));
  // uitslagen: nieuwste eerst
  const results = finished.slice().sort((a, b) => asc(b, a));
  const [moreP, setMoreP] = useState(false);
  const [moreR, setMoreR] = useState(false);
  const [openRes, setOpenRes] = useState(null);
  const SHOW = 4;
  // ander seizoen gekozen: begin bij de start van dat seizoen in plaats van vandaag
  const newEntry = () => setEdit({ id: null, opponent: '', home: true, date: season === current ? todayISO() : seasonStartDate(season), time: '', meet: '', field: '', season, keeperId: '', absent: [], tasks: { fluiten: [], fruit: [], bar: [] } });

  const players = team.players.filter((p) => !p.guest && (data.per[p.id] || p.active !== false));
  const avgs = players.map((p) => (data.per[p.id] && data.per[p.id].matches ? data.per[p.id].sec / data.per[p.id].matches : 0));
  const maxAvg = Math.max(1, ...avgs);

  const dateBadge = (iso) => { const d = new Date(iso + 'T12:00:00'); return html`<span class="mdate"><b>${d.getDate()}</b><span>${d.toLocaleDateString('nl-NL', { month: 'short' }).replace('.', '')}</span></span>`; };
  const planRow = (e) => {
    const taskCount = tasksOf(e).reduce((a, t) => a + ((e.tasks && e.tasks[t.key]) || []).filter(Boolean).length, 0);
    return html`<div class=${'mrow' + (e.date < today ? ' stale' : '')} key=${e.id}>
      ${dateBadge(e.date)}
      <button type="button" class="mmain" onClick=${() => setEdit({ ...e, tasks: { ...(e.tasks || {}) } })}>
        <span class="mname"><${OppBadge} name=${e.opponent} size=${22} /> ${e.opponent || 'Tegenstander'}</span>
        <span class="msub">${e.home === false ? 'Uit' : 'Thuis'}${e.time ? ' · ' + e.time : ''}${e.field ? ' · ' + e.field : ''}${e.zaalwacht ? ' · zaalwacht' : ''}${e.backupCoach ? ' · backup coach' : ''}${e.date < today ? ' · niet gespeeld' : taskCount ? ` · ${taskCount} taken` : ' · taken nog open'}</span>
      </button>
      <button type="button" class="iconbtn" aria-label="Bericht kopiëren" onClick=${() => copyText(buildMessage(team, e)).then((ok) => { if (!ok) setEdit({ ...e, tasks: { ...(e.tasks || {}) }, showText: true }); })}><${Icon} name="copy" size=${20} /></button>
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
        <button type="button" class="btn plain grow" style="min-height:40px;font-size:14px" onClick=${() => { const entries = schedule.filter((x) => season !== current || x.date >= todayISO()).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))); copyText(buildTaskOverview(team, entries.length ? entries : schedule, season), 'Takenoverzicht gekopieerd · plak het in WhatsApp'); }}><${Icon} name="copy" size=${16} /> Takenoverzicht</button>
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

    ${edit && html`<${ScheduleSheet} team=${team} matches=${state.matches} entry=${edit} onClose=${() => setEdit(null)} />`}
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
// wie deed deze taak het minst vaak (eerlijk verdelen); zaaltaken tellen alleen bij wedstrijden met zaalwacht
export function taskCounts(team, e, key) {
  const c = {};
  for (const x of team.schedule || []) {
    if (x.id === e.id || !tasksOf(x).some((t) => t.key === key)) continue;
    for (const id of (x.tasks && x.tasks[key]) || []) if (id) c[id] = (c[id] || 0) + 1;
  }
  return c;
}
// lege plekken eerlijk vullen: keeper (als die nog niet gekozen is), dan elke taak; één taak per ouder per wedstrijd,
// ouders van afgemelde spelers krijgen geen taak; een backup coach kies je zelf en krijgt er geen taak bij
export function fairTasks(team, matches, e) {
  const active = team.players.filter((p) => p.active !== false);
  const absent = e.absent || [];
  const tasks = { ...(e.tasks || {}) };
  const own = tasksOf(e);
  const used = new Set(own.flatMap((t) => tasks[t.key] || []).filter(Boolean).concat(absent, coachesOf(e)));
  let keeperId = e.keeperId;
  if (team.keeper && !keeperId) {
    const kc = keeperCounts(team, matches, e);
    const pool = active.filter((p) => absent.indexOf(p.id) === -1);
    const wants = pool.filter((p) => p.main === 'K' || (p.prefs || []).indexOf('K') !== -1);
    const pick = (wants.length ? wants : pool).slice().sort((a, b) => (kc[a.id] || 0) - (kc[b.id] || 0))[0];
    keeperId = pick ? pick.id : '';
  }
  for (const t of own) {
    const c = taskCounts(team, e, t.key);
    tasks[t.key] = (tasks[t.key] || []).map((id) => {
      if (id) return id;
      const pick = active.map((p) => p.id).filter((pid) => !used.has(pid)).sort((a, b) => (c[a] || 0) - (c[b] || 0))[0] || '';
      if (pick) used.add(pick);
      return pick;
    });
  }
  return { ...e, tasks, keeperId };
}

function ScheduleSheet({ team, matches, entry, onClose }) {
  const [e, setE] = useState(entry);
  const [confirm, setConfirm] = useState(false);
  const [showText, setShowText] = useState(!!entry.showText);
  const set = (k, v) => setE((x) => ({ ...x, [k]: v }));
  const active = team.players.filter((p) => p.active !== false);
  const setCount = (key, n) => setE((x) => {
    const cur = ((x.tasks || {})[key] || []).slice(0, n);
    while (cur.length < n) cur.push('');
    return { ...x, tasks: { ...(x.tasks || {}), [key]: cur } };
  });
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
  const save = (close = true) => {
    const clean = { ...e, opponent: (e.opponent || '').trim(), field: (e.field || '').trim(), season: e.season || seasonOf(e.date) };
    delete clean.showText;
    update((d) => {
      const t = activeTeam(d);
      t.schedule = t.schedule || [];
      if (clean.id) { const i = t.schedule.findIndex((x) => x.id === clean.id); if (i !== -1) t.schedule[i] = clean; else t.schedule.push(clean); }
      else { clean.id = uid(); t.schedule.push(clean); }
      // een klaargezette (nog niet begonnen) wedstrijd voor dit programma-item meenemen
      const m = d.matches.find((x) => x.id === d.currentMatchId);
      if (m && !m.started && m.scheduleId === clean.id) Object.assign(m, { opponent: clean.opponent, date: clean.date, time: clean.time, field: clean.field, meet: clean.meet });
    });
    if (close) { toast('Opgeslagen'); onClose(); }
    return clean;
  };
  const copy = async () => {
    const saved = save(false);
    setE(saved);
    const ok = await copyText(buildMessage(team, saved));
    if (!ok) setShowText(true);
  };
  const tasks = e.tasks || {};
  // één taak: naam met aantal (Geen/1/2) en per plek een keuzelijst
  const taskBlock = (t) => {
    const n = (tasks[t.key] || []).length;
    const opts = [[0, 'Geen'], [1, '1']].concat(t.max > 1 ? [[2, '2']] : []);
    return html`<div class="taskblock" key=${t.key}>
      <div class="between"><span class="t" style="font-weight:800">${t.emoji} ${t.label}</span>
        <div style="width:${t.max > 1 ? 170 : 120}px"><${Seg} small label=${t.label} value=${n} onChange=${(v) => setCount(t.key, v)} options=${opts} /></div></div>
      ${Array.from({ length: n }, (_, i) => html`<select class="input" style="height:44px" aria-label=${t.label + ' ' + (i + 1)} value=${tasks[t.key][i] || ''} onChange=${(ev) => setSlot(t.key, i, ev.target.value)}>
        <option value="">Kies een speler…</option>
        ${active.map((p) => html`<option value=${p.id}>${p.name || p.nick}</option>`)}
      </select>`)}
    </div>`;
  };
  // wegtikken of omlaag vegen bewaart wat je invulde (een lege nieuwe wedstrijd verdwijnt gewoon)
  const keep = useRef(false);
  const dismiss = () => {
    const a = { ...e }, b = { ...entry };
    delete a.showText; delete b.showText;
    if (JSON.stringify(a) === JSON.stringify(b)) return true;
    if (!e.id && !(e.opponent || '').trim()) return true;
    keep.current = true;
    return true;
  };
  return html`<${Sheet} onClose=${() => (keep.current ? save(true) : onClose())} onDismiss=${dismiss} label="Wedstrijd">
    <span class="h2" style="font-size:22px">${e.id ? 'Wedstrijd' : 'Nieuwe wedstrijd'}</span>
    <div class="col"><label class="label" for="s-opp">Tegenstander</label><${OpponentInput} id="s-opp" value=${e.opponent || ''} onChange=${(v) => set('opponent', v)} /></div>
    ${(e.opponent || '').trim() && html`<${ShieldColors} name=${e.opponent} />`}
    <${Seg} label="Thuis of uit" value=${e.home === false ? 'uit' : 'thuis'} onChange=${(v) => set('home', v === 'thuis')} options=${[['thuis', 'Thuis'], ['uit', 'Uit']]} />
    <div class="col"><label class="label" for="s-season">Seizoen</label>
      <select id="s-season" class="input" value=${e.season || seasonOf(e.date)} onChange=${(ev) => set('season', ev.target.value)}>
        ${[-1, 0, 1].map((n) => shiftSeason(seasonOf(todayISO()), n)).concat(e.season ? [e.season] : []).filter((v, i, a) => a.indexOf(v) === i).sort().map((s) => html`<option value=${s}>${seasonLabel(s)}</option>`)}
      </select></div>
    <div class="row">
      <div class="col grow"><label class="label" for="s-date">Datum</label><input id="s-date" type="date" class="input" value=${e.date} onInput=${onDate} onChange=${onDate} /></div>
      <div class="col" style="width:118px"><label class="label" for="s-time">Aanvang</label><input id="s-time" type="time" class="input" value=${e.time} onInput=${onTime} onChange=${onTime} /></div>
    </div>
    <div class="row">
      <div class="col" style="width:118px"><label class="label" for="s-meet">Verzamelen</label><input id="s-meet" type="time" class="input" value=${e.meet} onInput=${(ev) => set('meet', ev.target.value)} onChange=${(ev) => set('meet', ev.target.value)} /></div>
      <div class="col grow"><label class="label" for="s-field">Veld / locatie</label><input id="s-field" class="input" value=${e.field} placeholder="Bijv. veld 3" onInput=${(ev) => set('field', ev.target.value)} /></div>
    </div>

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
    <div class="taskblock">
      <div class="between" style="gap:12px">
        <span class="col" style="gap:1px"><span class="t" style="font-weight:800">📋 Backup coach</span><span class="small">${e.backupCoach ? 'Een of twee ouders vallen in als coach.' : 'Zijn de coaches er niet? Zet een of twee ouders in die invallen.'}</span></span>
        <${Switch} label="Backup coach" on=${!!e.backupCoach} onChange=${(v) => setE((x) => setBackupCoach(x, v))} />
      </div>
      ${e.backupCoach && html`<div class="between"><span class="small">Aantal</span>
        <div style="width:120px"><${Seg} small label="Aantal backup coaches" value=${coaches.length} onChange=${(n) => setCoaches((c) => { c = c.slice(0, n); while (c.length < n) c.push(''); return c; })} options=${[[1, '1'], [2, '2']]} /></div></div>
        ${coaches.map((id, i) => html`<select class="input" style="height:44px" aria-label=${'Backup coach ' + (i + 1)} value=${id || ''} onChange=${(ev) => setCoaches((c) => { c[i] = ev.target.value; return c; })}>
          <option value="">Ouder van…</option>
          ${active.map((p) => html`<option value=${p.id}>${p.name || p.nick}</option>`)}
        </select>`)}`}
    </div>
    <div class="between"><span class="h2">Taken voor ouders</span><button type="button" class="link" onClick=${fairFill}>Eerlijk verdelen</button></div>
    ${TASKS.map((t) => taskBlock(t))}
    ${(team.type === 'zaal' || e.zaalwacht) && html`<div class="taskblock">
      <div class="between" style="gap:12px">
        <span class="col" style="gap:1px"><span class="t" style="font-weight:800">🏟️ Zaalwacht</span><span class="small">${e.zaalwacht ? 'Scorebord en gastheer/-vrouw komen erbij.' : 'Heeft jullie team zaalwacht? Dan komen scorebord en gastheer/-vrouw erbij.'}</span></span>
        <${Switch} label="Zaalwacht" on=${!!e.zaalwacht} onChange=${(v) => setE((x) => setZaalwacht(x, v))} />
      </div>
    </div>`}
    ${e.zaalwacht && ZAAL_TASKS.map((t) => taskBlock(t))}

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
    ${confirm && html`<${Confirm} title="Wedstrijd uit het programma halen?" yes="Verwijderen" danger
      onYes=${() => { update((d) => { const t = activeTeam(d); t.schedule = (t.schedule || []).filter((x) => x.id !== e.id); }); toast('Verwijderd'); onClose(); }} onClose=${() => setConfirm(false)} />`}
  </${Sheet}>`;
}
