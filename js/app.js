import { html, render, useEffect, useRef, useState, useErrorBoundary } from '../vendor/preact-htm.js';
import { useStore } from './store.js';
import { installPress, viewTransition, canTransition, takeSkipVT, devicePrefs, setDevicePref, markQuiet } from './motion.js';
import { ToastHost, FlashHost, Icon, stickyToast, toastWhenFree, appInfo, TermsSheet } from './ui.js';
import { Wedstrijd } from './screens/wedstrijd.js';
import { Plan } from './screens/plan.js';
import { Afloop } from './screens/afloop.js';
import { Seizoen } from './screens/seizoen.js';
import { Team, Instellingen, APP_VERSION, requestOwn } from './screens/team.js';
import { Tour } from './tour.js';
import { Spelers } from './screens/spelers.js';
import { Splash, splashDue, markSplashSeen } from './splash.js';
import { NewsSheet, NEWS, newsDue, markNewsSeen, cmpV } from './news.js';
import { dayCandidates } from './speeldag.js';
import { DayCheckSheet } from './screens/dagcheck.js';
import { todayISO } from './season.js';
import { getState, hasPrevious, restorePrevious, rawSaved, activeTeam } from './store.js';

// Soort overgang: tussen tabbladen schuift het scherm in de richting van het tabblad;
// dieper gaan (Plan, Afloop, Spelers) schuift erin als een iOS-push, terug schuift het weer weg.
const TABS = { '': 0, seizoen: 1, team: 2 };
function kindOf(a, b) {
  const x = a[0] || '', y = b[0] || '';
  if (a.join('/') === b.join('/')) return null;
  // binnen een tabblad een laag dieper (Team → Spelvorm) of terug
  if (x === y) return b.length > a.length ? 'push' : b.length < a.length ? 'pop' : 'fade';
  const xt = x in TABS, yt = y in TABS;
  if (xt && yt) return TABS[y] > TABS[x] ? 'tab-r' : 'tab-l';
  if (xt && !yt) return 'push';
  if (!xt && yt) return 'pop';
  return 'push';
}
// gedeeld element: de uitslag groeit uit tot het overzicht van de wedstrijd (en krimpt weer terug)
const hero = (id) => (id ? document.querySelector('[data-hero="m-' + id + '"]') : null);

// Terugvegen (v0.47.10, Raymond: 'het naar links swipen om terug te gaan stottert'). Bij vegen vanaf de rand doet de
// iPhone zelf al de overgang: hij schuift een foto van het vorige scherm erin. Daarna nog onze eigen overgang en
// de binnenkom-animaties van de kaarten, en het scherm sprong naar boven terwijl de foto halverwege stond: drie
// bewegingen achter elkaar. Nu: heeft de browser de overgang al gedaan (popstate.hasUAVisualTransition, iOS 18+),
// dan alleen het scherm wisselen, zonder animaties. En terug kom je op dezelfde plek uit als waar je was.
let uaSwipe = 0;
let lastY = 0;
const scrollMem = {};
function useRoute() {
  const read = () => (location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
  const [route, setRoute] = useState(read());
  const [viaVT, setViaVT] = useState(false);
  const cur = useRef(route);
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    const onScroll = () => { lastY = window.scrollY; };
    const onPop = (e) => { uaSwipe = e.hasUAVisualTransition ? performance.now() : 0; };
    const on = () => {
      const next = read();
      const prev = cur.current;
      cur.current = next;
      scrollMem[prev.join('/')] = lastY;
      const kind = kindOf(prev, next);
      const swiped = !!uaSwipe && performance.now() - uaSwipe < 1500;
      uaSwipe = 0;
      if (swiped) markQuiet();
      const skip = takeSkipVT(); // de overgang is al gedaan (element groeide uit tot dit scherm)
      const vt = !!kind && !skip && !swiped && canTransition();
      // terug (of geveegd): dezelfde plek als toen je wegging; verder bovenaan beginnen
      const y = kind === 'pop' || swiped ? scrollMem[next.join('/')] || 0 : 0;
      const toY = () => { window.scrollTo(0, y); lastY = y; };
      const apply = () => { setRoute(next); setViaVT(vt || swiped); window.scrollTo(0, 0); lastY = 0; };
      if (!vt) { apply(); if (y) Promise.resolve().then(toY); return; }
      const from = prev[0] === 'afloop' ? prev[1] : null;
      const to = next[0] === 'afloop' ? next[1] : null;
      const src = hero(to);
      if (src) src.style.viewTransitionName = 'hero';
      viewTransition(kind, apply, () => { const back = hero(from); if (back) back.style.viewTransitionName = 'hero'; if (y) toY(); });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', on);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('popstate', onPop); window.removeEventListener('hashchange', on); };
  }, []);
  return [route, viaVT];
}

