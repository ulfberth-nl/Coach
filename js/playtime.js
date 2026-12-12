// Speeltijd per speler, vooraf of achteraf: per speler losse pillen per linie (voor, midden, achter) en de
// doelband (gemiddelde ± halve marge). Tik een speler voor zijn wedstrijd in één strook: wanneer op welke
// linie en wanneer aan de kant. Gebruikt op het Wedstrijd-scherm (Autopilot en game plan) en in Controle.
import { html, useState, useMemo } from '../vendor/preact-htm.js';
import * as M from './match.js';
import { Icon, Sheet, Seg } from './ui.js';

const ORDER = ['V', 'M', 'A'];
const LNAME = { V: 'voor', M: 'midden', A: 'achter' };
const mins = (s) => Math.round(s / 60);
const halfMin = (s) => String(Math.round(s / 30) / 2).replace('.5', '½').replace('.', ',');

// Minuten per linie, strook per speler en bankbeurten, uit de momenten van het plan.
export function playData(match, team, cards) {
  const L = M.periodLen(team);
  const END = team.periods * L;
  const ids = match.present.filter((id) => id !== match.keeperId);
  const per = {};
  const segs = {};
  for (const id of ids) { per[id] = { V: 0, M: 0, A: 0 }; segs[id] = []; }
  cards.forEach((c, i) => {
    const t1 = i + 1 < cards.length ? cards[i + 1].t : END;
    if (t1 <= c.t) return;
    for (const id of ids) {
      const l = ORDER.indexOf(c.pos[id]) !== -1 ? c.pos[id] : null;
      if (l) per[id][l] += t1 - c.t;
      const s = segs[id];
      const last = s[s.length - 1];
      if (last && last.l === l && last.b === c.t) last.b = t1;
      else s.push({ a: c.t, b: t1, l });
    }
  });
  const played = {};
  const bench = {};
  for (const id of ids) {
    played[id] = per[id].V + per[id].M + per[id].A;
    const outs = segs[id].filter((x) => !x.l);
    bench[id] = { n: outs.length, longest: outs.reduce((a, x) => Math.max(a, x.b - x.a), 0) };
  }
  const marge = (M.effRules(match, team).marge || 5) * 60;
  const avg = ids.reduce((a, id) => a + played[id], 0) / Math.max(1, ids.length);
  const band = [Math.max(0, avg - marge / 2), avg + marge / 2];
  const scale = Math.max(band[1], ...ids.map((id) => played[id])) * 1.04 || 1;
  return { ids, per, segs, played, bench, band, scale, avg, marge, END, L };
}

export function PlayTime({ match, team, cards, onKid = null }) {
  const d = useMemo(() => playData(match, team, cards), [match, team, cards]);
  const [open, setOpen] = useState(null);
  const nick = (id) => M.nickOf(team, id);
  const byPlay = d.ids.slice().sort((a, b) => d.played[b] - d.played[a] || nick(a).localeCompare(nick(b)));
  const off = (id) => d.played[id] < d.band[0] - 30 || d.played[id] > d.band[1] + 30;
  return html`<div class="pt">
    <div class="pt-rows" style=${`--a:${d.band[0] / d.scale};--w:${(d.band[1] - d.band[0]) / d.scale}`}>
      <span class="pt-band" aria-hidden="true"></span>
      ${byPlay.map((id, i) => {
        const isOpen = !onKid && open === id;
        const parts = ORDER.filter((l) => d.per[id][l] > 0);
        return html`<div class=${'pt-row' + (isOpen ? ' open' : '')} key=${id} style=${'--i:' + i}>
          <button type="button" class="pt-main" aria-expanded=${onKid ? null : isOpen ? 'true' : 'false'}
            aria-label=${`${nick(id)}: ${mins(d.played[id])} minuten, ${parts.map((l) => LNAME[l] + ' ' + mins(d.per[id][l])).join(', ')}`}
            onClick=${() => (onKid ? onKid(id) : setOpen(isOpen ? null : id))}>
            <span class="pt-n">${nick(id)}</span>
            <span class="pt-track"><span class="pt-fill" style=${'width:' + (d.played[id] / d.scale) * 100 + '%'}>
              ${parts.map((l, j) => html`<i key=${l} class=${'pt-p l' + l} style=${`flex:${d.per[id][l]} 1 0;--j:${j}`}><b>${d.per[id][l] >= 300 ? mins(d.per[id][l]) + '′' : ''}</b></i>`)}
            </span></span>
            <span class=${'pt-m num' + (off(id) ? ' off' : '')}>${mins(d.played[id])}′</span>
          </button>
          ${isOpen && html`<div class="pt-det">
            <span class="pt-strip" aria-hidden="true">
              ${d.segs[id].map((x, k) => html`<i key=${k} class=${x.l ? 'l' + x.l : 'lB'} style=${`left:${(x.a / d.END) * 100}%;width:${((x.b - x.a) / d.END) * 100}%`}></i>`)}
              ${Array.from({ length: team.periods - 1 }, (_, q) => html`<span class="pt-cut" key=${'c' + q} style=${`left:${((q + 1) * d.L / d.END) * 100}%`}></span>`)}
            </span>
            <span class="pt-dt">${parts.map((l) => `${LNAME[l]} ${mins(d.per[id][l])}′`).join(' · ')}${d.bench[id].n ? ` · ${d.bench[id].n}× aan de kant, langst ${halfMin(d.bench[id].longest)} min` : ' · speelt alles'}</span>
          </div>`}
        </div>`;
      })}
    </div>
    <div class="pt-legend"><span><i class="lV"></i>voor</span><span><i class="lM"></i>midden</span><span><i class="lA"></i>achter</span><span><i class="pt-bandkey"></i>doel ± marge</span></div>
  </div>`;
}

