import { html } from '../vendor/preact-htm.js';
import { Icon, Sheet } from './ui.js';
import { devicePrefs, setDevicePref } from './motion.js';

// Wat is er nieuw: na een update één keer een venster met de nieuwe dingen sinds de vorige versie op deze telefoon.
// Alleen versies met iets om te vertellen staan hier; kleine reparaties niet. Nieuwste bovenaan.
export const NEWS = [
  { v: '0.42.0', items: [
    { icon: 'swap', title: 'Wissels vliegen nu ook live', text: html`Tijdens de wedstrijd vliegt wie eruit gaat naar de bank en de invaller tegelijk het veld in, net als op het homescherm. Een doorschuiver loopt langs zijn stippellijn, en die lijn staat er nu al zodra de volgende wissel in beeld is. <b>Ongedaan</b> vliegt terug.` }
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