function TabBar({ current, live }) {
  // tab-w/-s/-t: dezelfde namen als de knoppen naast Start, zodat ze bij het wisselen op hun plek schuiven (v0.47.7)
  const tab = (href, key, label, icon, isLive) => html`<a href=${href} class=${'tab-' + key[0] + (isLive ? ' live' : '')} aria-current=${current === key ? 'page' : undefined}><${Icon} name=${icon} /><span>${label}</span></a>`;
  const i = ['wedstrijd', 'seizoen', 'team'].indexOf(current);
  return html`<nav class="tabbar" aria-label="Menu" style=${'--i:' + i}>
    <span class="tab-ind" aria-hidden="true"></span>
    ${tab('#/', 'wedstrijd', live && current !== 'wedstrijd' ? 'Live' : 'Wedstrijd', 'field', live && current !== 'wedstrijd')}
    ${tab('#/seizoen', 'seizoen', 'Seizoen', 'chart')}
    ${tab('#/team', 'team', 'Team', 'team')}
  </nav>`;
}

function App() {
  const state = useStore();
  // eerste keer op deze telefoon: 'Goed om te weten' (niet in automatische tests)
  const [terms, setTerms] = useState(() => !devicePrefs().seenTerms && !navigator.webdriver);
  // één keer per dag: de clubplaat met de quote van de dag (ook als de app de volgende dag uit de achtergrond komt)
  const [splash, setSplash] = useState(() => splashDue(state));
  useEffect(() => {
    const vis = () => { if (document.visibilityState === 'visible' && splashDue(getState())) setSplash(true); };
    const now = () => setSplash(true); // Instellingen → 'Bekijk die van vandaag'
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('spabo-splash', now);
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('spabo-splash', now); };
  }, []);
  const [[r0, r1], viaVT] = useRoute();
  const cur = state.matches.find((x) => x.id === state.currentMatchId);
  const liveNow = !!(cur && cur.started && !cur.finished);
  // na een update: één keer wat er nieuw is (niet over Goed om te weten, de quote of een lopende wedstrijd heen)
  const [news, setNews] = useState(null);
  useEffect(() => {
    if (terms || splash || liveNow || news) return undefined;
    const due = newsDue(APP_VERSION);
    if (!due) return undefined;
    const t = setTimeout(() => setNews(due), 700);
    return () => clearTimeout(t);
  }, [terms, splash, liveNow]);
  // één keer per dag: staan er dagen met meer losse wedstrijden in het programma? Vraag of het een speeldag is
  // (handig na een update: wedstrijden die al waren ingevoerd). Niet over Goed om te weten, de quote, nieuws of een lopende wedstrijd heen.
  const [dayCheck, setDayCheck] = useState(null);
  const [wake, setWake] = useState(0);
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') setWake((w) => w + 1); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  useEffect(() => {
    if (terms || splash || liveNow || news || dayCheck) return undefined;
    if (devicePrefs().dayCheck === todayISO()) return undefined;
    const st = getState();
    const items = [];
    for (const t of st.teams || []) if (!t.archived) for (const c of dayCandidates(t, st.matches)) items.push({ teamId: t.id, date: c.date });
    if (!items.length) return undefined;
    const tm = setTimeout(() => { setDevicePref('dayCheck', todayISO()); setDayCheck(items); }, 900);
    return () => clearTimeout(tm);
  }, [terms, splash, liveNow, news, wake]);
  // rondleiding (v0.47.29): eerste start in het demoteam, op het Wedstrijd-scherm, na Goed om te weten en de quote
  const [tour, setTour] = useState(false);
  useEffect(() => {
    const dv = devicePrefs();
    if (tour || terms || splash || liveNow || news || dayCheck || dv.seenTour || dv.seenDemo || navigator.webdriver) return undefined;
    if (r0 && r0 !== 'wedstrijd') return undefined;
    if (!activeTeam(getState()).demo) return undefined;
    const tm = setTimeout(() => setTour(true), 600);
    return () => clearTimeout(tm);
  }, [terms, splash, liveNow, news, dayCheck, r0]);
  useEffect(() => {
    const open = () => setTour(true); // demoteam → Rondleiding, Instellingen → Rondleiding
    window.addEventListener('spabo-tour', open);
    return () => window.removeEventListener('spabo-tour', open);
  }, []);
  useEffect(() => {
    const open = () => setNews(NEWS.filter((n) => cmpV(n.v, APP_VERSION) <= 0).slice(0, 3)); // Instellingen → Wat is er nieuw
    window.addEventListener('spabo-news', open);
    return () => window.removeEventListener('spabo-news', open);
  }, []);
  // vraag de browser de gegevens niet zelf op te ruimen bij weinig ruimte (v0.47.23; op het beginscherm al zo)
  useEffect(() => {
    try { const S = navigator.storage; if (S && S.persisted && S.persist) S.persisted().then((p) => { if (!p) S.persist(); }).catch(() => {}); } catch (e) { /* oudere browser */ }
  }, []);
  let screen, tab = null;
  switch (r0) {
    case 'plan': screen = html`<${Plan} state=${state} />`; break;
    case 'afloop': screen = html`<${Afloop} state=${state} matchId=${r1} />`; break;
    case 'seizoen': screen = html`<${Seizoen} state=${state} />`; tab = 'seizoen'; break;
    case 'team': screen = html`<${Team} state=${state} sub=${r1 || null} />`; tab = r1 ? null : 'team'; break;
    case 'spelers': screen = html`<${Spelers} state=${state} sub=${r1 || null} />`; break;
    case 'instellingen': screen = html`<${Instellingen} state=${state} />`; break;
    // voorbereiden: geen menubalk maar een dock naast de startknop, zodat het veld groter kan
    default: screen = html`<${Wedstrijd} state=${state} />`; tab = liveNow || (cur && !cur.started && !cur.finished) ? null : 'wedstrijd';
  }
  // na een schermovergang geen extra binnenkom-animatie per blok (die zat al in de overgang)
  return html`
    <div class=${'route' + (viaVT ? ' novt' : '')}>${screen}</div>
    ${tab && html`<${TabBar} current=${tab} live=${liveNow} />`}
    <${ToastHost} />
    <${FlashHost} />
    ${terms && html`<${TermsSheet} onDone=${() => { setDevicePref('seenTerms', true); markNewsSeen(APP_VERSION); markSplashSeen(); setTerms(false); }} />`}
    ${news && !terms && !splash && html`<${NewsSheet} list=${news} version=${APP_VERSION} onClose=${() => { markNewsSeen(APP_VERSION); setNews(null); }} />`}
    ${splash && !terms && html`<${Splash} team=${activeTeam(state)} onDone=${() => setSplash(false)} />`}
    ${dayCheck && !terms && !splash && !news && html`<${DayCheckSheet} state=${state} items=${dayCheck} onClose=${() => setDayCheck(null)} />`}
    ${tour && !terms && !splash && html`<${Tour} team=${activeTeam(state)} onOwn=${() => { requestOwn(); location.hash = '#/team'; }} onClose=${() => { setDevicePref('seenTour', true); setDevicePref('seenDemo', true); setTour(false); }} />`}
  `;
}

