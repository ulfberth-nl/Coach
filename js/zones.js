// Posities als vakken op het veld (v0.47.16, keuze Raymond: 'B · zones', en links/centraal/rechts telt mee).
// Elf vakken: voor, midden en achter elk links/centraal/rechts, de laatste man en de keeper. Links = links op het
// scherm (het team speelt naar boven), net als bij de plekken in het veld (posName in match.js).
// De linies (main/prefs met V/M/A/K) blijven het model voor de wisselberekening; die volgen uit de vakken.
// De kant telt mee bij de plek binnen een linie (makeSlots, reslot) en bij een kleine schuif bij een wissel.

export const ZONES = ['VL', 'VC', 'VR', 'ML', 'MC', 'MR', 'AL', 'AC', 'AR', 'LM', 'K'];
export const ZONE_INFO = {
  VL: { name: 'Linksvoor', code: 'LV' }, VC: { name: 'Midvoor', code: 'MV' }, VR: { name: 'Rechtsvoor', code: 'RV' },
  ML: { name: 'Linksmidden', code: 'LM' }, MC: { name: 'Centraal midden', code: 'CM' }, MR: { name: 'Rechtsmidden', code: 'RM' },
  AL: { name: 'Linksachter', code: 'LB' }, AC: { name: 'Centraal achter', code: 'CV' }, AR: { name: 'Rechtsachter', code: 'RB' },
  LM: { name: 'Laatste man', code: 'Laatste man' }, K: { name: 'Keeper', code: 'Keeper' }
};
const LINE_WORD = { V: 'voor', M: 'midden', A: 'achter' };

export const zLine = (z) => (z === 'K' ? 'K' : z === 'LM' ? 'A' : z[0]);
export const zSide = (z) => (z === 'K' ? null : z === 'LM' ? 'C' : z[1]);
const uniq = (a) => a.filter((x, i) => a.indexOf(x) === i);

// Vakken van een speler. Spelers van voor deze versie hebben alleen linies: dan laten we ze zien als de hele linie
// (graag) en het midden ervan (beste plek). Dat wordt pas bewaard als de coach iets aantikt.
export function zonesOf(p) {
  if (!p) return { zmain: null, zprefs: [], derived: true };
  if (p.zmain !== undefined || Array.isArray(p.zprefs)) return { zmain: ZONES.indexOf(p.zmain) !== -1 ? p.zmain : null, zprefs: (p.zprefs || []).filter((z) => ZONES.indexOf(z) !== -1), derived: false };
  const zmain = p.main ? (p.main === 'K' ? 'K' : p.main + 'C') : null;
  const zprefs = [];
  for (const l of p.prefs || []) {
    if (l === 'K') zprefs.push('K');
    else if (LINE_WORD[l]) zprefs.push(l + 'L', l + 'C', l + 'R');
  }
  return { zmain, zprefs, derived: true };
}

// v0.47.17 (Raymond: 'als je iets anders aantikt wil je hem vaker uit tikken dan voorkeur maken'):
// tikken zet een vak aan of uit; de beste plek kies je apart (ster in het vak, of vasthouden). De linies volgen.
const withLines = (p, zmain, zprefs, flex) => ({ ...p, zmain, zprefs, main: zmain ? zLine(zmain) : null, prefs: uniq(zprefs.map(zLine)), flex });
export function toggleZone(p, z) {
  const { zmain, zprefs } = zonesOf(p);
  if (zmain === z || zprefs.indexOf(z) !== -1) return withLines(p, zmain === z ? null : zmain, zprefs.filter((x) => x !== z), zmain === z ? true : p.flex);
  return withLines(p, zmain, zprefs.concat([z]), p.flex);
}
// Beste plek: dit vak (staat het nog uit, dan gaat het meteen aan). Nog eens op de beste plek: terug naar graag.
export function bestZone(p, z) {
  const { zmain, zprefs } = zonesOf(p);
  const prefs = zprefs.indexOf(z) === -1 ? zprefs.concat([z]) : zprefs;
  if (zmain === z) return withLines(p, null, prefs, true);
  const keep = zmain && prefs.indexOf(zmain) === -1 ? prefs.concat([zmain]) : prefs;
  return withLines(p, z, keep, p.flex);
}

