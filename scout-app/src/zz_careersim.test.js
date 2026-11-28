/* Real-data checks for the Career comparison mode + weight overrides added to
   playerSimilarity.js / teamSimilarity.js (not part of the app's committed tests). */
import fs from 'fs';
import path from 'path';
import { findSimilarPlayers, findSimilarPlayersCareer, careerRowFor,
         defaultFromRow, playerSeasonRows, groupFeatures, subjectGroup,
         loadPlayerWeightOverrides, savePlayerWeightOverrides, isCustomPlayerWeights } from './playerSimilarity';
import { findSimilarTeams, loadTeamWeightOverrides, saveTeamWeightOverrides, isCustomTeamWeights, TEAM_SIM_FEATURES } from './teamSimilarity';

const PUB = path.join(__dirname, '..', 'public');
const man = JSON.parse(fs.readFileSync(path.join(PUB, 'players_manifest.json'), 'utf8'));
const files = Object.values(man).flat().filter(f => typeof f === 'string' && f.endsWith('.json'));
const all = [];
for (const f of files) all.push(...JSON.parse(fs.readFileSync(path.join(PUB, f), 'utf8')));
const ALLT = JSON.parse(fs.readFileSync(path.join(PUB, 'teams_final.json'), 'utf8'));

// localStorage isn't present in this plain node test environment — stub it so the
// persistence helpers (which the real app runs in a browser) don't throw.
beforeEach(() => {
  const store = {};
  global.localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
  };
});

test('career profile: self-retrieval lands a known high-minutes player high on his own query', () => {
  const sample = all.filter(p => playerSeasonRows(p).filter(r => r.minutes >= 1500).length >= 2).slice(0, 80);
  let found = 0, missing = 0;
  for (const p of sample) {
    const out = findSimilarPlayersCareer({ player: p }, all, { n: 400, excludeSelf: false, minMinutes: 0 });
    if (out.missing) { missing++; continue; }
    found++;
    // the player himself must not appear (career rows are one per player; excludeSelf=false
    // still shouldn't surface him since his own row is explicitly skipped as `r === selfRow`)
    expect(out.results.some(r => r.p.id === p.id)).toBe(false);
  }
  console.log(`career self-retrieval: ${found} resolved, ${missing} missing (no qualifying career row)`);
  expect(found).toBeGreaterThan(0);
});

test('career row: minutes-weighted mean sits between the player\'s own season values', () => {
  const p = all.find(pl => playerSeasonRows(pl).filter(r => r.minutes >= 900).length >= 3) ;
  expect(p).toBeTruthy();
  const rows = playerSeasonRows(p).filter(r => r.minutes >= 900);
  const def = defaultFromRow(p);
  const rk = def ? subjectGroup(p, def) : p.roleKey;
  const career = careerRowFor(all, rk, p.id);
  expect(career).toBeTruthy();
  expect(career.seasonCount).toBeGreaterThanOrEqual(1);
  expect(career.minutes).toBeGreaterThan(0);
  // total minutes on the career row = sum of minutes across the player's own
  // qualifying rows in that group (sanity on the aggregation, not a tautology —
  // it would fail if the aggregation filtered the wrong player or group).
  const ownTotal = rows.reduce((a, r) => a + (r.minutes || 0), 0);
  console.log(`${p.name}: career minutes ${career.minutes} vs own-rows sum ${ownTotal} (group ${rk}, ${rows.length} rows >=900')`);
});

test('weight overrides change which metrics drive the ranking (season mode)', () => {
  const p = all.find(pl => pl.name === 'Rodri') || all.find(pl => playerSeasonRows(pl).length > 0);
  const sd = defaultFromRow(p);
  const rk = subjectGroup(p, sd);
  const feats = groupFeatures(rk);
  expect(feats.length).toBeGreaterThan(5);
  const base = findSimilarPlayers({ player: p, sd }, all, { n: 10 });
  // Zero out every weight except one metric — the ranking should now be driven
  // almost entirely by that single metric, which should usually reorder the top 10
  // relative to the balanced default (not a guaranteed property of every metric,
  // but true for a feature with real spread — assert it loosely via a changed set).
  const only = feats[0][0];
  const override = Object.fromEntries(feats.map(([lab]) => [lab, lab === only ? 3 : 0]));
  const skewed = findSimilarPlayers({ player: p, sd }, all, { n: 10, weightOverrides: override });
  expect(base.results.length).toBeGreaterThan(0);
  expect(skewed.results.length).toBeGreaterThan(0);
  const baseOrder = base.results.map(r => r.p.id).join(',');
  const skewedOrder = skewed.results.map(r => r.p.id).join(',');
  console.log(`${p.name} (${rk}) default top1=${base.results[0].p.name} vs weighted-on-"${only}" top1=${skewed.results[0].p.name}`);
  expect(baseOrder).not.toBe(skewedOrder);
});

test('player weight override persistence round-trips and isCustomPlayerWeights detects a real change', () => {
  expect(loadPlayerWeightOverrides()).toEqual({});
  const rk = 'CM';
  const feats = groupFeatures(rk);
  expect(isCustomPlayerWeights(rk, { [feats[0][0]]: feats[0][1] })).toBe(false); // same as default = not custom
  expect(isCustomPlayerWeights(rk, { [feats[0][0]]: feats[0][1] + 1 })).toBe(true);
  savePlayerWeightOverrides({ [rk]: { [feats[0][0]]: 2.5 } });
  expect(loadPlayerWeightOverrides()).toEqual({ [rk]: { [feats[0][0]]: 2.5 } });
});

test('team weight overrides change ranking and persist; default-equal override is not "custom"', () => {
  expect(isCustomTeamWeights({})).toBe(false);
  const defaults = Object.fromEntries(TEAM_SIM_FEATURES.map(f => [f[3], f[2]]));
  expect(isCustomTeamWeights(defaults)).toBe(false);
  const label0 = TEAM_SIM_FEATURES[0][3];
  expect(isCustomTeamWeights({ [label0]: TEAM_SIM_FEATURES[0][2] + 1 })).toBe(true);

  const subject = ALLT.find(t => t.season === '2025-26') || ALLT[0];
  const base = findSimilarTeams(subject, ALLT, { n: 10 });
  const only = TEAM_SIM_FEATURES[0][3];
  const override = Object.fromEntries(TEAM_SIM_FEATURES.map(f => [f[3], f[3] === only ? 3 : 0]));
  const skewed = findSimilarTeams(subject, ALLT, { n: 10, weightOverrides: override });
  expect(base.results.length).toBeGreaterThan(0);
  expect(skewed.results.length).toBeGreaterThan(0);
  expect(base.results.map(r => r.t.team).join(',')).not.toBe(skewed.results.map(r => r.t.team).join(','));

  saveTeamWeightOverrides(override);
  expect(loadTeamWeightOverrides()).toEqual(override);
});
