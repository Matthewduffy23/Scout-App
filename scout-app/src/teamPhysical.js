// teamPhysical.js — per-team-season physical averages (item 4, league-style-v1):
// minutes-weighted across outfield players (350+ mins each) in physical.json.
// Team-per-season membership lives in player.allSeasonsSummary (team/league/
// mins per row) — NOT player.sh, which carries no team field. Built entirely
// client-side from data the app already loads (players + physicalData), same
// as every other cross-referenced physical feature this phase added.
import { PHYSICAL_METRICS, physicalFor, MIN_PHYSICAL_MINUTES, ATHLETIC_GRADE_METRIC_NAMES, LEAGUE_PHYSICAL_WEIGHTS, seasonBracket } from './physicalConfig';

// teams_final.json's league field has no trailing period ('England 1'); the
// player roster's allSeasonsSummary rows use the '.' format ('England 1.') —
// same mismatch TeamIndex.js's own normLeague() already handles, mirrored here
// so a team-season key always matches teams_final.json's own team+league keys.
export const normLeague = l => String(l || '').trim().replace(/\.$/, '').toLowerCase();

export const teamPhysicalKey = (team, league, season) => `${String(team).toLowerCase()}|${normLeague(league)}|${season}`;

// Mirrored from Pipeline\league_sets.py's NON_SCORING_LEAGUES (trailing-period
// convention, same as allSeasonsSummary rows — never imported, same reasoning
// physicalConfig.js/league_sets.py's own docstrings give for staying mirrored
// literals). A player's physical.json record is keyed by (id, season) only, not
// league — so a continental/cup row in allSeasonsSummary (same season as their
// real domestic one) would otherwise wrongly attribute real domestic minutes to
// e.g. "Champions League." as if it were a team with its own physical profile.
// Confirmed 2026-12-01: physical.json's own leagueAverages never does this
// (Sofascore's coverage is domestic-only already) — this fix is for the
// CLIENT-built team averages below, the only place the bug could occur.
const NON_SCORING_LEAGUES = new Set([
  'UEFA WC Qualifiers.', 'UEFA U21 Euros.', 'UEFA U19 Euros.', 'Asia WC Qualifiers.',
  'AFCON.', 'AFCON U20.', 'AFCON U17.', 'AFCON Qualifiers.', 'S.America Qualifiers.',
  'U20 World Cup.', 'U17 World Cup.', 'FIFA World Cup.',
  'UEFA Nations League A.', 'UEFA Nations League B.', 'UEFA Nations League C.', 'UEFA Nations League D.',
  'Conference League.', 'Conference League Qualifiers.', 'Europa League.',
  'Europa League Qualifiers.', 'Champions League.', 'Champions League Qualifiers.',
  'Asia Champions League.', 'Africa Champions League.', 'Africa Europa League.',
  'Copa Libertadores.', 'U20 Copa.', 'Club World Cup.', 'UEFA Youth League.',
]);

// 'Sprints p90' -> 'Sprints_p90' — ATHLETIC_GRADE_METRIC_NAMES' space-separated
// names resolved to physicalConfig.js's PHYSICAL_METRICS keys.
const gradeMetricKey = name => name.replace(/ /g, '_');

// Map key -> { team, league, season, players, metrics: {key: weightedAvgRaw} }.
// No athleticGrade field here any more (item 3) — a team's grade only ever
// comes from teamPhysicalRanks below, computed from these SAME metric values
// the table's bars already show, never a separate player-grade average that
// could silently disagree with them.
export function buildTeamPhysicalAverages(players, physicalData) {
  const buckets = new Map();
  if (!physicalData) return buckets;
  for (const p of (players || [])) {
    if (p.roleKey === 'GK') continue;
    for (const row of (p.allSeasonsSummary || [])) {
      if (!row.team || !row.l || !row.s) continue;
      if (NON_SCORING_LEAGUES.has(row.l)) continue;
      if (row.mins == null || row.mins < MIN_PHYSICAL_MINUTES) continue;
      const rec = physicalFor(physicalData, p.id, row.s);
      // athleticGrade==null means a thin league-season (build_physical.py's
      // own-league player-pool floor) — a team fielding only such players
      // gets no team physical average/grade at all, same as the player side.
      if (!rec || rec.athleticGrade == null) continue;
      const key = teamPhysicalKey(row.team, row.l, row.s);
      let b = buckets.get(key);
      if (!b) {
        b = { team: row.team, league: normLeague(row.l), season: row.s, weight: 0, sums: {}, players: 0 };
        for (const m of PHYSICAL_METRICS) b.sums[m.key] = 0;
        buckets.set(key, b);
      }
      b.players++;
      const w = row.mins;
      for (const m of PHYSICAL_METRICS) {
        const v = rec[m.key];
        if (v != null) { b.sums[m.key] += v * w; b[`w_${m.key}`] = (b[`w_${m.key}`] || 0) + w; }
      }
      b.weight += w;
    }
  }
  const out = new Map();
  for (const [key, b] of buckets) {
    const metrics = {};
    for (const m of PHYSICAL_METRICS) {
      const w = b[`w_${m.key}`] || 0;
      metrics[m.key] = w > 0 ? b.sums[m.key] / w : null;
    }
    out.set(key, { team: b.team, league: b.league, season: b.season, players: b.players, metrics });
  }
  return out;
}

