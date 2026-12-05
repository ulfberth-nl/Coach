import { html, useEffect } from '../../vendor/preact-htm.js';
import { update } from '../store.js';
import { Sheet, toast } from '../ui.js';
import { LUIK, taskByKey } from '../taken.js';
import { dayCandidates, mergeDay, markSolo, suggestLuik } from '../speeldag.js';

// Meer wedstrijden op één dag (wens Raymond, v0.44.9): is het een drie-, vier- of vijfluik? Dan voegt de app ze samen
// tot één speeldag. Komt na het opslaan van een wedstrijd en één keer per dag bij het openen van de app.
// items = [{ teamId, date }]; wat al is afgehandeld verdwijnt uit het venster.
export function DayCheckSheet({ state, items, onClose }) {
  const multi = new Set(items.map((x) => x.teamId)).size > 1;
  const list = items.map(({ teamId, date }) => {
    const team = state.teams.find((t) => t.id === teamId);
    const c = team && dayCandidates(team, state.matches, date).find((d) => d.date === date);
    return c ? { team, ...c } : null;
  }).filter(Boolean);
  useEffect(() => { if (!list.length) { const t = setTimeout(onClose, 250); return () => clearTimeout(t); } return undefined; }, [list.length]);
  const nameOf = (team, id) => { const p = team.players.find((x) => x.id === id); return p ? p.nick || p.name : '?'; };
  const longDate = (iso) => { const s = new Date(iso + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const merge = (team, date, luik, quiet = false) => {
    update((d) => { const t = d.teams.find((x) => x.id === team.id); if (t) t.schedule = mergeDay(t, date, luik, d.matches).schedule; });
    if (!quiet) toast(`Samengevoegd tot ${LUIK[luik]}`);
  };
  const solo = (team, date) => update((d) => { const t = d.teams.find((x) => x.id === team.id); if (t) t.schedule = markSolo(t, date); });
  const all = () => { for (const c of list) merge(c.team, c.date, c.group && c.group.luik ? Math.max(c.group.luik, suggestLuik(c.games.length)) : suggestLuik(c.games.length), true); toast('Alles samengevoegd'); };

  return html`<${Sheet} onClose=${onClose} label="Meer wedstrijden op één dag">
    <span class="h2" style="font-size:22px">Meer wedstrijden op één dag</span>
    <span class="sub">Is het een drie-, vier- of vijfluik? Dan voegt de app de wedstrijden samen tot één speeldag: één bericht, één afspraak in de agenda en de taken voor ouders één keer voor de hele dag.</span>
    ${list.map((c) => {
      const k = c.games.length;
      const pick = c.group && c.group.luik ? Math.max(c.group.luik, suggestLuik(k)) : suggestLuik(k);
      const opts = [3, 4, 5].filter((n) => n >= Math.min(5, k + 1));
      const { dropped } = mergeDay(c.team, c.date, pick, state.matches);
      return html`<div class="taskblock dc-day" key=${c.team.id + c.date}>
        <span class="t" style="font-weight:800">${longDate(c.date)}${multi ? ' · ' + c.team.name : ''}</span>
        <span class="small">${c.group ? `${LUIK[c.group.luik] || 'Speeldag'} en een losse wedstrijd` : `${k} losse wedstrijden`}</span>
        ${c.games.map((g) => html`<span class="dc-game">${g.time || '–:–'} · ${g.opponent || 'Tegenstander'} <span class="small">${g.home === false ? 'uit' : 'thuis'}${g.group ? ' · ' + (LUIK[g.luik] || 'speeldag') : ''}</span></span>`)}
        <div class="wrap" style="margin-top:4px">
          ${opts.map((n) => html`<button type="button" class="chip" aria-pressed=${n === pick ? 'true' : 'false'} onClick=${() => merge(c.team, c.date, n)}>${LUIK[n].charAt(0).toUpperCase() + LUIK[n].slice(1)}</button>`)}
          <button type="button" class="chip" onClick=${() => { solo(c.team, c.date); toast('Blijven losse wedstrijden'); }}>Losse wedstrijden</button>
        </div>
        ${dropped.length > 0 && html`<span class="small">Bij samenvoegen vervalt: ${dropped.map(([id, key, g]) => `${taskByKey(key) ? taskByKey(key).short : key} ${nameOf(c.team, id)} (${g.time || g.opponent})`).join(', ')}. De taken van de rest blijven staan.</span>`}
      </div>`;
    })}
    ${list.length > 1 && html`<button type="button" class="btn primary block" onClick=${all}>Alles samenvoegen zoals voorgesteld</button>`}
    <button type="button" class="btn plain block" onClick=${onClose}>${list.length > 1 ? 'Later' : 'Later beslissen'}</button>
    <span class="small" style="text-align:center">Later? Dan vraagt de app het morgen opnieuw. Bij losse wedstrijden vraagt hij het voor die dag niet meer.</span>
  </${Sheet}>`;
}
