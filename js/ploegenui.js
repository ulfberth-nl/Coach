// Vaste ploegen in Wie is er? (zaal, v0.43): de indeling van Autopilot, ruilen met twee tikken, de weegschaal.
// De balans staat er zonder cijfers; welke ploeg sterker is, zie je alleen met de pincode open.
// v0.43.8: slepen pas na even vasthouden (scrollen verschuift nooit iemand), elke wijziging licht op met een
// regel wat er gebeurde, en Ongedaan gaat stap voor stap terug.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { Sheet, Icon } from './ui.js';
import * as M from './match.js';
import { ploegBalance, ploegName } from './ploegen.js';
import { POS_COLORS, useDragSwap, justDragged } from './ui.js';
import { haptic, reduced } from './motion.js';
import { pinOpenUntil } from './screens/spelers.js';

const LORDER = { V: 0, M: 1, A: 2 };
const HOLD = 350;
const binsOf = (p) => p.groups.concat([p.jokers || []]);
const binOf = (p, id) => binsOf(p).findIndex((g) => g.indexOf(id) !== -1);
// wie zit er in de nieuwe indeling in een andere ploeg (of is joker geworden)?
const movedIds = (a, b) => (!a || !b ? [] : binsOf(b).flat().filter((id) => binOf(a, id) !== binOf(b, id)));
const keyOf = (p) => (!p ? '' : binsOf(p).map((g) => g.slice().sort().join()).join('|'));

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

