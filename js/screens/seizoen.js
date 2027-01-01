import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam, uid, getState, snapshot } from '../store.js';
import { dayCandidates } from '../speeldag.js';
import { DayCheckSheet } from './dagcheck.js';
import * as M from '../match.js';
import { Icon, Sheet, Seg, Switch, HoldButton, TabPane, toast, POS_COLORS, OpponentInput, ShieldColors, OppBadge } from '../ui.js';
import { TeamChip } from '../teamswitch.js';
import { todayISO, seasonOf, shiftSeason, seasonShort, seasonLabel, seasonStartDate } from '../season.js';
import { SeasonCard, NewSeasonSheet, seasonTarget } from '../newseason.js';
import { ALL_TASKS as ALL_TASKS_LIST, ZAAL_TASKS, tasksOf, setZaalwacht, setClubtaken, coachesOf, setBackupCoach, fillTasks, viewEntry, taskTally, duties, upcomingOf, openCount, hasNames, isCustom, slotsFor, wantOf, taskByKey, travelOf, isFollower, LUIK, groupOf, slotList, slotHolder, clearAbsent, putAt as slotPut } from '../taken.js';
import { SlotPicker } from './slotpicker.js';
import { TakenPlanner } from './takenplanner.js';
import { MessageSettings } from './berichtvorm.js';
import { devicePrefs, setDevicePref, haptic } from '../motion.js';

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

// Eigen vorm van de berichten (v0.47.11, wens Raymond: 'het standaard bericht handig kunnen tweaken'). Per team:
// openings- en slotzin, welke onderdelen erin staan, en begin en einde van het takenoverzicht. {team} = de teamnaam.
// Opgeslagen in team.msgCfg; wat gelijk is aan de standaard wordt niet bewaard.
export const MSG_DEFAULT = {
  open: '',
  close: 'Succes {team}! 💪🧡💙',
  ovOpen: 'Hoi allemaal! 👋 Hieronder de taken voor de komende wedstrijden. We hebben ze zo eerlijk mogelijk verdeeld.',
  ovClose: '*Kun je niet?* Ruil zelf met een andere ouder en laat het de coach even weten. 🙏\nBedankt voor jullie hulp! 🧡💙'
};
export const MSG_PARTS = [['tijd', 'Aanvang en verzamelen'], ['plek', 'Waar je speelt'], ['zaalwacht', 'Zaalwacht'], ['keeper', 'Keeper'], ['coach', 'Backup coach'], ['afgemeld', 'Wie er afgemeld is'], ['taken', 'Taken']];
export function msgCfgOf(team) {
  const c = (team && team.msgCfg) || {};
  const str = (k) => (typeof c[k] === 'string' ? c[k] : MSG_DEFAULT[k]);
  const off = Array.isArray(c.off) ? c.off : [];
  return { open: str('open'), close: str('close'), ovOpen: str('ovOpen'), ovClose: str('ovClose'), on: (k) => off.indexOf(k) === -1, perKind: c.perKind !== false };
}
const fillTeam = (s, team) => (s || '').replace(/\{team\}/g, team.name).trim();

export function buildMessage(team, raw) {
  const cfg = msgCfgOf(team);
  const e = viewEntry(team, raw);
  const games = gamesOf(team, raw);
  const names = (ids) => { const n = (ids || []).filter(Boolean).map((id) => firstName(team, id)); return n.length > 1 ? n.slice(0, -1).join(', ') + ' en ' + n[n.length - 1] : n[0] || ''; };
  // *tekst* is vet in WhatsApp
  const open = fillTeam(cfg.open, team);
  const lines = [...(open ? [open, ''] : []), games ? `*${team.name} · ${luikName(e, games)}*` : `*${vsLine(team, e)}*`, longDate(e.date)];
  if (!cfg.on('tijd')) { /* zonder tijden */ }
  else if (games) { if (e.meet) lines.push('Verzamelen ' + e.meet); }
  else if (e.time || e.meet) lines.push(`${e.time ? 'Aanvang ' + e.time : ''}${e.time && e.meet ? ' · ' : ''}${e.meet ? (e.time ? 'verzamelen ' : 'Verzamelen ') + e.meet : ''}`);
  if (cfg.on('plek')) lines.push(`📍 ${whereOf(e)}${e.field ? ' · ' + e.field : ''}`);
  if (games) for (const g of games) lines.push(`🏑 ${g.time && cfg.on('tijd') ? g.time + ' · ' : ''}${vsLine(team, g)}`);
  // eigen mededeling van de coach (v0.45.0), als eigen alinea onder datum en plaats
  const note = (e.note || '').trim();
  if (note) lines.push('', note);
  const info = [];
  if (e.zaalwacht && cfg.on('zaalwacht')) info.push('🏟️ Wij hebben zaalwacht');
  if (e.keeperId && cfg.on('keeper')) info.push(`🧤 Keeper: ${firstName(team, e.keeperId)}`);
  if (e.backupCoach && cfg.on('coach')) info.push('📋 ' + coachLine(team, e, ' en '));
  if ((e.absent || []).length && cfg.on('afgemeld')) info.push(`🙋 Afgemeld: ${names(e.absent)}`);
  if (info.length) lines.push(...(note ? [''] : []), ...info);
  const tasks = cfg.on('taken') ? tasksOf(e).filter((t) => (e.tasks && e.tasks[t.key] || []).filter(Boolean).length) : [];
  if (tasks.length) {
    lines.push('', '*Taken*');
    for (const t of tasks) lines.push(`${t.emoji} ${t.label}${t.also ? ' (+ ' + t.also + ')' : ''}: ${names(e.tasks[t.key])}`);
  }
  const close = fillTeam(cfg.close, team);
  if (close) lines.push('', close);
  return lines.join('\n');
}

