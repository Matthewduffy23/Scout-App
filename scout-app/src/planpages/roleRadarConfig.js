// roleRadarConfig.js — 1:1 port of CLUB-ALL-IN/app.py's "Role Requirements &
// Team Style" section (_RR_TEAM_COLS + _rr_get_cfg's per-position composite
// metrics) onto this app's own data shape. Streamlit reads raw Wyscout columns
// directly off a CSV; this app instead pre-aggregates each player's metrics
// into per-season `g.A/D/P` groups keyed by short display labels
// (playerSimilarity.js's METRIC_TO_LABEL) — so every raw column name below is
// translated to this app's label once, then looked up via `findRaw`. Where a
// raw column has no equivalent label in this app's data (flagged inline), the
// composite drops that term rather than guessing a substitute column.
import { posToRk } from '../constants';
import { rawMetric } from '../TeamReport';
import { currentSquadFor } from '../SquadDepth';
import { latestSeasonDetail, hasMetrics } from '../constants';

const dropPeriod = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();

// Pool percentile — identical rule to TeamReport.js's radarPercentiles /
// team_hq.py's team_pct: (s<=v).mean()*100, flipped (not complemented) for
// inverted metrics.
export function poolPercentile(value, pool, invert = false) {
  const vals = pool.filter(x => typeof x === 'number' && isFinite(x));
  if (value == null || !isFinite(value) || vals.length < 2) return 50;
  const count = invert ? vals.filter(x => x >= value).length : vals.filter(x => x <= value).length;
  return Math.max(0, Math.min(100, (count / vals.length) * 100));
}

// ─── Team style side (CLUB-ALL-IN's _RR_TEAM_COLS) — plain team metricGroups
// fields via rawMetric, same percentile pool as the Performance radar (own
// league + season). cb/fb/gk share one shape; cm/attack/cf share another.
export const TEAM_STYLE_COLS = {
  CB:  [['Possession', 'Possession', 'Possession', false], ['Passes', 'Possession', 'Passes', false], ['Long Balls', 'Possession', 'Long Passes', false], ['xGA', 'Defence', 'xG Against', true], ['Goals vs', 'Defence', 'Goals Against', true]],
  FB:  [['Possession', 'Possession', 'Possession', false], ['Passes', 'Possession', 'Passes', false], ['Pressing', 'Pressing', 'PPDA', true], ['Long Balls', 'Possession', 'Long Passes', false], ['xGA', 'Defence', 'xG Against', true]],
  CM:  [['Possession', 'Possession', 'Possession', false], ['Passes', 'Possession', 'Passes', false], ['Pressing', 'Pressing', 'PPDA', true], ['Long Balls', 'Possession', 'Long Passes', false], ['Passes F3rd', 'Possession', 'Passes to Final 3rd', false]],
  ATT: [['Possession', 'Possession', 'Possession', false], ['Passes', 'Possession', 'Passes', false], ['Pressing', 'Pressing', 'PPDA', true], ['Long Balls', 'Possession', 'Long Passes', false], ['xG', 'Attack', 'xG', false]],
  CF:  [['Possession', 'Possession', 'Possession', false], ['Passes', 'Possession', 'Passes', false], ['Pressing', 'Pressing', 'PPDA', true], ['Long Balls', 'Possession', 'Long Passes', false], ['xG', 'Attack', 'xG', false]],
  GK:  [['Possession', 'Possession', 'Possession', false], ['Passes', 'Possession', 'Passes', false], ['Long Balls', 'Possession', 'Long Passes', false], ['xGA', 'Defence', 'xG Against', true], ['Goals vs', 'Defence', 'Goals Against', true]],
};

export function teamStyleRadarData(team, allTeams, roleGroup) {
  const cols = TEAM_STYLE_COLS[roleGroup] || TEAM_STYLE_COLS.CM;
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  return cols.map(([label, group, name, invert]) => {
    const v = rawMetric(team, group, name);
    const vals = pool.map(t => rawMetric(t, group, name)).filter(x => x != null);
    return { label, pct: poolPercentile(v, vals, invert) };
  });
}