// Vooraf bekijken vanaf het Wedstrijd-scherm: hoe lang speelt wie, en waar.
export function PlayTimeSheet({ match, team, onClose, onOpenPlan = null }) {
  const own = M.isOwn(match, team);
  const gp = match.gameplan;
  const empty = own && !(gp && gp.base);
  const cards = useMemo(() => (empty ? [] : M.timeline(match, team).cards), [match, team, empty]);
  const d = useMemo(() => (empty ? null : playData(match, team, cards)), [cards]);
  const swaps = cards.filter((c) => c.kind === 'swap').reduce((a, c) => a + (c.ins ? c.ins.length : 1), 0);
  const keeper = match.keeperId ? M.nickOf(team, match.keeperId) : null;
  // schakelaar bovenin: speeltijd of rooster, zodat je niet hoeft te scrollen
  const [view, setView] = useState('tijd');
  const ros = view === 'rooster';
  return html`<${Sheet} onClose=${onClose} label=${ros ? 'Rooster per speler' : 'Speeltijd per speler'}>
    <span class="pt-kicker">${own ? html`<${Icon} name="edit" size=${13} />Volgens je game plan` : html`<span class="ai-grad">✦ Volgens Autopilot</span>`}</span>
    <span class="h2" style="font-size:22px">${ros ? 'Rooster per speler' : 'Speeltijd per speler'}</span>
    ${!empty && html`<${Seg} label="Weergave" value=${view} onChange=${setView} options=${[['tijd', 'Speeltijd'], ['rooster', 'Rooster']]} />`}
    ${empty
      ? html`<span class="sub">Je game plan is nog leeg. Zodra er een startopstelling staat, zie je hier wie hoe lang speelt en waar.</span>
          ${onOpenPlan && html`<button type="button" class="btn primary block" onClick=${onOpenPlan}>Open game plan</button>`}`
      : ros
        ? html`<span class="sub">Wie waar speelt, de hele wedstrijd. ${swaps} ${swaps === 1 ? 'wissel' : 'wissels'}.</span>
          <div class="pt-view" key="rooster"><${Rooster} match=${match} team=${team} cards=${cards} /></div>`
        : html`<span class="sub">${swaps} ${swaps === 1 ? 'wissel' : 'wissels'} · doel ${halfMin(d.avg)} min, marge ${mins(d.marge)} min. Tik een speler voor zijn wedstrijd.</span>
          <div class="pt-view" key="tijd"><${PlayTime} match=${match} team=${team} cards=${cards} /></div>`}
    ${!empty && keeper && html`<span class="small pt-keep"><span class="kbadge">K</span>${keeper} keept${team.rules && team.rules.keeperCounts ? '' : ' (telt niet mee)'}</span>`}
  </${Sheet}>`;
}

