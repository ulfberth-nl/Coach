// Seizoenen: lopen van augustus t/m juli, bijv. '2026-2027'. Puur rekenwerk, geen scherm.
export const todayISO = () => new Date().toLocaleDateString('sv-SE');

export function seasonOf(iso) {
  const [y, m] = (iso || todayISO()).split('-').map(Number);
  return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}
export const shiftSeason = (s, n) => { const y = Number(s.split('-')[0]) + n; return `${y}-${y + 1}`; };
export const seasonShort = (s) => s.replace('-', '/').replace(/\/20(\d\d)$/, '/$1');
export const seasonLabel = (s) => 'Seizoen ' + seasonShort(s);

// eerste zaterdag van september: daar begint de competitie meestal
export function seasonStartDate(s) {
  const y = Number(s.split('-')[0]);
  const d = new Date(Date.UTC(y, 8, 1));
  d.setUTCDate(1 + ((6 - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

// JO9-Wit → JO10: bij een nieuw seizoen schuift de leeftijdsgroep een jaar op
export function nextAgeGroup(name) {
  const m = /\b([JM]{0,2}O)(\d{1,2})\b/i.exec(name || '');
  return m ? m[1].toUpperCase() + (Number(m[2]) + 1) : null;
}