// ─── Role demand side — per-position composite metrics, player data ───────
function findRaw(sd, label) {
  if (!sd || !sd.g) return null;
  for (const k of ['A', 'D', 'P']) {
    const rows = sd.g[k] || [];
    const hit = rows.find(r => Array.isArray(r) && r[0] === label);
    if (hit) { const v = Number(hit[2]); return isFinite(v) ? v : null; }
  }
  return null;
}
const safeDiv = (num, den) => (num == null || den == null || den === 0) ? null : num / den;
const sum = (...vals) => {
  const present = vals.filter(v => v != null && isFinite(v));
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
};
const avg = (...vals) => {
  const present = vals.filter(v => v != null && isFinite(v));
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
};

// Each entry: { title, aggLabels: [...display order], compute(sd) -> {label: value} }
export const ROLE_CFG = {
  CB: {
    title: 'Centre Backs',
    aggLabels: ['Pass Volume', 'Pass Verticality', 'Progression Volume', 'Defensive Volume', 'Positional Demand', 'Aerial Volume'],
    compute(sd) {
      const passes = findRaw(sd, 'Passes'), fwd = findRaw(sd, 'Forward Passes');
      return {
        'Pass Volume': passes,
        'Pass Verticality': safeDiv(fwd, passes),
        'Progression Volume': sum(findRaw(sd, 'Progressive Passes'), findRaw(sd, 'Progressive Runs')),
        'Defensive Volume': findRaw(sd, 'Defensive Duels'),
        'Positional Demand': sum(findRaw(sd, 'PAdj Interceptions'), findRaw(sd, 'Shots Blocked')),
        'Aerial Volume': findRaw(sd, 'Aerial Duels'),
      };
    },
  },
  FB: {
    title: 'Fullbacks',
    // CLUB-ALL-IN's "Attacking Contribution" also weighs Shots p90 — FB's
    // label set here has no Shots entry, so that term is dropped and the
    // remaining four are re-weighted to still sum to 1.
    aggLabels: ['Pass Volume', 'Pass Verticality', 'Progression Volume', 'Ball Carrying', 'Attacking Contribution', 'Defensive Volume', 'Retention'],
    compute(sd) {
      const passes = findRaw(sd, 'Passes'), fwd = findRaw(sd, 'Forward Passes');
      const xA = findRaw(sd, 'xA'), crosses = findRaw(sd, 'Crosses'), tib = findRaw(sd, 'Touches in Box'), ppa = findRaw(sd, 'Passes to Box');
      const atkTerms = [xA != null ? xA * 0.45 : null, crosses != null ? crosses * 0.22 : null, tib != null ? tib * 0.22 : null, ppa != null ? ppa * 0.11 : null];
      return {
        'Pass Volume': passes,
        'Pass Verticality': safeDiv(fwd, passes),
        'Progression Volume': sum(findRaw(sd, 'Progressive Passes'), findRaw(sd, 'Progressive Runs')),
        'Ball Carrying': sum(findRaw(sd, 'Dribbles') != null ? findRaw(sd, 'Dribbles') * 0.6 : null, findRaw(sd, 'Progressive Runs') != null ? findRaw(sd, 'Progressive Runs') * 0.4 : null),
        'Attacking Contribution': sum(...atkTerms),
        'Defensive Volume': avg(findRaw(sd, 'Defensive Duels'), findRaw(sd, 'PAdj Interceptions'), findRaw(sd, 'Aerial Duels')),
        'Retention': findRaw(sd, 'Pass %'),
      };
    },
  },
  CM: {
    title: 'Central Midfielders',
    aggLabels: ['Pass Volume', 'Pass Verticality', 'Progression Volume', 'Defensive Volume', 'Interception Volume', 'Retention'],
    compute(sd) {
      const passes = findRaw(sd, 'Passes'), fwd = findRaw(sd, 'Forward Passes');
      return {
        'Pass Volume': passes,
        'Pass Verticality': safeDiv(fwd, passes),
        'Progression Volume': sum(findRaw(sd, 'Progressive Passes'), findRaw(sd, 'Progressive Runs')),
        'Defensive Volume': findRaw(sd, 'Defensive Duels'),
        'Interception Volume': findRaw(sd, 'PAdj Interceptions'),
        'Retention': findRaw(sd, 'Pass %'),
      };
    },
  },
  ATT: {
    title: 'Attackers',
    aggLabels: ['Retention Style', 'Goal Threat', 'Creativity Threat', 'Passing Volume', 'Deeper Playmaking', 'Ball Carrying'],
    compute(sd) {
      return {
        'Retention Style': findRaw(sd, 'Pass %'),
        'Goal Threat': sum(findRaw(sd, 'xG') != null ? findRaw(sd, 'xG') * 0.44 : null, findRaw(sd, 'Goals: Non-Penalty') != null ? findRaw(sd, 'Goals: Non-Penalty') * 0.44 : null, findRaw(sd, 'Touches in Box') != null ? findRaw(sd, 'Touches in Box') * 0.22 : null),
        'Creativity Threat': sum(findRaw(sd, 'xA') != null ? findRaw(sd, 'xA') * 0.65 : null, findRaw(sd, 'Passes to Box') != null ? findRaw(sd, 'Passes to Box') * 0.35 : null),
        'Passing Volume': findRaw(sd, 'Passes'),
        'Deeper Playmaking': avg(findRaw(sd, 'Progressive Passes'), findRaw(sd, 'Passes to F3rd')),
        'Ball Carrying': sum(findRaw(sd, 'Dribbles') != null ? findRaw(sd, 'Dribbles') * 0.6 : null, findRaw(sd, 'Progressive Runs') != null ? findRaw(sd, 'Progressive Runs') * 0.4 : null),
      };
    },
  },
  CF: {
    title: 'Strikers',
    aggLabels: ['Opportunities', 'Ball Carrying', 'Aerial Requirement', 'Passing Volume', 'Goal Output', 'Retention'],
    compute(sd) {
      const aerialDuels = findRaw(sd, 'Aerial Duels'), aerialPct = findRaw(sd, 'Aerial Duel %');
      return {
        'Opportunities': sum(findRaw(sd, 'Touches in Box') != null ? findRaw(sd, 'Touches in Box') * 0.7 : null, findRaw(sd, 'xG') != null ? findRaw(sd, 'xG') * 0.3 : null),
        'Ball Carrying': sum(findRaw(sd, 'Dribbles') != null ? findRaw(sd, 'Dribbles') * 0.65 : null, findRaw(sd, 'Progressive Runs') != null ? findRaw(sd, 'Progressive Runs') * 0.35 : null),
        'Aerial Requirement': (aerialDuels != null && aerialPct != null) ? aerialDuels * (aerialPct / 100) : null,
        'Passing Volume': findRaw(sd, 'Passes'),
        'Goal Output': findRaw(sd, 'Goals: Non-Penalty'),
        'Retention': findRaw(sd, 'Pass %'),
      };
    },
  },
  GK: {
    title: 'Goalkeepers',
    aggLabels: ['Retention', 'Shots Faced', 'Sweeping', 'Short Pass Volume', 'Long Pass Volume'],
    compute(sd) {
      return {
        'Retention': sum(findRaw(sd, 'Pass %') != null ? findRaw(sd, 'Pass %') * 0.7 : null, findRaw(sd, 'Long Pass %') != null ? findRaw(sd, 'Long Pass %') * 0.3 : null),
        'Shots Faced': findRaw(sd, 'Shots Against'),
        'Sweeping': findRaw(sd, 'Exits'),
        'Short Pass Volume': findRaw(sd, 'Passes'),
        'Long Pass Volume': findRaw(sd, 'Long Passes'),
      };
    },
  },
};
const MIN_MINUTES_SENIOR = 450;

