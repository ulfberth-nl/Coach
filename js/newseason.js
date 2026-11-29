import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { update, startSeason } from './store.js';
import { Icon, Sheet, Switch, toast, POS_COLORS } from './ui.js';
import { devicePrefs, setDevicePref, haptic } from './motion.js';
import { scheduleRefresh } from './refresh.js';
import { seasonOf, shiftSeason, seasonShort, todayISO, nextAgeGroup } from './season.js';

// Nieuw seizoen: bij de jeugd wordt elk jaar opnieuw ingedeeld. Vanaf 1 augustus vraagt de app één keer
// (kaart op Team en Seizoen) hoe je verder gaat; eerder kan ook, via Seizoen → Volgend seizoen voorbereiden.
export const seasonDue = (team) => !!team && !team.demo && !team.archived && !!team.season && team.season < seasonOf(todayISO());
export function seasonTarget(team) {
  const cur = seasonOf(todayISO());
  return team.season && team.season < cur ? cur : shiftSeason(team.season || cur, 1);
}
const liveMatch = (state, team) => (state.matches || []).find((m) => m.teamId === team.id && m.started && !m.finished) || null;

export function SeasonCard({ team, state }) {
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(() => devicePrefs().seasonLater === todayISO());
  // open laten staan na het instellen, ook al is het seizoen dan niet meer 'aan de beurt'
  if (!seasonDue(team) && !open) return null;
  const target = seasonTarget(team);
  return html`${!later && seasonDue(team) && html`<section class="card season-card">
      <div class="ss-top"><span class="ss-ic" aria-hidden="true"><${Icon} name="calendar" size=${22} /></span>
        <div class="col" style="gap:2px"><b>Seizoen ${seasonShort(target)} is begonnen</b><span>Opnieuw ingedeeld? Zet je team klaar voor het nieuwe seizoen. ${team.name} blijft bewaard, met alle uitslagen.</span></div></div>
      <button type="button" class="btn primary block" onClick=${() => { haptic('select'); setOpen(true); }}>Nieuw seizoen instellen</button>
      <button type="button" class="link ss-later" onClick=${() => { setDevicePref('seasonLater', todayISO()); setLater(true); }}>Later</button>
    </section>`}
    ${open && html`<${NewSeasonSheet} team=${team} state=${state} onClose=${() => setOpen(false)} />`}`;
}

// Spelers als tegels om aan te tikken. kind 'mee': gekozen = gaat mee (blauw, vinkje); 'weg': gekozen = vertrekt (doorgestreept).
function PlayerPick({ players, picked, onToggle, kind }) {
  return html`<div class=${'ns-grid ' + kind} role="group">${players.map((p) => {
    const on = picked.indexOf(p.id) !== -1;
    const c = p.main && POS_COLORS[p.main] ? POS_COLORS[p.main] : '#9AA5BA';
    return html`<button type="button" key=${p.id} class=${'ns-p' + (on ? ' on' : '')} style=${'--c:' + c} aria-pressed=${on ? 'true' : 'false'} onClick=${() => { haptic('select'); onToggle(p.id); }}>
      <span class="ns-n">${p.nick || p.name}</span>
      <span class="ns-m" aria-hidden="true">${on ? html`<${Icon} name=${kind === 'mee' ? 'check' : 'x'} size=${14} />` : ''}</span>
    </button>`;
  })}</div>`;
}

