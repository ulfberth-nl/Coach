import { html, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam } from '../store.js';
import { Icon, Sheet, Seg, Confirm, Stepper, Reveal, TabPane, toast } from '../ui.js';
import { ALL_TASKS, COACH_OK, LUIK, taskByKey, tasksOf, coachesOf, needsOf, viewEntry, upcomingOf, planSeason, taskTally, openCount, swapSlots, skipOf, coachKidsOf, coachDoes, putAt, slotHolder } from '../taken.js';
import { buildTaskOverview, copyText, gamesOf, whereOf } from './seizoen.js';
import { SlotPicker } from './slotpicker.js';
import { MessageSettings } from './berichtvorm.js';

// Teamtaken (v0.44.6 takenplanner; v0.47.11 opnieuw ingedeeld, wens Raymond: 'de taken moeten mooier instelbaar zijn,
// de kopjes zijn klein en het ziet er verwarrend uit; denk mee hoe we dit handig weergeven, instellen, automatisch
// indelen en achteraf tweaken'). Drie tabbladen in een venster dat zijn hoogte houdt:
// - Rooster: hoeveel er open staat met één knop Verdeel eerlijk, per wedstrijd een kaart met de namen als knopjes
//   (tik = dezelfde kiezer als in het wedstrijdvenster, plus ruilen met een andere dag), en de verdeling per gezin;
// - Aantallen: per soort wedstrijd wat er standaard nodig is, met −/+;
// - Wie doet wat: vaste coaches en per taak wie meedoet.
// Taken voor ouders is een vervelend stuk van het coachen: dit moet het makkelijk maken.
const TABS = ['rooster', 'aantal', 'wie'];

