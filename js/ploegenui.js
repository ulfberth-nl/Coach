// Vaste ploegen in Wie is er? (zaal, v0.43): de indeling van Autopilot, ruilen met twee tikken, de weegschaal.
// De balans staat er zonder cijfers; welke ploeg sterker is, zie je alleen met de pincode open.
import { html, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import * as M from './match.js';
import { ploegBalance, ploegName } from './ploegen.js';
import { POS_COLORS } from './ui.js';
import { haptic, reduced } from './motion.js';
import { pinOpenUntil } from './screens/spelers.js';

const LORDER = { V: 0, M: 1, A: 2 };

// Weegschaal: recht bij in balans; scheef (naar de sterkere ploeg) alleen met de pincode open.
function Scale({ state, tilt }) {
  const deg = tilt * (state === 'ok' ? 0 : state === 'bijna' ? 6 : 12);
  return html`<svg class=${'pg-scale ' + state} viewBox="0 0 32 24" width="30" height="22" aria-hidden="true">
    <path d="M16 4v16M10 21h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    <g style=${`transform:rotate(${deg}deg);transform-origin:16px 6px`}>
      <path d="M5 6h22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      <path d="M5 6l-3 7h6zM27 6l-3 7h6z" fill="currentColor" opacity=".9" />
    </g>
  </svg>`;
}

// pm: een 'wedstrijd' met wie er nu in het blad staat (aanwezig, keeper, invallers, opstelling). groups: de indeling
// die nu geldt (of null), onChange(nieuwe indeling).
export function PloegenPart({ team, pm, groups, onChange, onRedo, canUndo, onUndo }) {
  const info = M.ploegInfo(pm, team);
  const [sel, setSel] = useState(null);
  const box = useRef(null);
  const at = useRef({});
  // spelers die van ploeg ruilen glijden naar hun nieuwe plek
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const now = {};
    for (const n of el.querySelectorAll('[data-pg]')) {
      const r = n.getBoundingClientRect();
      now[n.dataset.pg] = r;
      const was = at.current[n.dataset.pg];
      if (!was || reduced() || typeof n.animate !== 'function') continue;
      const dx = was.left - r.left, dy = was.top - r.top;
      if (Math.abs(dx) + Math.abs(dy) < 2) continue;
      try { n.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.3,1.25,.5,1)' }); } catch (e) { /* oud toestel */ }
    }
    at.current = now;
  });
  if (!info) return null;
  if (!info.k) {
    const txt = info.reason === 'half'
      ? 'Met een invaller voor de halve wedstrijd wissel je deze keer per speler.'
      : info.reason === 'eigen'
        ? 'Je plant zelf met een game plan; vaste ploegen werken met Autopilot.'
        : `${info.n} veldspelers: deze keer wissel je per speler. Vaste ploegen kan bij ${2 * info.F} of ${3 * info.F} veldspelers.`;
    return html`<div class="pg-part pg-off"><span class="label">Ploegen</span><span class="small">${txt}</span></div>`;
  }
  if (!groups) return null;
  const nick = (id) => M.nickOf(team, id);
  const lines = M.linesOf(pm, team);
  const lus = M.ploegLineups(groups, lines, team);
  const bal = ploegBalance(groups, M.playersMap(team), lines);
  const pin = Date.now() < pinOpenUntil();
  const gi = (id) => groups.findIndex((g) => g.indexOf(id) !== -1);
  const tap = (id) => {
    if (!sel) { haptic('select'); setSel(id); return; }
    if (sel === id) { setSel(null); return; }
    const a = gi(sel), b = gi(id);
    if (a === b) { haptic('select'); setSel(id); return; }
    haptic('tap');
    const next = groups.map((g) => g.map((x) => (x === sel ? id : x === id ? sel : x)));
    setSel(null);
    onChange(next);
  };
  const balTxt = !bal ? '' : bal.state === 'ok' ? 'In balans' : bal.state === 'bijna' ? 'Bijna in balans' : 'Niet in balans';
  const stronger = pin && bal && bal.stronger != null && bal.state !== 'ok' ? ` · ${ploegName(bal.stronger)} is sterker` : '';
  const hint = sel ? `Tik iemand in een andere ploeg om met ${nick(sel)} te ruilen.` : 'Tik een speler en dan een speler in een andere ploeg om ze te ruilen.';
  return html`<div class="pg-part" ref=${box}>
    <div class="between"><span class="label">Ploegen</span>
      <span class="pg-acts">${canUndo && html`<button type="button" class="link" onClick=${() => { setSel(null); onUndo(); }}>Ongedaan</button>`}
        <button type="button" class="link pg-redo" onClick=${() => { haptic('select'); setSel(null); onRedo(); }}><span class="ai-grad">✦</span> Opnieuw verdelen</button></span>
    </div>
    <div class="pg-cols" style=${'--k:' + groups.length}>${lus.map((g, i) => html`<div key=${i} class=${'pg-col p' + i}>
      <span class="pg-h"><b>${ploegName(i)}</b>${i === 0 ? html`<small>begint</small>` : ''}</span>
      ${g.ids.slice().sort((x, y) => (LORDER[g.pos[x]] - LORDER[g.pos[y]]) || nick(x).localeCompare(nick(y))).map((id) => html`<button type="button" key=${id} data-pg=${id}
        class=${'pg-p' + (sel === id ? ' sel' : '') + (sel && gi(sel) !== i ? ' tgt' : '')} style=${'--c:' + (POS_COLORS[g.pos[id]] || 'var(--line-3)')}
        aria-pressed=${sel === id ? 'true' : 'false'} aria-label=${nick(id) + ', ' + ploegName(i) + ', ' + ({ V: 'voor', M: 'midden', A: 'achter' })[g.pos[id]]} onClick=${() => tap(id)}>${nick(id)}</button>`)}
    </div>`)}</div>
    ${bal && html`<div class=${'pg-bal ' + bal.state}><${Scale} state=${bal.state} tilt=${pin && bal.stronger != null ? (bal.stronger === 0 ? -1 : 1) : 0} /><span>${balTxt}${stronger}</span></div>`}
    <span class="small pg-hint">${hint}</span>
  </div>`;
}

// Kort voor in de spelersbalk: 'ploeg A en B'
export const ploegenShort = (groups) => (!groups ? '' : groups.length === 2 ? 'ploeg A en B' : 'ploeg A, B en C');