// Herinnering voor de ouders (v0.48.8, plan taken stap 2: 'kort bericht voor de dag ervoor'). Alleen wanneer, waar en
// wie wat doet; volgt de onderdelen die in Bericht aanpassen aan staan (tijd, plek, taken, backup coach).
const isoPlus = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
export const daysUntil = (iso, from = todayISO()) => Math.round((new Date(iso + 'T12:00:00') - new Date(from + 'T12:00:00')) / 864e5);
export function dayWord(iso, from = todayISO()) {
  const n = daysUntil(iso, from);
  if (n === 0) return 'Vandaag';
  if (n === 1) return 'Morgen';
  return longDate(iso);
}
export function buildReminder(team, raw, from = todayISO()) {
  const cfg = msgCfgOf(team);
  const e = viewEntry(team, raw);
  const games = gamesOf(team, raw);
  const names = (ids) => { const n = (ids || []).filter(Boolean).map((id) => firstName(team, id)); return n.length > 1 ? n.slice(0, -1).join(', ') + ' en ' + n[n.length - 1] : n[0] || ''; };
  const lines = [`⏰ *${dayWord(e.date, from)}: ${games ? team.name + ' · ' + luikName(e, games) : vsLine(team, e)}*`];
  if (cfg.on('tijd')) {
    if (games) { if (e.meet) lines.push('Verzamelen ' + e.meet); }
    else if (e.time || e.meet) lines.push(`${e.time ? 'Aanvang ' + e.time : ''}${e.time && e.meet ? ' · ' : ''}${e.meet ? (e.time ? 'verzamelen ' : 'Verzamelen ') + e.meet : ''}`);
  }
  if (cfg.on('plek')) lines.push(`📍 ${whereOf(e)}${e.field ? ' · ' + e.field : ''}`);
  const rows = [];
  if (cfg.on('taken')) for (const t of tasksOf(e)) {
    const s = (e.tasks && e.tasks[t.key]) || [];
    if (!s.length) continue;
    const who = names(s);
    const open = s.length - s.filter(Boolean).length;
    rows.push(`${t.emoji} ${t.label}${t.also ? ' (+ ' + t.also + ')' : ''}: ${who}${open ? (who ? ' + ' : '') + (open > 1 ? open + '× nog open' : 'nog open') : ''}`);
  }
  if (e.backupCoach && cfg.on('coach')) rows.push('📋 ' + coachLine(team, e, ' en '));
  if (rows.length) lines.push('', ...rows);
  lines.push('', 'Kun je niet? Ruil even met een andere ouder en laat het de coach weten. 🙏');
  return lines.join('\n');
}
// welke wedstrijd nu een herinnering verdient: de eerstvolgende (vandaag of morgen) waarin al iemand een taak heeft,
// als die nog niet verstuurd of weggetikt is (apparaatvoorkeur remSent: id → datum)
export function reminderEntry(team, matches, dev = {}, from = todayISO()) {
  const played = new Set(matches.filter((m) => m.finished && m.scheduleId).map((m) => m.scheduleId));
  const sent = dev.remSent || {};
  const next = (team.schedule || []).filter((x) => !isFollower(x) && !played.has(x.id) && x.date >= from && x.date <= isoPlus(from, 1))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0];
  if (!next || sent[next.id]) return null;
  return duties(viewEntry(team, next)).length ? next : null;
}
export function markReminded(e) {
  const t = todayISO();
  const cur = devicePrefs().remSent || {};
  const keep = Object.fromEntries(Object.entries(cur).filter(([, d]) => typeof d === 'string' && d >= t));
  keep[e.id] = e.date;
  setDevicePref('remSent', keep);
}
// delen via het deelmenu (WhatsApp), anders kopiëren. 'shared' | 'copied' | 'cancel' | 'fail'
export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return 'shared'; } catch (err) { if (err && err.name === 'AbortError') return 'cancel'; }
  }
  return (await copyText(text)) ? 'copied' : 'fail';
}

