import { html } from '../vendor/preact-htm.js';
import { Icon, Sheet } from './ui.js';
import { devicePrefs, setDevicePref } from './motion.js';

// Wat is er nieuw: na een update één keer een venster met de nieuwe dingen sinds de vorige versie op deze telefoon.
// Alleen versies met iets om te vertellen staan hier; kleine reparaties niet. Nieuwste bovenaan.
export const NEWS = [
  { v: '0.48.9', items: [
    { icon: 'clock', title: 'Herinnering voor de ouders', text: html`De dag voor een wedstrijd staat bovenaan het Wedstrijd-scherm <b>Taken van morgen</b>. Tik op <b>Sturen</b> en deel een kort bericht in de groepsapp: wanneer, waar en wie wat doet. Je vindt hem ook bij Seizoen → Teamtaken en bij de wedstrijd onder <b>Bericht</b> → <i>Herinnering</i>.` }
  ] },
  { v: '0.47.19', items: [
    { icon: 'field', title: 'Posities op het veld', text: html`Bij Team → <b>Spelers en beoordeling</b> kies je per speler zijn posities op een veld: voor, midden en achter elk links, centraal en rechts, plus laatste man en keeper. <b>Tik</b> waar hij graag staat, <b>lang drukken</b> is zijn voorkeur. Links of rechts telt mee: binnen een linie zet de app hem op zijn kant.` }
  ] },
  { v: '0.47.8', items: [
    { icon: 'field', title: 'Het Wedstrijd-scherm in één oogopslag', text: html`Bovenaan één kaart met de <b>wedstrijd</b>, de <b>spelers</b> en het <b>wisselen</b>. Een oranje bolletje laat zien wat er nog moet, en de startknop zegt wat er ontbreekt. Autopilot of Zelf plannen, het profiel, het wisselschema en de basisopstelling vind je nu onder <b>Wisselen</b>; het ⋯-menu vóór de aftrap is weg.` },
    { icon: 'chart', title: 'Speeltijd tijdens de wedstrijd', text: html`Tik op <b>Speeltijd</b> naast de bank: per kind hoeveel het al speelde, hoe vaak het nog erin gaat en wie tekortkomt. Tik op een naam om die eerder in te zetten.` },
    { icon: 'share', title: 'Alles van een wedstrijd op één plek', text: html`Tik bij Seizoen → Programma op een wedstrijd: de tabbladen <b>Wedstrijd</b>, <b>Spelers</b>, <b>Taken</b> en <b>Bericht</b>. Tik op een naam bij een taak om te ruilen of iemand anders te kiezen (met <i>Ongedaan</i>), vul open plekken in één keer, en <b>Deel</b> het bericht met de ouders.` },
    { icon: 'team', title: 'Meer taken voor ouders', text: html`Naast fruit en fluiten nu ook <b>rijden</b>, <b>bardienst</b> en <b>wedstrijdtafel</b>, tot drie scheidsrechters, en fruit aan of uit. Bij Seizoen → Teamtaken → <b>Verdelen</b> → <b>Wie doet wat</b> zet je per taak wie het niet doet; vaste coaches doen alleen fruit en rijden.` },
    { icon: 'calendar', title: 'Speeldagen', text: html`Een drieluik of vierluik is één speeldag met één set taken. Staan er meer wedstrijden op dezelfde dag, dan vraagt de app of het een speeldag is.` },
    { icon: 'eye', title: 'Stijl Zacht', text: html`Een rustigere, zachte vormgeving met vloeiende beweging. Kies hem bij Instellingen → Deze telefoon → <b>Stijl</b>. <i>Strak</i> blijft zoals het was.` },
    { icon: 'shield', title: 'Veiliger terugzetten', text: html`Zet je een back-up terug, dan bewaart de app eerst je eigen gegevens: met <b>Ongedaan</b> staan ze er meteen weer. Een vreemde of kapotte back-up kan de app niet meer laten vastlopen.` }
  ] },
  { v: '0.44.6', items: [
    { icon: 'team', title: 'Taken voor ouders in één keer', text: html`Bij Seizoen → Programma → <b>Taken verdelen</b> staan alle taken van de komende wedstrijden onder elkaar. Stel één keer in wat er thuis en uit nodig is en wie wat doet, bijvoorbeeld wie kan fluiten. <b>Verdeel onder teamleden</b> vult alles eerlijk in, en met <b>Kopieer voor WhatsApp</b> zet je het overzicht in de groepsapp. Ruilen ouders onderling? Tik op de naam en kies met wie.` },
    { icon: 'swaparrows', title: 'Backup coach', text: html`Zijn de coaches er niet? Zet bij de wedstrijd <b>Backup coach</b> aan en kies een of twee ouders die invallen. Ze staan in het bericht aan de ouders; is er nog niemand, dan staat er <i>Backup coach gezocht</i>.` },
    { icon: 'calendar', title: 'Zaalwacht', text: html`Heeft je zaalteam zaalwacht? Zet het aan bij de wedstrijd, dan komen <b>scorebord</b> en <b>gastheer/-vrouw</b> erbij als taken voor ouders.` }
  ] },
  { v: '0.44.1', items: [
    { icon: 'moon', title: 'Donkere weergave', text: html`De app kan nu ook donker. Standaard volgt hij je telefoon: staat die donker, bijvoorbeeld 's avonds, dan is de app dat ook. Zelf kiezen kan bij Instellingen → Deze telefoon → <b>Weergave</b>: Automatisch, Licht of Donker. Het veld blijft blauw.` }
  ] },
  { v: '0.43.4', items: [
    { icon: 'team', title: 'Ploegen ook bij 9 tot 13 spelers', text: html`Vaste ploegen werken nu ook met <b>9 spelers</b>: bij de kleinste ploeg springt telkens iemand bij, steeds een ander. Met <b>11 tot 13 spelers</b> zijn de extra spelers jokers die om de beurt in elke ploeg meespelen. Vanaf 14 spelers zijn er drie ploegen.` }
  ] },
  { v: '0.43.1', items: [
    { icon: 'team', title: 'Vaste ploegen in de zaal', text: html`Speel je in de zaal met twee ploegen van 5? Zet bij Team → Wisselen <b>Wissel in vaste ploegen</b> aan. Autopilot deelt de ploegen in balans in; bij <b>Wie is er?</b> ruil je spelers met twee tikken. Tijdens de wedstrijd wisselt telkens de hele ploeg.` },
    { icon: 'swaparrows', title: 'Tik om over te slaan', text: html`Wisselen er veel spelers tegelijk? Tik tijdens de wissel op het veld, dan staat iedereen meteen op zijn plek.` }
  ] },
  { v: '0.41.0', items: [
    { icon: 'team', title: 'Invallers', text: html`Bij <b>Wie is er?</b> voeg je een invaller toe: naam en posities (de eerste is zijn sterkste plek, keeper kan ook). Per wedstrijd kies je hoe hij meedoet: <b>normaal</b>, <b>half</b> (tot de rust) of <b>reserve</b>. Bewaar hem voor een volgende keer.` },
    { icon: 'spark', title: 'Wat is er nieuw', text: html`Na een update zie je voortaan hier wat er veranderd is. Terugkijken kan bij Instellingen → Over deze app.` }
  ] },
  { v: '0.40.0', items: [
    { icon: 'calendar', title: 'Nieuw seizoen', text: html`Vanaf augustus helpt de app je team klaarzetten: een nieuw team met wie er meegaan, of hetzelfde team. Oude teams blijven in het archief, met alle uitslagen.` }
  ] },
  { v: '0.39.0', items: [
    { icon: 'field', title: 'Duidelijker tijdens de wedstrijd', text: html`Een label bij de focusbalk, <b>Laatkomer</b> op de bank en een opgeruimd ⋯-menu met Ongedaan.` }
  ] }
];

