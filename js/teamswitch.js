import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { update, newTeam, getState } from './store.js';
import { Icon, Sheet, TeamBadge, toast } from './ui.js';
import { setDevicePref, haptic } from './motion.js';
import { scheduleRefresh } from './refresh.js';
import { seasonOf, seasonShort, todayISO } from './season.js';

// Teamwisselaar: alle teams op deze telefoon, tik om te wisselen; onderaan een nieuw team, met eerst de naam.
// Zoals wisselen van account in Gmail of WhatsApp: kiezen en toevoegen op één plek.
export function TeamSwitcher({ state, startNew = false, onClose }) {
  const [adding, setAdding] = useState(startNew);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const inp = useRef(null);
  useEffect(() => { if (adding && inp.current) setTimeout(() => inp.current && inp.current.focus(), 320); }, [adding]);
  const pick = (id) => {
    haptic('select');
    if (id !== state.activeTeamId) { update((d) => { d.activeTeamId = id; }); scheduleRefresh({ force: true }); }
    onClose();
  };
  const create = () => {
    const n = name.trim();
    if (!n) { setErr('Geef je team een naam'); haptic('no'); return; }
    if (state.teams.some((t) => t.name.toLowerCase() === n.toLowerCase())) { setErr('Er is al een team met deze naam'); haptic('no'); return; }
    haptic('success');
    update((d) => { const t = newTeam(n, false); d.teams.push(t); d.activeTeamId = t.id; });
    setDevicePref('seenDemo', true);
    onClose();
    toast(`Team ${n} staat klaar · voeg je spelers toe`);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  };
  // teams in het archief (vorige seizoenen) staan ingeklapt onder de lopende teams
  const old = state.teams.filter((t) => t.archived && t.id !== state.activeTeamId).sort((a, b) => (b.season || '').localeCompare(a.season || ''));
  const [showOld, setShowOld] = useState(false);
  const row = (t) => {
    const n = t.players.filter((p) => p.active !== false).length;
    const on = t.id === state.activeTeamId;
    return html`<button type="button" key=${t.id} class=${'tsw-row' + (on ? ' on' : '') + (t.archived ? ' arch' : '')} role="radio" aria-checked=${on ? 'true' : 'false'} onClick=${() => pick(t.id)}>
        <${TeamBadge} team=${t} size=${42} />
        <span class="tsw-t"><b>${t.name}</b><small>${t.archived ? 'Archief · ' + seasonShort(t.season || seasonOf(todayISO())) : `${n} ${n === 1 ? 'speler' : 'spelers'}`}${t.demo ? html` · <span class="demo-tag">Demo</span>` : ''}</small></span>
        <span class="tsw-check" aria-hidden="true">${on ? html`<${Icon} name="check" size=${18} />` : ''}</span>
      </button>`;
  };
  return html`<${Sheet} onClose=${onClose} label="Team kiezen">
    <span class="h2" style="font-size:22px">${adding && startNew ? 'Nieuw team' : 'Je teams'}</span>
    ${!(adding && startNew) && html`<div class="tsw-list" role="radiogroup" aria-label="Actief team">${state.teams.filter((t) => !t.archived || t.id === state.activeTeamId).map(row)}</div>`}
    ${!(adding && startNew) && old.length > 0 && html`<button type="button" class=${'tsw-arch' + (showOld ? ' open' : '')} aria-expanded=${showOld ? 'true' : 'false'} onClick=${() => { haptic('select'); setShowOld(!showOld); }}>
        <span>Eerdere teams (${old.length})</span><${Icon} name="chev" size=${16} /></button>
      ${showOld && html`<div class="tsw-list" role="radiogroup" aria-label="Eerdere teams">${old.map(row)}</div>`}`}
    ${adding
      ? html`<form class="tsw-new" onSubmit=${(e) => { e.preventDefault(); create(); }}>
          <label class="label" for="tsw-name">Naam van je nieuwe team</label>
          <input id="tsw-name" ref=${inp} class=${'input' + (err ? ' bad' : '')} maxLength="30" placeholder="Bijv. JO10-Blauw" autocomplete="off" value=${name}
            onInput=${(e) => { setName(e.target.value); if (err) setErr(''); }} />
          ${err && html`<span class="tsw-err" role="alert">${err}</span>`}
          <button type="submit" class="btn primary block">Team aanmaken</button>
          <button type="button" class="btn plain block" onClick=${() => (startNew ? onClose() : setAdding(false))}>Annuleren</button>
        </form>`
      : html`<button type="button" class="tsw-add" onClick=${() => { haptic('select'); setAdding(true); }}><span class="tsw-plus" aria-hidden="true"><${Icon} name="plus" size=${20} /></span><b>Nieuw team</b></button>`}
  </${Sheet}>`;
}

// Compacte teamknop voor schermen naast Team (zoals Seizoen): zelfde wisselaar, kleiner in de kopregel.
export function TeamChip({ team, state = null }) {
  const [open, setOpen] = useState(false);
  return html`<button type="button" class="tswitch mini" aria-haspopup="dialog" aria-label=${'Actief team: ' + team.name + '. Tik om te wisselen'} onClick=${() => { haptic('select'); setOpen(true); }}>
      <${TeamBadge} team=${team} size=${30} />
      <span class="tsw-name">${team.name}</span>
      <span class="tsw-chev" aria-hidden="true"><${Icon} name="chev" size=${16} /></span>
    </button>
    ${open && html`<${TeamSwitcher} state=${state || getState()} onClose=${() => setOpen(false)} />`}`;
}
