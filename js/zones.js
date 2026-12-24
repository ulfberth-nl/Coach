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

// Tikken: leeg → graag → beste plek → leeg. Er is één beste plek; de vorige wordt 'graag'. De linies volgen.
export function nextZone(p, z) {
  let { zmain, zprefs } = zonesOf(p);
  const st = zmain === z ? 'main' : zprefs.indexOf(z) !== -1 ? 'pref' : 'none';
  let flex = p.flex;
  if (st === 'none') zprefs = zprefs.concat([z]);
  else if (st === 'pref') {
    if (zmain && zmain !== z && zprefs.indexOf(zmain) === -1) zprefs = zprefs.concat([zmain]);
    zmain = z;
  } else { zmain = null; zprefs = zprefs.filter((x) => x !== z); flex = true; }
  return { ...p, zmain, zprefs, main: zmain ? zLine(zmain) : null, prefs: uniq(zprefs.map(zLine)), flex };
}

export const zoneState = (zs, z) => (zs.zmain === z ? 'main' : zs.zprefs.indexOf(z) !== -1 ? 'pref' : 'none');

// Kant van plek i in een linie met n plekken (zelfde verdeling als posName: links, centraal, rechts).
export const slotSide = (i, n) => (n <= 1 ? 'C' : i === 0 ? 'L' : i === n - 1 ? 'R' : 'C');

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