// Mean of a composite metric across a team's own eligible players at this
// position group — CLUB-ALL-IN's _rr_compute_role_pcts_team.
function teamRoleAverages(players, team, roleGroup) {
  const cfg = ROLE_CFG[roleGroup];
  if (!cfg) return null;
  const squad = currentSquadFor(players, team).filter(p => posToRk(p.position) === roleGroup);
  const rows = squad
    .map(p => latestSeasonDetail(p))
    .filter(sd => sd && (Number(sd.minutes) || 0) >= MIN_MINUTES_SENIOR)
    .map(sd => cfg.compute(sd));
  if (!rows.length) return null;
  const out = {};
  cfg.aggLabels.forEach(label => { out[label] = avg(...rows.map(r => r[label])); });
  return out;
}

// Percentile of this team's role average against every other team in the
// same league with eligible players at that position — CLUB-ALL-IN's pool.
export function roleDemandRadarData(team, allTeams, players, roleGroup) {
  const cfg = ROLE_CFG[roleGroup];
  if (!cfg) return [];
  const peers = (allTeams || []).filter(t => dropPeriod(t.league) === dropPeriod(team.league) && String(t.season) === String(team.season));
  const teamAvgs = peers.map(t => ({ team: t, avgs: teamRoleAverages(players, t, roleGroup) })).filter(x => x.avgs);
  const mine = teamAvgs.find(x => String(x.team.team).toLowerCase() === String(team.team).toLowerCase());
  if (!mine) return cfg.aggLabels.map(label => ({ label, pct: 50 }));
  return cfg.aggLabels.map(label => {
    const vals = teamAvgs.map(x => x.avgs[label]).filter(v => v != null);
    return { label, pct: poolPercentile(mine.avgs[label], vals, false) };
  });
}