export function NewSeasonSheet({ team: current, state, onClose }) {
  // vastgehouden bij openen: na 'Maak' is er een ander actief team, maar dit venster gaat over het oude
  const [team] = useState(current);
  const [target] = useState(() => seasonTarget(current));
  const players = team.players.filter((p) => p.active !== false);
  const [step, setStep] = useState('kies');
  const [name, setName] = useState('');
  const [keep, setKeep] = useState([]);
  const [leave, setLeave] = useState([]);
  const [copy, setCopy] = useState(true);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const inp = useRef(null);
  useEffect(() => { if (step === 'nieuw' && inp.current) setTimeout(() => inp.current && inp.current.focus(), 320); }, [step]);
  const busy = liveMatch(state, team);
  const age = nextAgeGroup(team.name);
  const toggle = (list, set) => (id) => set(list.indexOf(id) === -1 ? list.concat(id) : list.filter((x) => x !== id));
  const go = (s) => { haptic('select'); setErr(''); setStep(s); };

  const makeNew = () => {
    const n = name.trim();
    if (!n) { setErr('Geef het nieuwe team een naam'); haptic('no'); return; }
    if (state.teams.some((t) => t.name.toLowerCase() === n.toLowerCase())) { setErr('Er is al een team met deze naam'); haptic('no'); return; }
    haptic('success');
    let made = null;
    update((d) => { made = startSeason(d, team.id, { mode: 'nieuw', target, name: n, keep, copySettings: copy }); });
    scheduleRefresh({ force: true });
    setDone({ mode: 'nieuw', name: n, n: keep.length });
    setStep('klaar');
    return made;
  };
  const keepSame = () => {
    const n = (name || team.name).trim();
    if (n.toLowerCase() !== team.name.toLowerCase() && state.teams.some((t) => t.name.toLowerCase() === n.toLowerCase())) { setErr('Er is al een team met deze naam'); haptic('no'); return; }
    haptic('success');
    update((d) => { startSeason(d, team.id, { mode: 'zelfde', target, name: n, leave }); });
    scheduleRefresh({ force: true });
    setDone({ mode: 'zelfde', name: n, n: players.length - leave.length });
    setStep('klaar');
  };
  const link = (href, title, sub) => html`<a class="ns-link" href=${href} onClick=${(e) => { e.preventDefault(); onClose(); location.hash = href; }}>
    <span class="col" style="gap:1px"><b>${title}</b><small>${sub}</small></span><${Icon} name="chev" size=${18} /></a>`;

  let body;
  if (busy) {
    body = html`<span class="sub">Er loopt nog een wedstrijd van ${team.name}. Rond die eerst af; daarna kun je het nieuwe seizoen instellen.</span>
      <button type="button" class="btn primary block" onClick=${onClose}>Begrepen</button>`;
  } else if (step === 'kies') {
    body = html`<span class="sub">Bij de jeugd wordt elk jaar opnieuw ingedeeld. Hoe ga je verder?</span>
      <button type="button" class="ns-opt rec" onClick=${() => go('nieuw')}>
        <span class="ns-ic" aria-hidden="true"><${Icon} name="plus" size=${20} /></span>
        <span class="col" style="gap:2px"><b>Nieuw team, neem spelers mee</b><small>Kies wie er meegaan. ${team.name} gaat naar het archief, met alle uitslagen.</small></span>
        <span class="ns-tag">meestal</span>
      </button>
      <button type="button" class="ns-opt" onClick=${() => { setName(team.name); go('zelfde'); }}>
        <span class="ns-ic" aria-hidden="true"><${Icon} name="rotate" size=${20} /></span>
        <span class="col" style="gap:2px"><b>Zelfde team houden</b><small>Andere naam als dat nodig is, vertrekkers uit de selectie, kracht en spelvorm nalopen.</small></span>
      </button>
      <button type="button" class="btn plain block" onClick=${onClose}>Nu niet</button>`;
  } else if (step === 'nieuw') {
    body = html`<form class="ns-form" onSubmit=${(e) => { e.preventDefault(); makeNew(); }}>
        <label class="label" for="ns-name">Naam van het nieuwe team</label>
        <input id="ns-name" ref=${inp} class=${'input' + (err ? ' bad' : '')} maxLength="30" autocomplete="off" placeholder=${'Bijv. ' + (age || 'JO10') + '-1'} value=${name}
          onInput=${(e) => { setName(e.target.value); if (err) setErr(''); }} />
        ${err && html`<span class="tsw-err" role="alert">${err}</span>`}
        <div class="between" style="margin-top:6px"><span class="label">Wie gaan er mee?</span>
          <button type="button" class="link" onClick=${() => setKeep(keep.length === players.length ? [] : players.map((p) => p.id))}>${keep.length === players.length ? 'Niemand' : 'Iedereen'}</button></div>
        ${players.length
          ? html`<${PlayerPick} players=${players} picked=${keep} onToggle=${toggle(keep, setKeep)} kind="mee" />`
          : html`<span class="small">${team.name} heeft geen spelers om mee te nemen.</span>`}
        <span class="small">${keep.length ? `${keep.length} ${keep.length === 1 ? 'speler gaat' : 'spelers gaan'} mee, met kracht en rol als startpunt. Nieuwe spelers voeg je daarna toe.` : 'Niemand gekozen: het nieuwe team begint leeg.'}</span>
        <div class="ns-sw"><span class="col" style="gap:1px"><b>Spelvorm en wisselinstellingen overnemen</b><small>Pas ze daarna aan als je bijvoorbeeld 8-tal gaat spelen</small></span>
          <${Switch} on=${copy} label="Spelvorm en wisselinstellingen overnemen" onChange=${setCopy} /></div>
        <button type="submit" class="btn primary block">Maak ${name.trim() || 'het nieuwe team'}</button>
        <button type="button" class="btn plain block" onClick=${() => go('kies')}>Terug</button>
      </form>`;
  } else if (step === 'zelfde') {
    body = html`<form class="ns-form" onSubmit=${(e) => { e.preventDefault(); keepSame(); }}>
        <label class="label" for="ns-name2">Naam</label>
        <input id="ns-name2" class=${'input' + (err ? ' bad' : '')} maxLength="30" autocomplete="off" value=${name} placeholder=${team.name}
          onInput=${(e) => { setName(e.target.value); if (err) setErr(''); }} />
        ${err && html`<span class="tsw-err" role="alert">${err}</span>`}
        ${age && name.trim() === team.name && html`<span class="small">Speelt het team nu als ${age}? Pas dan de naam aan.</span>`}
        <span class="label" style="margin-top:6px">Wie vertrekt er?</span>
        ${players.length ? html`<${PlayerPick} players=${players} picked=${leave} onToggle=${toggle(leave, setLeave)} kind="weg" />` : html`<span class="small">Nog geen spelers.</span>`}
        <span class="small">Vertrekkers gaan uit de selectie, maar blijven in de uitslagen van vorig seizoen staan.</span>
        <button type="submit" class="btn primary block">Start seizoen ${seasonShort(target)}</button>
        <button type="button" class="btn plain block" onClick=${() => go('kies')}>Terug</button>
      </form>`;
  } else {
    body = html`<div class="ns-done"><span class="ns-ok" aria-hidden="true"><${Icon} name="check" size=${26} /></span>
        <b>${done.name} staat klaar voor ${seasonShort(target)}</b>
        <span class="small">${done.mode === 'nieuw' ? `${team.name} staat in het archief: kies het bij Je teams om terug te kijken.` : 'Vorig seizoen vind je bij Seizoen, in de seizoenschip.'}</span></div>
      <span class="label">Nog even nalopen</span>
      ${link('#/spelers', done.n ? 'Spelers en kracht' : 'Spelers toevoegen', done.n ? `${done.n} ${done.n === 1 ? 'speler staat' : 'spelers staan'} op nakijken; voeg nieuwe spelers toe` : 'Met hun rol en kracht, achter de pincode')}
      ${link('#/team/spelvorm', 'Spelvorm', 'Bijvoorbeeld 8-tal of langere helften')}
      <button type="button" class="btn primary block" onClick=${onClose}>Klaar</button>`;
  }
  return html`<${Sheet} onClose=${onClose} label="Nieuw seizoen">
    <span class="h2" style="font-size:22px">${step === 'klaar' ? 'Nieuw seizoen' : `Seizoen ${seasonShort(target)}`}</span>
    ${body}
  </${Sheet}>`;
}

// Team in het archief: om terug te kijken. Terug naar het lopende team, of toch weer actief maken.
export function ArchiveCard({ team, state }) {
  if (!team.archived) return null;
  const now = state.teams.filter((t) => !t.archived && !t.demo && t.id !== team.id).sort((a, b) => (b.season || '').localeCompare(a.season || ''))[0] || null;
  return html`<section class="card archive-card">
    <div class="ss-top"><span class="ss-ic" aria-hidden="true"><${Icon} name="clock" size=${22} /></span>
      <div class="col" style="gap:2px"><b>Archief · seizoen ${seasonShort(team.season || seasonOf(todayISO()))}</b><span>Om terug te kijken: uitslagen en speeltijd staan bij Seizoen.</span></div></div>
    ${now && html`<button type="button" class="btn primary block" onClick=${() => { haptic('select'); update((d) => { d.activeTeamId = now.id; }); scheduleRefresh({ force: true }); toast('Terug naar ' + now.name); }}>Naar ${now.name}</button>`}
    <button type="button" class="link" style="align-self:center" onClick=${() => { update((d) => { const t = d.teams.find((x) => x.id === team.id); if (t) t.archived = false; }); toast(team.name + ' is weer actief'); }}>Uit het archief halen</button>
  </section>`;
}