// ---------- rooster per speler (voor het standaardplan én in de controle) ----------
export function Rooster({ match, team, cards: given, onKid = null }) {
  const nick = (id) => M.nickOf(team, id);
  const cards = given || M.timeline(match, team).cards;
  const L = M.periodLen(team);
  const END = team.periods * L;
  if (!cards.length) return null;
  const ids = Object.keys(cards[0].pos).concat(cards[0].bench);
  const played = {};
  for (const id of ids) played[id] = 0;
  cards.forEach((c, i) => { const t1 = i + 1 < cards.length ? cards[i + 1].t : END; for (const id in c.pos) if (id in played) played[id] += Math.max(0, t1 - c.t); });
  const order = ids.slice().sort((a, b) => played[b] - played[a]);
  // aaneengesloten stukken op dezelfde plek samenvoegen (de rust blijft een naad)
  // aaneengesloten stukken op dezelfde plek samenvoegen, maar altijd knippen bij een rust of pauze
  const P = team.periods;
  const segsOf = (id) => {
    const out = [];
    cards.forEach((c, i) => {
      const t1 = i + 1 < cards.length ? cards[i + 1].t : END;
      const line = c.pos[id] || null;
      for (let a = c.t; a < t1;) {
        const b = Math.min(t1, (Math.floor(a / L) + 1) * L);
        const last = out[out.length - 1];
        if (last && last.line === line && a % L !== 0 && last.t1 === a) last.t1 = b; else out.push({ t: a, t1: b, line });
        a = b;
      }
    });
    return out;
  };
  const breakName = (q) => (P === 4 ? (q === 1 ? 'rust' : 'pauze') : P === 2 ? 'rust' : 'pauze');
  // zelfde opbouw als de speeltijd: naam, een balk van pillen (per stuk op dezelfde plek), minuten rechts.
  // De pillen groeien van links naar rechts in beeld, rij voor rij. Lange stukken in het veld tonen hun minuten.
  return html`<div class="rooster ro2">
    <div class=${'ro-rows' + (P > 1 ? ' has-br' : '')} style=${'--np:' + P}>
      ${P > 1 && html`<span class="ro-breaks" aria-hidden="true">${Array.from({ length: P }, (_, q) => html`<span key=${q}>${q < P - 1 && html`<b>${breakName(q)}</b>`}</span>`)}</span>`}
      ${order.map((id, k) => html`<button type="button" class="ro-row" key=${id} style=${'--i:' + k} onClick=${onKid ? () => onKid(id) : null} disabled=${!onKid}>
        <span class="ro-n">${nick(id)}</span>
        <span class="ro-bar">${(() => { const segs = segsOf(id); return Array.from({ length: P }, (_, q) => html`<span class="ro-per" key=${q}>${segs.map((s, j) => (Math.floor(s.t / L) !== q ? null
          : html`<i class=${'ro-s ' + (s.line ? 'l' + s.line : 'off')} key=${j} style=${`flex:${s.t1 - s.t} 1 0;--j:${j}`}>${s.line && s.t1 - s.t >= END * 0.13 ? mins(s.t1 - s.t) + '′' : ''}</i>`))}</span>`); })()}</span>
        <span class="ro-m num">${mins(played[id])}′</span>
      </button>`)}
    </div>
    <div class="pt-legend"><span><i class="lV"></i>voor</span><span><i class="lM"></i>midden</span><span><i class="lA"></i>achter</span><span><i class="off"></i>aan de kant</span></div>
  </div>`;
}


// ---------- live: speeltijd en beurten tijdens de wedstrijd ----------
// Per speler: gespeeld tot nu (exact, uit de gebeurtenissen), wat er volgens het schema nog komt, en zijn
// beurten (een beurt = een keer het veld in; de rust knipt een beurt in tweeën). Het verleden komt uit wat er echt
// gebeurde, de toekomst uit het plan; een wissel die te laat is, telt vanaf nu.
export function liveData(match, team, T, d, pending = false) {
  const L = M.periodLen(team);
  const END = team.periods * L;
  const { cards } = M.timeline(match, team);
  const keeper = d.state.keeper;
  const ids = Object.keys(d.state.played).filter((id) => id !== keeper);
  const starts = cards.map((c) => (c.past ? Math.min(c.t, T) : Math.max(c.t, T)));
  const stints = {};
  for (const id of ids) stints[id] = [];
  cards.forEach((c, i) => {
    const a0 = starts[i];
    const b0 = i + 1 < cards.length ? starts[i + 1] : END;
    for (let a = a0; a < b0;) {
      const b = Math.min(b0, (Math.floor(a / L) + 1) * L);
      for (const id of ids) {
        if (!(id in c.pos)) continue;
        const s = stints[id];
        const last = s[s.length - 1];
        if (last && last.b === a && a % L !== 0) last.b = b; else s.push({ a, b });
      }
      a = b;
    }
  });
  const skip = d.late.concat(M.fairSkip(match));
  const rows = {};
  for (const id of ids) {
    const s = stints[id].filter((x) => x.b - x.a >= 1);
    const inField = !pending && id in d.state.pos;
    const future = s.reduce((n, x) => n + Math.max(0, x.b - Math.max(x.a, T)), 0);
    // begonnen: wat al achter ons ligt, plus de beurt waarin hij nu staat
    const begun = s.filter((x) => x.a < T - 0.5 || (inField && x.a <= T + 0.5)).length;
    const cur = inField ? s[begun - 1] || null : null;
    const nxt = s[begun] || null;
    const dis = d.state.disabled[id] || null;
    rows[id] = { stints: s, played: d.state.played[id] || 0, future, begun, n: s.length, inField,
      outAt: cur ? cur.b : null, inAt: !inField && nxt ? nxt.a : null, dis,
      fair: skip.indexOf(id) === -1 && dis !== 'wedstrijd' };
  }
  const fairIds = ids.filter((id) => rows[id].fair);
  const total = (id) => rows[id].played + rows[id].future;
  const avg = fairIds.reduce((a, id) => a + total(id), 0) / Math.max(1, fairIds.length);
  const marge = (M.effRules(match, team).marge || 5) * 60;
  const band = [Math.max(0, avg - marge / 2), avg + marge / 2];
  for (const id of ids) {
    const r = rows[id];
    r.total = total(id);
    r.diff = r.total - avg;
    r.off = r.fair && (r.total < band[0] - 30 || r.total > band[1] + 30);
  }
  return { ids, rows, avg, marge, band, END, L, T, keeper };
}

