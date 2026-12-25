// Rondleiding (v0.47.29, Raymond: 'doe alles'): bij de eerste start in het demoteam vier korte kaarten die je
// opzij veegt. Autopilot, de wisselklok, de bank, en dan oefenen of je eigen team starten. Elke kaart heeft een klein
// bewegend plaatje in de stijl van de app, met de namen van het demoteam. Later terug te zien via het demoteam
// (Rondleiding) en Instellingen.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { Sheet, Icon, TeamBadge } from './ui.js';
import { haptic } from './motion.js';

const calm = () => document.documentElement.classList.contains('reduce') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

function FieldPic({ n }) {
  // 2-1-2 met de keeper; twee spelers ruilen telkens van plek (Autopilot schuift)
  const dot = (x, y, t, cls = '') => html`<span class=${'tr-dot ' + cls} style=${`left:${x}%;top:${y}%`}>${t}</span>`;
  return html`<div class="tr-pic tr-field" aria-hidden="true">
    <span class="tr-badge"><${Icon} name="spark" size=${14} />Autopilot</span>
    <div class="tr-fld">
      <svg class="tr-lines" viewBox="0 0 100 140" preserveAspectRatio="none"><rect x="5" y="4" width="90" height="132" rx="5" /><path d="M5 70H95" /><path d="M30 4a20 20 0 0 0 40 0" /><path d="M30 136a20 20 0 0 1 40 0" /></svg>
      ${dot(28, 20, n[0], 'swa')}${dot(72, 20, n[1])}
      ${dot(50, 42, n[2], 'swb')}
      ${dot(28, 64, n[3])}${dot(72, 64, n[4])}
      ${dot(50, 87, 'K', 'k')}
    </div>
    <span class="tr-note">eerlijk · in balans</span>
  </div>`;
}

function ClockPic({ a, b }) {
  const [s, setS] = useState(24);
  useEffect(() => {
    if (calm()) return undefined;
    const t = setInterval(() => setS((x) => (x <= 0 ? 30 : x - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return html`<div class="tr-pic tr-clock" aria-hidden="true">
    <div class="tr-isl">
      <span class="tr-isl-k">Volgende wissel</span>
      <span class="tr-isl-t num">0:${String(s).padStart(2, '0')}</span>
      <span class="tr-isl-p"><span><i class="in">↑</i>${a} erin</span><span><i class="out">↓</i>${b} eruit</span></span>
    </div>
    <span class="tr-go">Wissel nu</span>
  </div>`;
}

function BenchPic({ n }) {
  const rows = [[n[0], 18, 7], [n[1], 13, 12], [n[2], 9, 16]];
  return html`<div class="tr-pic tr-bench" aria-hidden="true">
    ${rows.map(([name, p, f]) => html`<div class="tr-row" key=${name}><b>${name}</b><span class="num">${p}′<small> + ${f}′</small></span>
      <span class="tr-bar"><i class="p" style=${`width:${(p / 25) * 100}%`}></i><i class="f" style=${`width:${(f / 25) * 100}%`}></i></span></div>`)}
    <span class="tr-key"><i class="p"></i>gespeeld<i class="f"></i>nog gepland</span>
  </div>`;
}

export function Tour({ team, onClose, onOwn }) {
  const names = team.players.filter((p) => p.main !== 'K' && p.active !== false).map((p) => (p.nick || p.name || '').split(' ')[0]);
  const n = (k) => names[k] || 'Speler ' + (k + 1);
  const ini = (k) => n(k).slice(0, 2);
  const [i, setI] = useState(0);
  const track = useRef(null);
  const PAGES = [
    { pic: html`<${FieldPic} n=${[ini(0), ini(1), ini(2), ini(3), ini(4)]} />`, t: 'Autopilot plant je wissels', p: 'Kies wie er zijn. Autopilot rekent de beste én eerlijkste opstelling uit, en past alles aan als er iemand uitvalt.' },
    { pic: html`<${ClockPic} a=${n(0)} b=${n(1)} />`, t: 'De wisselklok', p: 'Tijdens de wedstrijd telt hij af naar de volgende wissel en zegt wie erin en eruit gaat. Tik op Wissel nu en hij staat erin. Je scherm blijft aan.' },
    { pic: html`<${BenchPic} n=${[n(2), n(3), n(4)]} />`, t: 'De bank', p: 'Per speler zie je wat hij al speelde en wat er nog gepland staat. Zo zie je meteen of het eerlijk blijft.' },
    { pic: html`<div class="tr-pic tr-team" aria-hidden="true"><span class="tr-ring"><${TeamBadge} team=${team} size=${76} /></span><span class="tr-chip c1">Oefenwedstrijd</span><span class="tr-chip c2">Posities</span><span class="tr-chip c3">Taken</span></div>`,
      t: 'Oefen met het demoteam', p: `${team.name} staat klaar om mee te oefenen. Probeer gerust alles uit; je eigen team blijft er los van.` }
  ];
  const go = (k) => {
    const el = track.current;
    if (!el) return;
    haptic('select');
    el.scrollTo({ left: k * el.clientWidth, behavior: calm() ? 'auto' : 'smooth' });
  };
  const onScroll = () => { const el = track.current; if (el) setI(Math.max(0, Math.min(PAGES.length - 1, Math.round(el.scrollLeft / Math.max(1, el.clientWidth))))); };
  const last = i === PAGES.length - 1;
  const foot = (close) => html`<div class="tr-foot">
    <div class="tr-dots" role="tablist" aria-label="Kaarten">${PAGES.map((_, k) => html`<button type="button" key=${k} role="tab" aria-selected=${k === i ? 'true' : 'false'} aria-label=${'Kaart ' + (k + 1)} class=${k === i ? 'on' : ''} onClick=${() => go(k)}></button>`)}</div>
    ${last ? html`<button type="button" class="btn primary block" onClick=${() => close()}>Aan de slag</button>
      <button type="button" class="btn plain block" onClick=${() => { onOwn(); close(); }}>Start mijn eigen team</button>`
      : html`<button type="button" class="btn primary block" onClick=${() => go(i + 1)}>Volgende</button>`}
  </div>`;
  return html`<${Sheet} onClose=${onClose} label="Rondleiding" done="Overslaan" footer=${foot}>
    <div class="tr-head"><span class="tr-kick">Rondleiding · ${i + 1} van ${PAGES.length}</span></div>
    <div ref=${track} class="tr-track" onScroll=${onScroll}>
      ${PAGES.map((pg, k) => html`<section key=${k} class=${'tr-page' + (k === i ? ' on' : '')} aria-hidden=${k === i ? 'false' : 'true'}>
        ${pg.pic}
        <h2 class="tr-t">${pg.t}</h2>
        <p class="tr-p">${pg.p}</p>
      </section>`)}
    </div>
  </${Sheet}>`;
}