// Overzicht van alle taken voor de groepsapp (WhatsApp kent geen tabellen): kort verhaaltje, per wedstrijd een blokje,
// onderaan per kind wanneer zijn ouders aan de beurt zijn (wens Raymond, v0.44.6), en hoe ruilen werkt
export function buildTaskOverview(team, entries, season) {
  const short = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const day = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '');
  const slots = (e, key) => (e.tasks && e.tasks[key]) || [];
  const cfg = msgCfgOf(team);
  const out = [`*${team.name} · taken ${seasonLabel(season).replace('Seizoen ', 'seizoen ')}*`];
  if (fillTeam(cfg.ovOpen, team)) out.push(fillTeam(cfg.ovOpen, team));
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
      out.push(`${t.emoji} ${t.label}${t.also ? ' (+ ' + t.also + ')' : ''}: ${names.concat(open ? [open > 1 ? open + '× nog open' : 'nog open'] : []).join(', ')}`);
    }
    // per kind per dag: '19 dec fluiten + rijden'
    for (const [id, key] of duties(e)) { const m = per[id] || (per[id] = new Map()); const d = day(e.date); m.set(d, (m.get(d) || []).concat([key === 'coach' ? 'backup coach' : taskByKey(key).short])); }
  }
  const kids = Object.keys(per).filter((id) => team.players.some((p) => p.id === id)).sort((a, b) => firstName(team, a).localeCompare(firstName(team, b), 'nl'));
  if (kids.length && cfg.perKind) {
    out.push('', '*Per kind*');
    for (const id of kids) out.push(`${firstName(team, id)}: ${Array.from(per[id]).map(([d, l]) => d + ' ' + l.join(' + ')).join(' · ')}`);
  }
  if (fillTeam(cfg.ovClose, team)) out.push('', fillTeam(cfg.ovClose, team));
  return out.join('\n');
}