// Wanneer gaat hij er weer in, of eruit: in deze periode als aftelling, anders welke periode.
export function whenText(team, x, at, word) {
  const L = M.periodLen(team);
  const p = Math.floor((x.T + 0.5) / L);
  const q = Math.floor(at / L);
  if (word === 'eruit') {
    if (at >= (p + 1) * L - 0.5) return p + 1 >= team.periods ? 'speelt tot het eind' : `blijft tot de ${team.periods === 4 ? (p === 1 ? 'rust' : 'pauze') : team.periods === 2 ? 'rust' : 'pauze'}`;
    return at - x.T <= 1 ? 'eruit nu' : 'eruit over ' + M.fmt(at - x.T);
  }
  if (q > p) return at % L === 0 ? `begint de ${M.periodLabel(team, q)}` : `erin in de ${M.periodLabel(team, q)}`;
  return at - x.T <= 1 ? 'erin nu' : 'erin over ' + M.fmt(at - x.T);
}

// De balk: de hele wedstrijd, donker = gespeeld, licht = nog volgens het schema, streep = nu.
export function LiveStrip({ x, id, big = false }) {
  const r = x.rows[id];
  const pc = (s) => (s / x.END) * 100 + '%';
  const parts = [];
  r.stints.forEach((s, k) => {
    if (s.a < x.T) parts.push(html`<i key=${'p' + k} class="p" style=${`left:${pc(s.a)};width:${pc(Math.min(s.b, x.T) - s.a)}`}></i>`);
    if (s.b > x.T) parts.push(html`<i key=${'f' + k} class="f" style=${`left:${pc(Math.max(s.a, x.T))};width:${pc(s.b - Math.max(s.a, x.T))}`}></i>`);
  });
  const P = Math.round(x.END / x.L);
  return html`<span class=${'pn-trk' + (big ? ' big' : '')} aria-hidden="true">
    ${parts}
    ${Array.from({ length: P - 1 }, (_, q) => html`<u key=${'c' + q} style=${'left:' + pc((q + 1) * x.L)}></u>`)}
    <b style=${'left:' + pc(x.T)}></b>
  </span>`;
}

export const beurtTxt = (r) => (!r.n ? 'geen beurt' : r.begun ? `beurt ${r.begun} van ${r.n}` : `nog ${r.n} ${r.n === 1 ? 'beurt' : 'beurten'}`);

// Eén speler, bovenin zijn venster: dezelfde balk met de zin erbij.
export function PlayerNow({ match, team, x, id }) {
  const r = x && x.rows[id];
  if (!r) return null;
  const bits = [`${M.mins(r.played)}′ gespeeld`];
  if (r.future >= 30) bits.push(`nog ${M.mins(r.future)}′ volgens schema`);
  else if (!r.dis) bits.push('niets meer gepland');
  const b2 = [r.n ? (r.inField ? `beurt ${r.begun} van ${r.n}` : `${r.begun} van ${r.n} ${r.n === 1 ? 'beurt' : 'beurten'} gehad`) : 'geen beurten'];
  if (r.inField && r.outAt != null) b2.push(whenText(team, x, r.outAt, 'eruit'));
  else if (!r.inField && r.inAt != null) b2.push(whenText(team, x, r.inAt, 'erin'));
  return html`<div class="pn-one">
    <${LiveStrip} x=${x} id=${id} big />
    <span class=${'pn-onet' + (r.off ? ' off' : '')}>${bits.join(' · ')}<br />${b2.join(' · ')}${r.off ? html`<br />Komt uit op ${M.mins(r.total)}′, ${Math.abs(M.mins(r.diff))}′ ${r.diff < 0 ? 'minder' : 'meer'} dan het doel` : ''}</span>
  </div>`;
}

