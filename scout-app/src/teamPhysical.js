// teamPhysical.js — per-team-season physical averages (item 4, league-style-v1):
// minutes-weighted across outfield players (350+ mins each) in physical.json.
// Team-per-season membership lives in player.allSeasonsSummary (team/league/
// mins per row) — NOT player.sh, which carries no team field. Built entirely
// client-side from data the app already loads (players + physicalData), same
// as every other cross-referenced physical feature this phase added.
import { PHYSICAL_METRICS, physicalFor, MIN_PHYSICAL_MINUTES } from './physicalConfig';

// teams_final.json's league field has no trailing period ('England 1'); the
// player roster's allSeasonsSummary rows use the '.' format ('England 1.') —
// same mismatch TeamIndex.js's own normLeague() already handles, mirrored here
// so a team-season key always matches teams_final.json's own team+league keys.
export const normLeague = l => String(l || '').trim().replace(/\.$/, '').toLowerCase();

export const teamPhysicalKey = (team, league, season) => `${String(team).toLowerCase()}|${normLeague(league)}|${season}`;

// Map key -> { team, league, season, players, metrics: {key: weightedAvgRaw}, athleticGrade }
export function buildTeamPhysicalAverages(players, physicalData) {
  const buckets = new Map();
  if (!physicalData) return buckets;
  for (const p of (players || [])) {
    if (p.roleKey === 'GK') continue;
    for (const row of (p.allSeasonsSummary || [])) {
      if (!row.team || !row.l || !row.s) continue;
      if (row.mins == null || row.mins < MIN_PHYSICAL_MINUTES) continue;
      const rec = physicalFor(physicalData, p.id, row.s);
      if (!rec) continue;
      const key = teamPhysicalKey(row.team, row.l, row.s);
      let b = buckets.get(key);
      if (!b) {
        b = { team: row.team, league: normLeague(row.l), season: row.s, weight: 0, sums: {}, gradeSum: 0, gradeWeight: 0, players: 0 };
        for (const m of PHYSICAL_METRICS) b.sums[m.key] = 0;
        buckets.set(key, b);
      }
      b.players++;
      const w = row.mins;
      for (const m of PHYSICAL_METRICS) {
        const v = rec[m.key];
        if (v != null) { b.sums[m.key] += v * w; b[`w_${m.key}`] = (b[`w_${m.key}`] || 0) + w; }
      }
      if (rec.athleticGrade != null) { b.gradeSum += rec.athleticGrade * w; b.gradeWeight += w; }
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
    out.set(key, {
      team: b.team, league: b.league, season: b.season, players: b.players,
      metrics, athleticGrade: b.gradeWeight > 0 ? b.gradeSum / b.gradeWeight : null,
    });
  }
  return out;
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

// Map key -> { [metricKey or 'athleticGrade']: { pct, z } } — vs other teams in
// the same league+season, same robust z convention as everywhere else physical.
export function teamPhysicalRanks(teamAverages) {
  const groups = new Map();
  for (const rec of teamAverages.values()) {
    const gk = `${rec.league}|${rec.season}`;
    if (!groups.has(gk)) groups.set(gk, []);
    groups.get(gk).push(rec);
  }
  const allKeys = [...PHYSICAL_METRICS.map(m => m.key), 'athleticGrade'];
  const out = new Map();
  for (const [, recs] of groups) {
    for (const key of allKeys) {
      const vals = recs.map(r => (key === 'athleticGrade' ? r.athleticGrade : r.metrics[key])).filter(v => v != null);
      if (!vals.length) continue;
      for (const r of recs) {
        const v = key === 'athleticGrade' ? r.athleticGrade : r.metrics[key];
        if (v == null) continue;
        const pct = Math.round(vals.filter(x => x <= v).length / vals.length * 100);
        const z = robustZ(vals, v);
        const mapKey = teamPhysicalKey(r.team, r.league, r.season);
        if (!out.has(mapKey)) out.set(mapKey, {});
        out.get(mapKey)[key] = { pct, z: z != null ? Math.round(z) : null };
      }
    }
  }
  return out;
}
