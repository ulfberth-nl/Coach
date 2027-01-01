import { html, useEffect, useRef, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam, currentMatch, exportData, importData, restorePrevious, addDemo, resetDemo, dropTeam, snapshot } from '../store.js';
import { periodWord, ploegenOn } from '../match.js';
import { suggestKeeper } from './home.js';
import { Seg, Switch, Setting, Stepper, Icon, Confirm, HoldButton, TeamBadge, Reveal, Sheet, toast, STANDS, appInfo, Terms, POS_COLORS, CLUB_COLORS, teamColors } from '../ui.js';
import { devicePrefs, setDevicePref, onDevicePrefs, osReduced, haptic } from '../motion.js';
import { PROFILES, PROFILE_ORDER, profileOf, cachedTune, rememberTune, consequences, setProfile } from '../profiles.js';
import { compute } from '../compute.js';
import { scheduleRefresh } from '../refresh.js';
import { pinOpenUntil, PinGate } from './spelers.js';
import { TeamSwitcher } from '../teamswitch.js';
import { SeasonCard, ArchiveCard } from '../newseason.js';
import { openNews } from '../news.js';

export const APP_VERSION = '0.48.8';

// regels die het wisselprofiel bepaalt; zet je er zelf een, dan wordt het profiel 'Eigen'
const TUNED = ['marge', 'equalTime', 'evenOften', 'maxBenchOn', 'maxBench', 'minInterval', 'turnsPerPeriod', 'priority', 'strongBias'];

// Voorbeeld bij eigen instellingen, ook in de rekendraad
function usePreview(team, present, keeper, on) {
  const sig = on ? JSON.stringify([present, keeper, team.lines, team.periods, team.periodMin, team.keeper, team.rules, team.players.map((p) => [p.id, p.kracht, p.prefs, p.main, p.flex])]) : '';
  const [pv, setPv] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      let s = null;
      try { s = await compute('preview', { team, present, keeperId: keeper }); } catch (e) { s = null; }
      if (!alive) return;
      setPv(s && {
        n: present.length, swaps: s.moments, ok: s.ok, every: s.every, minP: s.minP, maxP: s.maxP, maxStint: Math.round(s.maxStint),
        turns: s.minTurns === s.maxTurns ? `Iedereen ${s.minTurns}× naar de bank` : `${s.minTurns}–${s.maxTurns}× naar de bank`
      });
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [sig]);
  return on ? pv : null;
}

// Profielen doorrekenen voor de selectie, in de rekendraad. Optimistisch: tijdens het rekenen blijven de
// vorige getallen staan (iets vager); pas als je even niets aanpast begint het rekenen.
function useProfiles(team, present, keeper, current, onResult) {
  const sig = JSON.stringify([present, keeper, team.lines, team.periods, team.periodMin, team.keeper, team.type, team.rules.perMoment, team.rules.newLineupAtBreak,
    team.players.map((p) => [p.id, p.kracht, p.prefs, p.main, p.flex])]);
  const known = () => { const o = {}; for (const k of PROFILE_ORDER) { const c = cachedTune(team, k, present, keeper); if (c !== undefined) o[k] = c; } return o; };
  const [res, setRes] = useState(known);
  const [busy, setBusy] = useState(false);
  const cb = useRef(onResult);
  cb.current = onResult;
  useEffect(() => {
    let alive = true;
    const have = known();
    const todo = PROFILE_ORDER.filter((k) => !(k in have)).sort((a, b) => (b === current) - (a === current));
    if (!todo.length) { setRes(have); setBusy(false); return undefined; }
    setBusy(true);
    const t = setTimeout(async () => {
      const out = { ...have };
      for (const k of todo) {
        let r = null;
        try { r = await compute('tune', { team, key: k, present, keeperId: keeper }); } catch (e) { r = null; }
        if (!alive) return;
        rememberTune(team, k, present, keeper, r);
        out[k] = r;
        if (cb.current) cb.current(k, r);
      }
      setRes(out);
      setBusy(false);
    }, 450);
    return () => { alive = false; clearTimeout(t); };
  }, [sig]);
  return [res, busy];
}

// Zelf zoeken naar een nieuwe versie (komt normaal vanzelf binnen als je de app opent).
function UpdateCheck() {
  const [st, setSt] = useState(null);
  const run = async () => {
    haptic('select');
    setSt('busy');
    try {
      const reg = appInfo.reg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration());
      if (!reg) { setSt('none'); return; }
      await reg.update();
      // even wachten: een nieuwe versie wordt eerst binnengehaald, daarna meldt de app 'Nieuwe versie klaar'
      setTimeout(() => setSt(appInfo.updateReady || reg.installing || reg.waiting ? 'found' : 'latest'), 2500);
    } catch (e) { setSt('fail'); }
  };
  if (st === 'found' || appInfo.updateReady) return html`<button type="button" class="link" onClick=${() => location.reload()}>Nieuwe versie klaar · Vernieuwen</button>`;
  return html`<span class="small">${st === 'busy' ? 'Zoeken naar een nieuwe versie…' : st === 'latest' ? 'Je hebt de nieuwste versie.' : st === 'fail' ? 'Zoeken lukte niet. Heb je internet?' : st === 'none' ? 'Open de app via het beginscherm om bij te werken.' : 'Nieuwe versies komen vanzelf binnen.'}
    ${st !== 'busy' && html` <button type="button" class="link" onClick=${run}>Zoek nu</button>`}</span>`;
}

function ProfileCard({ k, on, r, ref0, n, onPick, stale, pinned = false, onPin }) {
  const P = PROFILES[k];
  const s = r && r.stats;
  const pp = s ? (s.minP === s.maxP ? s.minP + ' min' : s.minP + '–' + s.maxP + ' min') : '';
  return html`<div class=${'prof' + (on ? ' on' : '') + (pinned ? ' pinned' : '')}>
    ${onPin && html`<button type="button" class=${'prof-pin' + (pinned ? ' on' : '')} aria-pressed=${pinned ? 'true' : 'false'} aria-label=${pinned ? P.label + ' is de standaard. Tik om los te maken' : 'Zet ' + P.label + ' vast als standaard'} onClick=${onPin}>
      <${Icon} name="pin" size=${15} />${pinned && html`<span>standaard</span>`}</button>`}
    <button type="button" class="prof-btn" role="radio" aria-checked=${on ? 'true' : 'false'} onClick=${onPick}>
      <span class="prof-radio" aria-hidden="true"></span>
      <span class="prof-txt">
        <span class="prof-title">${P.label}<span class="prof-tag">${P.tag}</span></span>
        <span class="prof-sub">${P.sub}</span>
        <span class=${'prof-mini' + (s ? (stale ? ' stale' : '') : ' wait')}>${s ? `${s.moments} wissels · ${pp} p.p. · max ${Math.round(s.maxStint)}′ bank` : 'rekent het door…'}</span>
      </span>
    </button>
    <${Reveal} open=${on}><div class="prof-more">
      <span class="label">Wat de app doet</span>
      <p class="prof-does">${P.does}</p>
      ${s && html`<span class="label">Gevolgen voor je ${n} spelers${stale ? html` <span class="prof-upd">wordt bijgewerkt…</span>` : ''}</span>
        <ul class=${"prof-cons" + (stale ? " stale" : "")}>${consequences(k, s, ref0).map((c) => html`<li class=${c.warn ? 'warn' : ''}>${c.t}</li>`)}</ul>`}
    </div></${Reveal}>
  </div>`;
}