// Live comparison pool for the Team Physical radar (item 2, 2026-12-02) —
// mirrors PlayerCard.js's physPool, but built entirely from
// teamPhysicalAverages (no physicalData needed): every other team-season's
// own already-computed raw metric average is a pool "member", the same role
// a player's own raw per-90 values play in PlayerCard's pool. `leagues` null/
// empty = no league filter (the "All leagues" pool); a Set of league names
// (any casing/period convention — normalized here) = that pool.
export function buildTeamPhysPool(teamPhysicalAverages, leagues, season) {
  if (!teamPhysicalAverages) return null;
  const bracket = seasonBracket(season);
  const wanted = leagues && leagues.size ? new Set([...leagues].map(normLeague)) : null;
  const raw = {}; for (const m of PHYSICAL_METRICS) raw[m.key] = [];
  let n = 0;
  for (const rec of teamPhysicalAverages.values()) {
    if (wanted && !wanted.has(rec.league)) continue;
    if (seasonBracket(rec.season) !== bracket) continue;
    n++;
    for (const m of PHYSICAL_METRICS) { const v = rec.metrics[m.key]; if (v != null) raw[m.key].push(v); }
  }
  return { raw, n };
}

// A benchmark league's own average TEAM (minutes-weighted across every team
// in that league+bracket) — same role physicalLeagueAvgFn plays for players'
// benchmark lines, just built from teamPhysicalAverages instead of
// physical.json's player-population leagueAverages.
export function teamLeagueAvgFn(teamPhysicalAverages, season) {
  return (league, key) => {
    if (!teamPhysicalAverages) return null;
    const bracket = seasonBracket(season);
    const want = normLeague(league);
    let sum = 0, n = 0;
    for (const rec of teamPhysicalAverages.values()) {
      if (rec.league !== want || seasonBracket(rec.season) !== bracket) continue;
      const v = rec.metrics[key];
      if (v != null) { sum += v; n++; }
    }
    return n ? sum / n : null;
  };
}

function robustZ(vals, v) {
  const n = vals.length;
  if (n < 4 || v == null) return null;
  const sorted = [...vals].sort((a, b) => a - b);
  const median = sorted[Math.floor(n / 2)];
  const absDev = vals.map(x => Math.abs(x - median)).sort((a, b) => a - b);
  const mad = absDev[Math.floor(n / 2)] * 1.4826;
  let z;
  if (mad > 0) z = (v - median) / mad;
  else {
    const mean = vals.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    z = sd > 0 ? (v - mean) / sd : 0;
  }
  return Math.max(0, Math.min(100, 50 + z * 15));
}

// Simple physical-style labels per team-season vs their own league+season —
// same idea as the player-level running archetypes (physicalConfig.js),
// first-match-wins, a plain "Balanced" fallback. Thresholds tuned against
// the real distribution (2,380 team-seasons, checked in-browser against
// physical.json + the real roster — see the build/test report), landing at:
// High Intensity 19.0%, High Volume 18.2%, Low Running 16.4%, Quick Side
// 9.5%, Balanced (fallback) 36.8% — the four non-fallback labels all inside
// the 5-20% target.
export function teamPhysicalStyleLabel(rank) {
  if (!rank) return null;
  const p = key => rank[key]?.pct;
  const hsr = p('HSR_m_p90'), hiPct = p('High_intensity_%'), dist = p('Distance_km_p90'),
    run = p('Running_m_p90'), sprints = p('Sprints_p90'), top = p('Top_speed_kmh');
  if ([hsr, hiPct, dist, run, sprints, top].some(v => v == null)) return null;
  if (hiPct >= 76 && hsr >= 70) return 'High Intensity';
  if (dist >= 70 && run >= 63) return 'High Volume';
  if (top >= 65 && sprints >= 55) return 'Quick Side';
  if (dist < 28 && run < 28) return 'Low Running';
  return 'Balanced';
}