installPress();
// Vangnet (v0.47.2): loopt het tekenen vast (bijv. door een vreemde back-up), dan geen leeg scherm maar een
// herstelscherm. Je kunt opnieuw proberen, je gegevens als bestand bewaren of de gegevens van vóór het terugzetten
// terugzetten. Zo hoef je nooit de websitegegevens te wissen en raak je niets kwijt.
function Rescue({ error, reset }) {
  const prev = hasPrevious();
  const save = () => {
    const blob = new Blob([rawSaved()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'spabo-coach-gegevens.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  return html`<main class="screen" style="justify-content:center;gap:14px">
    <h1 class="h1">Er ging iets mis</h1>
    <p class="small" style="font-size:15px">De app kon dit scherm niet tekenen. Je gegevens staan nog op deze telefoon.</p>
    <button type="button" class="btn primary block" onClick=${() => { reset(); location.hash = '#/'; location.reload(); }}>Opnieuw proberen</button>
    ${prev && html`<button type="button" class="btn plain block" onClick=${() => { if (restorePrevious()) { reset(); location.reload(); } }}>Gegevens van vóór het terugzetten</button>`}
    <button type="button" class="btn plain block" onClick=${save}>Gegevens bewaren als bestand</button>
    <p class="small" style="color:var(--muted)">${String((error && error.message) || error || '').slice(0, 140)}</p>
  </main>`;
}
function Root() {
  const [error, reset] = useErrorBoundary();
  if (error) return html`<${Rescue} error=${error} reset=${reset} />`;
  return html`<${App} />`;
}
render(html`<${Root} />`, document.getElementById('app'));

// na het bijwerken één keer laten weten dat het gelukt is (v0.48.4). Nog geen ranVersion maar wel al eerder gebruikt
// (Goed om te weten gezien): ook melden, dan zie je het al bij de eerste versie met deze melding.
{
  const dv = devicePrefs();
  if (dv.ranVersion !== APP_VERSION) {
    setDevicePref('ranVersion', APP_VERSION);
    if ((dv.ranVersion || dv.seenTerms) && !navigator.webdriver) setTimeout(() => toastWhenFree('Bijgewerkt naar versie ' + APP_VERSION), 1200);
  }
}
// offline werken + nieuwe versie melden
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  // Zoek naar een nieuwe versie bij het opstarten, elke keer dat de app weer in beeld komt (een iPhone houdt een
  // web-app vaak in het geheugen) en elk half uur. updateViaCache 'none': sw.js nooit uit de browsercache.
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    appInfo.reg = reg;
    let lastCheck = Date.now();
    const check = (force) => { if (!force && Date.now() - lastCheck < 60000) return; lastCheck = Date.now(); reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(false); });
    window.addEventListener('focus', () => check(false));
    setInterval(() => check(true), 30 * 60 * 1000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) { appInfo.updateReady = true; stickyToast('Nieuwe versie klaar', { label: 'Vernieuwen', run: () => location.reload() }); }
  });
}