// pm: een 'wedstrijd' met wie er nu in het blad staat (aanwezig, keeper, invallers, opstelling). ploeg: de indeling
// die nu geldt ({ groups, jokers } of null), onChange(nieuwe indeling).
// live: tijdens de wedstrijd (geen 'begint', wie niet meer meedoet staat erbij maar kan niet ruilen)
// redo(): een nieuwe indeling van Autopilot (of null). startHist: eerdere indelingen waar Ongedaan naar terug kan.
// v0.43.9: een eigen sectie met kop (titel, balans rechts) en een korte uitleg in grijs; intro vervangt die uitleg.
export function PloegenPart({ team, pm, ploeg, onChange, redo, startHist = null, live = false, title = 'Ploegen', intro = null, band = false }) {
  const groups = ploeg ? ploeg.groups : null;
  const jokers = ploeg ? ploeg.jokers || [] : [];
  const info = M.ploegInfo(pm, team);
  const [sel, setSel] = useState(null);
  const box = useRef(null);
  const at = useRef({});
  // Ongedaan: de vorige indelingen, stap voor stap. Verandert wie er is, dan begint de rij opnieuw.
  const [hist, setHist] = useState(() => startHist || []);
  const pool = M.ploegPool(pm, team).slice().sort().join();
  const poolAt = useRef(pool);
  useEffect(() => { if (poolAt.current !== pool) { poolAt.current = pool; setHist([]); } }, [pool]);
  // wat er net gebeurde, een paar tellen in de regel onderaan (en voorgelezen)
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(null), 3800); return () => clearTimeout(t); }, [msg]);
  const flash = useRef(null);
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
    // wie net van ploeg wisselde, licht even op in de kleur van zijn nieuwe ploeg
    // (pas als de nieuwe indeling er echt staat: soms tekent dit blok eerst nog even de oude)
    const fl = flash.current;
    if (fl && fl.want === keyOf(ploeg)) {
      flash.current = null;
      for (const id of fl.ids) {
        const n = [...el.querySelectorAll('[data-pg]')].find((x) => x.dataset.pg === id);
        if (!n) continue;
        n.classList.remove('pg-flash');
        void n.offsetWidth;
        n.classList.add('pg-flash');
        setTimeout(() => n.classList.remove('pg-flash'), 1300);
      }
    }
  });
  // hooks staan vóór de vroege returns; de handlers lezen de laatste stand via een ref
  const dragRef = useRef({});
  useDragSwap(box, !!(info && info.k && groups), (a, b) => dragRef.current.drop && dragRef.current.drop(a, b), (a, b) => (dragRef.current.hint ? dragRef.current.hint(a, b) : null), { hold: HOLD });
  if (!info) return null;
  const cls = 'pg-part' + (band ? ' pg-band' : '');
  const head = (right) => html`<div class="sq-head pg-head"><span class="sq-title">${title}</span>${right}</div>`;
  if (!info.k) {
    const txt = info.reason === 'blessure'
      ? `Nog ${info.n - info.out.length} veldspelers over: vanaf nu wissel je per speler.`
      : info.reason === 'half'
      ? 'Met een invaller voor de halve wedstrijd wissel je deze keer per speler.'
      : info.reason === 'eigen'
        ? 'Je plant zelf met een game plan; vaste ploegen werken met Autopilot.'
        : info.n < 2 * info.F - 1
          ? `${info.n} veldspelers: deze keer wissel je per speler. Vaste ploegen kan vanaf ${2 * info.F - 1} veldspelers.`
          : `${info.n} veldspelers: deze keer wissel je per speler.`;
    // staat de keuze nog op de standaard en zijn er te weinig spelers, dan geen lege sectie: niets te doen
    if (info.reason === 'aantal' && !live && (!team.rules || team.rules.ploegen == null)) return null;
    return html`<div class=${cls + ' pg-off'}>${head(null)}<span class="sub pg-intro">${txt}</span></div>`;
  }
  if (!groups) return null;
  const nick = (id) => M.nickOf(team, id);
  const lines = M.linesOf(pm, team);
  const lus = M.ploegLineups(groups, lines, team);
  const bal = ploegBalance(groups, M.playersMap(team), lines);
  const pin = Date.now() < pinOpenUntil();
  // ploegen en jokers als 'bakken': ruilen kan tussen elke twee bakken
  const bins = groups.concat([jokers]);
  const gi = (id) => bins.findIndex((g) => g.indexOf(id) !== -1);
  const out = live ? M.outForGood(pm) : [];
  const say = (text) => setMsg({ text, k: Date.now() });
  // elke wijziging: onthouden voor Ongedaan, laten oplichten en in één regel zeggen wat er gebeurde
  const glow = (next) => { flash.current = { ids: movedIds(ploeg, next), want: keyOf(next) }; };
  const apply = (next, text) => {
    glow(next);
    setHist((h) => h.concat([ploeg]).slice(-15));
    setSel(null);
    say(text);
    onChange(next);
  };
  const undo = () => {
    if (!hist.length) return;
    const prev = hist[hist.length - 1];
    haptic('tap');
    glow(prev);
    setHist((h) => h.slice(0, -1));
    setSel(null);
    say(hist.length > 1 ? 'Een stap teruggezet' : 'Teruggezet');
    onChange(prev);
  };
  const doRedo = (e) => {
    setSel(null);
    const ic = e && e.currentTarget && e.currentTarget.querySelector('.ai-grad');
    if (ic && !reduced() && ic.animate) { try { ic.animate([{ rotate: '0deg', scale: 1 }, { rotate: '180deg', scale: 1.35 }, { rotate: '360deg', scale: 1 }], { duration: 520, easing: 'cubic-bezier(.3,1.2,.5,1)' }); } catch (x) { /* oud toestel */ } }
    const next = redo ? redo() : null;
    if (!next || !movedIds(ploeg, next).length) { haptic('select'); say('Dit is al de beste verdeling'); return; }
    haptic('tap');
    const n = movedIds(ploeg, next).length;
    apply(next, `Opnieuw verdeeld: ${n} in een andere ploeg`);
  };
  const where = (k) => (k < groups.length ? 'ploeg ' + String.fromCharCode(65 + k) : 'de jokers');
  const swapText = (a, b) => (gi(b) === groups.length ? `${nick(a)} is nu joker, ${nick(b)} gaat naar ${where(gi(a))}` : gi(a) === groups.length ? `${nick(b)} is nu joker, ${nick(a)} gaat naar ${where(gi(b))}` : `${nick(a)} en ${nick(b)} geruild`);
  const tap = (id) => {
    if (out.indexOf(id) !== -1 || justDragged(box)) return;
    if (!sel) { haptic('select'); setSel(id); return; }
    if (sel === id) { setSel(null); return; }
    const a = gi(sel), b = gi(id);
    if (a === b) { haptic('select'); setSel(id); return; }
    haptic('tap');
    const next = bins.map((g) => g.map((x) => (x === sel ? id : x === id ? sel : x)));
    apply({ groups: next.slice(0, groups.length), jokers: next[groups.length] }, swapText(sel, id));
  };
  const short = groups.findIndex((g) => g.length < info.F);
  // slepen (v0.43.7): een speler op een speler in een andere ploeg (of bij de jokers) = ruilen; op 'springt bij' =
  // naar die ploeg (dan wordt de ploeg waar hij vandaan komt de kleine)
  const drop = (a, b) => {
    const from = gi(a);
    if (from < 0) return;
    if (b.slice(0, 9) === 'empty:pg:') {
      const to = +b.slice(9);
      if (to === from || from === groups.length) return;
      const next = bins.map((g, k) => (k === from ? g.filter((x) => x !== a) : k === to ? g.concat([a]) : g));
      apply({ groups: next.slice(0, groups.length), jokers: next[groups.length] }, `${nick(a)} naar ${where(to)}`);
      return;
    }
    if (gi(b) < 0 || gi(b) === from) return;
    const next = bins.map((g) => g.map((x) => (x === a ? b : x === b ? a : x)));
    apply({ groups: next.slice(0, groups.length), jokers: next[groups.length] }, swapText(a, b));
  };
  dragRef.current.drop = (a, b) => drop(a, b);
  dragRef.current.hint = (a, b) => dragHint(a, b);
  const dragHint = (a, b) => {
    if (b.slice(0, 9) === 'empty:pg:') { const to = +b.slice(9); return to === gi(a) || gi(a) === groups.length ? null : 'Naar ploeg ' + String.fromCharCode(65 + to); }
    if (gi(b) < 0 || gi(b) === gi(a)) return null;
    return 'Ruil met ' + nick(b);
  };
  // wie begint, wijst het lot per wedstrijd aan
  const start = M.ploegStartOf(pm, groups, info.F);
  const balTxt = !bal ? '' : bal.state === 'ok' ? 'In balans' : bal.state === 'bijna' ? 'Bijna in balans' : 'Niet in balans';
  const stronger = pin && bal && bal.stronger != null && bal.state !== 'ok' ? ` · ${String.fromCharCode(65 + bal.stronger)} sterker` : '';
  const elders = `een andere ploeg${jokers.length ? ' of bij de jokers' : ''}`;
  // de uitleg staat bovenaan; onderaan alleen wat er net gebeurde, of wie je net aantikte
  const how = 'Houd een naam even vast en sleep, of tik twee namen om ze te ruilen.';
  const introTxt = intro || `Autopilot maakt ${groups.length === 2 ? 'twee' : 'drie'} gelijke ploegen die om de beurt spelen. ${how}`;
  const hint = sel ? `Tik iemand in ${elders} om met ${nick(sel)} te ruilen.` : '';
  const chip = (id, i, line) => out.indexOf(id) !== -1
    ? html`<span key=${id} data-pg=${id} class="pg-p pg-out" aria-label=${nick(id) + ', doet niet meer mee'}>${nick(id)}<small>klaar</small></span>`
    : html`<button type="button" key=${id} data-pg=${id} data-pid=${id}
        class=${'pg-p' + (sel === id ? ' sel' : '') + (sel && gi(sel) !== i ? ' tgt' : '')} style=${'--c:' + (line ? POS_COLORS[line] : 'var(--line-3)')}
        aria-pressed=${sel === id ? 'true' : 'false'} aria-label=${nick(id) + ', ' + (i < groups.length ? ploegName(i) : 'joker') + (line ? ', ' + ({ V: 'voor', M: 'midden', A: 'achter' })[line] : '')} onClick=${() => tap(id)}>${nick(id)}</button>`;
  const outIn = out.filter((id) => groups.some((g) => g.indexOf(id) !== -1) || jokers.indexOf(id) !== -1);
  return html`<div class=${cls} ref=${box}>
    ${head(bal && html`<span class=${'pg-bal ' + bal.state}><${Scale} state=${bal.state} tilt=${pin && bal.stronger != null ? (bal.stronger === 0 ? -1 : 1) : 0} /><span>${balTxt}${stronger}</span></span>`)}
    <span class="sub pg-intro">${introTxt.replace('{how}', how)}</span>
    <div class="pg-cols" style=${'--k:' + groups.length}>${lus.map((g, i) => html`<div key=${i} class=${'pg-col p' + i}>
      <span class="pg-h"><b>${ploegName(i)}</b>${!live && i === start ? html`<small>begint</small>` : ''}</span>
      ${g.ids.slice().sort((x, y) => (LORDER[g.pos[x]] - LORDER[g.pos[y]]) || nick(x).localeCompare(nick(y))).map((id) => chip(id, i, g.pos[id]))}
      ${i === short && html`<span class="pg-p pg-help" data-pid=${'empty:pg:' + i} aria-hidden="true">springt bij</span>`}
    </div>`)}</div>
    ${jokers.length > 0 && html`<div class="pg-jok"><span class="pg-jh"><b>${jokers.length === 1 ? 'Joker' : 'Jokers'}</b><small>${jokers.length === 1 ? 'speelt' : 'spelen'} om de beurt in elke ploeg mee</small></span>
      <div class="pg-jrow">${jokers.map((id) => chip(id, groups.length, null))}</div></div>`}
    ${outIn.length > 0 && html`<span class="small pg-outnote">${outIn.map(nick).join(' en ')} ${outIn.length === 1 ? 'doet' : 'doen'} niet meer mee. Zijn ploeg speelt verder met iemand die bijspringt, of tik <b>Opnieuw verdelen</b>.</span>`}
    ${short >= 0 && html`<span class="small">Bij ploeg ${String.fromCharCode(65 + short)} springt telkens iemand van een andere ploeg bij, steeds een ander.</span>`}
    <div class="pg-bar">
      <button type="button" class=${'pg-btn pg-undo' + (hist.length ? ' on' : '')} disabled=${!hist.length} onClick=${undo} aria-label="Ongedaan"><${Icon} name="undo" size=${18} /><span class="t">Ongedaan</span></button>
      <button type="button" class="pg-btn pg-redo" onClick=${doRedo}><span class="ai-grad">✦</span> Opnieuw verdelen</button>
    </div>
    <span class=${'small pg-hint' + (!sel && msg ? ' said' : '')} role="status" aria-live="polite">${!sel && msg ? html`<span key=${msg.k} class="pg-said"><${Icon} name="check" size=${15} /> ${msg.text}</span>` : hint}</span>
  </div>`;
}