// Map key -> { [metricKey]: { pct, z }, athleticGrade: { pct } } — vs other
// teams in the same group, same robust z convention as everywhere else
// physical. `pool` picks the group: 'own' (default) groups by league+season,
// matching teams_final.json's own league-relative convention everywhere
// else; 'all' groups by season alone, across every league (the team-level
// equivalent of the player Pool switch's all-leagues cohort).
//
// athleticGrade (item 3) is a genuine two-pass composite, not a re-ranked
// average of player grades: each team's percentile on the 7 Athletic Grade
// metrics (the SAME percentiles the table's bars show) is combined with
// LEAGUE_PHYSICAL_WEIGHTS (a team is a mini-league, so it's weighted like one
// — not GRADE_WEIGHTS.default, which is a player weighting with no position
// group to anchor it), then that weighted composite is itself percentile-
// ranked (0-99) within the same group — exactly build_physical.py's own
// player-level two-pass method, one level up. This is why the grade now
// always matches the bars: both read the identical per-metric percentiles
// computed in the loop below.
// .z (item 2a, pending-dec release) is a SEPARATE, non-re-ranked composite —
// a weighted AVERAGE of the per-metric z fields below (already on the
// 50+z*15 scale via robustZ), same convention as physicalConfig.js's
// physicalZGrade() for players: continuous, not compressed into a 0-99 rank.
export function teamPhysicalRanks(teamAverages, pool = 'own') {
  // 'all' groups by season BRACKET (item 8), not the raw season string — a
  // calendar-year league's team-season ('2026') and a split-year league's
  // ('2026-27') are the same real period, so an all-leagues pool that kept
  // them apart silently excluded every calendar-year team from any
  // split-year team's comparison (and vice versa). 'own' stays on the raw
  // season — it already groups by league too, and no single league mixes
  // conventions within itself.
  const groups = new Map();
  for (const rec of teamAverages.values()) {
    const gk = pool === 'all' ? seasonBracket(rec.season) : `${rec.league}|${rec.season}`;
    if (!groups.has(gk)) groups.set(gk, []);
    groups.get(gk).push(rec);
  }
  const metricKeys = PHYSICAL_METRICS.map(m => m.key);
  const weights = LEAGUE_PHYSICAL_WEIGHTS;
  const out = new Map();
  for (const [, recs] of groups) {
    const pctByTeam = new Map(); // mapKey -> {metricKey: pct}
    for (const key of metricKeys) {
      const vals = recs.map(r => r.metrics[key]).filter(v => v != null);
      if (!vals.length) continue;
      for (const r of recs) {
        const v = r.metrics[key];
        if (v == null) continue;
        const pct = Math.round(vals.filter(x => x <= v).length / vals.length * 100);
        const z = robustZ(vals, v);
        const mapKey = teamPhysicalKey(r.team, r.league, r.season);
        if (!out.has(mapKey)) out.set(mapKey, {});
        out.get(mapKey)[key] = { pct, z: z != null ? Math.round(z) : null };
        if (!pctByTeam.has(mapKey)) pctByTeam.set(mapKey, {});
        pctByTeam.get(mapKey)[key] = pct;
      }
    }
    // Composite (weighted average of the 7 grade metrics' percentiles) per team,
    // plus a separate weighted average of the same metrics' z fields (not
    // re-ranked — see the z comment above).
    const composites = []; // [{mapKey, composite}]
    const zGradeByKey = new Map();
    for (const r of recs) {
      const mapKey = teamPhysicalKey(r.team, r.league, r.season);
      const pcts = pctByTeam.get(mapKey);
      const rz = out.get(mapKey);
      if (!pcts || !rz) continue;
      let sum = 0, totalW = 0, zSum = 0, zTotalW = 0;
      for (const name of ATHLETIC_GRADE_METRIC_NAMES) {
        const key = gradeMetricKey(name);
        if (pcts[key] != null) { sum += pcts[key] * weights[name]; totalW += weights[name]; }
        if (rz[key]?.z != null) { zSum += rz[key].z * weights[name]; zTotalW += weights[name]; }
      }
      if (totalW > 0) composites.push({ mapKey, composite: sum / totalW });
      if (zTotalW > 0) zGradeByKey.set(mapKey, Math.round((zSum / zTotalW) * 10) / 10);
    }
    const compVals = composites.map(c => c.composite);
    for (const { mapKey, composite } of composites) {
      const gradePct = Math.round(compVals.filter(c => c <= composite).length / compVals.length * 99);
      if (!out.has(mapKey)) out.set(mapKey, {});
      out.get(mapKey).athleticGrade = { pct: gradePct, z: zGradeByKey.get(mapKey) ?? null };
    }
  }
  return out;
}
