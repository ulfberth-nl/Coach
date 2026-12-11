import { html } from '../../vendor/preact-htm.js';
import { Icon, Sheet } from '../ui.js';
import { taskByKey, pickOptions, putAt, swapPick, taskTally, coachKidsOf, coachesOf } from '../taken.js';
import { seasonOf } from '../season.js';

// Kiezer voor één plek in het wedstrijdvenster (v0.45.0, wens Raymond): in plaats van een kale keuzelijst zie je
// meteen wie het eerlijkst is (Aanrader), wie die dag nog vrij is, met wie je kunt ruilen en wie er niet kan.
// onApply(nieuwe wedstrijd, melding) geeft de wijziging terug; het venster zelf zet hem door, met Ongedaan.
export function SlotPicker({ team, e, slot, best = '', onApply, onClose }) {
  const { holder, free, busy, out } = pickOptions(team, e, slot);
  const coachSlot = slot.kind === 'coach';
  const ride = slot.key === 'rijden';
  const t = coachSlot ? { label: 'Backup coach', short: 'backup coach', emoji: '📋' } : taskByKey(slot.key);
  const load = taskTally(team, e.season || seasonOf(e.date), e.id);
  const nameOf = (id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  const shortOf = (key) => (key === 'coach' ? 'backup coach' : taskByKey(key).short);
  const count = (id) => { const n = load[id] || 0; return n ? `${n}× dit seizoen` : 'nog geen taak dit seizoen'; };
  // waarom deze aanrader: bij rijden gaan coaches en fluiters toch al mee
  const why = (id) => {
    if (ride && coachKidsOf(team).indexOf(id) !== -1) return 'vaste coach, gaat toch mee';
    if (ride && coachesOf(e).indexOf(id) !== -1) return 'invalcoach, gaat toch mee';
    if (ride && ((e.tasks || {}).fluiten || []).indexOf(id) !== -1) return 'fluit, gaat toch mee';
    return (load[id] || 0) ? `minste taken: ${load[id]}× dit seizoen` : 'nog geen taak dit seizoen';
  };
  const done = (who) => (coachSlot ? `${who} is backup coach` : ride ? `${who} rijdt` : `${who} doet ${t.short}`);
  const pick = (id) => onApply(putAt(e, slot, id), done(nameOf(id)));
  const swap = (id, o) => onApply(swapPick(team, e, slot, id, o), holder
    ? `Geruild: ${nameOf(id)} doet ${coachSlot ? 'backup coach' : t.short}, ${nameOf(holder)} ${shortOf(o.key)}`
    : `${done(nameOf(id))}; ${shortOf(o.key)} is nu open`);
  const clear = () => onApply(putAt(e, slot, ''), 'Plek weer open');
  const noDrive = () => onApply({ ...putAt(e, slot, ''), noDrive: (e.noDrive || []).filter((x) => x !== holder).concat([holder]) }, `${nameOf(holder)} rijdt deze keer niet`);
  const freeSorted = free.filter((x) => x.id !== best).sort((a, b) => (load[a.id] || 0) - (load[b.id] || 0));
  const bestFree = best && free.some((x) => x.id === best);

  const row = (id, meta, action, onClick, accent = false) => html`<button type="button" class=${'pk-row' + (accent ? ' best' : '')} onClick=${onClick}>
    <span class="pk-name">${nameOf(id)}<span class="small">${meta}</span></span>
    <span class="pk-act">${action}</span>
  </button>`;

  return html`<${Sheet} onClose=${onClose} label=${'Kies voor ' + t.label}>
    <div class="col" style="gap:2px">
      <span class="h2" style="font-size:20px">${t.emoji} ${t.label}${slot.i > 0 || ((coachSlot ? e.coaches : (e.tasks || {})[slot.key]) || []).length > 1 ? ' · plek ' + (slot.i + 1) : ''}</span>
      <span class="small">${holder ? html`Nu: <b>${nameOf(holder)}</b>${(e.absent || []).indexOf(holder) !== -1 ? ' (afgemeld)' : ''}` : 'Nog open'}</span>
    </div>
    ${bestFree && html`<span class="pk-sec">Aanrader</span>${row(best, why(best), 'Kies', () => pick(best), true)}`}
    ${freeSorted.length > 0 && html`<span class="pk-sec">${ride ? 'Kan rijden' : 'Vrij die dag'}</span>
      ${freeSorted.map((x) => row(x.id, x.also ? `${count(x.id)} · doet ook ${shortOf(x.also)}` : count(x.id), 'Kies', () => pick(x.id)))}`}
    ${busy.length > 0 && html`<span class="pk-sec">Doet al iets die dag</span>
      ${busy.map((x) => row(x.id, `${shortOf(x.slot.key)}${holder ? ' · ruilt met ' + nameOf(holder) : ''}`, html`<${Icon} name="swaparrows" size=${16} /> ${holder ? 'Ruil' : 'Wissel'}`, () => swap(x.id, x.slot)))}`}
    ${!bestFree && !freeSorted.length && !busy.length && html`<span class="small">Er is niemand vrij voor deze plek.</span>`}
    ${out.length > 0 && html`<span class="pk-sec">Niet beschikbaar</span>
      <span class="small">${out.map((x) => `${nameOf(x.id)} (${x.why})`).join(' · ')}</span>`}
    <div class="row" style="margin-top:4px">
      ${holder && ride && html`<button type="button" class="btn plain grow" onClick=${noDrive}>Rijdt deze keer niet</button>`}
      ${holder && html`<button type="button" class="btn plain grow" onClick=${clear}>Maak leeg</button>`}
      <button type="button" class="btn plain grow" onClick=${onClose}>Sluiten</button>
    </div>
  </${Sheet}>`;
}