// logo verkleinen tot 256 px zodat het licht blijft in de opslag
// Voorkeursindelingen voor N veldspelers: elke linie minstens één, de meest evenwichtige eerst (achter vóór voor).
export function formationsFor(n) {
  const out = [];
  if (n < 3) { for (let a = 0; a <= n; a++) for (let m = 0; m <= n - a; m++) out.push({ A: a, M: m, V: n - a - m }); return out.slice(0, 4); }
  for (let a = 1; a <= n - 2; a++) for (let m = 1; m <= n - a - 1; m++) { const v = n - a - m; if (v >= 1 && a <= 5 && m <= 5 && v <= 5) out.push({ A: a, M: m, V: v }); }
  const avg = n / 3;
  const dev = (f) => Math.abs(f.A - avg) + Math.abs(f.M - avg) + Math.abs(f.V - avg);
  return out.sort((x, y) => dev(x) - dev(y) || (y.A - y.V) - (x.A - x.V) || y.M - x.M).slice(0, 6);
}
function FormMini({ f }) {
  return html`<span class="mini-f" aria-hidden="true">${['V', 'M', 'A'].map((l) => html`<span class="mf-r" key=${l}>${Array.from({ length: f[l] || 0 }, (_, i) => html`<i key=${i} class=${'l' + l}></i>`)}</span>`)}</span>`;
}