// ─── Role demand side, "Player" source — one specific player's own composite
// metric values (same per-position formulas as teamRoleAverages above),
// percentiled against every other player in the same position group, league
// and season (the same eligibility floor, MIN_MINUTES_SENIOR, as the team
// side) — the ROLE DEMAND half's alternative to the team-average source.
// `season` (optional, a key into player.seasonsDetail — e.g. "2021-22") lets
// the ROLE DEMAND half show a specific past season's percentiles instead of
// the player's latest; the pool is matched to that SAME season (so an old
// season is compared fairly against the league as it was then), not every
// pool player's own current one.
export function rolePlayerRadarData(player, players, roleGroup, season) {
  const cfg = ROLE_CFG[roleGroup];
  if (!cfg || !player) return [];
  const sd = season ? (player.seasonsDetail || {})[season] : latestSeasonDetail(player);
  if (!sd) return cfg.aggLabels.map(label => ({ label, pct: 50 }));
  const mine = cfg.compute(sd);
  const pool = (players || []).filter(p => posToRk(p.position) === roleGroup);
  const rows = pool
    .map(p => (season ? (p.seasonsDetail || {})[season] : latestSeasonDetail(p)))
    .filter(s => s && hasMetrics(s) && dropPeriod(s.league) === dropPeriod(sd.league) && (Number(s.minutes) || 0) >= MIN_MINUTES_SENIOR)
    .map(s => cfg.compute(s));
  return cfg.aggLabels.map(label => {
    const vals = rows.map(r => r[label]).filter(v => v != null);
    return { label, pct: poolPercentile(mine[label], vals, false) };
  });
}

export const ROLE_GROUPS = ['CB', 'FB', 'CM', 'ATT', 'CF', 'GK'];
export const ROLE_GROUP_LABELS = { CB: 'Centre Back', FB: 'Full Back', CM: 'Central Midfielder', ATT: 'Winger / AM', CF: 'Striker', GK: 'Goalkeeper' };