// Kort voor in de spelersbalk: 'ploeg A en B'
export const ploegenShort = (groups) => (!groups ? '' : groups.length === 2 ? 'ploeg A en B' : 'ploeg A, B en C');

// Tijdens de wedstrijd: ploegen ruilen of opnieuw verdelen (na een blessure). Geldt vanaf de volgende wissel.
export function PloegenLiveSheet({ match, team, redo = false, onClose, onSave }) {
  const cur = { groups: match.ploegen, jokers: match.jokers || [] };
  const [pg, setPg] = useState(() => (redo ? M.autoPloegen(match, team, cur, true) || cur : cur));
  const pm = { ...match, ploegen: pg.groups, jokers: pg.jokers };
  const changed = JSON.stringify([pg.groups, pg.jokers]) !== JSON.stringify([cur.groups, cur.jokers]);
  const footer = (close) => html`<button type="button" class="btn primary block" onClick=${() => { if (changed) onSave(pg); close(); }}>${changed ? 'Opslaan' : 'Klaar'}</button>`;
  return html`<${Sheet} onClose=${onClose} label="Ploegen" footer=${footer}>
    <${PloegenPart} team=${team} pm=${pm} ploeg=${pg} live onChange=${setPg} startHist=${redo ? [cur] : null} intro="Wat je hier verandert, geldt vanaf de volgende wissel. {how}"
      redo=${() => M.autoPloegen(match, team, pg, true)} />
  </${Sheet}>`;
}
