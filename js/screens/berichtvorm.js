import { html, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam } from '../store.js';
import { Sheet, Seg, Switch, TabPane, toast } from '../ui.js';
import { MSG_DEFAULT, MSG_PARTS, msgCfgOf, buildMessage, buildTaskOverview } from './seizoen.js';

// Bericht aanpassen (v0.47.11, wens Raymond: 'kunnen we het standaard bericht op een handige manier tweaken?').
// Per team, voor alle wedstrijden: een eigen openings- en slotzin en welke onderdelen erin staan; voor het
// takenoverzicht een eigen begin en einde en of 'per kind' erin staat. Alles met meteen een voorbeeld.
// De rest (datum, tegenstander, de namen bij de taken) maakt de app zelf, zodat het altijd klopt.
const wa = (text) => text.split('\n').map((line) => html`<div class="wa-line">${line.split(/(\*[^*]+\*)/).map((part) => (/^\*[^*]+\*$/.test(part) ? html`<b>${part.slice(1, -1)}</b>` : part))}</div>`);

export function MessageSettings({ team, sample = null, entries = [], season, start = 'wedstrijd', onClose }) {
  const [tab, setTab] = useState(start);
  const cfg = msgCfgOf(team);
  const raw = team.msgCfg || {};
  // bewaren: gelijk aan de standaard = weg (dan volgt hij latere verbeteringen van de standaard)
  const setText = (k, v) => update((d) => {
    const t = activeTeam(d);
    const c = { ...(t.msgCfg || {}) };
    if (v === MSG_DEFAULT[k]) delete c[k]; else c[k] = v.slice(0, 500);
    t.msgCfg = c;
  });
  const setPart = (k, on) => update((d) => {
    const t = activeTeam(d);
    const c = { ...(t.msgCfg || {}) };
    const off = (c.off || []).filter((x) => x !== k);
    c.off = on ? off : off.concat([k]);
    if (!c.off.length) delete c.off;
    t.msgCfg = c;
  });
  const setPerKind = (on) => update((d) => { const t = activeTeam(d); const c = { ...(t.msgCfg || {}) }; if (on) delete c.perKind; else c.perKind = false; t.msgCfg = c; });
  const reset = (keys) => {
    update((d) => { const t = activeTeam(d); const c = { ...(t.msgCfg || {}) }; for (const k of keys) delete c[k]; t.msgCfg = c; });
    toast('Terug naar de standaard');
  };
  const own = (keys) => keys.some((k) => raw[k] != null);
  const field = (k, label, hint, rows = 1) => html`<label class="bv-field">
    <span class="bv-l">${label}${raw[k] != null && html`<button type="button" class="link bv-std" onClick=${(ev) => { ev.preventDefault(); reset([k]); }}>Standaard</button>`}</span>
    <textarea class="input bv-in" rows=${Math.max(rows, Math.min(7, (cfg[k] || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 32)), 0)))} value=${cfg[k]} placeholder=${hint} onInput=${(ev) => setText(k, ev.target.value)}></textarea>
  </label>`;
  const prev = tab === 'wedstrijd' ? (sample ? buildMessage(team, sample) : '') : buildTaskOverview(team, entries, season);

  return html`<${Sheet} tall onClose=${onClose} label="Bericht aanpassen">
    <div class="col" style="gap:2px">
      <span class="h2" style="font-size:22px">Bericht aanpassen</span>
      <span class="small">Voor alle wedstrijden van ${team.name}. Datum, tegenstander en namen vult de app zelf in.</span>
    </div>
    <div class="sheet-tabs"><${Seg} label="Welk bericht" value=${tab} onChange=${setTab} options=${[['wedstrijd', 'Wedstrijdbericht'], ['overzicht', 'Takenoverzicht']]} /></div>
    <${TabPane} k=${tab} order=${['wedstrijd', 'overzicht']}>
      ${tab === 'wedstrijd' ? html`
        <section class="card bv-card">
          ${field('open', 'Openingszin', 'Bijv. Hoi allemaal! Zaterdag weer hockey 🏑')}
          ${field('close', 'Slotzin', 'Leeg = geen slotzin')}
          <span class="small bv-tip">Tip: {team} wordt ${team.name}. *Sterretjes* maken tekst vet in WhatsApp.</span>
        </section>
        <section class="card bv-card">
          <span class="bv-h">Wat staat erin</span>
          ${MSG_PARTS.map(([k, label]) => html`<div class="bv-row" key=${k}><span>${label}</span><${Switch} on=${cfg.on(k)} label=${label} onChange=${(v) => setPart(k, v)} /></div>`)}
          <span class="small bv-tip">Je eigen mededeling per wedstrijd zet je bij de wedstrijd zelf, op het tabblad Bericht.</span>
        </section>`
      : html`
        <section class="card bv-card">
          ${field('ovOpen', 'Begin', 'Leeg = geen inleiding')}
          ${field('ovClose', 'Einde', 'Leeg = geen afsluiting')}
          <div class="bv-row"><span>Per kind wie wanneer</span><${Switch} on=${cfg.perKind} label="Per kind wie wanneer" onChange=${setPerKind} /></div>
        </section>`}
      ${prev && html`<span class="bv-h bv-ph">Voorbeeld</span><div class="msgprev" aria-label="Voorbeeld van het bericht">${wa(prev)}</div>`}
      ${own(tab === 'wedstrijd' ? ['open', 'close', 'off'] : ['ovOpen', 'ovClose', 'perKind']) && html`<button type="button" class="btn plain block" onClick=${() => reset(tab === 'wedstrijd' ? ['open', 'close', 'off'] : ['ovOpen', 'ovClose', 'perKind'])}>Alles terug naar de standaard</button>`}
    </${TabPane}>
    <button type="button" class="btn primary block bv-done" onClick=${onClose}>Klaar</button>
  </${Sheet}>`;
}