export function cmpV(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
// bestaande telefoons van vóór dit venster: laat de laatste twee versies zien
const BASELINE = '0.39.0';

// Wat moet deze telefoon nog zien? null = niets (eerste keer op deze telefoon: dan eerst Goed om te weten)
export function newsDue(current) {
  const p = devicePrefs();
  if (!p.seenTerms) return null;
  const seen = p.seenVersion || BASELINE;
  if (cmpV(seen, current) >= 0) return null;
  const list = NEWS.filter((n) => cmpV(n.v, seen) > 0 && cmpV(n.v, current) <= 0);
  if (!list.length) { setDevicePref('seenVersion', current); return null; }
  return list;
}
export const markNewsSeen = (v) => setDevicePref('seenVersion', v);
export const openNews = () => window.dispatchEvent(new Event('spabo-news'));

export function NewsSheet({ list, version, onClose }) {
  const items = list.flatMap((n) => n.items);
  return html`<${Sheet} onClose=${onClose} label="Wat is er nieuw" footer=${html`<button type="button" class="btn primary block" onClick=${onClose}>Begrepen</button>`}>
    <div class="nw-head"><span class="nw-badge"><${Icon} name="spark" size=${18} /></span>
      <div class="col" style="gap:0"><span class="h2" style="font-size:22px">Nieuw in SpaBo Coach</span><span class="small">Versie ${version}</span></div></div>
    <div class="nw-list">${items.map((it, k) => html`<div class="nw-item" key=${k} style=${'--k:' + k}>
      <span class="nw-ic" aria-hidden="true"><${Icon} name=${it.icon} size=${20} /></span>
      <div class="col" style="gap:2px"><b>${it.title}</b><span>${it.text}</span></div>
    </div>`)}</div>
  </${Sheet}>`;
}
