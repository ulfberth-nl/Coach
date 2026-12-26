// Run: node tests/demo.test.mjs  (demoteam: verse installatie, plan, herstellen, weghalen, terugzetten)
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const store = await import('../js/store.js');
const M = await import('../js/match.js');
const { suggestKeeper } = await import('../js/screens/home.js').catch(() => ({ suggestKeeper: null }));

// verse installatie begint met het demoteam
{
  const s = store.getState();
  assert.equal(s.teams.length, 1);
  assert.ok(s.teams[0].demo, 'eerste team is het demoteam');
  assert.equal(s.teams[0].name, store.DEMO_NAME);
  assert.equal(s.teams[0].players.length, 9);
}

// het demoteam heeft een keeper, en per linie genoeg spelers voor 2-1-2
const team = store.demoTeam();
const ids = team.players.map((p) => p.id);
{
  const by = (l) => team.players.filter((p) => p.main === l).length;
  assert.equal(by('K'), 1);
  assert.ok(by('A') >= team.lines.A && by('M') >= team.lines.M && by('V') >= team.lines.V, 'genoeg spelers per linie');
  assert.ok(team.players.every((p) => p.kracht >= 60), 'geen lage cijfers voor internationals');
  assert.ok(team.players.every((p) => p.kracht % 12.5 === 0), 'kracht altijd op een van de 9 niveaus (label en groene kleur kloppen)');
  if (suggestKeeper) assert.equal(suggestKeeper(team, ids, {}), 'nl-pirmin', 'Pirmin wordt als keeper voorgesteld');
  const m = M.createMatch(team, { opponent: 'België', present: ids, keeperId: 'nl-pirmin' });
  assert.ok(m.plan && m.plan.steps.length, 'Autopilot maakt een plan');
  assert.equal(Object.keys(m.events[0].pos).length, team.lines.A + team.lines.M + team.lines.V);
}

// herstellen, weghalen en terugzetten
{
  const d = { teams: [store.demoTeam(), store.newTeam('Mijn team', false)], matches: [], currentMatchId: null };
  const demo = d.teams[0];
  d.activeTeamId = demo.id;
  d.teams[0].players[0].name = 'Anders';
  d.teams[0].periods = 4;
  d.matches.push({ id: 'm1', teamId: demo.id }, { id: 'm2', teamId: d.teams[1].id });
  d.currentMatchId = 'm1';
  store.resetDemo(d, demo.id);
  assert.equal(d.teams[0].id, demo.id, 'zelfde team');
  assert.equal(d.teams[0].players[0].name, 'Pirmin');
  assert.equal(d.teams[0].periods, store.newTeam('x', false).periods);
  assert.deepEqual(d.matches.map((m) => m.id), ['m2'], 'oefenwedstrijden weg, eigen wedstrijden blijven');
  assert.equal(d.currentMatchId, null);

  store.dropTeam(d, demo.id);
  assert.equal(d.teams.length, 1);
  assert.equal(d.activeTeamId, d.teams[0].id, 'naar het eigen team');
  store.addDemo(d);
  assert.equal(d.teams.length, 2);
  assert.ok(d.teams.find((t) => t.id === d.activeTeamId).demo, 'demoteam terug en actief');
  store.addDemo(d);
  assert.equal(d.teams.length, 2, 'niet dubbel');
}