// Agenda-bestand (.ics), op de telefoon gemaakt; tijden zonder tijdzone = lokale tijd
export function buildICS(team, entries) {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const fold = (line) => { const ch = Array.from(line); const parts = []; for (let i = 0; i < ch.length; i += 60) parts.push(ch.slice(i, i + 60).join('')); return parts.join('\r\n '); };
  const dt = (date, time) => String(date).replace(/[^0-9]/g, '').slice(0, 8) + 'T' + String(time).replace(/[^0-9]/g, '').slice(0, 4) + '00';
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
    const desc = [(e.note || '').trim()].concat(games ? games.map((g) => `${g.time ? g.time + ' ' : ''}${vsLine(team, g)}`) : [e.time ? 'Aanvang ' + e.time : '']).concat([e.meet ? 'Verzamelen ' + e.meet : '', e.zaalwacht ? 'Zaalwacht' : '', e.keeperId ? 'Keeper: ' + firstName(team, e.keeperId) : '', coachLine(team, e)])
      .concat(tasksOf(e).map((t) => { const l = ((e.tasks && e.tasks[t.key]) || []).filter(Boolean).map((id) => firstName(team, id)).join(', '); return l ? `${t.label}: ${l}` : ''; })).filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', 'UID:' + e.id + '@spabo-coach', 'DTSTAMP:' + stamp);
    const start = e.meet || first;
    if (start) { lines.push('DTSTART:' + dt(e.date, start), 'DTEND:' + dt(e.date, addMin(last || start, dur))); }
    else { const d = String(e.date).replace(/[^0-9]/g, '').slice(0, 8); lines.push('DTSTART;VALUE=DATE:' + d); }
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


// Teamtaken (v0.47.10, Raymond: 'het stukje taken voor ouders zit nu een beetje verstopt, mag meer een eigen ding
// zijn; noem het teamtaken'). Eigen kaart bovenaan Seizoen: hoeveel er nog open staat (ring), de eerstvolgende
// wedstrijd met wie wat doet (tik = wedstrijdvenster op Taken), en Verdelen (de takenplanner).
function TaskCard({ team, entries, onPlan, onOpen }) {
  const nick = (id) => M.nickOf(team, id);
  let filled = 0, total = 0;
  for (const x of entries) { const v = viewEntry(team, x); for (const t of tasksOf(v)) { const a = v.tasks[t.key] || []; total += a.length; filled += a.filter(Boolean).length; } }
  const open = total - filled;
  const nextE = entries.find((x) => { const v = viewEntry(team, x); return tasksOf(v).some((t) => (v.tasks[t.key] || []).length) || coachesOf(v).length; });
  const v = nextE && viewEntry(team, nextE);
  const games = nextE && gamesOf(team, nextE);
  const when = nextE && new Date(nextE.date + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
  const title = nextE && (games ? cap(luikName(nextE, games)) : nextE.opponent || 'Tegenstander');
  const R = 19, C = 2 * Math.PI * R, frac = total ? filled / total : 1;
  const dU = nextE ? daysUntil(nextE.date) : 99;
  const remind = async () => { haptic('select'); const r = await shareText(buildReminder(team, nextE)); if (r === 'shared' || r === 'copied') markReminded(nextE); };
  const chips = v ? tasksOf(v).filter((t) => (v.tasks[t.key] || []).length).map((t) => {
    const ids = v.tasks[t.key] || [];
    const names = ids.filter(Boolean).map(nick);
    const gaps = ids.length - names.length;
    return html`<span class=${'tt-chip' + (gaps ? ' gap' : '')} key=${t.key}><i aria-hidden="true">${t.emoji}</i><span><small>${t.label}</small><b>${names.join(', ')}${gaps ? (names.length ? ' + ' : '') + (gaps === 1 ? 'open' : gaps + ' open') : ''}</b></span></span>`;
  }) : [];
  if (v && v.backupCoach) {
    const c = v.coaches || [];
    const names = c.filter(Boolean).map(nick);
    chips.push(html`<span class=${'tt-chip' + (names.length < c.length ? ' gap' : '')} key="coach"><i aria-hidden="true">🧢</i><span><small>Backup coach</small><b>${names.join(', ') || 'open'}</b></span></span>`);
  }
  return html`<section class="card szn-card tt-card">
    <div class="szn-head"><span class="h2">Teamtaken</span>
      <button type="button" class="szn-act" onClick=${onPlan}><${Icon} name="team" size=${16} />Verdelen</button></div>
    <button type="button" class="tt-hero" onClick=${onPlan} aria-label=${'Teamtaken verdelen: ' + (open ? open + ' open' : 'alles verdeeld')}>
      <svg class=${'tt-ring' + (open ? '' : ' done')} viewBox="0 0 48 48" aria-hidden="true">
        <circle class="tt-tr" cx="24" cy="24" r=${R} />
        ${filled > 0 && html`<circle class="tt-fl" cx="24" cy="24" r=${R} style=${`stroke-dasharray:${(C * frac).toFixed(1)} ${C.toFixed(1)}`} />`}
      </svg>
      <span class="tt-num num" aria-hidden="true">${open ? open : '✓'}</span>
      <span class="tt-t"><b>${open ? `${open} ${open === 1 ? 'plek' : 'plekken'} open` : 'Alles verdeeld'}</b>
        <small>${entries.length} ${entries.length === 1 ? 'wedstrijd' : 'wedstrijden'} · ${filled} van ${total} ingevuld</small></span>
      ${open > 0 && html`<i class="prc-dot" aria-hidden="true"></i>`}
      <span class="prc-go" aria-hidden="true"><${Icon} name="chev" size=${16} /></span>
    </button>
    ${nextE && html`<button type="button" class="tt-next" onClick=${() => onOpen(nextE)} aria-label=${'Taken van ' + when + ' ' + title}>
      <span class="tt-nh"><span class="label">Eerstvolgende</span><b>${when} · ${title}</b><span class="prc-go" aria-hidden="true"><${Icon} name="chev" size=${16} /></span></span>
      <span class="tt-chips">${chips}</span>
    </button>`}
    ${nextE && dU >= 0 && dU <= 2 && html`<button type="button" class="btn soft block tt-rem" onClick=${remind}><${Icon} name="clock" size=${18} /> Herinnering voor ${dU === 0 ? 'vandaag' : dU === 1 ? 'morgen' : 'overmorgen'} sturen</button>`}
  </section>`;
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
  const taskEntries = upcomingOf(team, season, playedIds);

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

    ${taskEntries.length > 0 && html`<${TaskCard} team=${team} entries=${taskEntries} onPlan=${() => setPlan(true)} onOpen=${(e) => setEdit({ ...openEntry(e), openTab: 'ouders' })} />`}

    <section class="card szn-card">
      <div class="szn-head"><span class="h2">Programma</span>
        ${schedule.length > 0 && html`<button type="button" class="szn-act" onClick=${() => shareFile(`hockey-${team.name.replace(/[^A-Za-z0-9]+/g, '-')}-${season}.ics`, buildICS(team, schedule.slice().sort((a, b) => a.date.localeCompare(b.date))), 'text/calendar')}><${Icon} name="calendar" size=${16} />Agenda</button>`}</div>
      ${!upcoming.length && html`<span class="sub">Geen wedstrijden meer gepland.</span>`}
      ${(moreP ? upcoming : upcoming.slice(0, SHOW)).map(planRow)}
      ${upcoming.length > SHOW && html`<button type="button" class="morebtn" onClick=${() => setMoreP(!moreP)}>${moreP ? 'Minder tonen' : `Laat meer zien… (${upcoming.length - SHOW})`}</button>`}
      <button type="button" class="prc-row szn-add" onClick=${newEntry}>
        <span class="prc-ic" aria-hidden="true"><${Icon} name="plus" size=${18} /></span>
        <span class="prc-t"><b>Wedstrijd toevoegen</b></span>
      </button>
    </section>

    <section class="card szn-card">
      <div class="szn-head"><span class="h2">Uitslagen</span></div>
      ${!results.length && html`<span class="sub">Nog geen gespeelde wedstrijden dit seizoen.</span>`}
      ${(moreR ? results : results.slice(0, SHOW)).map(resultRow)}
      ${results.length > SHOW && html`<button type="button" class="morebtn" onClick=${() => setMoreR(!moreR)}>${moreR ? 'Minder tonen' : `Laat meer zien… (${results.length - SHOW})`}</button>`}
    </section>

    <section class="card szn-card szn-pl">
      <div class="szn-head"><span class="h2">Spelers</span>${results.length > 0 && html`<span class="small">gem. min · goals · keeper</span>`}</div>
      ${!results.length && html`<span class="sub">Na de eerste wedstrijd zie je hier per speler de speeltijd, posities, goals en keepbeurten.</span>`}
      ${results.length > 0 && players.map((p) => {
        const d = data.per[p.id] || { matches: 0, sec: 0, goals: 0, keeper: 0, lt: { A: 0, M: 0, V: 0 } };
        const avg = d.matches ? d.sec / d.matches : 0;
        const tot = d.lt.A + d.lt.M + d.lt.V || 1;
        return html`<div class="prow">
          <span class="pname">${p.nick || p.name}<span class="small">${d.matches}×</span></span>
          <span class="pbar" title="gemiddelde speeltijd, gekleurd naar positie">
            <span style=${`width:${(avg / maxAvg) * 100}%`}>
              ${['A', 'M', 'V'].filter((k) => d.lt[k] > 0).map((k) => html`<i style=${`flex:${d.lt[k] / tot} 1 0;background:${POS_COLORS[k]}`}></i>`)}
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
  // opslaan; een speeldag wordt één programma-item per wedstrijd (op tijd), met de taken bij de eerste
  const save = (close = true) => {
    const base = { ...e, field: (e.field || '').trim(), season: e.season || seasonOf(e.date) };
    delete base.showText; delete base.openTab;
    // andere dag: opnieuw vragen of het een speeldag is
    if (entry.date !== base.date) delete base.solo;
    let items = [];
    let before = null;
    update((d) => {
      const t = activeTeam(d);
      t.schedule = t.schedule || [];
      before = t.schedule.slice();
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
    if (close) {
      toast(entry.id ? 'Opgeslagen' : 'Toegevoegd aan het programma', { label: 'Ongedaan', run: () => { update((d) => { activeTeam(d).schedule = before; }); toast('Teruggezet'); } });
      onClose();
    }
    if (onSaved) onSaved(items[0]);
    const lead = { ...base, ...items[0] };
    return base.games ? { ...lead, games: items.map((g) => ({ id: g.id, opponent: g.opponent, time: g.time, home: g.home })) } : lead;
  };
  // bericht delen via het deelmenu van de telefoon (WhatsApp), anders kopiëren; eerst opslaan
  const [kind, setKind] = useState('vol'); // vol = het hele bericht, kort = herinnering voor de dag ervoor (v0.48.8)
  const msgOf = (x) => (kind === 'kort' ? buildReminder(team, x) : buildMessage(team, x));
  const share = async () => {
    const saved = save(false);
    setE(saved);
    const r = await shareText(msgOf(saved));
    if (r === 'fail') setShowText(true);
    if (kind === 'kort' && (r === 'shared' || r === 'copied')) markReminded(saved);
  };
  const copy = async () => {
    const saved = save(false);
    setE(saved);
    if (!(await copyText(msgOf(saved)))) { setShowText(true); return; }
    if (kind === 'kort') markReminded(saved);
  };
  const agenda = () => { const saved = save(false); setE(saved); shareFile('hockey-' + (saved.opponent || 'wedstrijd').replace(/[^A-Za-z0-9]+/g, '-') + '.ics', buildICS(team, [saved]), 'text/calendar'); };
  // tabbladen (v0.45.0, keuze Raymond): elk tabblad één taak, Opslaan blijft onderaan in beeld
  const [tab, setTab] = useState(entry.showText ? 'bericht' : entry.openTab || 'wedstrijd');
  const [counts, setCounts] = useState(false);
  const [pick, setPick] = useState(null);
  const [msgOpen, setMsgOpen] = useState(false);
  const tasks = e.tasks || {};
  const nameOf = (id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  const load = taskTally(team, e.season || seasonOf(e.date), e.id);
  const own = tasksOf(e);
  const rows = own.filter((t) => (tasks[t.key] || []).length);
  const none = own.filter((t) => !(tasks[t.key] || []).length);
  // bij Aantallen ook de taken die standaard uit staan (bidons, keepershulp), op hun vaste plek in de lijst
  const countable = ALL_TASKS_LIST.filter((t) => own.indexOf(t) !== -1 || t.key === 'bidons' || t.key === 'keepershulp');
  // eerlijkste ouder voor één plek (de rest even als bezet; `without` telt niet mee), met hetzelfde rekenwerk als verdelen
  const suggest = (key, i, without = '') => {
    const t2 = {};
    for (const t of own) t2[t.key] = (tasks[t.key] || []).map((id, j) => (t.key === key && j === i ? '' : id || '#'));
    return fairTasks(team, matches, { ...e, absent: without ? absent.concat([without]) : absent, tasks: t2, keeperId: e.keeperId || '#' }).tasks[key][i] || '';
  };
  // elke wijziging aan de ouders met Ongedaan in de melding
  const apply = (next, msg) => {
    const prev = e;
    const n = next.backupCoach ? { ...next, coaches: (next.coaches || []).filter((c, i) => c || i === 0) } : next;
    setE(n);
    setPick(null);
    toast(msg, { label: 'Ongedaan', run: () => { setE(prev); toast('Teruggezet'); } });
  };
  const slots = slotList(e);
  const openSlots = slots.filter((x) => !x.id);
  const warnSlots = slots.filter((x) => x.id && absent.indexOf(x.id) !== -1);
  const attention = openSlots.length + warnSlots.length;
  const filled = slots.length - openSlots.length;
  // vul open plekken (en plekken van afgemelde kinderen); de keeper kies je bij Spelers
  const fillOpen = () => {
    const cleared = clearAbsent(e);
    const before = slotList(cleared).filter((x) => !x.id && x.kind === 'task').length;
    const next = { ...fairTasks(team, matches, cleared), keeperId: e.keeperId };
    const n = before - slotList(next).filter((x) => !x.id && x.kind === 'task').length;
    apply(next, n ? `${n} ${n === 1 ? 'plek' : 'plekken'} eerlijk gevuld` : 'Er is niemand meer vrij');
  };
  const pickKeeper = () => { const k = fairTasks(team, matches, { ...e, keeperId: '' }).keeperId; if (k) { set('keeperId', k); toast(`${nameOf(k)} keept, eerlijk gekozen`); } };
  const toggleCoach = () => setE((x) => setBackupCoach(x, !x.backupCoach));
  const pill = (x) => {
    const warn = x.id && absent.indexOf(x.id) !== -1;
    const what = x.kind === 'coach' ? 'Backup coach' : taskByKey(x.key).label;
    return html`<button type="button" class=${'opill' + (x.id ? '' : ' open') + (warn ? ' warn' : '')} aria-label=${`${what}: ${x.id ? nameOf(x.id) + (warn ? ', afgemeld' : '') : 'open'}. Tik om te kiezen of te ruilen`} onClick=${() => setPick(x)}>
      ${x.id ? html`${warn && html`<${Icon} name="warn" size=${14} />`}${nameOf(x.id)}<span class="small">${load[x.id] || 0}×</span>` : html`<${Icon} name="plus" size=${14} />open`}
    </button>`;
  };
  const orow = (label, list, extra = null) => html`<div class="orow"><span class="olab">${label}</span><div class="opills">${list.map(pill)}${extra}</div></div>`;
  // weergave van het bericht zoals in WhatsApp: *vet*
  const wa = (text) => text.split('\n').map((line) => html`<div class="wa-line">${line.split(/(\*[^*]+\*)/).map((part) => (/^\*[^*]+\*$/.test(part) ? html`<b>${part.slice(1, -1)}</b>` : part))}</div>`);
  const shortDate = (iso) => { const v = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); return v.charAt(0).toUpperCase() + v.slice(1); };
  const withTask = warnSlots.filter((x) => x.kind === 'task');
  // wegtikken of omlaag vegen bewaart wat je invulde (een lege nieuwe wedstrijd verdwijnt gewoon)
  const keep = useRef(false);
  const dismiss = () => {
    const a = { ...e }, b = { ...entry };
    delete a.showText; delete b.showText; delete a.openTab; delete b.openTab;
    if (JSON.stringify(a) === JSON.stringify(b)) return true;
    if (!e.id && !(games ? games.some((g) => (g.opponent || '').trim()) : (e.opponent || '').trim())) return true;
    keep.current = true;
    return true;
  };
  const title = games ? cap(luikName(e, games)) : e.id ? 'Wedstrijd' : 'Nieuwe wedstrijd';
  const sub = [e.date ? shortDate(e.date) : '', games ? games.map((g) => g.opponent).filter(Boolean).join(', ') : e.opponent].filter(Boolean).join(' · ');
  // v0.47.12 (wens Raymond): geen grote knoppen Opslaan en Annuleren meer. Wegtikken, omlaag vegen of Klaar bewaart
  // wat er staat; een vergissing maak je ongedaan in de melding. Een lege nieuwe wedstrijd verdwijnt gewoon.
  return html`<${Sheet} tall done="Klaar" onClose=${() => (keep.current ? save(true) : onClose())} onDismiss=${dismiss} label="Wedstrijd">
    <div class="col" style="gap:0">
      <span class="h2" style="font-size:22px">${title}</span>
      ${sub && html`<span class="small">${sub}</span>`}
    </div>
    <div class="sheet-tabs">
      <${Seg} label="Onderdeel van de wedstrijd" value=${tab} onChange=${setTab} options=${[
        ['wedstrijd', 'Wedstrijd'],
        ['spelers', absent.length ? html`Spelers<span class="tabn">${absent.length}</span>` : 'Spelers'],
        ['ouders', attention ? html`Taken<span class="tabn warn">${attention}</span>` : 'Taken'],
        ['bericht', 'Bericht']]} />
    </div>
    <${TabPane} k=${tab} order=${['wedstrijd', 'spelers', 'ouders', 'bericht']}>

    ${tab === 'wedstrijd' && html`
    <div class="col"><span class="label">Soort</span>
      <${Seg} label="Wedstrijd of speeldag" value=${games ? e.luik || games.length + 1 : 2} onChange=${setLuik} options=${[[2, 'Wedstrijd'], [3, 'Drieluik'], [4, 'Vierluik'], [5, 'Vijfluik']]} /></div>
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
        ${[-1, 0, 1].map((n) => shiftSeason(seasonOf(todayISO()), n)).concat(e.season ? [e.season] : []).filter((v, i, a) => a.indexOf(v) === i).sort().map((x) => html`<option value=${x}>${seasonLabel(x)}</option>`)}
      </select></div>
    <div class="row">
      <div class="col grow"><label class="label" for="s-date">Datum</label><input id="s-date" type="date" class="input" value=${e.date} onInput=${onDate} onChange=${onDate} /></div>
      ${!games && html`<div class="col" style="width:118px"><label class="label" for="s-time">Aanvang</label><input id="s-time" type="time" class="input" value=${e.time} onInput=${onTime} onChange=${onTime} /></div>`}
    </div>
    <div class="row">
      <div class="col" style="width:118px"><label class="label" for="s-meet">Verzamelen</label><input id="s-meet" type="time" class="input" value=${e.meet} onInput=${(ev) => set('meet', ev.target.value)} onChange=${(ev) => set('meet', ev.target.value)} /></div>
      <div class="col grow"><label class="label" for="s-field">Veld / locatie</label><input id="s-field" class="input" value=${e.field} placeholder="Bijv. veld 3" onInput=${(ev) => set('field', ev.target.value)} /></div>
    </div>
    ${e.id && html`<${HoldButton} cls="s-del" label=${games ? 'Speeldag verwijderen' : 'Wedstrijd verwijderen'} hint=${games ? 'Alle wedstrijden van die dag gaan eruit' : ''}
      onHold=${() => { const undo = snapshot(); update((d) => { const t = activeTeam(d); t.schedule = (t.schedule || []).filter((x) => x.id !== e.id && !(e.group && x.group === e.group)); }); toast(games ? 'Speeldag verwijderd' : 'Wedstrijd verwijderd', { label: 'Ongedaan', run: undo }); onClose(); }} />`}`}

    ${tab === 'spelers' && html`
    <div class="col">
      <span class="label">Wie is er niet? ${absent.length ? `(${absent.length})` : ''}</span>
      <div class="wrap">${active.map((p) => html`<button type="button" class="chip warm" aria-pressed=${absent.indexOf(p.id) !== -1 ? 'true' : 'false'} onClick=${() => toggleAbsent(p.id)}>${p.nick || p.name}</button>`)}</div>
    </div>
    ${withTask.length > 0 && html`<div class="twarn ocard"><span>${withTask.map((x) => `${nameOf(x.id)} (${taskByKey(x.key).short})`).join(', ')} ${withTask.length === 1 ? 'heeft' : 'hebben'} een taak.</span>
      <button type="button" class="chip tp-chip" onClick=${() => setTab('ouders')}>Naar Taken</button></div>`}
    ${team.keeper && html`<div class="col">
      <div class="between"><label class="label" for="s-keeper">Keeper</label><button type="button" class="link" onClick=${pickKeeper}>Eerlijk kiezen</button></div>
      <select id="s-keeper" class="input" value=${e.keeperId || ''} onChange=${(ev) => set('keeperId', ev.target.value)}>
        <option value="">Nog niet gekozen</option>
        ${active.filter((p) => absent.indexOf(p.id) === -1).map((p) => html`<option value=${p.id}>${p.nick || p.name} · ${keeperCount[p.id] || 0}× dit seizoen</option>`)}
      </select>
    </div>`}`}

    ${tab === 'ouders' && html`
    <div class="ohead">
      <span class="ostat">${slots.length ? `${filled} van ${slots.length} ingevuld` : 'Nog geen taken'}${openSlots.length ? ` · ${openSlots.length} open` : ''}${warnSlots.length ? html` · <span class="owarn">${warnSlots.length} afgemeld</span>` : ''}</span>
      ${attention > 0 && html`<button type="button" class="btn soft ofill" onClick=${fillOpen}>Vul open plekken</button>`}
    </div>
    <div class="taskblock">
      ${counts
        ? countable.map((t) => { const seg = html`<${Seg} small label=${t.label} value=${(tasks[t.key] || []).length} onChange=${(v) => setCount(t.key, v)} options=${[[0, 'Geen']].concat(Array.from({ length: t.max }, (_, n) => [n + 1, String(n + 1)]))} />`;
            return t.max > 2
              ? html`<div class="col" style="gap:6px" key=${t.key}><span class="t" style="font-weight:800">${t.emoji} ${t.label}</span>${seg}</div>`
              : html`<div class="between" key=${t.key}><span class="t" style="font-weight:800">${t.emoji} ${t.label}</span><div style="width:${t.max > 1 ? 170 : 120}px">${seg}</div></div>`; })
        : html`
          ${e.backupCoach && orow('📋 Backup coach', slots.filter((x) => x.kind === 'coach'), coaches.length < 2 && coaches[0] ? html`<button type="button" class="opill open" onClick=${() => setCoaches((c) => c.concat(['']))}><${Icon} name="plus" size=${14} />tweede</button>` : null)}
          ${rows.map((t) => orow(`${t.emoji} ${t.label}`, slots.filter((x) => x.kind === 'task' && x.key === t.key)))}
          ${warnSlots.map((x) => { const alt = x.kind === 'task' ? suggest(x.key, x.i, x.id) : ''; return html`<div class="twarn" key=${'w' + x.key + x.i}><span>${nameOf(x.id)} is afgemeld</span>${alt ? html`<button type="button" class="chip tp-chip" onClick=${() => apply(slotPut(e, x, alt), `${nameOf(alt)} vervangt ${nameOf(x.id)}`)}>Vervang door ${nameOf(alt)}</button>` : html`<button type="button" class="chip tp-chip" onClick=${() => setPick(x)}>Kies een ander</button>`}</div>`; })}
          ${travelOf(e) && noDrive.length > 0 && html`<div class="twarn" style="color:var(--muted)"><span>Rijdt deze keer niet:</span>
            <span class="wrap">${noDrive.map((id) => html`<button type="button" class="chip tp-chip" aria-label=${nameOf(id) + ' kan toch rijden'} onClick=${() => undoDrive(id)}>${nameOf(id)} ↺</button>`)}</span></div>`}
          ${!rows.length && !e.backupCoach && html`<span class="small">Nog geen taken bij deze wedstrijd. Zet hieronder iets aan of kies Aantallen.</span>`}`}
      <div class="between">
        <span class="small">${counts ? 'Wijkt deze wedstrijd af van de standaard? Pas het hier aan.' : rows.length ? 'Tik op een naam om iemand anders te kiezen, te ruilen of iemand erbij te zetten.' : ''}</span>
        <button type="button" class="link" onClick=${() => setCounts(!counts)}>${counts ? 'Klaar' : 'Aantallen'}</button>
      </div>
    </div>
    <section class="card tk-extra">
      <span class="tk-xh">Deze wedstrijd ook</span>
      <div class="tk-xrow"><span class="tp-ti" aria-hidden="true">📋</span><span class="tp-st"><b>Backup coach</b><small>Als de vaste coaches er niet zijn</small></span>
        <${Switch} on=${!!e.backupCoach} label="Backup coach" onChange=${toggleCoach} /></div>
      ${(e.zaal || e.zaalwacht) && html`<div class="tk-xrow"><span class="tp-ti" aria-hidden="true">🏟️</span><span class="tp-st"><b>Zaalwacht</b><small>Dan komen fluiten, wedstrijdbord en gastheer/-vrouw erbij</small></span>
        <${Switch} on=${!!e.zaalwacht} label="Zaalwacht" onChange=${() => setE((x) => setZaalwacht(x, !x.zaalwacht, team))} /></div>`}
      <div class="tk-xrow"><span class="tp-ti" aria-hidden="true">☕</span><span class="tp-st"><b>Bardienst</b><small>Als de club jullie heeft ingedeeld</small></span>
        <${Switch} on=${!!e.clubtaken} label="Bardienst" onChange=${() => setE((x) => setClubtaken(x, !x.clubtaken, team))} /></div>
    </section>`}

    ${tab === 'bericht' && html`
    <${Seg} value=${kind} onChange=${setKind} options=${[['vol', 'Volledig'], ['kort', 'Herinnering']]} />
    ${kind === 'vol'
      ? html`<div class="col"><label class="label" for="s-note">Eigen mededeling</label>
      <input id="s-note" class="input" value=${e.note || ''} placeholder="Neem een donker shirt mee" onInput=${(ev) => set('note', ev.target.value)} />
      <span class="small">Komt in het bericht, onder datum en plaats. De rest blijft vanzelf kloppen.</span></div>`
      : html`<span class="small">Kort bericht voor de dag ervoor: wanneer, waar en wie wat doet.</span>`}
    <div class="msgprev" aria-label="Voorbeeld van het bericht">${wa(msgOf(e))}</div>
    <div class="row">
      <button type="button" class="btn soft grow" onClick=${share}><${Icon} name="share" size=${18} /> Delen</button>
      <button type="button" class="btn plain grow" onClick=${copy}><${Icon} name="copy" size=${18} /> Kopieer</button>
    </div>
    ${kind === 'vol' && html`<button type="button" class="btn plain block" onClick=${agenda}><${Icon} name="calendar" size=${18} /> In agenda zetten</button>`}
    ${showText && html`<textarea class="input" style="height:180px;padding:10px;font-size:14px;font-weight:600" readonly value=${msgOf(e)} onFocus=${(ev) => ev.target.select()}></textarea>
      <span class="small">Kopiëren lukte niet automatisch: houd de tekst vast en kies Kopieer.</span>`}
    <button type="button" class="link bv-open" onClick=${() => setMsgOpen(true)}><${Icon} name="edit" size=${16} /> Standaardbericht aanpassen</button>`}
    </${TabPane}>

    ${msgOpen && html`<${MessageSettings} team=${team} sample=${e} season=${e.season || seasonOf(e.date)} onClose=${() => setMsgOpen(false)} />`}
    ${pick && html`<${SlotPicker} team=${team} e=${e} slot=${pick} best=${pick.kind === 'coach' ? '' : suggest(pick.key, pick.i, slotHolder(e, pick))} onApply=${apply} onClose=${() => setPick(null)} />`}
  </${Sheet}>`;
}
