import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { Icon, Switch, POS_COLORS, POS_NAMES } from './ui.js';
import { haptic } from './motion.js';
import { periodWord } from './match.js';

// Invallers: hoe ze per wedstrijd meedoen. Half = rouleert mee tot de rust (bij kwarten de eerste twee),
// reserve = op de bank, alleen als het nodig is. Half en reserve tellen niet mee voor de eerlijke verdeling.
export const GUEST_MODES = [['normaal', 'Normaal'], ['half', 'Half'], ['reserve', 'Reserve']];
export function guestModeText(mode, team) {
  if (mode === 'half') return team.periods === 4 ? 'Speelt de eerste twee kwarten mee, daarna rust' : team.periods === 2 ? 'Speelt de eerste helft mee, daarna rust' : `Speelt de eerste ${periodWord(team)} mee, daarna rust`;
  if (mode === 'reserve') return 'Op de bank, alleen als het nodig is';
  return 'Rouleert mee zoals iedereen';
}
export const savedGuests = (team) => team.players.filter((p) => p.guest && p.saved);
export const ownSquad = (team) => team.players.filter((p) => !p.guest && p.active !== false);

// Naam (max 8 tekens, zoals een bijnaam) en posities: de eerste die je aantikt is zijn sterkste plek (dominant).
export function GuestForm({ team, initial = null, onSubmit, onCancel, submitLabel = 'Toevoegen', showSave = true }) {
  const [name, setName] = useState(initial ? initial.nick || initial.name : '');
  const [order, setOrder] = useState(initial ? (initial.main ? [initial.main] : []).concat((initial.prefs || []).filter((k) => k !== initial.main)) : []);
  const [save, setSave] = useState(initial ? initial.saved !== false : true);
  const [err, setErr] = useState('');
  const inp = useRef(null);
  useEffect(() => { if (!initial && inp.current) setTimeout(() => inp.current && inp.current.focus(), 300); }, []);
  const opts = (team.keeper ? ['K'] : []).concat(['A', 'M', 'V']);
  const tap = (k) => { haptic('select'); setOrder(order.indexOf(k) === -1 ? order.concat(k) : order.filter((x) => x !== k)); };
  const submit = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) { setErr('Geef de invaller een naam'); haptic('no'); return; }
    const taken = team.players.some((p) => (!p.guest ? p.active !== false : p.saved) && (!initial || p.id !== initial.id) && (p.nick || p.name || '').trim().toLowerCase() === n.toLowerCase());
    if (taken) { setErr(`Er is al een ${n} in je team. Bijv. ${n.slice(0, 6)} B`); haptic('no'); return; }
    haptic('success');
    onSubmit({ name: n, main: order[0] || null, prefs: order.slice(), saved: save });
  };
  return html`<form class="gform" onSubmit=${submit}>
    <label class="label" for="g-name">Naam</label>
    <input id="g-name" ref=${inp} class=${'input' + (err ? ' bad' : '')} maxLength="8" autocomplete="off" placeholder="Max. 8 tekens" value=${name}
      onInput=${(e) => { setName(e.target.value); if (err) setErr(''); }} />
    ${err && html`<span class="tsw-err" role="alert">${err}</span>`}
    <span class="label" style="margin-top:4px">Posities</span>
    <div class="gpos" role="group" aria-label="Posities">${opts.map((k) => {
      const i = order.indexOf(k);
      return html`<button type="button" key=${k} class=${'gp' + (i !== -1 ? ' on' : '') + (i === 0 ? ' dom' : '')} style=${'--c:' + POS_COLORS[k]} aria-pressed=${i !== -1 ? 'true' : 'false'} onClick=${() => tap(k)}>
        <b>${POS_NAMES[k]}</b><small>${i === 0 ? 'dominant' : i > 0 ? 'ook' : ''}</small></button>`;
    })}</div>
    <span class="small">${order.length ? 'De eerste die je aantikt is zijn sterkste plek.' : 'Niets gekozen: hij kan overal staan.'} Kracht: het gemiddelde van je team.</span>
    ${showSave && html`<div class="ns-sw"><span class="col" style="gap:1px"><b>Bewaren voor een volgende keer</b><small>Dan staat hij bij Invallers, met één tik toe te voegen</small></span>
      <${Switch} on=${save} label="Bewaren voor een volgende keer" onChange=${setSave} /></div>`}
    <div class="row" style="gap:8px">
      <button type="button" class="btn plain grow" onClick=${onCancel}>Annuleren</button>
      <button type="submit" class="btn primary grow">${submitLabel}</button>
    </div>
  </form>`;
}

export function GuestMark() {
  return html`<span class="ginv" aria-label="invaller">inv</span>`;
}

// keuze per wedstrijd: normaal, half of reserve
export function GuestModeSeg({ value, onChange }) {
  return html`<span class="gmode" role="group" aria-label="Hoe doet hij mee">${GUEST_MODES.map(([v, l]) => html`<button type="button" key=${v} class=${value === v ? 'on' : ''} aria-pressed=${value === v ? 'true' : 'false'}
    onClick=${() => { haptic('select'); onChange(v); }}>${l}</button>`)}</span>`;
}

export const GuestIcon = () => html`<${Icon} name="plus" size=${18} />`;
