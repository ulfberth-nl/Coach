import { html } from '../../vendor/preact-htm.js';
import { Icon, Sheet } from '../ui.js';
import { taskByKey, pickOptions, putAt, swapPick, taskTally, coachKidsOf, coachesOf, swapOptions } from '../taken.js';
import { seasonOf } from '../season.js';

// Kiezer voor één plek (v0.45.0, wens Raymond): in plaats van een kale keuzelijst zie je meteen wie het eerlijkst is
// (Aanrader), wie die dag nog vrij is, met wie je kunt ruilen en wie er niet kan.
// v0.47.11 (wens Raymond: 'soms krijgt een kind meerdere taken, bijv. vader coacht en moeder fluit'):
// - wie die dag al iets doet: Ruil (zoals altijd) of Erbij (doet allebei);
// - wie niet is ingedeeld voor deze taak (vaste coach, doet dit niet): Toch;
// - vanuit Teamtaken (entries + onSwapDay): ook ruilen met een plek op een andere dag.
// onApply(nieuwe wedstrijd, melding) geeft de wijziging terug; wie de kiezer opent zet hem door, met Ongedaan.
export function SlotPicker({ team, e, slot, best = '', onApply, onClose, entries = null, onSwapDay = null }) {
  const { holder, free, busy, out } = pickOptions(team, e, slot);
  const coachSlot = slot.kind === 'coach';
  const ride = slot.key === 'rijden';
  const t = coachSlot ? { label: 'Backup coach', short: 'backup coach', emoji: '📋' } : taskByKey(slot.key);
  const load = taskTally(team, e.season || seasonOf(e.date), e.id);
  const nameOf = (id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  const shortOf = (key) => (key === 'coach' ? 'backup coach' : taskByKey(key).short);
  const count = (id) => { const n = load[id] || 0; return n ? `${n}× dit seizoen` : 'nog geen taak dit seizoen'; };
  const day = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '');
  // waarom deze aanrader: bij rijden gaan coaches en fluiters toch al mee
  const why = (id) => {
    if (ride && coachKidsOf(team).indexOf(id) !== -1) return 'vaste coach, gaat toch mee';
    if (ride && coachesOf(e).indexOf(id) !== -1) return 'invalcoach, gaat toch mee';
    if (ride && ((e.tasks || {}).fluiten || []).indexOf(id) !== -1) return 'fluit, gaat toch mee';
    return (load[id] || 0) ? `minste taken: ${load[id]}× dit seizoen` : 'nog geen taak dit seizoen';
  };
  const done = (who) => (coachSlot ? `${who} is backup coach` : ride ? `${who} rijdt` : `${who} doet ${t.short}`);
  const pick = (id) => onApply(putAt(e, slot, id), done(nameOf(id)));
  const also = (id, o) => onApply(putAt(e, slot, id), `${done(nameOf(id))}, naast ${shortOf(o.key)}`);
  const swap = (id, o) => onApply(swapPick(team, e, slot, id, o), holder
    ? `Geruild: ${nameOf(id)} doet ${coachSlot ? 'backup coach' : t.short}, ${nameOf(holder)} ${shortOf(o.key)}`
    : `${done(nameOf(id))}; ${shortOf(o.key)} is nu open`);
  const clear = () => onApply(putAt(e, slot, ''), 'Plek weer open');
  const noDrive = () => onApply({ ...putAt(e, slot, ''), noDrive: (e.noDrive || []).filter((x) => x !== holder).concat([holder]) }, `${nameOf(holder)} rijdt deze keer niet`);
  const freeSorted = free.filter((x) => x.id !== best).sort((a, b) => (load[a.id] || 0) - (load[b.id] || 0));
  const bestFree = best && free.some((x) => x.id === best);
  const forced = out.filter((x) => x.force);
  const blocked = out.filter((x) => !x.force);
  // ruilen met een andere dag (alleen vanuit Teamtaken, en alleen als er nu iemand staat)
  const days = entries && onSwapDay && holder && !coachSlot
    ? team.players.filter((p) => p.id !== holder).flatMap((p) => swapOptions(team, entries, { id: e.id, key: slot.key, i: slot.i }, p.id).swaps
      .filter((b) => b.id !== e.id).map((b) => ({ pid: p.id, b, x: entries.find((y) => y.id === b.id) })))
    : [];

  const row = (id, meta, action, onClick, accent = false) => html`<button type="button" class=${'pk-row' + (accent ? ' best' : '')} onClick=${onClick}>
    <span class="pk-name">${nameOf(id)}<span class="small">${meta}</span></span>
    <span class="pk-act">${action}</span>
  </button>`;
  // twee keuzes op één regel: ruilen of erbij
  const row2 = (x) => html`<div class="pk-row pk-two" key=${x.id}>
    <span class="pk-name">${nameOf(x.id)}<span class="small">doet al ${shortOf(x.slot.key)}${holder ? ' · ruil met ' + nameOf(holder) : ''}</span></span>
    <button type="button" class="pk-btn" aria-label=${`${nameOf(x.id)}: ruilen`} onClick=${() => swap(x.id, x.slot)}><${Icon} name="swaparrows" size=${15} />${holder ? 'Ruil' : 'Wissel'}</button>
    <button type="button" class="pk-btn plus" aria-label=${`${nameOf(x.id)}: doet het erbij`} onClick=${() => also(x.id, x.slot)}><${Icon} name="plus" size=${15} />Erbij</button>
  </div>`;

  return html`<${Sheet} onClose=${onClose} label=${'Kies voor ' + t.label}>
    <div class="col" style="gap:2px">
      <span class="h2" style="font-size:20px">${t.emoji} ${t.label}${slot.i > 0 || ((coachSlot ? e.coaches : (e.tasks || {})[slot.key]) || []).length > 1 ? ' · plek ' + (slot.i + 1) : ''}</span>
      <span class="small">${holder ? html`Nu: <b>${nameOf(holder)}</b>${(e.absent || []).indexOf(holder) !== -1 ? ' (afgemeld)' : ''}` : 'Nog open'}</span>
    </div>
    ${bestFree && html`<span class="pk-sec">Aanrader</span>${row(best, why(best), 'Kies', () => pick(best), true)}`}
    ${freeSorted.length > 0 && html`<span class="pk-sec">${ride ? 'Kan rijden' : 'Vrij die dag'}</span>
      ${freeSorted.map((x) => row(x.id, x.also ? `${count(x.id)} · doet ook ${shortOf(x.also)}` : count(x.id), 'Kies', () => pick(x.id)))}`}
    ${busy.length > 0 && html`<span class="pk-sec">Doet al iets die dag</span>
      <span class="small pk-note">Ruilen, of <b>Erbij</b>: dan doet dat gezin allebei (bijvoorbeeld vader coacht, moeder fluit).</span>
      ${busy.map(row2)}`}
    ${days.length > 0 && html`<span class="pk-sec">Ruilen met een andere dag</span>
      ${days.map(({ pid, b, x }) => row(pid, `${taskByKey(b.key).emoji} ${taskByKey(b.key).short} ${day(x.date)} · ${nameOf(holder)} neemt dat over`, html`<${Icon} name="swaparrows" size=${16} /> Ruil`,
        () => onSwapDay(b, pid, `Geruild: ${nameOf(pid)} doet ${t.short} ${day(e.date)}, ${nameOf(holder)} ${taskByKey(b.key).short} ${day(x.date)}`)))}`}
    ${!bestFree && !freeSorted.length && !busy.length && !days.length && html`<span class="small">Er is niemand vrij voor deze plek.</span>`}
    ${forced.length > 0 && html`<span class="pk-sec">Niet ingedeeld voor ${coachSlot ? 'dit' : t.short}</span>
      ${forced.map((x) => row(x.id, x.why, 'Toch', () => pick(x.id)))}`}
    ${blocked.length > 0 && html`<span class="pk-sec">Niet beschikbaar</span>
      <span class="small">${blocked.map((x) => `${nameOf(x.id)} (${x.why})`).join(' · ')}</span>`}
    <div class="row" style="margin-top:4px">
      ${holder && ride && html`<button type="button" class="btn plain grow" onClick=${noDrive}>Rijdt deze keer niet</button>`}
      ${holder && html`<button type="button" class="btn plain grow" onClick=${clear}>Maak leeg</button>`}
      <button type="button" class="btn plain grow" onClick=${onClose}>Sluiten</button>
    </div>
  </${Sheet}>`;
}