// Het overzicht achter 'Bank': alle spelers, wie het minst speelde bovenaan. De volgorde blijft staan zolang het
// venster open is; de getallen lopen mee met de klok.
export function PlayNowSheet({ match, team, x, pending = false, onPick = null, onClose }) {
  const nick = (id) => M.nickOf(team, id);
  const [order] = useState(() => x.ids.slice().sort((a, b) => x.rows[a].played - x.rows[b].played || nick(a).localeCompare(nick(b))));
  const ids = order.filter((id) => x.rows[id]).concat(x.ids.filter((id) => order.indexOf(id) === -1));
  const off = ids.filter((id) => x.rows[id].off);
  const L = x.L;
  const p = Math.min(team.periods - 1, Math.floor((x.T + 0.5) / L));
  const now = pending ? 'Rust' : `${M.periodLabel(team, p)} ${M.fmt(Math.max(0, x.T - p * L))}`;
  const keeper = x.keeper ? nick(x.keeper) : null;
  const tag = (id, r) => {
    if (r.dis === 'wedstrijd') return M.guestMode(match, id) === 'reserve' ? 'reserve' : 'klaar';
    if (r.dis) return 'rust';
    if (M.guestMode(match, id)) return 'invaller';
    if (x.T > 0 && match.events.some((e) => e.type === 'join' && e.playerId === id)) return 'later';
    return null;
  };
  return html`<${Sheet} onClose=${onClose} label="Speeltijd nu">
    <span class="h2" style="font-size:22px">Speeltijd nu</span>
    <span class="sub">${now} · doel ${halfMin(x.avg)} min, marge ${mins(x.marge)} min</span>
    ${off.length === 1 && html`<div class="pn-warn">${nick(off[0])} komt uit op ${M.mins(x.rows[off[0]].total)}′, ${Math.abs(M.mins(x.rows[off[0]].diff))}′ ${x.rows[off[0]].diff < 0 ? 'minder' : 'meer'} dan het doel</div>`}
    ${off.length > 1 && html`<div class="pn-warn">${off.length} spelers komen buiten de marge uit: ${off.map(nick).join(', ').replace(/, ([^,]*)$/, ' en $1')}</div>`}
    <div class="pn-legend"><span><i class="p"></i>gespeeld</span><span><i class="f"></i>nog volgens schema</span><span><i class="nu"></i>nu</span></div>
    <div class="pn-rows">
      ${ids.map((id, k) => {
        const r = x.rows[id];
        const t = tag(id, r);
        return html`<button type="button" class=${'pn-row' + (r.off ? ' off' : '')} key=${id} style=${'--i:' + k} disabled=${!onPick || pending}
          onClick=${() => onPick && onPick(id)}
          aria-label=${`${nick(id)}${r.inField ? ', in het veld' : ''}: ${M.mins(r.played)} minuten gespeeld, nog ${M.mins(r.future)} volgens schema, ${beurtTxt(r)}`}>
          <span class="pn-n">${r.inField ? html`<i class="pn-dot"></i>` : ''}<span class="pn-nm">${nick(id)}</span>${t ? html`<span class="pn-tag">${t}</span>` : ''}</span>
          <${LiveStrip} x=${x} id=${id} />
          <span class="pn-m num"><span>${M.mins(r.played)}′${r.future >= 30 ? html` <em>+${M.mins(r.future)}′</em>` : ''}</span><small>${beurtTxt(r)}</small></span>
        </button>`;
      })}
    </div>
    ${keeper && html`<span class="small pt-keep"><span class="kbadge">K</span>${keeper} keept${team.rules && team.rules.keeperCounts ? '' : ' (telt niet mee)'}</span>`}
    ${onPick && !pending && html`<span class="small" style="color:var(--muted)">Tik op een speler om te wisselen of hem rust te geven.</span>`}
    <button type="button" class="btn plain block" onClick=${onClose}>Sluiten</button>
  </${Sheet}>`;
}