// waar hij speelde (v0.47.29): tijd per vak telt op tot de tijd per linie
{
  const t = store.demoTeam();
  const pr = t.players.map((p) => p.id);
  const m = M.createMatch(t, { present: pr, keeperId: t.players.find((p) => p.main === 'K').id, priority: 'eerlijk' });
  const L = M.periodLen(t);
  M.startClock(m); M.pauseClock(m);
  for (let g = 0; g < 80; g++) { const grp = M.nextGroup(m, t); if (!grp.length) break; const T = grp[0].t; const p = Math.floor(T / L); while (m.clock.period < p) { m.clock.accum = L; M.endPeriod(m, t); } m.clock.accum = T - p * L; M.doPlannedMoment(m, t); }
  while (!m.finished) { m.clock.accum = L; M.endPeriod(m, t); }
  const s = M.summary(m, t);
  for (const id of pr) {
    const lt = s.lineTime[id], zt = s.zoneTime[id];
    const byLine = { A: 0, M: 0, V: 0, K: 0 };
    for (const z in zt) byLine[z === 'K' ? 'K' : z === 'LM' ? 'A' : z[0]] += zt[z];
    for (const k of ['A', 'M', 'V', 'K']) assert.ok(Math.abs(byLine[k] - lt[k]) < 0.01, 'vakken tellen op tot de linie: ' + id + ' ' + k);
  }
  assert.ok(Object.values(s.zoneTime).some((zt) => Object.keys(zt).some((z) => /[LR]$/.test(z) || z === 'LM')), 'kanten tellen mee');
  for (const id of pr) {
    const byZone = {};
    for (const k in s.zoneN[id]) { const z = k.replace(/\d+$/, ''); byZone[z] = (byZone[z] || 0) + s.zoneN[id][k]; assert.ok(/\d$/.test(k) && !/0$/.test(k), 'plekken bekend: ' + k); }
    for (const z in s.zoneTime[id]) assert.ok(Math.abs(byZone[z] - s.zoneTime[id][z]) < 0.01, 'zoneN telt op tot zoneTime: ' + z);
  }
  // iedereen eens op een andere plek: seizoenstijd per linie uit afgelopen wedstrijden
  m.date = store.todayISO ? store.todayISO() : new Date().toLocaleDateString('sv-SE');
  t.rules.spread = true;
  assert.equal(M.syncSeen([m], t), true, 'seizoenstijd gezet');
  const j = t.players.find((p) => p.main !== 'K').id;
  assert.ok(t.seen[j].A + t.seen[j].M + t.seen[j].V > 0, 'tijd per linie');
  assert.equal(M.syncSeen([m], t), false, 'tweede keer niets nieuws');
  t.rules.spread = false;
  assert.equal(M.syncSeen([m], t), true); assert.equal(t.seen, undefined, 'uit: weg');
}

// andere opstelling halverwege (2-1-2 → 2-2-1): elk stuk telt met het aantal plekken van dat moment (v0.47.30)
{
  const t = store.demoTeam();
  const pr = t.players.map((p) => p.id);
  const m = M.createMatch(t, { present: pr, keeperId: t.players.find((p) => p.main === 'K').id, priority: 'eerlijk' });
  const L = M.periodLen(t);
  M.startClock(m); M.pauseClock(m);
  m.clock.accum = Math.round(L / 2);
  const st = M.derive(m, t, M.gameTime(m, t)).state;
  const fw = Object.keys(st.pos).find((id) => st.pos[id] === 'V');
  assert.ok(M.changeFormation(m, t, fw, 'M'), 'opstelling gewisseld');
  while (!m.finished) { m.clock.accum = L; M.endPeriod(m, t); }
  const s = M.summary(m, t);
  const keys = new Set(); for (const id in s.zoneN) for (const k in s.zoneN[id]) keys.add(k);
  assert.ok(keys.has('VL2') && keys.has('VC1'), 'twee aanvallers en daarna één: ' + [...keys].join(' '));
  const { onPref, splitZN } = await import('../js/zones.js');
  const alone = Object.keys(s.zoneN).find((id) => s.zoneN[id].VC1);
  const zn = s.zoneN[alone]; let pref = 0, tot = 0;
  for (const k in zn) { const [z, n] = splitZN(k); tot += zn[k]; if (onPref('VC', z, n)) pref += zn[k]; }
  assert.ok(Math.abs(pref - tot) < 0.01, 'voorkeur midvoor: buitenplek bij twee aanvallers en midvoor bij één tellen allebei');
}

console.log('Demoteamtest geslaagd');
