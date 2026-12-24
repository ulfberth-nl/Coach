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
  // v0.47.17: per helft (of kwart) een eigen goot; de rust is de ruimte ertussen, met de helft erboven
  // zelfde opbouw als de speeltijd: naam, een balk van pillen (per stuk op dezelfde plek), minuten rechts.
  // De pillen groeien van links naar rechts in beeld, rij voor rij. Lange stukken in het veld tonen hun minuten.
  return html`<div class="rooster ro2">
    <div class=${'ro-rows' + (P > 1 ? ' has-br' : '')} style=${'--np:' + P}>
      ${P > 1 && html`<div class="ro-head" aria-hidden="true"><span></span><span class="ro-hp">${Array.from({ length: P }, (_, q) => html`<b key=${q}>${P === 2 ? (q === 0 ? '1e helft' : '2e helft') : (q + 1) + 'e'}</b>`)}</span><span></span></div>`}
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
      soon: !inField && !!nxt && nxt.a - T <= 60,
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

// ---------- de balk: blokjes per keer erin, op schaal van minuten ----------
// Donker = gespeeld, licht = komt nog (in dezelfde kleur). Tussen twee keren erin een smalle naad; waar de rust
// tussen valt een streepje met wat ruimte. De ruimte gaat van de blokjes zelf af, zodat het einde van de balk
// precies op het totaal valt en de vergelijking met het groene vlak (eerlijk deel) klopt.

// Stand bij het eindsignaal: binnen het eerlijke deel blauw, eronder oranje (licht/fel), erboven paars (licht/donker).
export function levelOf(x, r) {
  if (!r.fair) return 'na';
  const [b0, b1] = x.band;
  if (r.total < b0 - 90) return 'short';
  if (r.total < b0 - 30) return 'low';
  if (r.total <= b1 + 30) return 'ok';
  if (r.total <= b1 + 90) return 'up';
  return 'extra';
}
export const isShort = (lv) => lv === 'short' || lv === 'low';
export const isExtra = (lv) => lv === 'up' || lv === 'extra';

// De stukken van de balk: per keer erin wat er gespeeld is en wat er nog komt, met de periode.
export function barParts(x, id) {
  const r = x.rows[id];
  const raw = r.stints.map((s) => ({ q: Math.floor((s.a + 0.5) / x.L), past: Math.max(0, Math.min(s.b, x.T) - s.a), fut: Math.max(0, s.b - Math.max(s.a, x.T)) }));
  const sp = raw.reduce((n, p) => n + p.past, 0);
  // gespeeld komt exact uit de wedstrijd; de stukken uit het verleden schalen we daarop
  if (sp > 0) for (const p of raw) p.past *= r.played / sp;
  else if (r.played >= 1) raw.unshift({ q: 0, past: r.played, fut: 0 });
  return raw.filter((p) => p.past + p.fut >= 1);
}

// De schaal voor alle balken: iets ruimer dan het eerlijke deel en dan de langste balk.
export const barMax = (x) => Math.max(x.band[1] * 1.12, ...x.ids.map((id) => x.rows[id].total * 1.04), 60);

// nog erin: de keren die nog niet begonnen zijn (wie net is ingevallen, zit al in zijn blokje)
export function moreTxt(r) {
  const n = Math.max(0, r.n - r.begun);
  if (r.dis === 'wedstrijd') return 'speelt niet meer';
  return n ? `nog ${n}× erin` : r.inField ? 'laatste keer' : 'niet meer erin';
}
const minTxt = (s) => Math.max(1, Math.round(Math.abs(s) / 60));

export function PillBar({ x, id, max, size = 'md', zone = true }) {
  const r = x.rows[id];
  const lv = levelOf(x, r);
  const parts = barParts(x, id);
  const pc = (s) => (s / max) * 100;
  const SEAM = 1.5, REST = 5;
  const out = [];
  let at = 0;
  parts.forEach((p, k) => {
    const restL = k > 0 && parts[k - 1].q !== p.q;
    const restR = k < parts.length - 1 && parts[k + 1].q !== p.q;
    const iL = restL ? REST : k > 0 ? SEAM : 0;
    const iR = restR ? REST : k < parts.length - 1 ? SEAM : 0;
    if (restL) out.push(html`<b key=${'r' + k} class="pb-rest" style=${`left:${pc(at)}%`}></b>`);
    const both = p.past >= 1 && p.fut >= 1;
    if (p.past >= 1) out.push(html`<i key=${'p' + k} class=${'pb-s' + (both ? ' joinR' : '')} style=${`left:calc(${pc(at)}% + ${iL}px);width:calc(${pc(p.past)}% - ${iL + (both ? 0 : iR)}px)`}></i>`);
    if (p.fut >= 1) { const a = at + (p.past >= 1 ? p.past : 0); const l = p.past >= 1 ? 0 : iL; out.push(html`<i key=${'f' + k} class=${'pb-f' + (both ? ' joinL' : '')} style=${`left:calc(${pc(a)}% + ${l}px);width:calc(${pc(p.fut)}% - ${l + iR}px)`}></i>`); }
    at += p.past + p.fut;
  });
  return html`<span class=${`pb pb-${size} lv-${lv}`} aria-hidden="true">
    ${zone && html`<span class="pb-zone" style=${`left:${pc(x.band[0])}%;width:${pc(x.band[1] - x.band[0])}%`}></span>`}
    ${out}
  </span>`;
}

// Eén speler, bovenin zijn venster: dezelfde balk met coachtaal erbij.
export function PlayerNow({ team, x, id }) {
  const r = x && x.rows[id];
  if (!r) return null;
  const lv = levelOf(x, r);
  const when = r.inField && r.outAt != null ? whenText(team, x, r.outAt, 'eruit') : !r.inField && r.inAt != null ? whenText(team, x, r.inAt, 'erin') : null;
  const st = r.dis ? null : isShort(lv) ? `Komt ${minTxt(r.diff)} min tekort` : isExtra(lv) ? `Speelt ${minTxt(r.diff)} min extra` : lv === 'ok' ? 'Komt goed uit' : null;
  return html`<div class="pn-one">
    <${PillBar} x=${x} id=${id} max=${barMax(x)} size="lg" />
    <span class="pn-onet"><b>${M.mins(r.played)} min</b> gespeeld · ${moreTxt(r)}${when ? ' · ' + when : ''}</span>
    ${st && html`<span class=${'pn-st lv-' + lv}>${st}</span>`}
  </div>`;
}

// Klein, in de kaartjes van het wisselvenster.
export function PillMini({ x, id }) {
  const r = x && x.rows[id];
  if (!r) return null;
  return html`<${PillBar} x=${x} id=${id} max=${barMax(x)} size="sm" /><span class="duo-beurt">${moreTxt(r)}</span>`;
}

// Groen of oranje bolletje op de knop: komt er iemand tekort?
export function shortIds(x) { return x.ids.filter((id) => !x.rows[id].dis && isShort(levelOf(x, x.rows[id]))); }

// Het overzicht achter de knop 'Speeltijd': alle spelers, wie het minst speelde bovenaan. De volgorde blijft staan
// zolang het venster open is; de balken lopen mee met de klok.
export function PlayNowSheet({ match, team, x, pending = false, onPick = null, onClose }) {
  const nick = (id) => M.nickOf(team, id);
  const [order] = useState(() => x.ids.slice().sort((a, b) => x.rows[a].played - x.rows[b].played || nick(a).localeCompare(nick(b))));
  const ids = order.filter((id) => x.rows[id]).concat(x.ids.filter((id) => order.indexOf(id) === -1));
  const max = barMax(x);
  const L = x.L;
  const p = Math.min(team.periods - 1, Math.floor((x.T + 0.5) / L));
  const now = pending ? 'Rust' : `${M.periodLabel(team, p)} · ${M.fmt(Math.max(0, x.T - p * L))} gespeeld`;
  const keeper = x.keeper ? nick(x.keeper) : null;
  const lv = {}; for (const id of ids) lv[id] = levelOf(x, x.rows[id]);
  const short = ids.filter((id) => isShort(lv[id]) && !x.rows[id].dis).sort((a, b) => x.rows[a].diff - x.rows[b].diff);
  const extra = ids.filter((id) => isExtra(lv[id]) && !x.rows[id].dis);
  const fairN = ids.filter((id) => lv[id] !== 'na').length;
  const around = `rond de ${M.mins(x.avg)} minuten`;
  const and = (arr) => arr.join(', ').replace(/, ([^,]*)$/, ' en $1');
  let hero = null;
  if (fairN && short.length === 1) hero = { k: 'warn', t: `${nick(short[0])} komt ${minTxt(x.rows[short[0]].diff)} ${minTxt(x.rows[short[0]].diff) === 1 ? 'minuut' : 'minuten'} tekort`, s: pending || !onPick ? `De rest speelt ${around}` : 'Tik op de naam om eerder in te zetten' };
  else if (fairN && short.length > 1) hero = { k: 'warn', t: `${short.length} kinderen komen tekort`, s: `${and(short.map(nick))}.${pending || !onPick ? '' : ' Tik op een naam om eerder in te zetten.'}` };
  else if (fairN && extra.length) hero = { k: 'ok', t: 'Iedereen krijgt genoeg', s: extra.length === 1 ? `${nick(extra[0])} speelt ${minTxt(x.rows[extra[0]].diff)} min extra` : `${and(extra.map(nick))} spelen wat extra` };
  else if (fairN) hero = { k: 'ok', t: 'Iedereen op schema', s: `Elk kind speelt ${around}` };
  const tag = (id, r) => {
    if (r.dis === 'wedstrijd') return M.guestMode(match, id) === 'reserve' ? 'reserve' : 'klaar';
    if (r.dis) return 'rust';
    if (M.guestMode(match, id)) return 'invaller';
    if (x.T > 0 && match.events.some((e) => e.type === 'join' && e.playerId === id)) return 'later erbij';
    return null;
  };
  return html`<${Sheet} onClose=${onClose} label="Speeltijd">
    <span class="h2" style="font-size:22px">Speeltijd</span>
    <span class="sub">${now}</span>
    ${hero && html`<div class=${'pn-hero ' + hero.k}>
      <${Icon} name=${hero.k === 'ok' ? 'check' : 'warn'} size=${20} />
      <span><b>${hero.t}</b><span>${hero.s}</span></span>
    </div>`}
    <div class="pn-scale" aria-hidden="true"><span></span><span class="pn-zl"><span style=${`left:${((x.band[0] + x.band[1]) / 2 / max) * 100}%`}>eerlijk deel</span></span><span></span></div>
    <div class="pn-rows" style=${`--a:${x.band[0] / max};--w:${(x.band[1] - x.band[0]) / max}`}>
      <span class="pn-band" aria-hidden="true"></span>
      ${ids.map((id, k) => {
        const r = x.rows[id];
        const t = tag(id, r);
        const l = lv[id];
        const lab = t || (isShort(l) ? `${minTxt(r.diff)} min te weinig` : isExtra(l) ? `${minTxt(r.diff)} min extra` : r.soon && !pending ? 'zo erin' : null);
        return html`<button type="button" class=${'pn-row lv-' + l} key=${id} style=${'--i:' + k} disabled=${!onPick || pending}
          onClick=${() => onPick && onPick(id)}
          aria-label=${`${nick(id)}${r.inField ? ', in het veld' : ''}: ${M.mins(r.played)} minuten gespeeld, ${moreTxt(r)}${lab ? ', ' + lab : ''}`}>
          <span class="pn-n"><span class="pn-nm">${r.inField ? html`<i class="pn-dot"></i>` : ''}${nick(id)}</span>${lab ? html`<small class=${t ? 'pn-tg' : r.soon && l === 'ok' ? 'pn-soon' : ''}>${lab}</small>` : ''}</span>
          <${PillBar} x=${x} id=${id} max=${max} zone=${false} />
          <span class="pn-m num"><span>${M.mins(r.played)} min</span><small>${moreTxt(r)}</small></span>
        </button>`;
      })}
    </div>
    <div class="pn-foot">
      <div class="pn-legend"><span>te weinig</span><i class="lv-short"></i><i class="lv-low"></i><i class="lv-ok"></i><i class="lv-up"></i><i class="lv-extra"></i><span>extra</span></div>
      <span>Elk blokje is een keer erin: donker geweest, licht komt nog. Streepje: de rust. Groen vlak: eerlijk deel.</span>
      ${keeper && html`<span class="pt-keep"><span class="kbadge">K</span>${keeper} keept${team.rules && team.rules.keeperCounts ? '' : ' (telt niet mee)'}</span>`}
    </div>
    <button type="button" class="btn plain block" onClick=${onClose}>Sluiten</button>
  </${Sheet}>`;
}