function readLogo(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// Ingang naar Spelers en beoordeling: een echte tegel, net als 'Wie zijn er?' op het homescherm. De status zegt
// hoeveel spelers en of het slot open is, nooit iets over de beoordeling zelf.
function PlayersTile({ team, state }) {
  const act = team.players.filter((p) => p.active !== false);
  const off = team.players.filter((p) => !p.guest).length - act.length;
  const rev = act.filter((p) => p.review).length;
  const empty = !team.players.some((p) => !p.guest);
  const left = Math.ceil((pinOpenUntil() - Date.now()) / 60000);
  const open = !!state.pinHash && left > 0;
  const lock = !state.pinHash ? 'kies eerst een pincode' : open ? `open, nog ${left} min` : 'achter pincode';
  const show = act.slice(0, 6);
  // v0.47.9: een gewone regel bovenaan de lijst (zelfde stijl als het eiland op het Wedstrijd-scherm)
  return html`<a class=${'trow trow-pl' + (empty ? ' todo' : '')} href="#/spelers" onClick=${() => haptic('select')}
    aria-label=${empty ? 'Spelers toevoegen' : `Spelers en beoordeling: ${act.length} spelers, ${lock}`}>
    <span class="trow-ic" aria-hidden="true"><${Icon} name="team" size=${20} /></span>
    <span class="pl-t trow-t">
      <b>Spelers en beoordeling</b>
      ${empty
        ? html`<small>Nog geen spelers</small>`
        : html`<span class="pl-row"><span class="avs" aria-hidden="true">${show.map((p, k) => html`<i key=${p.id} style=${`--c:${p.main && POS_COLORS[p.main] ? POS_COLORS[p.main] : 'var(--blue-2)'};--k:${k}`}>${((p.nick || p.name || '?').trim()[0] || '?').toUpperCase()}</i>`)}${act.length > show.length && html`<i class="more" style=${'--k:' + show.length}>+${act.length - show.length}</i>`}</span>
            <small class="num">${act.length} ${act.length === 1 ? 'speler' : 'spelers'}${rev ? html` · <span class="pl-rev">${rev} nakijken</span>` : off ? ` · ${off} doet niet mee` : ''}</small></span>`}
      ${!empty && html`<small class=${'pl-lock' + (open ? ' open' : '')}><${Icon} name=${open ? 'unlock' : 'lock'} size=${13} />${lock}</small>`}
    </span>
    ${empty && html`<i class="prc-dot" aria-hidden="true"></i>`}
    <span class="trow-go" aria-hidden="true"><${Icon} name="chev" size=${18} /></span>
  </a>`;
}

// Eerste keer op het demoteam: wat het is en hoe je je eigen team begint
function DemoSheet({ onStart, onClose, own }) {
  return html`<${Sheet} onClose=${onClose} label="Het demoteam">
    <span class="h2" style="font-size:22px">Welkom bij het demoteam</span>
    <span class="sub">Pirmin, Yibbi, Duco en de rest van Oranje staan klaar om mee te oefenen. Probeer gerust alles uit, ze klagen niet over speeltijd.</span>
    <ol class="dm-steps">
      <li><b>Start je eigen team</b><span>Met de knop hieronder. Geef het daarna een naam.</span></li>
      <li><b>Voeg je spelers toe</b><span>Met hun rol en kracht, achter een pincode die je zelf kiest.</span></li>
      <li><b>Stel spelvorm en wissels in</b><span>Veld of zaal, opstelling, periodes en hoe je wilt wisselen.</span></li>
    </ol>
    <span class="small">Het demoteam blijft staan. Je kunt altijd terug om iets uit te proberen.</span>
    <button type="button" class="btn primary block" onClick=${onStart}>${own ? 'Naar ' + own.name : 'Start mijn eigen team'}</button>
    <button type="button" class="btn plain block" onClick=${onClose}>Eerst rondkijken</button>
  </${Sheet}>`;
}

export function Team({ state, sub = null }) {
  const team = activeTeam(state);
  const r = team.rules;
  const running = currentMatch(state);
  const locked = !!(running && running.started && !running.finished && running.teamId === team.id);
  const [confirm, setConfirm] = useState(null);
  const pw = periodWord(team);
  const [more, setMore] = useState(false);
  const prof = profileOf(r);
  const squad = team.players.filter((p) => p.active !== false).map((p) => p.id);
  const squadKeeper = team.keeper ? suggestKeeper(team, squad, {}) : null;
  // komt het profiel voor de selectie anders uit dan de teamregels (bijv. na een nieuwe speler), dan volgen die
  const syncRules = (k, r) => {
    if (!r || k !== profileOf(activeTeam().rules)) return;
    const cur = activeTeam().rules;
    if (Object.keys(r.rules).every((x) => cur[x] === r.rules[x])) return;
    update((d) => { const t = activeTeam(d); Object.assign(t.rules, r.rules); });
    scheduleRefresh({ force: true });
  };
  const [profs, profBusy] = useProfiles(team, squad, squadKeeper, prof, syncRules);
  const preview = usePreview(team, squad, squadKeeper, prof === 'eigen');
  // optimistisch: de instelling staat meteen op het scherm; het plan rekent de app daarna op de achtergrond uit
  const set = (fn, changes) => {
    update((draft) => {
      const t = activeTeam(draft);
      fn(t);
      const m = currentMatch(draft);
      if (m && !m.finished && m.teamId === t.id && changes && changes.priority) m.priority = changes.priority;
    });
    scheduleRefresh({ force: true });
  };
  // zelf een regel zetten die het profiel bepaalt: profiel wordt 'Eigen'
  const setRule = (k, v) => set((t) => { t.rules[k] = v; if (TUNED.indexOf(k) !== -1) t.rules.profile = 'eigen'; });
  const pickProfile = (k) => {
    if (k === prof) return;
    // al uitgerekend? dan die regels; anders de standaardvariant (de rekendraad stelt hem zo nodig bij)
    const tr = profs[k];
    const rules = tr ? tr.rules : { evenOften: true, equalTime: true, turnsPerPeriod: 0, ...PROFILES[k].variants[1 % PROFILES[k].variants.length] };
    set((t) => setProfile(t, k, rules), { priority: rules.priority || 'eerlijk' });
  };
  // standaard vastzetten: hiermee begint elke nieuwe wedstrijd (op het wedstrijdscherm kies je per wedstrijd)
  const pinDefault = (k) => {
    haptic('success');
    update((d) => { const t = activeTeam(d); t.defaultProfile = t.defaultProfile === k ? null : k; });
    toast(team.defaultProfile === k ? 'Geen vaste standaard meer' : `${PROFILES[k].label} is de standaard voor een nieuwe wedstrijd`);
  };
  const setLines = (k, v) => set((t) => {
    const next = { ...t.lines, [k]: v };
    if (next.A + next.M + next.V < 1) return;
    t.lines = next;
    t.formation = `${next.A}-${next.M}-${next.V}`;
  });
  const F = team.lines.A + team.lines.M + team.lines.V;
  // aantal veldspelers: erbij gaat naar de kleinste linie (eerst midden), eraf van de grootste (eerst midden)
  const setField = (n) => set((t) => {
    const l = { ...t.lines };
    let cur = l.A + l.M + l.V;
    while (cur < n) { const k = ['M', 'A', 'V'].reduce((b, x) => (l[x] < l[b] ? x : b), 'M'); l[k]++; cur++; }
    while (cur > n) { const k = ['M', 'V', 'A'].reduce((b, x) => (l[x] > l[b] ? x : b), 'M'); if (l[k] <= 0) break; l[k]--; cur--; }
    t.lines = l;
    t.formation = `${l.A}-${l.M}-${l.V}`;
  });
  const setForm = (f) => set((t) => { t.lines = { A: f.A, M: f.M, V: f.V }; t.formation = `${f.A}-${f.M}-${f.V}`; });
  const forms = formationsFor(F);
  const fKey = (f) => `${f.A}-${f.M}-${f.V}`;
  if (!forms.some((f) => fKey(f) === fKey(team.lines))) forms.unshift({ ...team.lines });
  const [ownForm, setOwnForm] = useState(false);
  // demoteam: de eerste keer uitleg, daarna een balk bovenaan
  const own = state.teams.find((t) => !t.demo && !t.archived && t.id !== team.id) || state.teams.find((t) => !t.demo && t.id !== team.id) || null;
  const [demoInfo, setDemoInfo] = useState(false);
  useEffect(() => { if (team.demo && !devicePrefs().seenDemo && !navigator.webdriver) setDemoInfo(true); }, [team.id]);
  const closeDemo = () => { setDevicePref('seenDemo', true); setDemoInfo(false); };
  // teamwisselaar: null = dicht, 'pick' = kiezen, 'new' = meteen een nieuw team (vanuit het demoteam)
  const [switcher, setSwitcher] = useState(null);
  // vanuit de rondleiding: 'Start mijn eigen team'
  useEffect(() => { if (takeOwnRequest()) startOwn(); }, []);
  const startOwn = () => {
    haptic('select');
    setDevicePref('seenDemo', true);
    setDemoInfo(false);
    if (own) { update((d) => { d.activeTeamId = own.id; }); toast('Terug naar ' + own.name); try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); } }
    else setSwitcher('new');
  };
  const askReset = () => setConfirm({ title: 'Demoteam herstellen?', text: 'Spelers, instellingen en oefenwedstrijden van het demoteam gaan terug naar het begin.', yes: 'Herstellen', run: () => { update((d) => resetDemo(d, team.id)); scheduleRefresh({ force: true }); toast('Demoteam hersteld'); } });
  const askDrop = () => setConfirm({ title: 'Demoteam weghalen?', text: 'De oefenwedstrijden gaan ook weg. Terugzetten kan altijd bij Instellingen → De app delen.', yes: 'Weghalen', danger: true, done: 'Weggehaald', run: () => { const undo = snapshot(); update((d) => dropTeam(d, team.id)); toast('Demoteam weggehaald', { label: 'Ongedaan', run: undo }); } });
  const fresh = !team.demo && !team.players.some((p) => !p.guest);
  const named = team.name !== 'Mijn team' && team.name !== 'Nieuw team';

  const pickLogo = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    readLogo(file).then((url) => { set((t) => { t.logo = url; }); toast('Logo ingesteld'); }).catch(() => toast('Dit plaatje kan ik niet lezen'));
    e.target.value = '';
  };
  const stLabel = (v) => ((STANDS.find((x) => x[0] === v) || [null, ''])[1] || '').toLowerCase();
  const profLabel = prof === 'eigen' ? 'eigen instellingen' : PROFILES[prof] ? PROFILES[prof].label : '';
  const sums = {
    spelvorm: `${team.type === 'zaal' ? 'Zaal' : 'Veld'} · ${F}${team.keeper ? ' + keeper' : ' veldspelers'} · ${fKey(team.lines)} · ${team.periods}× ${team.periodMin} min`,
    wisselen: `${r.planMode === 'eigen' ? 'Zelf plannen' : 'Autopilot'} · ${profLabel}${team.defaultProfile && team.defaultProfile === prof ? ' (vast)' : ''}`,
    opstelling: (r.autoStand ? `Volgt de stand · achter: ${stLabel(r.standAchter)}, voor: ${stLabel(r.standVoor)}` : 'Volgt de stand niet') + (r.spread ? ' · iedereen eens ergens anders' : '')
  };

  // ---------- onderdelen (op een eigen scherm) ----------
  const spelvorm = html`<section class="card">
      ${locked && html`<span class="small" style="color:var(--ink)">Tijdens een wedstrijd kun je de spelvorm niet aanpassen.</span>`}
      <fieldset disabled=${locked} style="border:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">
        <${Seg} label="Veld of zaal" value=${team.type} onChange=${(v) => set((t) => { t.type = v; const f = t.lines.A + t.lines.M + t.lines.V; t.rules.perMoment = v === 'zaal' ? Math.min(5, f) : 1; })} options=${[['veld', 'Veld'], ['zaal', 'Zaal']]} />
        <div class="sv-head">
          <span class="sv-big num">${F}${team.keeper ? html`<span> + keeper</span>` : html`<span> veldspelers</span>`}</span>
          <span class="small">${F + (team.keeper ? 1 : 0)} tegen ${F + (team.keeper ? 1 : 0)}</span>
        </div>
        <${Setting} title="Veldspelers" sub="zonder keeper"><${Stepper} label="Veldspelers" value=${F} min=${1} max=${10} onChange=${setField} /></${Setting}>
        <${Setting} title="Met keeper"><${Switch} label="Met keeper" on=${team.keeper} onChange=${(v) => set((t) => { t.keeper = v; })} /></${Setting}>
        <span class="label" style="margin-top:6px">Voorkeursindeling over de linies</span>
        <div class="sv-forms" role="radiogroup" aria-label="Voorkeursindeling">${forms.map((f) => html`<button type="button" key=${fKey(f)} role="radio" aria-checked=${fKey(f) === fKey(team.lines) ? 'true' : 'false'}
          class=${'sv-f' + (fKey(f) === fKey(team.lines) ? ' on' : '')} onClick=${() => { haptic('select'); setForm(f); }}><${FormMini} f=${f} /><b class="num">${fKey(f)}</b></button>`)}</div>
        <span class="small">Achter-midden-voor. Hiermee begint Autopilot en zo staan nieuwe wedstrijden klaar. In de wedstrijd kun je ervan afwijken door een speler naar een andere linie te slepen; de app rekent dan mee.</span>
        <button type="button" class="link" style="align-self:flex-start" onClick=${() => setOwnForm(!ownForm)}>${ownForm ? 'Klaar' : 'Zelf per linie instellen'}</button>
        <${Reveal} open=${ownForm}><div class="col" style="gap:6px">
          <${Setting} title="Achter"><${Stepper} label="Achter" value=${team.lines.A} min=${0} max=${5} onChange=${(v) => setLines('A', v)} /></${Setting}>
          <${Setting} title="Midden"><${Stepper} label="Midden" value=${team.lines.M} min=${0} max=${5} onChange=${(v) => setLines('M', v)} /></${Setting}>
          <${Setting} title="Voor"><${Stepper} label="Voor" value=${team.lines.V} min=${0} max=${5} onChange=${(v) => setLines('V', v)} /></${Setting}>
        </div></${Reveal}>
        <${Setting} title="Aantal periodes" sub=${team.periods === 2 ? 'helften' : team.periods === 4 ? 'kwarten' : 'periodes'}><${Stepper} label="Aantal periodes" value=${team.periods} min=${1} max=${4} onChange=${(v) => set((t) => { t.periods = v; })} /></${Setting}>
        <${Setting} title="Minuten per periode"><${Stepper} label="Minuten per periode" value=${team.periodMin} min=${5} max=${45} onChange=${(v) => set((t) => { t.periodMin = v; })} /></${Setting}>
      </fieldset>
    </section>`;

  const wisselen = html`<section class="card">
      <span class="label">Nieuwe wedstrijd begint met</span>
      <${Seg} label="Nieuwe wedstrijd begint met" value=${r.planMode === 'eigen' ? 'eigen' : 'app'} onChange=${(v) => setRule('planMode', v)} options=${[['app', 'Autopilot'], ['eigen', 'Zelf plannen']]} />
      <span class="small">${r.planMode === 'eigen'
        ? 'Je legt per wedstrijd zelf de puzzel op het liniebord: startopstelling, dan wie waar speelt per blok. De app rekent mee en kan een voorzet doen.'
        : 'De app maakt het plan volgens de instellingen hieronder. Per wedstrijd kun je ook zelf plannen.'}</span>
    </section>
    <section class="card">
      <span class="h2">Wisselprofiel</span>
      <span class="sub">Kies hoe je wilt wisselen. De app rekent het door voor je ${squad.length} spelers, en per wedstrijd opnieuw met wie er is. Op het wedstrijdscherm wissel je het profiel per wedstrijd; dat staat hier dan ook aan.</span>
      <span class=${'prof-defnote' + (team.defaultProfile ? ' set' : '')}><${Icon} name="pin" size=${14} />${team.defaultProfile
        ? html`<span>Een nieuwe wedstrijd begint met <b>${PROFILES[team.defaultProfile].label}</b>.</span>`
        : html`<span>Tik de speld bij een profiel om vast te zetten waarmee een nieuwe wedstrijd begint.</span>`}</span>
      <${Reveal} open=${prof === 'eigen'}><div class="prof-eigen">
        <span class="pe-t"><${Icon} name="edit" size=${15} /><span><b>Eigen instellingen gaan voor.</b> De profielen staan uit: de app volgt jouw regels hieronder en stemt niet meer per wedstrijd af.</span></span>
        <button type="button" class="link" onClick=${() => pickProfile('balans')}>Terug naar In balans</button>
      </div></${Reveal}>
      <div class=${'profiles' + (prof === 'eigen' ? ' overruled' : '')} role="radiogroup" aria-label="Wisselprofiel">
        ${PROFILE_ORDER.map((k) => html`<${ProfileCard} key=${k} k=${k} on=${prof === k} r=${profs[k]} stale=${profBusy} ref0=${profs.balans && profs.balans.stats} n=${squad.length} onPick=${() => pickProfile(k)} pinned=${team.defaultProfile === k} onPin=${() => pinDefault(k)} />`)}
      </div>

      <${Setting} title="Nieuwe opstelling na de rust" sub="Gratis moment om meerdere spelers te wisselen"><${Switch} label="Nieuwe opstelling na de rust" on=${r.newLineupAtBreak} onChange=${(v) => setRule('newLineupAtBreak', v)} /></${Setting}>
      ${team.type === 'zaal' && html`<${Setting} title="Wissel in vaste ploegen" sub=${`Twee ploegen van ${F} die om de beurt spelen. Autopilot deelt in, jij ruilt bij Wie is er? Staat vanzelf aan bij meer dan 8 spelers.`}><${Switch} label="Wissel in vaste ploegen" on=${ploegenOn(team)} onChange=${(v) => setRule('ploegen', v)} /></${Setting}>`}

      <button type="button" class="between" style="background:none;border:none;padding:0;min-height:44px;width:100%" aria-expanded=${more ? 'true' : 'false'} onClick=${() => setMore(!more)}>
        <span class="label">Eigen instellingen</span><span class=${'chev' + (more ? ' open' : '')}><${Icon} name="chev" size=${18} /></span>
      </button>
      <${Reveal} open=${more}><div class="col" style="gap:6px">
        <span class=${'eig-note' + (prof === 'eigen' ? ' on' : '')}>${prof === 'eigen'
          ? html`<b>Deze regels gelden nu</b>, voor elke wedstrijd. Kies hierboven een profiel om terug te gaan.`
          : html`Nu ingevuld door <b>${PROFILES[prof] ? PROFILES[prof].label : 'het profiel'}</b>. Pas je hier iets aan, dan gaan jouw regels voor en staat het profiel uit.`}</span>
        <span class="label">Hoeveel spelers tegelijk wisselen? <span class="eig-free">geldt bij elk profiel</span></span>
        <${Seg} label="Spelers per wissel" value=${Math.max(1, Math.min(5, r.perMoment || 1))} onChange=${(v) => setRule('perMoment', v)} options=${[1, 2, 3, 4, 5].map((n) => [n, String(n)])} />
        <span class="small">${(r.perMoment || 1) > 1 ? `Per wisselmoment gaan er ${r.perMoment} spelers tegelijk naar de bank (of minder als de bank kleiner is).` : 'Telkens één speler tegelijk.'}${team.type === 'zaal' && (r.perMoment || 1) < Math.min(5, F) ? html` <button type="button" class="link" onClick=${() => setRule('perMoment', Math.min(5, F))}>Hele veldploeg (${Math.min(5, F)})</button>` : ''}</span>
        <span class="label">Hoe vaak gaat elke speler naar de bank?</span>
        <${Seg} label="Wisselritme" value=${[0, 1, 2].indexOf(r.turnsPerPeriod || 0) !== -1 ? (r.turnsPerPeriod || 0) : -1} onChange=${(v) => setRule('turnsPerPeriod', v)} options=${[[0, 'App kiest'], [1, '1× per ' + pw], [2, '2× per ' + pw]]} />
        <span class="label">Voorrang</span>
        <${Seg} label="Voorrang" value=${r.priority === 'bezetting' ? 'bezetting' : 'eerlijk'} onChange=${(v) => setRule('priority', v)} options=${[['eerlijk', 'Eerlijkheid'], ['bezetting', 'Beste bezetting']]} />
        <${Reveal} open=${!r.turnsPerPeriod}><${Setting} title="Iedereen even vaak gewisseld"><${Switch} label="Iedereen even vaak gewisseld" on=${r.evenOften} onChange=${(v) => setRule('evenOften', v)} /></${Setting}></${Reveal}>
        <${Setting} title="Gelijke speeltijd"><${Switch} label="Gelijke speeltijd" on=${r.equalTime} onChange=${(v) => setRule('equalTime', v)} /></${Setting}>
        <${Reveal} open=${!!r.equalTime}><${Setting} title="Maximaal verschil in speeltijd"><${Stepper} label="Marge" value=${r.marge} min=${1} max=${15} suffix=" min" onChange=${(v) => setRule('marge', v)} /></${Setting}></${Reveal}>
        <${Setting} title="Niet te lang op de bank"><${Switch} label="Niet te lang op de bank" on=${!!r.maxBenchOn} onChange=${(v) => setRule('maxBenchOn', v)} /></${Setting}>
        <${Reveal} open=${!!r.maxBenchOn}><${Setting} title="Maximaal achter elkaar op de bank"><${Stepper} label="Maximaal op de bank" value=${r.maxBench || 10} min=${3} max=${30} suffix=" min" onChange=${(v) => setRule('maxBench', v)} /></${Setting}></${Reveal}>
        <${Setting} title="Minimaal tussen wissels"><${Stepper} label="Minimaal tussen wissels" value=${r.minInterval || 2} min=${1} max=${8} suffix=" min" onChange=${(v) => setRule('minInterval', v)} /></${Setting}>
        <${Reveal} open=${r.turnsPerPeriod === 3}><span class="small">Nu: 3× per ${pw}.</span></${Reveal}>
        <${Setting} title="3× per ${pw} naar de bank" sub="Voor grote selecties"><${Switch} label="3 keer" on=${r.turnsPerPeriod === 3} onChange=${(v) => setRule('turnsPerPeriod', v ? 3 : 0)} /></${Setting}>
        ${preview && html`<div class="preview">
          <span class="label">Zo ziet een wedstrijd eruit met je ${preview.n} spelers</span>
          <div class="pv-grid">
            <div><b class="num">${preview.swaps}</b><span>${(r.perMoment || 1) > 1 ? 'wisselmomenten' : 'wissels'}</span></div>
            <div><b class="num">~${String(preview.every).replace('.', ',')}′</b><span>tussen wissels</span></div>
            <div><b class="num">${preview.minP === preview.maxP ? preview.minP : preview.minP + '–' + preview.maxP}′</b><span>speeltijd per speler</span></div>
            <div><b class="num">${preview.maxStint}′</b><span>langst op de bank</span></div>
          </div>
          <span class="small">${preview.turns}${!preview.ok ? ' · niet alles past precies, dit is de eerlijkste verdeling' : ''}</span>
        </div>`}
      </div></${Reveal}>
    </section>`;

  const opstelling = html`<section class="card">
      <${Setting} title="Opstelling volgt de stand" sub="Past de stand automatisch aan bij een goal"><${Switch} label="Opstelling volgt de stand" on=${r.autoStand} onChange=${(v) => setRule('autoStand', v)} /></${Setting}>
      <${Reveal} open=${!!r.autoStand}><div class="col" style="gap:10px">
        <span class="label">Bij achterstand</span>
        <${Seg} label="Bij achterstand" value=${r.standAchter} onChange=${(v) => setRule('standAchter', v)} options=${STANDS} />
        <span class="label">Bij gelijke stand</span>
        <${Seg} label="Bij gelijke stand" value=${r.standGelijk} onChange=${(v) => setRule('standGelijk', v)} options=${STANDS} />
        <span class="label">Bij voorsprong</span>
        <${Seg} label="Bij voorsprong" value=${r.standVoor} onChange=${(v) => setRule('standVoor', v)} options=${STANDS} />
      </div></${Reveal}>
      <span class="small">Verdedigen: sterkere wissels achterin. Aanvallen: sterkere wissels voorin. Het midden blijft altijd sterk.</span>
    </section>
    <section class="card">
      <${Setting} title="Iedereen eens op een andere plek" sub="Wie dit seizoen steeds op dezelfde linie stond, zet Autopilot af en toe ergens anders. Eerst waar hij ook graag staat, en alleen als de balans het toelaat. Wie altijd op zijn plek staat, blijft staan."><${Switch} label="Iedereen eens op een andere plek" on=${!!r.spread} onChange=${(v) => setRule('spread', v)} /></${Setting}>
    </section>`;

  const confirmEl = confirm && html`<${Confirm} title=${confirm.title} text=${confirm.text} yes=${confirm.yes} danger=${confirm.danger} done=${confirm.done} icon=${confirm.icon} onYes=${confirm.run} onClose=${() => setConfirm(null)} />`;
  const SUBS = { spelvorm: ['Spelvorm', spelvorm], wisselen: ['Wisselen', wisselen], opstelling: ['Opstelling en stand', opstelling] };
  if (sub && SUBS[sub]) {
    return html`<main class="screen tsub">
      <div class="topbar"><a class="backlink" href="#/team"><${Icon} name="back" size=${20} /> Team</a><span class="tsub-team"><${TeamBadge} team=${team} size=${26} />${team.name}</span></div>
      <h1 class="h1">${SUBS[sub][0]}</h1>
      ${SUBS[sub][1]}
      ${confirmEl}
    </main>`;
  }

  // ---------- overzicht ----------
  const Row = ({ to, icon, title, sum }) => html`<a class="trow" href=${'#/team/' + to} onClick=${() => haptic('select')}>
    <span class="trow-ic" aria-hidden="true"><${Icon} name=${icon} size=${20} /></span>
    <span class="trow-t"><b>${title}</b><small>${sum}</small></span>
    <span class="trow-go" aria-hidden="true"><${Icon} name="chev" size=${18} /></span>
  </a>`;
  return html`<main class="screen with-tabs">
    <div class="tsw-head">
      <button type="button" class="tswitch" aria-haspopup="dialog" aria-label=${'Actief team: ' + team.name + '. Tik om te wisselen of een team toe te voegen'} onClick=${() => { haptic('select'); setSwitcher('pick'); }}>
        <${TeamBadge} team=${team} size=${44} />
        <span class=${'tsw-name' + (team.name.length > 12 ? ' long' : '') + (team.name.length > 18 ? ' xl' : '')}>${team.name}</span>
        <span class="tsw-chev" aria-hidden="true"><${Icon} name="chev" size=${20} /></span>
      </button>
      <a class="iconbtn gearbtn" href="#/instellingen" aria-label="Instellingen" onClick=${() => haptic('select')}><${Icon} name="gear" size=${22} /></a>
    </div>

    <${ArchiveCard} team=${team} state=${state} />
    <${SeasonCard} team=${team} state=${state} />
    ${team.demo && html`<section class="card demo-card">
      <div class="dm-top"><${TeamBadge} team=${team} size=${44} /><div class="col" style="gap:2px"><b>Dit is het demoteam</b><span>Oefen gerust: zet Duco op de bank of Yibbi voorin. Je eigen team blijft er los van.</span></div></div>
      <button type="button" class="btn primary block" onClick=${startOwn}>${own ? 'Naar ' + own.name : 'Start mijn eigen team'}</button>
      <div class="dm-links"><button type="button" class="link" onClick=${() => { haptic('select'); openTour(); }}>Rondleiding</button><button type="button" class="link" onClick=${askReset}>Herstellen</button>${state.teams.length > 1 && html`<button type="button" class="link dm-drop" onClick=${askDrop}>Weghalen</button>`}</div>
    </section>`}
    ${fresh && html`<section class="card start-card">
      <span class="h2">Zo begin je</span>
      <ol class="st-steps">
        <li class=${named ? 'done' : ''}><i>${named ? html`<${Icon} name="check" size=${14} />` : '1'}</i><span><b>Geef je team een naam</b>aanpassen kan bij Naam en logo</span></li>
        <li><i>2</i><span><b>Voeg je spelers toe</b>met de tegel hieronder, achter een pincode</span></li>
        <li><i>3</i><span><b>Spelvorm en wissels</b>tik ze verderop aan</span></li>
      </ol>
    </section>`}
    <section class="card tlist">
      <${PlayersTile} team=${team} state=${state} />
      <${Row} to="spelvorm" icon="field" title="Spelvorm" sum=${sums.spelvorm + (locked ? ' · vast tijdens de wedstrijd' : '')} />
      <${Row} to="wisselen" icon="swaparrows" title="Wisselen" sum=${sums.wisselen} />
      <${Row} to="opstelling" icon="shield" title="Opstelling en stand" sum=${sums.opstelling} />
      <div class="trow trow-sw">
        <span class="trow-ic" aria-hidden="true"><${Icon} name="clock" size=${20} /></span>
        <span class="trow-t"><b>Keepertijd telt mee</b><small>${r.keeperCounts ? 'Keepen telt als speeltijd' : 'Keepen telt niet als speeltijd'}</small></span>
        <${Switch} label="Keepertijd telt mee" on=${r.keeperCounts} onChange=${(v) => setRule('keeperCounts', v)} />
      </div>
    </section>

    <section class="card">
      <span class="h2">Naam en logo</span>
      <div class="row" style="gap:14px">
        <${TeamBadge} team=${team} size=${48} />
        <div class="col grow">
          <label class="sr" for="tname">Naam</label>
          <input id="tname" class="input" value=${team.name} maxLength="30" onChange=${(e) => set((t) => { t.name = e.target.value.trim() || t.name; })} />
        </div>
      </div>
      <div class="row">
        <label class="btn plain grow" style="cursor:pointer">${team.logo ? 'Ander logo' : 'Logo kiezen'}<input type="file" accept="image/*" class="sr" onChange=${pickLogo} /></label>
        ${team.logo
          ? html`<button type="button" class="btn plain" onClick=${() => set((t) => { delete t.logo; })}>Weghalen</button>`
          : html`<input class="input" style="width:96px" maxLength="4" aria-label="Afkorting op het logo" placeholder="SB" value=${team.short || ''} onChange=${(e) => set((t) => { t.short = e.target.value.trim(); })} />`}
      </div>
      <span class="small">Het logo zie je als je een doelpunt invoert. Het blijft op deze telefoon.</span>
      <div class="col" style="gap:8px">
        <span class="t" style="font-weight:800">Clubkleuren</span>
        <div class="acc-row club" role="group" aria-label="Clubkleuren, tot drie">${CLUB_COLORS.map((c) => { const cur = teamColors(team).map((x) => x.k); const at = cur.indexOf(c.k);
          return html`<button type="button" key=${c.k} aria-pressed=${at !== -1 ? 'true' : 'false'} aria-label=${c.name + (at !== -1 ? ', kleur ' + (at + 1) : '')} class=${'acc-sw' + (at !== -1 ? ' on' : '') + (c.k === 'wit' ? ' wit' : '') + (c.k === 'geel' || c.k === 'lichtgrijs' ? ' licht' : '')} style=${'--sw:' + c.c}
            onClick=${() => {
              haptic('select');
              if (at === -1 && cur.length >= 3) { toast('Maximaal drie kleuren: tik er eerst een weg'); return; }
              const next = at === -1 ? cur.concat(c.k) : cur.filter((k) => k !== c.k);
              set((t) => { t.colors = next; delete t.accent; });
            }}>${at !== -1 && html`<b class="acc-n">${at + 1}</b>`}</button>`; })}</div>
        <span class="small">Kies tot drie, in volgorde. Standaard navy en oranje. Je ziet ze in het schild van je team en als strepen op het startscherm. Knoppen en schuifjes zijn altijd donkergrijs.</span>
        <button type="button" class="link" style="align-self:flex-start" onClick=${() => { haptic('select'); window.dispatchEvent(new Event('spabo-splash')); }}>Bekijk het startscherm</button>
      </div>
    </section>

    ${state.teams.length > 1 && html`<${HoldButton} cls="tdel" key=${'del-' + team.id} label="Team verwijderen" hint=${'Ook de spelers en wedstrijden van ' + team.name}
      onHold=${() => { const undo = snapshot(); const nm = team.name; update((d) => dropTeam(d, team.id)); toast('Team ' + nm + ' verwijderd', { label: 'Ongedaan', run: undo }); }} />`}

    <a class="tset" href="#/instellingen" onClick=${() => haptic('select')}><${Icon} name="gear" size=${18} /> Instellingen van de app <span class="small">telefoon, back-up, pincode, delen, versie ${APP_VERSION}</span></a>

    ${demoInfo && html`<${DemoSheet} own=${own} onStart=${startOwn} onClose=${closeDemo} />`}
    ${switcher && html`<${TeamSwitcher} state=${state} startNew=${switcher === 'new'} onClose=${() => setSwitcher(null)} />`}
    ${confirmEl}
  </main>`;
}

