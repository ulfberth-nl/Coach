import { html, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam } from '../store.js';
import { Icon, Sheet, Seg, Confirm, toast } from '../ui.js';
import { ALL_TASKS, COACH_OK, LUIK, taskByKey, tasksOf, coachesOf, needsOf, viewEntry, upcomingOf, planSeason, taskTally, openCount, swapOptions, swapSlots, assignSlot, skipOf, coachKidsOf } from '../taken.js';
import { buildTaskOverview, copyText, gamesOf, whereOf } from './seizoen.js';

// Takenplanner (wens Raymond, v0.44.6, indeling per soort wedstrijd v0.44.7): alle taken voor ouders van de komende
// wedstrijden in één overzicht, in één keer eerlijk verdelen, ruilen in twee tikken en het overzicht voor de groepsapp.
// Taken voor ouders is een vervelend stuk van het coachen: dit moet het makkelijk maken.
export function TakenPlanner({ team, matches, season, onClose }) {
  const played = new Set(matches.filter((m) => m.teamId === team.id && m.finished && m.scheduleId).map((m) => m.scheduleId));
  const entries = upcomingOf(team, season, played).map((e) => viewEntry(team, e));
  const players = team.players.filter((p) => !p.guest && p.active !== false);
  const nameOf = (id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  const coachKids = coachKidsOf(team);
  const needs = needsOf(team);
  const open = openCount(team, entries);
  const tally = taskTally(team, season);
  const [needsOpen, setNeedsOpen] = useState(false);
  const [kind, setKind] = useState(team.type === 'zaal' ? 'zaal' : 'veld');
  const [whoOpen, setWhoOpen] = useState(false);
  const [sel, setSel] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [text, setText] = useState(null);
  // welke taken spelen bij dit team (voor Wie doet wat): zaaltaken alleen als er zaal is
  const zaalToo = team.type === 'zaal' || entries.some((e) => e.zaal);
  // fruit (v0.44.11, wens Raymond): aan of uit per soort; oudere jeugdteams doen geen fruit meer
  const fruitOn = (team.type === 'zaal' ? needsOf(team).zaal.fruit : needsOf(team).veld.fruit) > 0 || entries.some((e) => (e.tasks.fruit || []).length > 0);
  const known = ALL_TASKS.filter((t) => (zaalToo || (t.key !== 'scorebord' && t.key !== 'gastheer')) && (fruitOn || t.key !== 'fruit'));

  const setNeed = (group, key, n) => update((d) => { const t = activeTeam(d); const cur = needsOf(t); cur[group][key] = n; t.taskNeeds = { veld: cur.veld, zaal: cur.zaal, club: cur.club }; });
  const toggleSkip = (key, id) => update((d) => {
    const t = activeTeam(d);
    const sk = { ...(t.taskSkip || {}) };
    const a = sk[key] || [];
    sk[key] = a.indexOf(id) !== -1 ? a.filter((x) => x !== id) : a.concat([id]);
    t.taskSkip = sk;
  });
  const toggleCoach = (id) => update((d) => { const t = activeTeam(d); const a = t.taskCoaches || []; t.taskCoaches = a.indexOf(id) !== -1 ? a.filter((x) => x !== id) : a.concat([id]); });
  const distribute = (again = false) => {
    let after = 0;
    update((d) => {
      const t = activeTeam(d);
      t.schedule = planSeason(t, season, { played, fresh: again });
      after = openCount(t, upcomingOf(t, season, played));
    });
    setSel(null);
    const n = open - after;
    toast((again ? 'Opnieuw verdeeld' : `${n} ${n === 1 ? 'taak' : 'taken'} verdeeld`) + (after ? ` · ${after} open: niemand meer vrij` : ''));
  };
  // ruilen of overnemen: de wedstrijden eerst zoals ze in de planner staan (met plekken), dan de wijziging
  const change = (fn, msg) => {
    update((d) => {
      const t = activeTeam(d);
      const ids = new Set(entries.map((e) => e.id));
      t.schedule = fn((t.schedule || []).map((x) => (ids.has(x.id) ? viewEntry(t, x) : x)));
    });
    setSel(null);
    toast(msg);
  };
  const copy = () => {
    const msg = buildTaskOverview(team, entries, season);
    copyText(msg, 'Overzicht gekopieerd · plak het in de groepsapp').then((ok) => { if (!ok) setText(msg); });
  };

  const short = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const day = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const counts = players.filter((p) => coachKids.indexOf(p.id) === -1).map((p) => tally[p.id] || 0);
  const lo = counts.length ? Math.min(...counts) : 0, hi = counts.length ? Math.max(...counts) : 0;
  const anyTally = players.some((p) => tally[p.id]);

  // samenvatting en instellingen van Taken dit seizoen
  const nf = (n) => (n > 1 ? n + ' fluiters' : n ? '1 fluiter' : 'geen fluiter');
  const summary = (team.type === 'zaal'
    ? `Zaal: ${needs.zaal.fruit ? 'fruit' : 'geen fruit'} · zaalwacht ${nf(needs.zaal.fluiten)}, scorebord, gastheer/-vrouw${needs.zaal.rijden ? ' · uit ' + needs.zaal.rijden + ' rijders' : ''}`
    : `Veld: ${needs.veld.fruit ? 'fruit' : 'geen fruit'} · thuis ${nf(needs.veld.fluitenThuis)} · uit ${nf(needs.veld.fluitenUit)}${needs.veld.rijden ? ', ' + needs.veld.rijden + ' rijders' : ''}`)
    + ` · bardienst: bar ${needs.club.bar}${needs.club.tafel ? ', wedstrijdtafel 1' : ' (doet de tafel)'}`;
  const opts = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, from + i === 0 ? 'Geen' : String(from + i)]);
  const row = (t, group, key, from, to) => {
    const seg = html`<${Seg} small label=${t.label + ' ' + group + ' ' + key} value=${needs[group][key] || 0} onChange=${(v) => setNeed(group, key, v)} options=${opts(from, to)} />`;
    // vier keuzes of meer (fluiten geen–3) passen niet naast het label op een klein scherm: dan eronder
    return to - from + 1 > 3
      ? html`<div class="col" style="gap:6px" key=${group + key}><span class="t" style="font-weight:700">${t.emoji} ${t.label}</span>${seg}</div>`
      : html`<div class="between" key=${group + key}><span class="t" style="font-weight:700">${t.emoji} ${t.label}</span><div style="width:${(to - from + 1) * 52 + 12}px">${seg}</div></div>`;
  };
  const rideRow = (group) => html`<div class="col" style="gap:6px"><span class="t" style="font-weight:700">🚗 Rijden</span>
    <${Seg} small label=${'Rijden bij uit ' + group} value=${needs[group].rijden || 0} onChange=${(v) => setNeed(group, 'rijden', v)} options=${opts(0, 4)} /></div>`;
  const sec = (title, note) => html`<div class="col" style="gap:1px;margin-top:4px"><span class="label">${title}</span>${note && html`<span class="small">${note}</span>`}</div>`;
  const fixed = (keys) => html`<span class="small">${keys.map((k) => taskByKey(k).emoji + ' ' + taskByKey(k).short).join(' · ')}: 1</span>`;

  // keuzepaneel onder een plek: wie neemt het over, of met wie is er geruild
  const panel = (e, t, i, from) => {
    const s = { id: e.id, key: t.key, i };
    const rows = players.filter((p) => p.id !== from)
      .map((p) => ({ p, o: swapOptions(team, entries, s, p.id) }))
      .filter((r) => r.o.take || r.o.swaps.length)
      .sort((a, b) => (tally[a.p.id] || 0) - (tally[b.p.id] || 0));
    return html`<div class="tp-panel">
      <span class="small">${from ? html`Ruil van <b>${nameOf(from)}</b>: kies wie het overneemt, of de beurt die ${nameOf(from)} daarvoor terug doet.` : 'Wie doet het? Wie de minste taken heeft, staat bovenaan.'}</span>
      ${rows.map(({ p, o }) => html`<div class="tp-cand" key=${p.id}>
        <span class="tp-cname">${p.nick || p.name}<span class="small">${tally[p.id] || 0}×</span></span>
        <span class="wrap">
          ${o.take && html`<button type="button" class="chip tp-chip" onClick=${() => change((sch) => assignSlot(sch, s, p.id), from ? `${p.nick || p.name} neemt het over` : `${p.nick || p.name} ingedeeld`)}>${from ? 'Neemt over' : 'Kies'}</button>`}
          ${o.swaps.map((b) => { const x = entries.find((y) => y.id === b.id); const tb = taskByKey(b.key); return html`<button type="button" class="chip tp-chip" aria-label=${'Ruilen met ' + tb.short + ' ' + day(x.date)} onClick=${() => change((sch) => swapSlots(sch, s, b), `Geruild: ${nameOf(from)} ↔ ${p.nick || p.name}`)}>↔ ${tb.emoji} ${b.id === e.id ? tb.short : day(x.date)}</button>`; })}
        </span>
      </div>`)}
      ${!rows.length && html`<span class="small">Niemand is vrij voor deze taak.</span>`}
      <div class="row">
        ${from && html`<button type="button" class="btn plain grow" style="min-height:40px" onClick=${() => change((sch) => assignSlot(sch, s, ''), 'Plek weer open')}>Maak leeg</button>`}
        <button type="button" class="btn plain grow" style="min-height:40px" onClick=${() => setSel(null)}>Sluiten</button>
      </div>
    </div>`;
  };

  return html`<${Sheet} onClose=${onClose} label="Taken voor ouders">
    <span class="h2" style="font-size:22px">Taken voor ouders</span>
    <span class="sub">${entries.length
      ? html`Op basis van de <b>${entries.length} ${entries.length === 1 ? 'wedstrijd' : 'wedstrijden'}</b> in je programma vanaf vandaag. Komt er een wedstrijd bij? Tik dan weer op <b>Verdeel onder teamleden</b>: wat al ingevuld is, blijft staan.`
      : 'Er staan nog geen komende wedstrijden in je programma. Voeg ze eerst toe bij Programma; daarna verdeel je hier alle taken in één keer.'}</span>

    <div class="taskblock">
      <button type="button" class="tp-fold" aria-expanded=${needsOpen ? 'true' : 'false'} onClick=${() => setNeedsOpen(!needsOpen)}>
        <span class="col" style="gap:1px;text-align:left"><span class="t" style="font-weight:800">Taken dit seizoen</span>
          <span class="small">${summary}</span></span>
        <span class=${'tp-chev' + (needsOpen ? ' open' : '')}><${Icon} name="chev" size=${16} /></span>
      </button>
      ${needsOpen && html`<${Seg} label="Veld of zaal" value=${kind} onChange=${setKind} options=${[['veld', 'Veld'], ['zaal', 'Zaal']]} />
        ${sec('Teamtaken · elke wedstrijd', 'Geen fruit meer (oudere jeugd)? Zet fruit op Geen. Invalcoach zet je per wedstrijd aan met Backup coach.')}
        ${row(taskByKey('fruit'), kind, 'fruit', 0, 1)}
        ${kind === 'veld' && html`
          ${sec('Thuis')}
          ${row(taskByKey('fluiten'), 'veld', 'fluitenThuis', 0, 3)}
          ${sec('Uit')}
          ${row(taskByKey('fluiten'), 'veld', 'fluitenUit', 0, 3)}
          ${rideRow('veld')}`}
        ${kind === 'zaal' && html`
          ${sec('Zaalwacht · als die aan staat', 'Thuis of uit maakt niet uit.')}
          ${row(taskByKey('fluiten'), 'zaal', 'fluiten', 0, 3)}
          ${fixed(['scorebord', 'gastheer'])}
          ${sec('Andere zaal')}
          ${rideRow('zaal')}`}
        ${sec('Bardienst · als je die bij de wedstrijd aanzet', 'Wedstrijdtafel op Geen: de bar doet de tafel erbij.')}
        ${row(taskByKey('bar'), 'club', 'bar', 1, 2)}
        ${row(taskByKey('tafel'), 'club', 'tafel', 0, 1)}
        <span class="small">Fluiten op Geen: geen scheidsrechter nodig. Rijden: eerst de vaste coaches, de invalcoaches en de fluiters van die wedstrijd, dan andere ouders. Een drie-, vier- of vijfluik telt als één dag. Geldt voor wedstrijden waar nog niemand is ingevuld; afwijken kan per wedstrijd.</span>`}
    </div>

    <div class="taskblock">
      <button type="button" class="tp-fold" aria-expanded=${whoOpen ? 'true' : 'false'} onClick=${() => setWhoOpen(!whoOpen)}>
        <span class="col" style="gap:1px;text-align:left"><span class="t" style="font-weight:800">Wie doet wat</span>
          <span class="small">${[coachKids.length ? `Vaste coaches: ${coachKids.map(nameOf).join(', ')}` : '', ...known.filter((t) => ((team.taskSkip || {})[t.key] || []).length).map((t) => `${t.label}: ${players.filter((p) => skipOf(team, t.key).indexOf(p.id) === -1).length} van ${players.length}`)].filter(Boolean).join(' · ') || 'Iedereen doet alles'}</span></span>
        <span class=${'tp-chev' + (whoOpen ? ' open' : '')}><${Icon} name="chev" size=${16} /></span>
      </button>
      ${whoOpen && html`<div class="col" style="gap:6px">
          <span class="label">📋 Vaste coaches</span>
          <span class="small">Tik het kind van elke vaste coach. ${fruitOn ? 'Coaches rijden als eerste en doen verder alleen fruit.' : 'Coaches rijden als eerste en krijgen verder geen taken.'}</span>
          <div class="wrap">${players.map((p) => html`<button type="button" class="chip" aria-pressed=${coachKids.indexOf(p.id) !== -1 ? 'true' : 'false'} onClick=${() => toggleCoach(p.id)}>${p.nick || p.name}</button>`)}</div>
        </div>
        <span class="small" style="margin-top:6px">Per taak: tik een naam uit als die ouder het niet doet, bijvoorbeeld niet fluiten of geen auto. Verdelen houdt daar rekening mee.</span>
        ${known.map((t) => html`<div class="col" style="gap:6px" key=${t.key}>
          <span class="label">${t.emoji} ${t.label}</span>
          <div class="wrap">${players.map((p) => { const coach = coachKids.indexOf(p.id) !== -1 && COACH_OK.indexOf(t.key) === -1; return html`<button type="button" class="chip" disabled=${coach} aria-pressed=${skipOf(team, t.key).indexOf(p.id) === -1 ? 'true' : 'false'} onClick=${() => toggleSkip(t.key, p.id)}>${p.nick || p.name}${coach ? ' · coach' : ''}</button>`; })}</div>
        </div>`)}`}
    </div>

    ${entries.length > 0 && html`<button type="button" class="btn primary block" disabled=${!open} onClick=${() => distribute(false)}><${Icon} name="team" size=${18} /> Verdeel onder teamleden</button>
      <div class="between" style="margin-top:-4px">
        <span class="small">${open ? `${open} ${open === 1 ? 'plek' : 'plekken'} nog open` : 'Alle taken zijn verdeeld'}</span>
        ${!open && html`<button type="button" class="link" onClick=${() => setFresh(true)}>Opnieuw verdelen</button>`}
      </div>
      <button type="button" class="btn soft block" onClick=${copy}><${Icon} name="copy" size=${18} /> Kopieer voor WhatsApp</button>
      <span class="small">In het bericht staat het overzicht per wedstrijd en per kind, en dat ouders bij verhindering zelf ruilen en het de coach laten weten. Is er geruild? Tik hieronder op de naam en kies met wie.</span>`}
    ${text && html`<textarea class="input" style="height:180px;padding:10px;font-size:14px;font-weight:600" readonly value=${text} onFocus=${(ev) => ev.target.select()}></textarea>
      <span class="small">Kopiëren lukte niet automatisch: houd de tekst vast en kies Kopieer.</span>`}

    ${anyTally && html`<div class="col" style="gap:6px">
      <span class="label">Dit seizoen: ${lo === hi ? `iedereen ${hi} ${hi === 1 ? 'taak' : 'taken'}` : `${lo} tot ${hi} taken per gezin`}${coachKids.length ? ' (coaches niet meegeteld)' : ''}</span>
      <div class="wrap">${players.map((p) => html`<span class="tp-count">${p.nick || p.name}${coachKids.indexOf(p.id) !== -1 ? ' · coach' : ''} <b>${tally[p.id] || 0}</b></span>`)}</div>
    </div>`}

    ${entries.map((e) => {
      const slots = tasksOf(e).flatMap((t) => (e.tasks[t.key] || []).map((id, i) => ({ t, i, id })));
      const absent = e.absent || [];
      const co = coachesOf(e);
      const games = gamesOf(team, e);
      const info = [games ? games.map((g) => `${g.time ? g.time + ' ' : ''}${g.opponent || 'Tegenstander'}`).join(' · ') : '', e.zaalwacht ? '🏟️ zaalwacht' : '', e.clubtaken ? '☕ bardienst' : '', e.backupCoach ? '📋 backup coach: ' + (co.length ? co.map(nameOf).join(', ') : 'gezocht') : '',
        absent.length ? 'afgemeld: ' + absent.map(nameOf).join(', ') : '', (e.noDrive || []).length && tasksOf(e).some((t) => t.key === 'rijden') ? 'rijdt niet: ' + e.noDrive.map(nameOf).join(', ') : ''].filter(Boolean);
      return html`<div class="tp-match" key=${e.id}>
        <div class="tp-head"><b>${short(e.date)}${!games && e.time ? ' · ' + e.time : ''}</b><span class="tp-opp">${games ? cap(LUIK[e.luik] || LUIK[games.length + 1] || 'speeldag') : e.opponent || 'Tegenstander'}</span><span class="small">${whereOf(e).toLowerCase()}</span></div>
        ${info.length > 0 && html`<span class="small">${info.join(' · ')}</span>`}
        ${slots.map(({ t, i, id }) => {
          const on = sel && sel.id === e.id && sel.key === t.key && sel.i === i;
          const warn = id && absent.indexOf(id) !== -1;
          return html`<div class="col" style="gap:6px" key=${t.key + i}>
            <button type="button" class=${'tp-slot' + (on ? ' on' : '') + (id ? '' : ' open') + (warn ? ' warn' : '')} aria-expanded=${on ? 'true' : 'false'} onClick=${() => setSel(on ? null : { id: e.id, key: t.key, i })}>
              <span class="tp-task">${t.emoji} ${cap(t.short)}</span>
              <span class="tp-name">${id ? nameOf(id) : 'open'}${warn ? html` <span class="tp-tag">afgemeld</span>` : ''}</span>
              <${Icon} name="swaparrows" size=${16} />
            </button>
            ${on && panel(e, t, i, id)}
          </div>`;
        })}
        ${!slots.length && html`<span class="small">Geen taken bij deze wedstrijd.</span>`}
      </div>`;
    })}

    <button type="button" class="btn plain block" onClick=${onClose}>Klaar</button>
    ${fresh && html`<${Confirm} title="Alles opnieuw verdelen?" text="Alle namen bij de komende wedstrijden gaan eruit en worden opnieuw eerlijk verdeeld, ook geruilde taken. De backup coach blijft staan." yes="Opnieuw verdelen"
      onYes=${() => { setFresh(false); distribute(true); }} onClose=${() => setFresh(false)} />`}
  </${Sheet}>`;
}