export const zoneState = (zs, z) => (zs.zmain === z ? 'main' : zs.zprefs.indexOf(z) !== -1 ? 'pref' : 'none');

// Kant van plek i in een linie met n plekken (zelfde verdeling als posName: links, centraal, rechts).
export const slotSide = (i, n) => (n <= 1 ? 'C' : i === 0 ? 'L' : i === n - 1 ? 'R' : 'C');

// Vak van plek i in een linie met n plekken. Eén speler achterin is de laatste man.
export const slotZone = (line, i, n) => (line === 'A' && n === 1 ? 'LM' : line + slotSide(i, n));

// Stond hij op zijn voorkeur (v0.47.30, Raymond)? Ja op hetzelfde vak, en ook op dezelfde linie als zijn
// voorkeursplek in die opstelling niet bestond: voorkeur midvoor in 2-1-2 (geen middenplek voorin) telt links- en
// rechtsvoor mee; voorkeur linksmidden met één middenvelder telt centraal midden mee. Laatste man = centraal achter.
export function onPref(pref, z, n) {
  if (!pref || !z || zLine(pref) !== zLine(z)) return false;
  if (pref === 'K' || zSide(pref) === zSide(z)) return true;
  if (!n) return false;
  for (let i = 0; i < n; i++) if (slotSide(i, n) === zSide(pref)) return false;
  return true;
}
// sleutel uit zoneN ('VL2', 'LM1', 'K1') → [vak, plekken]
export const splitZN = (k) => { const m = /^([A-Z]{1,2}?)(\d+)$/.exec(k); return m ? [m[1], +m[2]] : [k, 0]; };

// Hoe graag staat hij op deze kant van de linie: 3 = beste plek, 2 = graag, 0 = geen voorkeur of andere kant.
// Alleen vakken die de coach echt aantikte tellen (p.zmain/p.zprefs uit playersMap).
export function sideFit(p, line, side) {
  if (!p || (!p.zmain && !(p.zprefs && p.zprefs.length))) return 0;
  const hit = (z) => !!z && zLine(z) === line && zSide(z) === side;
  if (hit(p.zmain)) return 3;
  return (p.zprefs || []).some(hit) ? 2 : 0;
}
export const hasSides = (p, line) => !!p && ((!!p.zmain && zLine(p.zmain) === line) || (p.zprefs || []).some((z) => zLine(z) === line));

// Korte omschrijving voor de lijst: 'Centraal midden · ook voor, rechtsachter · wil keepen'.
export function zoneLine(p, POS_NAMES) {
  const zs = zonesOf(p);
  if (zs.derived) {
    const also = (p.prefs || []).filter((k) => k !== p.main && k !== 'K').map((k) => POS_NAMES[k].toLowerCase());
    const k = (p.prefs || []).indexOf('K') !== -1 && p.main !== 'K';
    return [p.main ? POS_NAMES[p.main] + (p.flex === false ? ' (vast)' : '') : '', also.length ? (p.main ? 'ook ' : '') + also.join(', ') : '', k ? 'wil keepen' : ''].filter(Boolean).join(' · ');
  }
  const main = zs.zmain ? ZONE_INFO[zs.zmain].name + (p.flex === false ? ' (vast)' : '') : '';
  const rest = zs.zprefs.filter((z) => z !== zs.zmain && z !== 'K');
  const parts = [];
  for (const l of ['V', 'M', 'A']) {
    const inL = rest.filter((z) => zLine(z) === l && z !== 'LM');
    if (inL.length === 3) parts.push(LINE_WORD[l]);
    else for (const z of inL) parts.push(ZONE_INFO[z].name.toLowerCase());
  }
  if (rest.indexOf('LM') !== -1) parts.push('laatste man');
  const k = zs.zprefs.indexOf('K') !== -1 && zs.zmain !== 'K';
  return [main, parts.length ? (main ? 'ook ' : '') + parts.join(', ') : '', k ? 'wil keepen' : ''].filter(Boolean).join(' · ');
}