// ---------- rondleiding (v0.47.29) ----------
export const openTour = () => window.dispatchEvent(new Event('spabo-tour'));
let ownRequest = false;
export const requestOwn = () => { ownRequest = true; };
const takeOwnRequest = () => { const r = ownRequest; ownRequest = false; return r; };

// ---------- back-up (v0.47.23) ----------
// Alles staat alleen op deze telefoon. Na de eerste echte wedstrijd (niet het demoteam) en daarna elke 14 dagen een
// seintje op het Wedstrijd-scherm; 'Later' wacht 7 dagen. Met een pincode eerst ontgrendelen (in een back-up staan ook
// de beoordelingen), dat gebeurt in Instellingen.
export const backupDays = (state) => (state.lastBackupAt ? Math.floor((Date.now() - state.lastBackupAt) / 864e5) : null);
export function backupDue(state, dev) {
  const real = new Set(state.teams.filter((t) => !t.demo).map((t) => t.id));
  if (!state.matches.some((m) => m.finished && real.has(m.teamId))) return false;
  const d = backupDays(state);
  if (d != null && d <= 14) return false;
  return !(dev && dev.bkLater && Date.now() < dev.bkLater);
}
export const backupLocked = (state) => !!state.pinHash && Date.now() >= pinOpenUntil();
export function downloadBackup() {
  const blob = new Blob([exportData()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'spabo-coach-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  update((d) => { d.lastBackupAt = Date.now(); });
}

// ---------- Instellingen: alles wat voor de hele app en deze telefoon geldt ----------
export function Instellingen({ state }) {
  const [confirm, setConfirm] = useState(null);
  const [dev, setDev] = useState(devicePrefs());
  const [gate, setGate] = useState(false);
  useEffect(() => onDevicePrefs((p) => setDev({ ...p })), []);
  // In een back-up staan ook de beoordelingen: met een pincode eerst ontgrendelen (15 min, gedeeld met Spelers).
  const bkLocked = !!state.pinHash && Date.now() >= pinOpenUntil();
  const download = () => {
    if (backupLocked(state)) { setGate(true); return; }
    downloadBackup();
    toast('Back-up gemaakt · bewaar hem in Bestanden of mail hem naar jezelf');
  };
  // komt hij van het seintje op het Wedstrijd-scherm (#/instellingen/backup): meteen naar Gegevens, met pincode eerst
  useEffect(() => {
    if (!/\/backup$/.test(location.hash)) return;
    history.replaceState(null, '', '#/instellingen');
    if (backupLocked(state)) setGate(true);
    else requestAnimationFrame(() => { const el = document.getElementById('gegevens'); if (el) el.scrollIntoView({ block: 'center' }); });
  }, []);
  // wanneer was de laatste back-up (alles staat alleen op deze telefoon)
  const bk = backupDays(state);
  const bkText = bk == null ? 'Nog nooit een back-up gemaakt' : bk === 0 ? 'Laatste back-up: vandaag' : bk === 1 ? 'Laatste back-up: gisteren' : `Laatste back-up: ${bk} dagen geleden`;
  const bkWarn = (bk == null || bk > 14) && state.matches.some((m) => m.finished);
  const upload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    file.text().then((txt) => {
      setConfirm({ title: 'Back-up terugzetten?', text: 'Alles op deze telefoon wordt vervangen door de back-up.', yes: 'Terugzetten', danger: true, done: 'Teruggezet', icon: 'undo', run: () => {
        try { importData(txt); toast('Back-up teruggezet', { label: 'Ongedaan', run: () => { if (restorePrevious()) toast('Je eigen gegevens staan er weer'); } }); } catch (err) { toast(err.message || 'Dit bestand herken ik niet'); }
      } });
    });
    e.target.value = '';
  };
  // uitlegpagina (installeren en tips) delen met een nieuwe coach
  const shareGuide = async () => {
    const url = new URL('installeren.html', location.href.split('#')[0]).href;
    const text = 'SpaBo Coach: zo zet je de app op je telefoon en zo begin je. Eerst even bondscoach spelen? Het demoteam staat klaar: Pirmin op doel, Yibbi op het middenveld en Duco in de spits. Jij bepaalt wie er naar de bank gaat.';
    try { if (navigator.share) { await navigator.share({ title: 'SpaBo Coach installeren', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text + ' ' + url); toast('Link gekopieerd · plak hem in een bericht'); } catch (e) { toast(url); }
  };
  const showDemo = () => { haptic('select'); update((d) => addDemo(d)); location.hash = '#/team'; };
  if (gate) {
    return html`<${PinGate} state=${state} title="Back-up" sub="Voer je pincode in. In een back-up staan ook de beoordelingen."
      onCancel=${() => setGate(false)}
      onDone=${() => {
        setGate(false);
        // terug bij Gegevens, niet bovenaan de pagina
        requestAnimationFrame(() => { const el = document.getElementById('gegevens'); if (el) el.scrollIntoView({ block: 'center' }); });
        toast('Ontgrendeld · maak of zet je back-up terug');
      }} />`;
  }
  return html`<main class="screen tsub">
    <div class="topbar"><a class="backlink" href="#/team"><${Icon} name="back" size=${20} /> Team</a></div>
    <h1 class="h1">Instellingen</h1>

    <section class="card">
      <span class="h2">Deze telefoon</span>
      <div class="col" style="gap:8px">
        <div class="col" style="gap:1px"><span class="t" style="font-weight:800">Weergave</span><span class="small">Automatisch volgt je telefoon (licht overdag, donker als je telefoon donker staat).${dev.style !== 'strak' ? '' : ' Het veld blijft blauw.'}</span></div>
        <${Seg} label="Weergave" value=${dev.theme || 'light'} onChange=${(v) => setDevicePref('theme', v)} options=${[['auto', 'Automatisch'], ['light', 'Licht'], ['dark', 'Donker']]} />
      </div>
      <div class="col" style="gap:8px">
        <div class="col" style="gap:1px"><span class="t" style="font-weight:800">Stijl</span><span class="small">${dev.style !== 'strak' ? 'Zacht: rustige vlakken met diepte, knoppen die je indrukt. Werkt in licht en donker.' : 'Strak: vlakke kaarten en een blauw veld. Zacht geeft rustige vlakken met diepte en knoppen die je indrukt.'}</span></div>
        <${Seg} label="Stijl" value=${dev.style || 'zacht'} onChange=${(v) => setDevicePref('style', v)} options=${[['strak', 'Strak'], ['zacht', 'Zacht']]} />
      </div>
      <${Setting} title="Tikje bij tikken" sub="Voel een tikje bij knoppen en keuzes. iPhone vanaf iOS 18 en Android."><${Switch} label="Tikje bij tikken" on=${!!dev.haptics} onChange=${(v) => setDevicePref('haptics', v)} /></${Setting}>
      <${Setting} title="Klikgeluid bij schuiven" sub="Zacht klikje als je door de wissels scrolt of een schuif versleept. De iPhone geeft daar geen tikje; Android trilt."><${Switch} label="Klikgeluid bij schuiven" on=${dev.clicks !== false} onChange=${(v) => setDevicePref('clicks', v)} /></${Setting}>
      <${Setting} title="Minder beweging" sub=${osReduced() ? 'Staat aan via Beperk beweging op je telefoon.' : 'Rustiger beeld: geen veren, wiebels en zwevers.'}><${Switch} label="Minder beweging" on=${!!dev.calm || osReduced()} disabled=${osReduced()} onChange=${(v) => setDevicePref('calm', v)} /></${Setting}>
      <${Setting} title="Quote van de dag" sub=${html`Eén keer per dag bij het openen: de clubplaat met een quote. Tik en hij is weg. <button type="button" class="link" style="min-height:0;padding:0;font-size:inherit" onClick=${() => window.dispatchEvent(new Event('spabo-splash'))}>Bekijk die van vandaag</button>`}><${Switch} label="Quote van de dag" on=${dev.splash !== false} onChange=${(v) => setDevicePref('splash', v)} /></${Setting}>
    </section>

    <section class="card">
      <span class="h2">Pincode</span>
      <${Setting} title=${state.pinHash ? 'Pincode staat aan' : 'Nog geen pincode'} sub="Speelkracht en voorkeursposities staan achter de pincode. Voor alle teams op deze telefoon.">
        <a class="btn plain" style="text-decoration:none;min-height:40px;padding:0 14px" href=${state.pinHash ? '#/spelers/pin' : '#/spelers'}>${state.pinHash ? 'Wijzigen' : 'Instellen'}</a>
      </${Setting}>
    </section>

    <section class="card" id="gegevens">
      <span class="h2">Gegevens</span>
      <span class="small">Alles staat alleen op deze telefoon. Maak af en toe een back-up, bijvoorbeeld naar je bestanden of mail.</span>
      <span class=${'bk-when' + (bkWarn ? ' warn' : '')}>${bkText}</span>
      ${bkLocked
        ? html`<button type="button" class="btn plain block" onClick=${() => setGate(true)}><${Icon} name="lock" size=${18} /> Back-up maken</button>
          <button type="button" class="btn plain block" onClick=${() => setGate(true)}><${Icon} name="lock" size=${18} /> Back-up terugzetten</button>
          <span class="small">Achter je pincode, want in een back-up staan ook de beoordelingen.</span>`
        : html`<button type="button" class="btn plain block" onClick=${download}>Back-up maken</button>
          <label class="btn plain block" style="cursor:pointer">Back-up terugzetten<input type="file" accept="application/json,.json" class="sr" onChange=${upload} /></label>`}
    </section>

    <section class="card">
      <span class="h2">De app delen</span>
      <span class="small">Geef je een andere coach de app? Stuur deze link mee: daar staat hoe je hem op je beginscherm zet en hoe je begint.</span>
      <button type="button" class="btn plain block" onClick=${shareGuide}><${Icon} name="copy" size=${18} /> Link naar de uitleg delen</button>
      <a class="link" style="align-self:center" href="installeren.html" target="_blank" rel="noopener">Uitleg bekijken</a>
      ${!state.teams.some((t) => t.demo) && html`<div class="dm-add">
        <span class="small">De app laten zien zonder aan je eigen team te komen? Speel even bondscoach met het demoteam: Pirmin, Yibbi, Duco en de rest van Oranje.</span>
        <button type="button" class="btn plain block" onClick=${showDemo}><${Icon} name="plus" size=${18} /> Demoteam toevoegen</button>
      </div>`}
    </section>

    <section class="card">
      <span class="h2">Over deze app</span>
      <button type="button" class="choice" onClick=${() => { haptic('select'); openNews(); }}>
        <span class="col" style="gap:1px"><span style="font-weight:800;font-size:16px">Wat is er nieuw</span><span class="sub">De laatste veranderingen in de app</span></span>
        <${Icon} name="chev" size=${18} /></button>
      <button type="button" class="choice" onClick=${() => { haptic('select'); openTour(); }}>
        <span class="col" style="gap:1px"><span style="font-weight:800;font-size:16px">Rondleiding</span><span class="sub">In vier kaarten hoe de app werkt</span></span>
        <${Icon} name="chev" size=${18} /></button>
      <${Terms} />
      <span class="small">© 2026 SpaBo Coach · alle rechten voorbehouden.</span>
    </section>

    <footer class="appver">
      <span class="appver-n"><b>SpaBo Coach</b> · versie ${APP_VERSION}</span>
      ${appInfo.updateReady
        ? html`<button type="button" class="link" onClick=${() => location.reload()}>Nieuwe versie klaar · Vernieuwen</button>`
        : html`<${UpdateCheck} />`}
    </footer>
    ${confirm && html`<${Confirm} title=${confirm.title} text=${confirm.text} yes=${confirm.yes} danger=${confirm.danger} done=${confirm.done} icon=${confirm.icon} onYes=${confirm.run} onClose=${() => setConfirm(null)} />`}
  </main>`;
}
