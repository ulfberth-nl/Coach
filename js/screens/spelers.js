import { html, useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact-htm.js';
import { update, activeTeam, hashPin, uid, snapshot } from '../store.js';
import { Icon, Sheet, Confirm, HoldButton, Switch, Reveal, toast, POS_COLORS, POS_NAMES } from '../ui.js';
import * as M from '../match.js';
import { seasonOf, todayISO } from '../season.js';
import { haptic } from '../motion.js';
import { KEY_KRACHT } from '../planner.js';
import { GuestForm } from '../guests.js';
import { ZONE_INFO, zonesOf, toggleZone, bestZone, zoneState, zLine, zoneLine, onPref, splitZN } from '../zones.js';

let unlockedUntil = 0;
// tot wanneer het spelersdeel open staat (voor de status op de Team-pagina)
export const pinOpenUntil = () => unlockedUntil;

// ---------- pincode: donker glas, ronde toetsen, slot dat opengaat ----------
function LockIcon() {
  // v0.47.18: overflow zichtbaar, anders valt de beugel buiten beeld als hij bij 'open' omhoog kantelt
  return html`<svg width="34" height="34" viewBox="0 0 48 48" overflow="visible" style="overflow:visible" aria-hidden="true">
    <path class="lk-sh" d="M15 22v-6.5a9 9 0 0 1 18 0V22" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" />
    <rect x="9.5" y="21" width="29" height="21.5" rx="7" fill="currentColor" />
    <circle class="lk-hole" cx="24" cy="31.8" r="3.2" />
  </svg>`;
}

// onComplete(pin) → 'ok' | 'next' | { error: 'tekst' }; bij 'ok' gaat het slot open en volgt onDone
function PinPad({ title, sub, onComplete, onDone, footer }) {
  const [pin, setPin] = useState('');
  const [st, setSt] = useState('idle');
  const [msg, setMsg] = useState('');
  const busy = st !== 'idle';
  const pinRef = useRef('');
  pinRef.current = pin;
  const finish = async (p) => {
    setSt('busy');
    await new Promise((r) => setTimeout(r, 160));
    const r = await onComplete(p);
    if (r === 'ok') {
      setSt('ok');
      haptic('success');
      setTimeout(() => onDone && onDone(), 720);
    } else if (r === 'next') {
      setSt('idle');
      setPin('');
    } else {
      setMsg((r && r.error) || 'Onjuiste pincode');
      setSt('error');
      haptic('no');
      setTimeout(() => { setPin(''); setSt('idle'); }, 560);
    }
  };
  const press = (k) => {
    if (busy) return;
    if (k === 'del') { setPin((x) => x.slice(0, -1)); return; }
    const next = (pinRef.current + k).slice(0, 4);
    pinRef.current = next;
    setPin(next);
    if (msg && next.length === 1) setMsg('');
    if (next.length === 4) finish(next);
  };
  // ook met een toetsenbord
  useEffect(() => {
    const onKey = (e) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const key = (k) => html`<button type="button" class="pin-key" data-press="none" aria-label=${k} onClick=${() => press(k)}>${k}</button>`;
  return html`<div class="pin-step">
    <div class="pin-head">
      <span class=${'pin-lock ' + st}><${LockIcon} /></span>
      <h1 class="pin-title">${title}</h1>
      <p class=${'pin-sub' + (msg ? ' err' : '')} role=${msg ? 'alert' : undefined}>${msg || sub}</p>
      <div class=${'pin-dots ' + st} aria-label=${pin.length + ' van 4 cijfers'}>
        ${[0, 1, 2, 3].map((i) => html`<i class=${i < pin.length || st === 'ok' ? 'on' : ''} style=${'--k:' + i}></i>`)}
      </div>
    </div>
    <div class="pin-pad">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(key)}
      ${footer || html`<span></span>`}
      ${key('0')}
      <button type="button" class=${'pin-key text' + (pin.length ? '' : ' hide')} data-press="none" aria-label="Wissen" onClick=${() => press('del')}><${Icon} name="back" size=${26} /></button>
    </div>
  </div>`;
}

function PinScreen({ children, back = '#/team', onBack }) {
  return html`<main class="pinscreen">
    <div class="pin-bg" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
    <div class="pin-top">${onBack
      ? html`<button type="button" class="pin-back" aria-label="Terug" onClick=${onBack}><${Icon} name="back" /></button>`
      : html`<a class="pin-back" href=${back} aria-label="Terug"><${Icon} name="back" /></a>`}</div>
    ${children}
  </main>`;
}

// Pincode vragen voor iets anders dan het spelersdeel (bijv. de back-up, waar ook de beoordelingen in staan).
// Goed = het slot staat 15 minuten open, net als bij Spelers.
export function PinGate({ state, title, sub, onDone, onCancel }) {
  return html`<${PinScreen} onBack=${onCancel}>
    <${PinPad} title=${title} sub=${sub}
      onComplete=${async (pin) => ((await hashPin(pin)) === state.pinHash ? 'ok' : { error: 'Onjuiste pincode' })}
      onDone=${() => { unlockedUntil = Date.now() + 15 * 60 * 1000; if (onDone) onDone(); }} />
  </${PinScreen}>`;
}

export function Spelers({ state, sub = null }) {
  const team = activeTeam(state);
  const [, force] = useState(0);
  // vanuit Instellingen → Pincode wijzigen (#/spelers/pin): eerst ontgrendelen, dan meteen de nieuwe pincode
  const viaPin = sub === 'pin';
  const [stage, setStage] = useState(() => (viaPin && state.pinHash && Date.now() < unlockedUntil ? { change: true } : null)); // instellen: { first }
  const newHash = useRef(null);
  const [edit, setEdit] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [gEdit, setGEdit] = useState(null);
  const unlocked = state.pinHash && Date.now() < unlockedUntil;

  const backTo = viaPin ? '#/instellingen' : '#/team';
  const back = html`<a class="iconbtn" href=${backTo} aria-label="Terug"><${Icon} name="back" /></a>`;

  if (!state.pinHash || stage && stage.change) {
    const second = !!(stage && stage.first);
    return html`<${PinScreen} back=${backTo}>
      <${PinPad} key=${second ? 'b' : 'a'}
        title=${second ? 'Herhaal de pincode' : (stage && stage.change ? 'Nieuwe pincode' : 'Kies een pincode')}
        sub=${second ? 'Nog een keer, ter controle.' : '4 cijfers. Zo zien de spelers (en anderen) de beoordelingen niet.'}
        onComplete=${async (pin) => {
          if (!second) { setStage({ ...(stage || {}), first: pin }); return 'next'; }
          if (pin !== stage.first) { setTimeout(() => setStage(stage.change ? { change: true } : null), 650); return { error: 'Niet hetzelfde, probeer opnieuw.' }; }
          // pas na het openen van het slot opslaan, anders verspringt het scherm halverwege
          newHash.current = await hashPin(pin);
          return 'ok';
        }}
        onDone=${() => { const h = newHash.current; unlockedUntil = Date.now() + 15 * 60 * 1000; update((d) => { d.pinHash = h; }); setStage(null); toast('Pincode ingesteld'); if (viaPin) location.hash = '#/instellingen'; }} />
    </${PinScreen}>`;
  }

  if (!unlocked) {
    return html`<${PinScreen} back=${backTo}>
      <${PinPad} title=${viaPin ? 'Huidige pincode' : 'Spelers en beoordeling'} sub=${viaPin ? 'Eerst je huidige pincode, dan kies je een nieuwe' : 'Voer je pincode in'}
        onComplete=${async (pin) => ((await hashPin(pin)) === state.pinHash ? 'ok' : { error: 'Onjuiste pincode' })}
        onDone=${() => { unlockedUntil = Date.now() + 15 * 60 * 1000; if (viaPin) setStage({ change: true }); else force((x) => x + 1); }}
        footer=${html`<button type="button" class="pin-key text small" data-press="none" onClick=${() => setConfirm({
          title: 'Pincode vergeten?', text: 'Je kunt een nieuwe pincode kiezen. Dan worden alle beoordelingen en voorkeursposities gewist; namen en wedstrijden blijven.', yes: 'Wissen en nieuwe pincode', danger: true, done: 'Gewist',
          run: () => update((d) => { d.pinHash = null; for (const t of d.teams) for (const p of t.players) { p.kracht = 50; p.prefs = []; p.strengths = []; } })
        })}>Vergeten?</button>`} />
      ${confirm && html`<${Confirm} ...${confirm} onYes=${confirm.run} onClose=${() => setConfirm(null)} />`}
    </${PinScreen}>`;
  }

  const active = team.players.filter((p) => p.active !== false);
  const archived = team.players.filter((p) => p.active === false && !p.guest);
  const guests = team.players.filter((p) => p.guest && p.saved);
  const grow = (p) => html`<button type="button" class="sp-row" key=${p.id} onClick=${() => setGEdit(p)}>
    <${Avatar} p=${p} />
    <span class="sp-tx"><b>${p.nick || p.name} <span class="ginv">invaller</span></b><small>${posLine(p) || 'Kan overal staan'}</small></span>
    <span class="sp-go" aria-hidden="true"><${Icon} name="chev" size=${16} /></span></button>`;
  // weghalen: speelde hij al mee, dan blijft zijn naam bij die wedstrijden staan (alleen uit de lijst)
  const dropGuest = (p) => {
    update((d) => { const t = activeTeam(d); const used = d.matches.some((m) => m.present.indexOf(p.id) !== -1); t.players = used ? t.players.map((x) => (x.id === p.id ? { ...x, saved: false } : x)) : t.players.filter((x) => x.id !== p.id); });
    setGEdit(null);
    toast((p.nick || p.name) + ' staat niet meer bij je invallers');
  };
  const row = (p) => html`<button type="button" class="sp-row" key=${p.id} onClick=${() => setEdit({ ...p })}>
    <${Avatar} p=${p} />
    <span class="sp-tx"><b>${p.nick || p.name}${p.review && p.active !== false ? html` <span class="revtag">nakijken</span>` : ''}</b>
      <small>${KR_LEVELS[levelOf(p.kracht)][0]}${posLine(p) ? ' · ' + posLine(p) : ''}</small></span>
    <${LevelMeter} kracht=${p.kracht} />
    <span class="sp-go" aria-hidden="true"><${Icon} name="chev" size=${16} /></span>
  </button>`;

  return html`<main class="screen sp-screen">
    <div class="topbar">
      ${back}
      <span class="h2">Spelers en beoordeling</span>
      <button type="button" class="link sp-lock" onClick=${() => { unlockedUntil = 0; force((x) => x + 1); }}><${Icon} name="lock" size=${16} />Vergrendel</button>
    </div>
    <span class="small">Alleen voor coaches. Speelkracht en voorkeur zie je nergens anders in de app; ze sturen alleen de wisselberekening.</span>
    ${active.some((p) => p.review) && html`<div class="revnote"><b>Nieuw seizoen: kijk kracht en rollen even na</b><span>Kinderen groeien in een jaar. Open een speler, pas aan wat niet meer klopt en sluit; dan verdwijnt <i>nakijken</i>.</span></div>`}
    ${active.length > 1 && html`<${TeamCharts} players=${active} elders=${oftenElsewhere(state, team, active)} onOpen=${(p) => setEdit({ ...p })} />`}
    <section class="card sp-list">
      ${active.map(row)}
      ${!active.length && html`<p class="sub sp-empty">Nog geen spelers.</p>`}
      <button type="button" class="sp-row sp-add" onClick=${() => setEdit({ id: null, name: '', nick: '', kracht: 50, main: null, flex: true, prefs: [], strengths: [], active: true })}>
        <span class="sp-av add" aria-hidden="true"><${Icon} name="plus" size=${18} /></span><span class="sp-tx"><b>Speler toevoegen</b></span></button>
    </section>
    ${guests.length > 0 && html`<section class="card sp-list"><span class="sp-h">Invallers</span>${guests.map(grow)}
      <span class="small sp-note">Bewaard om snel toe te voegen bij Wie is er. Ze rekenen met de gemiddelde kracht van je team en tellen niet mee in je seizoenscijfers.</span></section>`}
    ${archived.length > 0 && html`<section class="card sp-list"><span class="sp-h">Niet meer in de selectie</span>${archived.map(row)}</section>`}
    ${gEdit && html`<${Sheet} onClose=${() => setGEdit(null)} label="Invaller">
      <span class="h2" style="font-size:22px">Invaller</span>
      <${GuestForm} team=${team} initial=${gEdit} showSave=${false} submitLabel="Bewaren" onCancel=${() => setGEdit(null)}
        onSubmit=${(o) => { update((d) => { const q = activeTeam(d).players.find((x) => x.id === gEdit.id); if (q) Object.assign(q, { name: o.name, nick: o.name, main: o.main, prefs: o.prefs }); }); setGEdit(null); toast('Bewaard'); }} />
      <button type="button" class="link" style="align-self:center;color:var(--danger)" onClick=${() => dropGuest(gEdit)}>Weghalen uit je invallers</button>
    </${Sheet}>`}
    <button type="button" class="link" style="align-self:center" onClick=${() => setStage({ change: true })}>Pincode wijzigen</button>

    ${edit && html`<${PlayerEditor} player=${edit} stats=${statsFor(state, team, edit.id)} onClose=${() => { const id = edit.id; if (id && edit.review) update((d) => { const q = activeTeam(d).players.find((x) => x.id === id); if (q) delete q.review; }); setEdit(null); }}
      onSave=${(p, auto) => {
        let prev = null;
        update((d) => {
          const t = activeTeam(d);
          prev = JSON.parse(JSON.stringify(t.players));
          // bewaren = nagekeken voor het nieuwe seizoen
          if (p.id) { const i = t.players.findIndex((x) => x.id === p.id); if (i !== -1) { const q = { ...p }; delete q.review; t.players[i] = q; } }
          else t.players.push({ ...p, id: uid() });
        });
        setEdit(null);
        if (auto) toast(p.id ? `${p.nick || p.name} bewaard` : `${p.nick || p.name} toegevoegd`, { label: 'Ongedaan', run: () => update((d) => { activeTeam(d).players = prev; }) });
        else toast('Opgeslagen');
      }}
      onDelete=${(p) => {
        const undo = snapshot();
        update((d) => { const t = activeTeam(d); t.players = t.players.filter((x) => x.id !== p.id); });
        setEdit(null);
        toast((p.nick || p.name) + ' verwijderd', { label: 'Ongedaan', run: undo });
      }} />`}
    ${confirm && html`<${Confirm} ...${confirm} onYes=${confirm.run} onClose=${() => setConfirm(null)} />`}
  </main>`;
}

// ---------- speelkracht-schuif: 9 klikpunten, wolkje met een woord (geen cijfers), golvende streepjes ----------
// Alleen hier, achter de pincode. Tik = naar het dichtstbijzijnde punt; slepen = elk punt geeft een tikje.
// De 9 niveaus van Raymond: label boven de balk, omschrijving eronder. Alleen hier, achter de pincode.
// Gewone Nederlandse hoofdletters (v0.48.8, akkoord Raymond): 'Draagt het hele team', niet 'Draagt Het Hele Team'.
export const KR_LEVELS = [
  ['Beginner', 'Ontdekt het spel met aandacht en inzet. De basis (stick vasthouden, lopen met de bal) is er nog niet helemaal, patronen en het overzicht zijn nog in opbouw.'],
  ['Startende speler', 'Rent enthousiast mee en raakt steeds vaker de bal, terwijl de blik nog geregeld omlaag gaat en het overzicht bij drukte soms wegglijdt.'],
  ['Zoekende basisspeler', 'Pakt in rustige fases de bal op en speelt die door, al wordt er soms nog wat laat geschakeld of gezocht naar de juiste plek op het veld.'],
  ['Betrouwbare schakel', 'Blijft netjes in de eigen zone en houdt het spel simpel met breedte- en terugballen, terwijl het zoeken naar voorwaartse opties nog groeit.'],
  ['Stevige middenmotor', 'Blijft volop in beweging over het veld en houdt het tempo goed bij, met nog ruimte om sneller om te gaan schakelen en vaker beslissend te zijn.'],
  ['Vaste waarde', 'Je brengt energie, overzicht en kwaliteit in het spel, zoekt teamgenoten op en houdt het spel levendig, soms laat je nog een kans liggen op intensieve momenten.'],
  ['Bepalende speler', 'Vraagt actief om de bal, zet gerichte acties of passes in en brengt beweging in het spel, met fases waarin het tempo iets kan terugzakken.'],
  ['Motor van het team', 'Houdt het tempo hoog, zet door als het spel stokt en trekt anderen mee, al vraagt dat veel energie en wordt de bal soms iets langer vastgehouden.'],
  ['Draagt het hele team', 'Is op veel plekken aanwezig, verdedigt, valt aan en stuurt het spel met veel initiatief, waarbij het lastig kan zijn om alles gedoseerd te houden en niet te veel naar zich toe te trekken.']
];
const levelOf = (kracht) => Math.max(0, Math.min(8, Math.round(kracht / 12.5)));
const KR_KEY = Math.round(KEY_KRACHT / 12.5);
// ---------- v0.47.13: spelers opnieuw (Raymond: 'maak de spelersinstellingen top, met gave grafieken die je kan slepen
// en een moderne interface voor de voorkeursposities en dominante positie') ----------
// Wat er staat is wat de wisselberekening gebruikt: speelkracht (9 niveaus), beste plek (dominante rol, met 'vast'),
// waar hij ook graag staat, en of hij graag keept. 'Sterke kanten' rekende nergens mee: die staan niet meer in beeld
// (wat er was blijft bewaard). Nieuw: wat hij dit seizoen echt speelde, als spiegel voor je instellingen.
const ini = (p) => ((p.nick || p.name || '?').trim().charAt(0) || '?').toUpperCase();
function Avatar({ p, big = false }) {
  return html`<span class=${'sp-av' + (big ? ' big' : '') + (p.main ? ' has' : '')} style=${p.main ? `--c:${POS_COLORS[p.main]}` : ''} aria-hidden="true">${ini(p)}</span>`;
}
// 'Midden (vast) · ook achter'
const posLine = (p) => zoneLine(p, POS_NAMES);
// klein niveaumetertje in de lijst: 9 streepjes die oplopen
function LevelMeter({ kracht }) {
  const lv = levelOf(kracht);
  return html`<span class=${'lvm' + (lv >= KR_KEY ? ' key' : '')} aria-hidden="true">${Array.from({ length: 9 }, (_, i) => html`<i class=${i <= lv ? 'on' : ''} style=${`--h:${30 + i * 8.75}%`}></i>`)}</span>`;
}
// overzicht van de selectie: hoe de kracht verdeeld is, en wie waar wil staan (zie je gaten?)
function TeamCharts({ players, elders = [], onOpen }) {
  const lv = Array.from({ length: 9 }, () => 0);
  for (const p of players) lv[levelOf(p.kracht)] += 1;
  const top = Math.max(1, ...lv);
  const rows = [['K', 'Keeper'], ['A', 'Achter'], ['M', 'Midden'], ['V', 'Voor']].map(([k, label]) => ({
    k, label,
    main: players.filter((p) => p.main === k).length,
    also: players.filter((p) => p.main !== k && (p.prefs || []).indexOf(k) !== -1).length
  }));
  const n = players.length;
  return html`<section class="card sp-team">
    <div class="sp-ch">
      <span class="sp-h">Speelkracht</span>
      <div class="sp-hist" role="img" aria-label=${'Speelkracht: ' + lv.map((c, i) => c ? `${c}× ${KR_LEVELS[i][0]}` : '').filter(Boolean).join(', ')}>
        ${lv.map((c, i) => html`<span class=${'sp-col' + (i >= KR_KEY ? ' key' : '')} key=${i}><i style=${`height:${c ? 14 + (c / top) * 86 : 0}%`}></i>${c ? html`<b>${c}</b>` : ''}</span>`)}
      </div>
      <div class="sp-axis"><span>Beginner</span><span>Draagt het team</span></div>
    </div>
    <div class="sp-ch">
      <span class="sp-h">Posities</span>
      ${rows.map((r) => html`<div class="sp-pos" key=${r.k}>
        <span class="sp-pl">${r.label}</span>
        <span class="sp-pb"><i class="m" style=${`width:${(r.main / n) * 100}%;--c:${POS_COLORS[r.k]}`}></i><i class="o" style=${`width:${(r.also / n) * 100}%;--c:${POS_COLORS[r.k]}`}></i></span>
        <span class="sp-pn num">${r.main}${r.also ? html`<small>+${r.also}</small>` : ''}</span>
      </div>`)}
      <div class="sp-legend"><span><i class="m"></i>voorkeur</span><span><i class="o"></i>staat er ook graag</span></div>
    </div>
    ${elders.length > 0 && html`<div class="sp-ch sp-else">
      <span class="sp-h">Vaak elders</span>
      ${elders.map((e) => html`<button type="button" class="sp-er" key=${e.p.id} onClick=${() => { haptic('select'); onOpen(e.p); }}>
        <span class="sp-en">${e.p.nick || e.p.name}</span>
        <span class="sp-eb" aria-hidden="true"><i style=${`width:${e.pct}%`}></i></span>
        <span class="sp-ep num">${e.pct}%</span>
      </button>`)}
      <span class="sp-enote">Niet op zijn voorkeur of graag-plek, dit seizoen. Tik voor waar hij speelde.</span>
    </div>`}
  </section>`;
}

// Vaak elders (v0.47.33, Raymond): wie dit seizoen het vaakst niet op zijn voorkeur of graag-plek stond. Pas na
// twee wedstrijden en twintig minuten veldtijd, alleen spelers met posities, vanaf 40%, de drie hoogste.
// Elke afgelopen wedstrijd wordt één keer doorgerekend; het antwoord blijft tot de wedstrijden of het team veranderen.
let elseMemo = { key: null, out: [] };
function oftenElsewhere(state, team, players) {
  const season = seasonOf(todayISO());
  const ms = state.matches.filter((m) => m.teamId === team.id && m.finished && (m.season || seasonOf(m.date)) === season);
  const key = ms.length ? [state.matches, team].map((x) => x) : null;
  if (elseMemo.key && key && elseMemo.key[0] === key[0] && elseMemo.key[1] === key[1]) return elseMemo.out;
  const zn = {}, games = {};
  for (const m of ms) {
    let s;
    try { s = M.summary(m, team); } catch (e) { continue; }
    for (const id in s.zoneN || {}) {
      if (!s.state.played[id]) continue;
      games[id] = (games[id] || 0) + 1;
      const t = zn[id] || (zn[id] = {});
      for (const k in s.zoneN[id]) t[k] = (t[k] || 0) + s.zoneN[id][k];
    }
  }
  const out = [];
  for (const p of players) {
    const zs = zonesOf(p);
    if (!zs.zmain && !zs.zprefs.length) continue;
    if ((games[p.id] || 0) < 2 || !zn[p.id]) continue;
    const sp = playedSplit(zn[p.id], zs);
    if (sp.tot < 20 * 60) continue;
    const pct = pcts([sp.best, sp.graag, sp.other])[2];
    if (pct >= 40) out.push({ p, pct });
  }
  out.sort((a, b) => b.pct - a.pct);
  elseMemo = { key, out: out.slice(0, 3) };
  return elseMemo.out;
}
// wat een speler dit seizoen speelde (alleen afgelopen wedstrijden van dit team)
function statsFor(state, team, id) {
  if (!id) return null;
  const season = seasonOf(todayISO());
  const ms = state.matches.filter((m) => m.teamId === team.id && m.finished && (m.season || seasonOf(m.date)) === season && (m.present || []).indexOf(id) !== -1);
  if (!ms.length) return null;
  const st = { matches: ms.length, sec: 0, goals: 0, keeper: 0, lt: { A: 0, M: 0, V: 0, K: 0 }, zt: {}, zn: {} };
  for (const m of ms) {
    const s = M.summary(m, team);
    st.sec += s.state.played[id] || 0;
    st.goals += s.goals[id] || 0;
    if (m.keeperId === id) st.keeper += 1;
    if (s.lineTime[id]) for (const k of ['A', 'M', 'V', 'K']) st.lt[k] += s.lineTime[id][k] || 0;
    const zt = (s.zoneTime && s.zoneTime[id]) || {};
    for (const z in zt) st.zt[z] = (st.zt[z] || 0) + zt[z];
    const zn = (s.zoneN && s.zoneN[id]) || {};
    for (const k in zn) st.zn[k] = (st.zn[k] || 0) + zn[k];
  }
  return st;
}

// Speelkracht als oplopende staafjes: tik of sleep over de staafjes; het woord staat erboven, de omschrijving eronder.
function LevelBars({ value, onChange }) {
  const idx = levelOf(value);
  const box = useRef(null);
  const st = useRef(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  const [live, setLive] = useState(null);
  const shown = live != null ? live : idx;
  // iPhone: tijdens slepen nooit de pagina laten meeschuiven
  useEffect(() => {
    const el = box.current;
    const block = (e) => { if (st.current && st.current.on) e.preventDefault(); };
    el.addEventListener('touchmove', block, { passive: false });
    return () => el.removeEventListener('touchmove', block);
  }, []);
  const at = (x) => { const r = box.current.getBoundingClientRect(); return Math.max(0, Math.min(8, Math.floor(((x - r.left) / Math.max(1, r.width)) * 9))); };
  const set = (k) => { if (k !== (st.current ? st.current.k : idx)) haptic('select'); if (st.current) st.current.k = k; setLive(k); };
  const down = (e) => {
    if (e.button > 0) return;
    st.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, k: idx };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* oud toestel */ }
  };
  const move = (e) => {
    const s = st.current;
    if (!s || e.pointerId !== s.id) return;
    if (!s.on) {
      const dx = Math.abs(e.clientX - s.x), dy = Math.abs(e.clientY - s.y);
      if (dx < 4 && dy < 4) return;
      if (dy > dx) { st.current = null; return; }
      s.on = true;
    }
    set(at(e.clientX));
  };
  const up = (e) => {
    const s = st.current;
    st.current = null;
    if (!s) return;
    const k = s.on ? s.k : at(e.clientX);
    setLive(null);
    if (k !== idx) { cb.current(k * 12.5); if (!s.on) haptic('select'); }
  };
  const key = (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    let k = d ? idx + d : e.key === 'Home' ? 0 : e.key === 'End' ? 8 : null;
    if (k == null) return;
    e.preventDefault();
    k = Math.max(0, Math.min(8, k));
    if (k !== idx) cb.current(k * 12.5);
  };
  return html`<div class=${'lvb' + (shown >= KR_KEY ? ' key' : '') + (live != null ? ' drag' : '')}>
    <div class="lvb-top"><b>${KR_LEVELS[shown][0]}</b><span class="num">${shown + 1}/9</span></div>
    <div ref=${box} class="lvb-bars" role="slider" tabindex="0" aria-label="Speelkracht" aria-valuemin="1" aria-valuemax="9" aria-valuenow=${idx + 1} aria-valuetext=${KR_LEVELS[idx][0]}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { st.current = null; setLive(null); }} onKeyDown=${key}>
      ${Array.from({ length: 9 }, (_, i) => html`<span class=${'lvb-b' + (i <= shown ? ' on' : '') + (i === shown ? ' cur' : '') + (i >= KR_KEY ? ' k' : '')} key=${i}><i style=${`height:${22 + i * 9.75}%`}></i></span>`)}
    </div>
    <p class="lvb-desc" aria-live="polite">${KR_LEVELS[shown][1]}</p>
  </div>`;
}

// Positiekaart (v0.47.16, keuze Raymond 'B · zones'): een getekend veld met vakken. Voor, midden en achter elk links,
// centraal en rechts, daarachter de laatste man en de keeper in de cirkel. De kant telt mee bij de plek in de linie.
// v0.47.18 (Raymond: 'gegraveerde positienamen; aandrukken geeft een subtiele heatmap; lang drukken de voorkeurspositie
// (heetst); aan elkaar grenzende gebieden smelten subtiel samen'): geen vakken meer te zien, alleen de namen in het
// veld gegraveerd. Elk gekozen vak is een zachte warmtevlek (radiaal verloop); alle vlekken samen gaan door één
// filter dat de dichtheid kleurt als een warmtebeeld (blur → dichtheid naar kleur via een tabel). Waar buren elkaar
// raken loopt de warmte in elkaar over. Tik = aan/uit; lang drukken = voorkeur (beste plek): de vlek warmt zichtbaar
// op terwijl je drukt. Nog eens lang drukken op de voorkeur: terug naar graag.
export { toggleZone, bestZone };
const GRID = ['VL', 'VC', 'VR', 'ML', 'MC', 'MR', 'AL', 'AC', 'AR'];
// v0.47.20 (Raymond: 'niet in verhouding, zet de lijnen en posities op de goede plaats'): een echt hockeyveld op schaal
// in meters (55 × 91,4; cirkel 14,63 m vanaf de palen, stippellijn 5 m verder, 23-meterlijnen, middenlijn). Het team
// speelt naar boven. Elk vak: middelpunt en maat in meters, de namen tussen de lijnen (nooit erop): voor net over de
// helft van de tegenstander, midden net onder de middenlijn, achter voor de eigen 23, de laatste man in de strook
// tussen stippellijn en cirkel, de keeper in de cirkel vlak voor het doel.
const FM = 3, FW = 55, FL = 91.4, VW = FW + 2 * FM, VH = FL + 2 * FM;
// v0.47.21 (Raymond: 'aanvallers verder naar voren, middenvelders opgeschoven'): elke linie midden in zijn eigen strook
// tussen de lijnen. Vleugels voorin naast de cirkel, de midvoor in de cirkel, midden tussen 23 en middenlijn, achter
// tussen middenlijn en eigen 23, laatste man tussen stippellijn en cirkel, keeper voor het doel.
const ZG = {
  VL: [9, 18.6, 17, 12], VC: [27.5, 9, 15, 11], VR: [46, 18.6, 17, 12],
  ML: [10.5, 34.3, 17, 14], MC: [27.5, 34.3, 17, 14], MR: [44.5, 34.3, 17, 14],
  AL: [10.5, 57.1, 17, 14], AC: [27.5, 57.1, 17, 14], AR: [44.5, 57.1, 17, 14],
  LM: [27.5, 74.6, 21, 6.4], K: [27.5, 86.9, 15, 8.2]
};
// Warmte per plek (v0.47.21, Raymond: 'meer uitlopend naar waar een positie allemaal komt'): een kern op de plek zelf
// (het warmst, zo zie je welke plek het is) en uitlopers die zwakker zijn: [dx, dy, rx, ry, sterkte] in meters.
const LOBES = {
  VL: [[0, 0, 9.5, 7.5, 1], [9, 2.5, 9, 5.5, 0.66], [1, -8, 6.5, 6, 0.55], [0, 8, 6, 5.5, 0.35]], // naar het midden en omhoog
  VC: [[0, 0, 9, 6.5, 1], [-8.5, 1, 8, 5, 0.62], [8.5, 1, 8, 5, 0.62], [0, 7, 7, 5, 0.4]], // in de cirkel, vooral opzij
  ML: [[0, 0, 10, 8.5, 1], [0, -11, 7, 10, 0.68], [0, 10, 7, 8, 0.6], [8, 0, 7, 6, 0.4]], // mee op en weg langs de lijn
  MC: [[0, 0, 11, 10, 1], [0, -11, 8, 8, 0.62], [0, 11, 8, 8, 0.62], [-11, 0, 9, 7, 0.6], [11, 0, 9, 7, 0.6]], // rond, uitlopend naar alle kanten
  AL: [[0, 0, 10, 8.5, 1], [9, 0, 10, 6, 0.66], [-1, 10, 7, 8, 0.6]], // naar het midden en omlaag
  AC: [[0, 0, 10, 8.5, 1], [-9.5, 0, 9, 6, 0.6], [9.5, 0, 9, 6, 0.6], [0, 7.5, 7, 5, 0.4]],
  LM: [[0, 0, 9, 5, 1], [-12, 0, 11, 5, 0.68], [12, 0, 11, 5, 0.68]], // over de breedte
  K: [[0, 0, 7, 5.5, 1], [-6, 0, 6, 4.5, 0.55], [6, 0, 6, 4.5, 0.55]]
};
const mirror = (l) => l.map(([dx, dy, rx, ry, k]) => [-dx, dy, rx, ry, k]);
LOBES.VR = mirror(LOBES.VL); LOBES.MR = mirror(LOBES.ML); LOBES.AR = mirror(LOBES.AL);
const pc = (v) => v.toFixed(2) + '%';
const zStyle = (z) => { const [x, y, w, h] = ZG[z]; return `left:${pc(((x - w / 2 + FM) / VW) * 100)};top:${pc(((y - h / 2 + FM) / VH) * 100)};width:${pc((w / VW) * 100)};height:${pc((h / VH) * 100)}`; };
const FIELD_LINES = html`<rect x="0" y="0" width="55" height="91.4" rx=".5" /><path d="M0 45.7H55" /><path d="M0 22.9H55" /><path d="M0 68.5H55" />
  <path d="M11.04 0A14.63 14.63 0 0 0 25.67 14.63H29.33A14.63 14.63 0 0 0 43.96 0" /><path class="dash" d="M6.04 0A19.63 19.63 0 0 0 25.67 19.63H29.33A19.63 19.63 0 0 0 48.96 0" />
  <path d="M11.04 91.4A14.63 14.63 0 0 1 25.67 76.77H29.33A14.63 14.63 0 0 1 43.96 91.4" /><path class="dash" d="M6.04 91.4A19.63 19.63 0 0 1 25.67 71.77H29.33A19.63 19.63 0 0 1 48.96 91.4" />
  <path d="M25.67 0V-1.3H29.33V0" /><path d="M25.67 91.4V92.7H29.33V91.4" />`;
// Kleurtabellen voor het warmtebeeld (v0.47.21, Raymond: 'voorkeur paars, dat is het warmst'; v0.47.22: 'de randen
// richting de posities die niet gekozen zijn koeler laten uitlopen'): van koel blauw aan de buitenrand via amber, oranje
// en rood naar paars. Waar twee gekozen plekken elkaar raken blijft het warm (daar tellen ze op); naar een plek die niet
// gekozen is zakt de warmte weg en loopt hij koel uit. Niet gekozen plekken zelf krijgen geen kleur.
const HEAT = {
  light: { r: '.498 .498 .965 .953 .918 .839 .588 .431', g: '.651 .651 .839 .667 .439 .243 .227 .231', b: '.863 .863 .51 .329 .259 .408 .769 .839', a: '0 .18 .34 .52 .66 .78 .88 .94' },
  deep: { r: '.373 .373 .969 .969 .941 .894 .729 .808', g: '.745 .745 .808 .647 .412 .243 .431 .612', b: '.941 .941 .431 .275 .235 .549 1 1', a: '0 .2 .34 .52 .68 .82 .92 .97' }
};
const HOLD_MS = 480;
function PosField({ p, onToggle, onBest }) {
  const [pulse, setPulse] = useState(null);
  const [charge, setCharge] = useState(null);
  const press = useRef(null);
  const zs = zonesOf(p);
  const root = document.documentElement;
  const pal = HEAT[root.dataset.style === 'soft' && root.dataset.theme !== 'dark' ? 'light' : 'deep'];
  useEffect(() => () => clearPress(), []);
  const clearPress = () => { const pr = press.current; if (pr) { clearTimeout(pr.t1); clearTimeout(pr.t2); } };
  const bump = (z) => setPulse(z + ':' + Date.now());
  const down = (e, z) => {
    clearPress();
    const pr = { z, x: e.clientX, y: e.clientY, fired: false };
    pr.t1 = setTimeout(() => setCharge(z), 110);
    pr.t2 = setTimeout(() => { pr.fired = true; setCharge(null); onBest(z); haptic('success'); bump(z); }, HOLD_MS);
    press.current = pr;
  };
  const move = (e) => { const pr = press.current; if (pr && !pr.fired && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 10) { clearPress(); press.current = null; setCharge(null); } };
  const up = () => { const pr = press.current; if (pr) { clearTimeout(pr.t1); clearTimeout(pr.t2); } setCharge(null); };
  const click = (z) => { const pr = press.current; press.current = null; if (pr && pr.fired) return; onToggle(z); haptic('select'); bump(z); };
  const say = (z, st) => (st === 'main' ? 'voorkeur' : st === 'pref' ? (z === 'K' ? 'wil keepen' : 'graag') : '');
  // de namen schuiven nooit op: 'voorkeur' hangt los onder de naam, gewone keuzes krijgen alleen warmte
  const zone = (z) => {
    const st = zoneState(zs, z);
    const name = ZONE_INFO[z].name;
    return html`<button type="button" key=${z} data-z=${z} style=${zStyle(z)} class=${'pz no-hx pz-' + z.toLowerCase() + ' ' + st + (charge === z ? ' charge' : '') + (pulse && pulse.startsWith(z + ':') ? ' bump' : '')}
      aria-pressed=${st === 'none' ? 'false' : 'true'} aria-label=${`${name}: ${say(z, st) || 'uit'}${st === 'main' && p.flex === false ? ', altijd hier' : ''}. Tik om ${st === 'none' ? 'aan' : 'uit'} te zetten, lang drukken voor ${st === 'main' ? 'graag' : 'voorkeur'}`}
      onPointerDown=${(e) => down(e, z)} onPointerMove=${move} onPointerUp=${up} onPointerLeave=${up} onPointerCancel=${up} onContextMenu=${(e) => e.preventDefault()} onClick=${() => click(z)}>
      <span class="pz-code" aria-hidden="true">${ZONE_INFO[z].code}</span>
      ${st === 'main' && html`<small class="pz-st" aria-hidden="true">voorkeur${p.flex === false ? html`<${Icon} name="lock" size=${10} />` : ''}</small>`}
    </button>`;
  };
  const ALL = GRID.concat(['LM', 'K']);
  const picked = ALL.filter((z) => zoneState(zs, z) !== 'none').length;
  const grow = picked > 1 ? 1.2 : 1; // twee of meer plekken: de rand loopt verder uit
  return html`<div class="pf pz-wrap">
    <div class="pz-field">
      <svg class="pz-lines" viewBox=${`${-FM} ${-FM} ${VW} ${VH}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <radialGradient id="pz-g"><stop offset="0" stop-opacity="1" /><stop offset=".45" stop-opacity=".85" /><stop offset="1" stop-opacity="0" /></radialGradient>
          <filter id="pz-heatf" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" />
            <feColorMatrix type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0" />
            <feComponentTransfer><feFuncR type="table" tableValues=${pal.r} /><feFuncG type="table" tableValues=${pal.g} /><feFuncB type="table" tableValues=${pal.b} /><feFuncA type="table" tableValues=${pal.a} /></feComponentTransfer>
          </filter>
        </defs>
        <g class="pz-cut" transform="translate(0 .24)">${FIELD_LINES}</g>
        <g class="pz-ln">${FIELD_LINES}<circle class="dot" cx="27.5" cy="45.7" r=".45" /></g>
        <g class="pz-heat" filter="url(#pz-heatf)">${ALL.map((z) => { const [x, y] = ZG[z]; const st = zoneState(zs, z);
          return html`<g key=${z} class=${'pz-hz ' + st + (charge === z ? ' charge' : '')}>${LOBES[z].map(([dx, dy, rx, ry, k], i) => { const g = i ? grow : 1;
            return html`<ellipse key=${i} cx=${x + dx * g} cy=${y + dy * g} rx=${rx * g} ry=${ry * g} fill="url(#pz-g)" style=${'--k:' + k} />`; })}</g>`; })}</g>
      </svg>
      ${ALL.map(zone)}
    </div>
    <div class="pf-key pz-key"><span><i class="w1"></i>tik: graag</span><span><i class="w2"></i>lang drukken: voorkeur</span><span class="pz-up">↑ speelrichting</span></div>
  </div>`;
}

// Waar hij echt speelde (v0.47.29; v0.47.31 opnieuw ingedeeld met Raymond). Bovenaan zijn voorkeur in woorden.
// Dan het warmtebeeld uit de gespeelde tijd van dit seizoen met de plekken op volgorde, en daaronder drie ronde
// meters met een goot tot 100%: op zijn voorkeur, op een plek waar hij graag staat, en elders. Samen 100%.
// De opstelling telt mee (onPref): bestond zijn plek niet, dan telt dezelfde linie. Keepen telt in de meters niet
// mee, tenzij keeper bij zijn plekken hoort. Geen stippelringen en geen uitleg: de meters zeggen het.
const sameLine = (a, z) => (a === 'K' ? z === 'K' : z !== 'K' && zLine(z) === zLine(a));
export function playedSplit(zn, zs) {
  const best = zs.zmain;
  const graag = zs.zprefs.filter((z) => z !== best);
  const keep = best === 'K' || graag.indexOf('K') !== -1;
  const hit = (a, z, n) => (zs.derived ? sameLine(a, z) : onPref(a, z, n));
  const out = { best: 0, graag: 0, other: 0, tot: 0, kept: 0 };
  for (const k in zn) {
    const [z, n] = splitZN(k);
    if (z === 'K' && !keep) { out.kept += zn[k]; continue; }
    out.tot += zn[k];
    if (best && hit(best, z, n)) out.best += zn[k];
    else if (graag.some((g) => hit(g, z, n))) out.graag += zn[k];
    else out.other += zn[k];
  }
  return out;
}
// procenten die samen precies 100 zijn (grootste rest)
function pcts(vals) {
  const tot = vals.reduce((a, b) => a + b, 0);
  if (!tot) return vals.map(() => 0);
  const raw = vals.map((v) => (v / tot) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
  return out;
}
function prefWords(p, zs) {
  if (zs.derived) {
    const also = (p.prefs || []).filter((k) => k !== p.main).map((k) => POS_NAMES[k].toLowerCase());
    return { main: p.main ? POS_NAMES[p.main] : null, also };
  }
  return { main: zs.zmain ? ZONE_INFO[zs.zmain].name : null, also: zs.zprefs.filter((z) => z !== zs.zmain).map((z) => ZONE_INFO[z].name.toLowerCase()) };
}
function Meter({ pct, label, cls }) {
  const R = 36, C = 2 * Math.PI * R;
  return html`<div class=${'pzr ' + cls}>
    <div class="pzr-g">
      <svg viewBox="0 0 84 84" aria-hidden="true">${pct > 0 && html`<circle class="pzr-f" cx="42" cy="42" r=${R} style=${`stroke-dasharray:${C.toFixed(2)};--off:${(C * (1 - pct / 100)).toFixed(2)};--c:${C.toFixed(2)}`} />`}</svg>
      <span class="pzr-c"><b class="num">${pct}%</b></span>
    </div>
    <span class="pzr-l">${label}</span>
  </div>`;
}
function PlayedField({ zt, zs, zn = {}, p }) {
  const ALL = GRID.concat(['LM', 'K']);
  const tot = ALL.reduce((a, z) => a + (zt[z] || 0), 0);
  if (!tot) return null;
  const share = (z) => (zt[z] || 0) / tot;
  const max = Math.max(...ALL.map(share));
  const lv = (z) => (share(z) < 0.03 ? 0 : 0.3 + 0.7 * Math.sqrt(share(z) / max));
  const top = ALL.filter((z) => share(z) >= 0.03).sort((a, b) => share(b) - share(a)).slice(0, 4);
  const root = document.documentElement;
  const pal = HEAT[root.dataset.style === 'soft' && root.dataset.theme !== 'dark' ? 'light' : 'deep'];
  const grow = top.length > 1 ? 1.15 : 1;
  const pct = (z) => Math.round(share(z) * 100);
  const words = prefWords(p, zs);
  const sp = playedSplit(zn, zs);
  const [pb, pg, po] = pcts([sp.best, sp.graag, sp.other]);
  const any = words.main || words.also.length;
  return html`<div class="pzp-wrap">
    <p class="pzp-pref"><span class="pzp-pm">${words.main ? html`Voorkeur: <b>${words.main}</b>` : 'Nog geen voorkeur gekozen'}</span>${words.also.length ? html`<span>Graag: ${words.also.join(', ')}</span>` : ''}</p>
    <div class="pzp">
      <div class="pz-field pzp-field" role="img" aria-label=${'Waar hij speelde: ' + top.map((z) => ZONE_INFO[z].name + ' ' + pct(z) + '%').join(', ')}>
        <svg class="pz-lines" viewBox=${`${-FM} ${-FM} ${VW} ${VH}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <radialGradient id="pzp-g"><stop offset="0" stop-opacity="1" /><stop offset=".45" stop-opacity=".85" /><stop offset="1" stop-opacity="0" /></radialGradient>
            <filter id="pzp-heatf" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" />
              <feColorMatrix type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0" />
              <feComponentTransfer><feFuncR type="table" tableValues=${pal.r} /><feFuncG type="table" tableValues=${pal.g} /><feFuncB type="table" tableValues=${pal.b} /><feFuncA type="table" tableValues=${pal.a} /></feComponentTransfer>
            </filter>
          </defs>
          <g class="pz-cut" transform="translate(0 .24)">${FIELD_LINES}</g>
          <g class="pz-ln">${FIELD_LINES}<circle class="dot" cx="27.5" cy="45.7" r=".45" /></g>
          <g class="pz-heat" filter="url(#pzp-heatf)">${ALL.filter((z) => lv(z) > 0).map((z) => { const [x, y] = ZG[z];
            return html`<g key=${z} class="pz-hz pzp-hz" style=${'--lv:' + lv(z).toFixed(3)}>${LOBES[z].map(([dx, dy, rx, ry, k], i) => { const g = i ? grow : 1;
              return html`<ellipse key=${i} cx=${x + dx * g} cy=${y + dy * g} rx=${rx * g} ry=${ry * g} fill="url(#pzp-g)" style=${'--k:' + k} />`; })}</g>`; })}</g>
        </svg>
        ${ALL.map((z) => html`<span key=${z} style=${zStyle(z)} class=${'pz pzp-z pz-' + z.toLowerCase() + (lv(z) > 0 ? ' on' : ' none') + (!zs.derived && z === zs.zmain ? ' best' : '')} aria-hidden="true"><span class="pz-code">${ZONE_INFO[z].code}</span></span>`)}
      </div>
      <ol class="pzp-top">
        ${top.map((z, i) => html`<li key=${z}><span class="pzp-n"><b>${ZONE_INFO[z].name}</b></span>
          <span class="pzp-p num">${pct(z)}%</span><span class="pzp-bar"><i style=${`width:${Math.max(6, (share(z) / max) * 100)}%`} class=${i === 0 ? 'hot' : ''}></i></span></li>`)}
      </ol>
    </div>
    ${any && sp.tot > 0 && html`<div class="pzr-row" role="group" aria-label=${`Op zijn voorkeur ${pb}%, graag ${pg}%, elders ${po}%`}>
      ${words.main && html`<${Meter} pct=${pb} label="Voorkeur" cls="best" />`}
      <${Meter} pct=${pg} label="Graag" cls="graag" />
      <${Meter} pct=${po} label="Elders" cls="other" />
    </div>
    ${sp.kept > 0 && html`<p class="pzr-note">Keepen telt hier niet mee.</p>`}`}
  </div>`;
}

function PlayerEditor({ player, stats, onClose, onSave, onDelete }) {
  const [p, setP] = useState(player);
  const set = (k, v) => setP((q) => ({ ...q, [k]: v }));
  const nickDefault = (p.name || '').trim().split(/\s+/)[0].slice(0, 8);
  const problem = () => (!p.name.trim() ? 'Vul een naam in' : !(p.prefs || []).filter((x) => x !== 'K').length && !(p.main && p.main !== 'K') ? 'Kies minstens één veldpositie' : null);
  const clean = () => ({ ...p, name: p.name.trim(), nick: (p.nick || '').trim().slice(0, 8) || nickDefault });
  // wegtikken, omlaag vegen of Klaar: bewaren (met Ongedaan in de melding). Een lege nieuwe speler verdwijnt gewoon;
  // klopt er nog iets niet, dan blijft het venster staan met de reden.
  const dirty = JSON.stringify(p) !== JSON.stringify(player);
  const keep = useRef(false);
  const dismiss = () => {
    if (!dirty) return true;
    if (!player.id && !p.name.trim()) return true;
    const pr = problem();
    if (pr) { toast(pr); return false; }
    keep.current = true;
    return true;
  };
  const tot = stats ? stats.lt.A + stats.lt.M + stats.lt.V + stats.lt.K : 0;
  const main = p.main;
  return html`<${Sheet} tall done="Klaar" onClose=${() => (keep.current ? onSave(clean(), true) : onClose())} onDismiss=${dismiss} label="Speler">
    <div class="pe-head"><${Avatar} p=${p} big />
      <span class="pe-ht"><b>${p.nick || p.name || (player.id ? 'Speler' : 'Nieuwe speler')}</b><small>${KR_LEVELS[levelOf(p.kracht)][0]}${posLine(p) ? ' · ' + posLine(p) : ''}</small></span>
    </div>
    <section class="card pe-card">
      <label class="pe-f"><span>Naam</span><input class="input" value=${p.name} autocomplete="off" placeholder="Voor- en achternaam" onInput=${(e) => set('name', e.target.value)} /></label>
      <label class="pe-f"><span>In het veld <small>${(p.nick || '').length}/8</small></span><input class="input" value=${p.nick} maxLength="8" placeholder=${nickDefault || 'Bijnaam'} autocomplete="off" onInput=${(e) => set('nick', e.target.value)} /></label>
    </section>
    <section class="card pe-card">
      <span class="pe-h">Speelkracht<small>Tik of sleep over de staafjes</small></span>
      <${LevelBars} value=${p.kracht} onChange=${(v) => set('kracht', v)} />
    </section>
    <section class="card pe-card">
      <span class="pe-h">Posities<small>Tik waar ${p.nick || 'hij'} graag staat. Lang drukken is zijn voorkeur.</small></span>
      <${PosField} p=${p} onToggle=${(z) => setP((q) => toggleZone(q, z))} onBest=${(z) => setP((q) => bestZone(q, z))} />
      <${Reveal} open=${!!main}><div class="pe-row">
        <span class="pe-rt"><b>Altijd op deze plek</b><small>${main && p.flex === false ? (main === 'K' ? 'Wordt bij het klaarzetten als keeper voorgesteld.' : 'Staat altijd ' + POS_NAMES[main].toLowerCase() + '.') : main ? 'Uit: krijgt voorrang op ' + POS_NAMES[main].toLowerCase() + ', maar de app mag schuiven voor de balans.' : ''}</small></span>
        <${Switch} label="Altijd op deze plek" on=${p.flex === false} onChange=${(v) => set('flex', !v)} />
      </div></${Reveal}>
    </section>
    ${stats && html`<section class="card pe-card">
      <span class="pe-h">Dit seizoen<small>Wat hij echt speelde</small></span>
      <div class="pe-stats">
        <span><b class="num">${stats.matches}</b><small>wedstrijden</small></span>
        <span><b class="num">${Math.round(stats.sec / stats.matches / 60)}′</b><small>gem. speeltijd</small></span>
        <span><b class="num">${stats.goals}</b><small>goals</small></span>
        <span><b class="num">${stats.keeper}</b><small>keeper</small></span>
      </div>
      ${tot > 0 && html`<span class="pe-sub">Waar hij speelde</span>
      <${PlayedField} zt=${stats.zt} zn=${stats.zn} zs=${zonesOf(p)} p=${p} />`}
    </section>`}
    <section class="card pe-card">
      <div class="pe-row"><span class="pe-rt"><b>In de selectie</b><small>Uit: hij blijft in je seizoensoverzicht, maar staat niet meer bij Wie is er.</small></span>
        <${Switch} label="In de selectie" on=${p.active !== false} onChange=${(v) => set('active', v)} /></div>
    </section>
    ${player.id && html`<${HoldButton} cls="pe-del" label="Speler verwijderen" onHold=${() => onDelete(player)} />`}
  </${Sheet}>`;
}