export function TakenPlanner({ team, matches, season, onClose, start = 'rooster' }) {
  const played = new Set(matches.filter((m) => m.teamId === team.id && m.finished && m.scheduleId).map((m) => m.scheduleId));
  const entries = upcomingOf(team, season, played).map((e) => viewEntry(team, e));
  const players = team.players.filter((p) => !p.guest && p.active !== false);
  const nameOf = (id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  const coachKids = coachKidsOf(team);
  const needs = needsOf(team);
  const open = openCount(team, entries);
  const tally = taskTally(team, season);
  const [tab, setTab] = useState(start);
  const [pick, setPick] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [text, setText] = useState(null);
  const [msg, setMsg] = useState(false);
  const [who, setWho] = useState(null);
  // welke soorten spelen bij dit team
  const zaalToo = team.type === 'zaal' || entries.some((e) => e.zaal);
  const veldToo = team.type !== 'zaal' || entries.some((e) => !e.zaal);
  // fruit (v0.44.11): aan of uit per soort; oudere jeugdteams doen geen fruit meer
  const fruitOn = (zaalToo && needs.zaal.fruit > 0) || (veldToo && needs.veld.fruit > 0) || entries.some((e) => (e.tasks.fruit || []).length > 0);
  // Wie doet wat: alle taken (ook als ze nu uit staan, dan kun je het vast instellen), zaaltaken alleen als er zaal is
  const optOn = (k) => (veldToo && needs.veld[k] > 0) || (zaalToo && needs.zaal[k] > 0) || entries.some((e) => (e.tasks[k] || []).length > 0);
  const known = ALL_TASKS.filter((t) => zaalToo || (t.key !== 'scorebord' && t.key !== 'gastheer'));

  // ---------- opslaan ----------
  const setNeed = (group, key, n) => update((d) => { const t = activeTeam(d); const cur = needsOf(t); cur[group][key] = n; t.taskNeeds = { veld: cur.veld, zaal: cur.zaal, club: cur.club }; });
  const toggleSkip = (key, id) => update((d) => {
    const t = activeTeam(d);
    const sk = { ...(t.taskSkip || {}) };
    const a = sk[key] || [];
    sk[key] = a.indexOf(id) !== -1 ? a.filter((x) => x !== id) : a.concat([id]);
    t.taskSkip = sk;
  });
  // een vaste coach die deze taak toch doet (bijvoorbeeld de moeder die fluit)
  const toggleCoachDo = (key, id) => update((d) => {
    const t = activeTeam(d);
    const cd = { ...(t.taskCoachDo || {}) };
    const a = cd[key] || [];
    cd[key] = a.indexOf(id) !== -1 ? a.filter((x) => x !== id) : a.concat([id]);
    t.taskCoachDo = cd;
  });
  const toggleCoach = (id) => update((d) => { const t = activeTeam(d); const a = t.taskCoaches || []; t.taskCoaches = a.indexOf(id) !== -1 ? a.filter((x) => x !== id) : a.concat([id]); });
  // elke wijziging aan het rooster met Ongedaan
  const withUndo = (fn, msgText) => {
    let before = null;
    update((d) => {
      const t = activeTeam(d);
      before = t.schedule;
      const ids = new Set(entries.map((e) => e.id));
      t.schedule = fn((t.schedule || []).map((x) => (ids.has(x.id) ? viewEntry(t, x) : x)), t);
    });
    toast(typeof msgText === 'function' ? msgText() : msgText, { label: 'Ongedaan', run: () => update((d) => { activeTeam(d).schedule = before; }) });
  };
  const distribute = (again = false) => {
    let after = 0;
    withUndo((sch, t) => {
      const res = planSeason({ ...t, schedule: sch }, season, { played, fresh: again });
      after = openCount({ ...t, schedule: res }, upcomingOf({ ...t, schedule: res }, season, played));
      return res;
    }, () => { const n = open - after; return (again ? 'Opnieuw verdeeld' : `${n} ${n === 1 ? 'taak' : 'taken'} verdeeld`) + (after ? ` · ${after} open: niemand meer vrij` : ''); });
  };
  const share = async () => {
    const t = buildTaskOverview(team, entries, season);
    if (navigator.share) {
      try { await navigator.share({ text: t }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    copyText(t, 'Overzicht gekopieerd · plak het in de groepsapp').then((ok) => { if (!ok) setText(t); });
  };

  // ---------- helpers voor de weergave ----------
  const short = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dateTile = (iso) => { const d = new Date(iso + 'T12:00:00'); return html`<span class="mdate tp-date"><b>${d.getDate()}</b><span>${d.toLocaleDateString('nl-NL', { month: 'short' }).replace('.', '')}</span></span>`; };
  let filled = 0, total = 0;
  for (const e of entries) for (const t of tasksOf(e)) { const a = e.tasks[t.key] || []; total += a.length; filled += a.filter(Boolean).length; }
  const R = 19, C = 2 * Math.PI * R, frac = total ? filled / total : 1;

  // ---------- Rooster ----------
  const pillsFor = (e, list, kind, key) => list.map((id, i) => {
    const warn = id && (e.absent || []).indexOf(id) !== -1;
    return html`<button type="button" key=${key + i} class=${'tp-pill' + (id ? '' : ' open') + (warn ? ' warn' : '')}
      aria-label=${`${kind === 'coach' ? 'Backup coach' : taskByKey(key).label} ${short(e.date)}: ${id ? nameOf(id) : 'open'}`}
      onClick=${() => setPick({ id: e.id, slot: { kind, key, i } })}>${id ? nameOf(id) : 'open'}${warn ? html`<small>afgemeld</small>` : ''}</button>`;
  });
  const matchCard = (e) => {
    const games = gamesOf(team, e);
    const rows = tasksOf(e).filter((t) => (e.tasks[t.key] || []).length);
    const tags = [e.zaalwacht ? '🏟️ zaalwacht' : '', e.clubtaken ? '☕ bardienst' : '', (e.absent || []).length ? `🙋 afgemeld: ${e.absent.map(nameOf).join(', ')}` : '',
      (e.noDrive || []).length && tasksOf(e).some((t) => t.key === 'rijden') ? `rijdt niet: ${e.noDrive.map(nameOf).join(', ')}` : ''].filter(Boolean);
    return html`<section class="card tp-mcard" key=${e.id}>
      <div class="tp-mh">${dateTile(e.date)}
        <span class="tp-mt"><b>${games ? cap(LUIK[e.luik] || LUIK[games.length + 1] || 'speeldag') : e.opponent || 'Tegenstander'}</b>
          <small>${[whereOf(e), games ? games.map((g) => `${g.time ? g.time + ' ' : ''}${g.opponent || 'Tegenstander'}`).join(' · ') : e.time].filter(Boolean).join(' · ')}</small></span>
      </div>
      ${tags.length > 0 && html`<div class="tp-tags">${tags.map((x) => html`<span key=${x}>${x}</span>`)}</div>`}
      ${e.backupCoach && html`<div class="tp-trow"><span class="tp-ti" aria-hidden="true">📋</span><span class="tp-tl">Backup coach</span>
        <span class="tp-pills">${pillsFor(e, e.coaches && e.coaches.length ? e.coaches : [''], 'coach', 'coach')}</span></div>`}
      ${rows.map((t) => html`<div class="tp-trow" key=${t.key}><span class="tp-ti" aria-hidden="true">${t.emoji}</span><span class="tp-tl">${t.label}</span>
        <span class="tp-pills">${pillsFor(e, e.tasks[t.key], 'task', t.key)}</span></div>`)}
      ${!rows.length && !e.backupCoach && html`<span class="small tp-none">Geen taken bij deze wedstrijd.</span>`}
    </section>`;
  };
  // verdeling per gezin dit seizoen (coaches apart: zij coachen al)
  const fam = players.map((p) => ({ p, n: tally[p.id] || 0, coach: coachKids.indexOf(p.id) !== -1 })).sort((a, b) => b.n - a.n || (a.p.nick || a.p.name).localeCompare(b.p.nick || b.p.name, 'nl'));
  const counts = fam.filter((x) => !x.coach).map((x) => x.n);
  const lo = counts.length ? Math.min(...counts) : 0, hi = counts.length ? Math.max(...counts) : 0;
  const top = Math.max(1, ...fam.map((x) => x.n));
  const rooster = html`
    <section class="card tp-hero">
      <div class="tt-hero tp-hh">
        <svg class=${'tt-ring' + (open ? '' : ' done')} viewBox="0 0 48 48" aria-hidden="true">
          <circle class="tt-tr" cx="24" cy="24" r=${R} />
          ${filled > 0 && html`<circle class="tt-fl" cx="24" cy="24" r=${R} style=${`stroke-dasharray:${(C * frac).toFixed(1)} ${C.toFixed(1)}`} />`}
        </svg>
        <span class="tt-num num" aria-hidden="true">${open ? open : '✓'}</span>
        <span class="tt-t"><b>${entries.length ? (open ? `${open} ${open === 1 ? 'plek' : 'plekken'} open` : 'Alles verdeeld') : 'Geen wedstrijden'}</b>
          <small>${entries.length ? `${entries.length} ${entries.length === 1 ? 'wedstrijd' : 'wedstrijden'} · ${filled} van ${total} ingevuld` : 'Zet eerst wedstrijden in het programma'}</small></span>
      </div>
      ${entries.length > 0 && (open
        ? html`<button type="button" class="btn primary block" onClick=${() => distribute(false)}><${Icon} name="team" size=${18} /> Verdeel eerlijk</button>`
        : html`<button type="button" class="btn plain block" onClick=${() => setFresh(true)}>Alles opnieuw verdelen</button>`)}
      ${entries.length > 0 && html`<div class="row">
        <button type="button" class="btn soft grow" onClick=${share}><${Icon} name="share" size=${18} /> Deel overzicht</button>
        <button type="button" class="btn plain grow" onClick=${() => setMsg(true)}><${Icon} name="edit" size=${18} /> Bericht</button>
      </div>`}
      <span class="small tp-hint">${open ? 'Verdeel eerlijk vult de open plekken; wat al ingevuld is blijft staan.' : 'Tik op een naam om iemand anders te kiezen, te ruilen of er iemand bij te zetten.'}</span>
      ${text && html`<textarea class="input" style="height:180px;padding:10px;font-size:14px;font-weight:600" readonly value=${text} onFocus=${(ev) => ev.target.select()}></textarea>
        <span class="small">Kopiëren lukte niet automatisch: houd de tekst vast en kies Kopieer.</span>`}
    </section>
    ${entries.map(matchCard)}
    ${fam.some((x) => x.n) && html`<section class="card tp-fair">
      <div class="tp-sh"><b>Verdeling dit seizoen</b><small>${lo === hi ? `Iedereen ${hi} ${hi === 1 ? 'taak' : 'taken'}` : `${lo} tot ${hi} taken per gezin`}${coachKids.length ? ' · coaches apart' : ''}</small></div>
      ${fam.map(({ p, n, coach }) => html`<div class="tp-frow" key=${p.id}>
        <span class="tp-fn">${p.nick || p.name}${coach ? html`<small>coach</small>` : ''}</span>
        <span class="pbar"><span style=${`width:${Math.max(n ? 6 : 0, (n / top) * 100)}%`}><i style="flex:1 1 0;background:var(--blue-2-line)"></i></span></span>
        <span class="tp-fc num">${n}</span>
      </div>`)}
    </section>`}`;

  // ---------- Aantallen ----------
  const srow = (t, title, sub, group, key, min, max) => html`<div class="tp-srow" key=${group + key}>
    <span class="tp-ti" aria-hidden="true">${t.emoji}</span>
    <span class="tp-st"><b>${title}</b>${sub && html`<small>${sub}</small>`}</span>
    <${Stepper} small value=${needs[group][key] || 0} min=${min} max=${max} zero="Geen" label=${title} onChange=${(v) => setNeed(group, key, v)} />
  </div>`;
  const aantal = html`
    ${veldToo && html`<section class="card tp-set">
      <div class="tp-sh"><b>Veld</b><small>Bij elke veldwedstrijd</small></div>
      ${srow(taskByKey('fruit'), 'Fruit', 'Op Geen als jullie geen fruit meer doen', 'veld', 'fruit', 0, 1)}
      ${srow(taskByKey('bidons'), 'Bidons', 'Bidons vullen en meenemen', 'veld', 'bidons', 0, 2)}
      ${srow(taskByKey('keepershulp'), 'Keepershulp', 'Helpt de keeper aankleden, neemt de ballentas en de cornermaskers mee', 'veld', 'keepershulp', 0, 1)}
      ${srow(taskByKey('fluiten'), 'Fluiten thuis', 'Scheidsrechters bij thuiswedstrijden', 'veld', 'fluitenThuis', 0, 3)}
      ${srow(taskByKey('fluiten'), 'Fluiten uit', 'Op Geen als de thuisclub fluit', 'veld', 'fluitenUit', 0, 3)}
      ${srow(taskByKey('rijden'), 'Rijden', 'Bij uitwedstrijden', 'veld', 'rijden', 0, 4)}
    </section>`}
    ${zaalToo && html`<section class="card tp-set">
      <div class="tp-sh"><b>Zaal</b><small>Bij elke zaalwedstrijd</small></div>
      ${srow(taskByKey('fruit'), 'Fruit', 'Op Geen als jullie geen fruit meer doen', 'zaal', 'fruit', 0, 1)}
      ${srow(taskByKey('bidons'), 'Bidons', 'Bidons vullen en meenemen', 'zaal', 'bidons', 0, 2)}
      ${srow(taskByKey('keepershulp'), 'Keepershulp', 'Helpt de keeper aankleden, neemt de ballentas en de cornermaskers mee', 'zaal', 'keepershulp', 0, 1)}
      ${srow(taskByKey('rijden'), 'Rijden', 'Als je in een andere zaal speelt', 'zaal', 'rijden', 0, 4)}
      <div class="tp-sub">Als jullie zaalwacht hebben</div>
      ${srow(taskByKey('fluiten'), 'Fluiten', 'Thuis of uit maakt niet uit', 'zaal', 'fluiten', 0, 3)}
      ${srow(taskByKey('scorebord'), 'Wedstrijdbord', '', 'zaal', 'scorebord', 0, 2)}
      ${srow(taskByKey('gastheer'), 'Gastheer/-vrouw', '', 'zaal', 'gastheer', 0, 2)}
    </section>`}
    <section class="card tp-set">
      <div class="tp-sh"><b>Bardienst</b><small>Als de club jullie indeelt; zet hem aan bij de wedstrijd</small></div>
      ${srow(taskByKey('bar'), 'Bardienst', 'De club verdeelt ze over bar en wedstrijdtafel', 'club', 'bar', 1, 4)}
    </section>
    <span class="small tp-foot">Dit geldt voor wedstrijden waar nog niemand is ingevuld. Wijkt één wedstrijd af? Open hem en kies bij Taken → Aantallen. Een drie-, vier- of vijfluik telt als één dag.</span>`;

  // ---------- Wie doet wat ----------
  const doesIt = (t, id) => (coachKids.indexOf(id) !== -1 && COACH_OK.indexOf(t.key) === -1 ? coachDoes(team, t.key, id) : skipOf(team, t.key).indexOf(id) === -1);
  const toggleDo = (t, id) => (coachKids.indexOf(id) !== -1 && COACH_OK.indexOf(t.key) === -1 ? toggleCoachDo(t.key, id) : toggleSkip(t.key, id));
  const wie = html`
    <section class="card tp-set">
      <div class="tp-sh"><b>Vaste coaches</b><small>Tik het kind van elke vaste coach. Zij rijden als eerste${fruitOn ? ' en doen fruit' : ''}; andere taken alleen als je ze daar hieronder bij zet.</small></div>
      <div class="wrap tp-chips">${players.map((p) => html`<button type="button" class="chip" key=${p.id} aria-pressed=${coachKids.indexOf(p.id) !== -1 ? 'true' : 'false'} onClick=${() => toggleCoach(p.id)}>${p.nick || p.name}</button>`)}</div>
    </section>
    <section class="card tp-set">
      <div class="tp-sh"><b>Per taak</b><small>Tik een taak open en tik iemand uit die het niet doet, bijvoorbeeld niet fluiten of geen auto. Verdeel eerlijk houdt daar rekening mee.</small></div>
      ${known.map((t) => {
        const yes = players.filter((p) => doesIt(t, p.id));
        const no = players.filter((p) => !doesIt(t, p.id));
        const isOpen = who === t.key;
        return html`<div class="tp-wblock" key=${t.key}>
          <button type="button" class="tp-wrow" aria-expanded=${isOpen ? 'true' : 'false'} onClick=${() => setWho(isOpen ? null : t.key)}>
            <span class="tp-ti" aria-hidden="true">${t.emoji}</span>
            <span class="tp-st"><b>${t.label}</b><small>${no.length ? `${yes.length} van ${players.length} · niet: ${no.map((p) => p.nick || p.name).join(', ')}` : 'Iedereen'}${(t.key === 'fruit' ? !fruitOn : (t.key === 'bidons' || t.key === 'keepershulp') && !optOn(t.key)) ? ' · staat nu uit (Aantallen)' : ''}</small></span>
            <span class=${'tp-chev' + (isOpen ? ' open' : '')} aria-hidden="true"><${Icon} name="chev" size=${16} /></span>
          </button>
          <${Reveal} open=${isOpen}><div class="wrap tp-chips">${players.map((p) => {
            const coach = coachKids.indexOf(p.id) !== -1 && COACH_OK.indexOf(t.key) === -1;
            return html`<button type="button" class="chip" key=${p.id} aria-pressed=${doesIt(t, p.id) ? 'true' : 'false'} onClick=${() => toggleDo(t, p.id)}>${p.nick || p.name}${coach ? html` <small class="tp-ctag">coach</small>` : ''}</button>`;
          })}</div></${Reveal}>
        </div>`;
      })}
    </section>
    <span class="small tp-foot">Rijden: eerst de vaste coaches, de invalcoaches en de fluiters van die wedstrijd (die gaan toch), dan andere ouders. Twee taken voor één gezin (bijvoorbeeld vader coacht, moeder fluit) zet je met de hand: tik op de plek en kies Erbij.</span>`;

  // ---------- kiezer ----------
  const pe = pick && entries.find((x) => x.id === pick.id);
  const onPick = (ne, m) => { withUndo((sch) => sch.map((x) => (x.id === ne.id ? ne : x)), m); setPick(null); };
  const onSwapDay = (b, pid, m) => { const s = { id: pick.id, key: pick.slot.key, i: pick.slot.i }; withUndo((sch) => swapSlots(sch, s, b), m); setPick(null); };
  // aanrader: wie dit seizoen de minste taken heeft en vrij is (zoals Verdeel eerlijk zou kiezen)
  const best = (() => {
    if (!pe || pick.slot.kind === 'coach') return '';
    const holder = slotHolder(pe, pick.slot);
    const res = planSeason({ ...team, schedule: (team.schedule || []).map((x) => (x.id === pe.id ? putAt(pe, pick.slot, '') : x)) }, season, { played });
    const after = res.find((x) => x.id === pe.id);
    const id = after ? ((after.tasks || {})[pick.slot.key] || [])[pick.slot.i] : '';
    return id && id !== holder ? id : '';
  })();

  return html`<${Sheet} tall done="Klaar" onClose=${onClose} label="Teamtaken">
    <div class="col" style="gap:2px">
      <span class="h2" style="font-size:22px">Teamtaken</span>
      <span class="small">Wie wat doet bij de komende wedstrijden: eerlijk verdeeld, makkelijk te ruilen.</span>
    </div>
    <div class="sheet-tabs"><${Seg} label="Onderdeel van Teamtaken" value=${tab} onChange=${setTab} options=${[['rooster', 'Rooster'], ['aantal', 'Aantallen'], ['wie', 'Wie doet wat']]} /></div>
    <${TabPane} k=${tab} order=${TABS}>
      ${tab === 'rooster' ? rooster : tab === 'aantal' ? aantal : wie}
    </${TabPane}>
    ${pe && html`<${SlotPicker} team=${team} e=${pe} slot=${pick.slot} best=${best} entries=${entries} onSwapDay=${onSwapDay} onApply=${onPick} onClose=${() => setPick(null)} />`}
    ${msg && html`<${MessageSettings} team=${team} entries=${entries} season=${season} sample=${entries[0] || null} start="overzicht" onClose=${() => setMsg(false)} />`}
    ${fresh && html`<${Confirm} title="Alles opnieuw verdelen?" text="Alle namen bij de komende wedstrijden gaan eruit en worden opnieuw eerlijk verdeeld, ook geruilde taken. De backup coach blijft staan. Je kunt het daarna ongedaan maken." yes="Opnieuw verdelen"
      onYes=${() => { setFresh(false); distribute(true); }} onClose=${() => setFresh(false)} />`}
  </${Sheet}>`;
}
