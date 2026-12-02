import React, { useMemo, useCallback, useRef, useState } from 'react';
import { ScatterView } from './ScatterChart';
import { TEAM_SCORE_STEPS, TEAM_SCORE_LOW, teamScoreColor, LEAGUE_STRENGTHS, ALL_LEAGUES } from './constants';
import { teamCrest } from './cardAssets';
import { buildTeamSeasonMetrics, teamSeasonMetricsFor } from './teamSeasonMetrics';
import { teamPhysicalKey, teamPhysicalStyleLabel } from './teamPhysical';

// Same league-name normalization TeamIndex.js's own toDotLeague() uses
// (not imported from there — importing TeamIndex.js here would be
// circular, since TeamIndex.js renders TeamScatter).
const normLg = l => String(l || '').trim().replace(/\.$/, '').toLowerCase();
const NORM_TO_DOT = {};
for (const l of ALL_LEAGUES) NORM_TO_DOT[normLg(l)] = l;
const toDotLeague = l => NORM_TO_DOT[normLg(l)] || l;

// Team Index scatter chart: the shared ScatterView (same engine as the player
// chart) with team axes, colours, tooltip and group conditions. Results are per
// match, not season totals — calendar leagues and part-seasons have played
// different numbers of games, so totals would bury them.

const money = v => v >= 1e6 ? `£${(v/1e6).toFixed(1)}m` : `£${Math.round(v/1e3)}k`;
const perMatch = (t, k) => (t[k] != null && t.matches > 0 ? t[k] / t.matches : null);

// Match metrics stored on each team row as metricGroups[group] = [[name, pct, raw], ...].
const TEAM_METRICS = {
  Attack: ['xG', 'Goals Scored', 'Shots', 'Shooting %', 'Touches in Box', 'Crosses'],
  Defence: ['xG Against', 'Goals Against', 'Shots Against', 'PPDA', 'Aerial Duels', 'Aerial Duel Success %', 'Defensive Duels', 'Defensive Duel Win %'],
  Possession: ['Possession', 'Passes', 'Passing Accuracy %', 'Progressive Passes', 'Progressive Runs', 'Passes to Final 3rd', 'Long Passes', 'Long Passing %', 'Dribbles'],
};
// Lower is better — and their stored percentiles are already flipped (high pct = fewer
// goals against / more intense pressing), checked against the data.
const TEAM_LOWER_BETTER = new Set(['Defence:xG Against', 'Defence:Goals Against', 'Defence:Shots Against', 'Defence:PPDA']);

const metricOf = (t, group, name, mode) => {
  const row = (t.metricGroups?.[group] || []).find(m => m[0] === name);
  if (!row) return null;
  const v = mode === 'pct' ? row[1] : parseFloat(row[2]);
  return Number.isFinite(v) ? v : null;
};

const TEAM_SCORE_BUCKETS = [
  ...TEAM_SCORE_STEPS.map((s, i) => ({ key: 't' + s.min, color: s.color, label: `${s.min}${i ? '–' + TEAM_SCORE_STEPS[i - 1].min : '+'}` })),
  { key: 'tlow', color: TEAM_SCORE_LOW, label: `Below ${TEAM_SCORE_STEPS[TEAM_SCORE_STEPS.length - 1].min}` },
];
const teamBucket = v => { const s = TEAM_SCORE_STEPS.find(t => v >= t.min); return s ? 't' + s.min : 'tlow'; };

const TEAM_GROUPS = [
  { key: 'league', label: 'League', kind: 'choice', valueOf: t => t.league || '', labelOf: v => v },
  { key: 'avgAge', label: 'Avg age', kind: 'number', get: t => t.avgAge, def: 25, step: 0.5 },
];
const teamId = t => `${t.team}|${t.league}|${t.season}`;
const teamSub = t => `${t.league} · ${t.season}`;
const teamLeague = t => t.league;
const teamBadge = t => teamCrest(t.team);
const teamTip = t => [`${t.league} · ${t.season}`, `${t.style || 'No style'}${t.pointsRank ? ` · ${t.pointsRank}/${t.leagueSize || '?'} in league` : ''}`];

export default function TeamScatter({ teams, allTeams = [], getDisplayScore, scoreLabel, styleColors, getAvgXValue, getTotalMV, getMVPerf, getImprovement, improvedMode, improvementAnchored, onSelect, onClose, contextLabel, teamPhysicalRanks = null }) {
  // Latest lookup functions via a ref, so axis getters stay current without
  // rebuilding every field on each Team Index render.
  const fns = useRef({});
  fns.current = { getDisplayScore, getAvgXValue, getTotalMV, getMVPerf, getImprovement };
  // Chart labels (item 5, league-style-v1) — both default OFF. Appended to
  // the point's name label (not a colour mode — this is about what text
  // shows next to each dot), so a reactive nameOf closing over this state,
  // not the plain module-level function every other ScatterView page uses.
  const [showStyleTag, setShowStyleTag] = useState(false);
  const [showPhysicalTag, setShowPhysicalTag] = useState(false);
  const teamName = useCallback(t => {
    const tags = [];
    if (showStyleTag && t.style) tags.push(t.style);
    if (showPhysicalTag && teamPhysicalRanks) {
      const rank = teamPhysicalRanks.get(teamPhysicalKey(t.team, t.league, t.season));
      const label = teamPhysicalStyleLabel(rank);
      if (label) tags.push(label);
    }
    return tags.length ? `${t.team} (${tags.join(', ')})` : t.team;
  }, [showStyleTag, showPhysicalTag, teamPhysicalRanks]);
  // xPosition / league-table differences per team-season (teamSeasonMetrics.js), over
  // every team row so the previous season is always there to compare with.
  const seasonMetrics = useMemo(() => buildTeamSeasonMetrics(allTeams.length ? allTeams : teams), [allTeams, teams]);
  const sm = useRef(seasonMetrics); sm.current = seasonMetrics;

  const buildFields = useCallback(mode => {
    const f = [
      { key: 'score', group: 'Scores', label: `Table score · ${scoreLabel}`, get: t => fns.current.getDisplayScore(t) },
      { key: 'completeScore', group: 'Scores', label: 'Overall score', get: t => t.completeScore },
      { key: 'attack', group: 'Scores', label: 'Attack', get: t => t.attack },
      { key: 'defence', group: 'Scores', label: 'Defence', get: t => t.defence },
      { key: 'possession', group: 'Scores', label: 'Possession', get: t => t.possession },
      { key: 'pressing', group: 'Scores', label: 'Pressing', get: t => t.pressing },
      { key: 'ppm', group: 'Results (per match)', label: 'Points per match', short: 'Points', get: t => perMatch(t, 'points') },
      { key: 'xppm', group: 'Results (per match)', label: 'xPts per match', short: 'xPts', get: t => perMatch(t, 'expectedPoints') },
      { key: 'gfpm', group: 'Results (per match)', label: 'Goals for per match', short: 'Goals For', get: t => perMatch(t, 'goalsFor') },
      { key: 'gapm', group: 'Results (per match)', label: 'Goals against per match', short: 'Goals Against', lowerBetter: true, get: t => perMatch(t, 'goalsAgainst') },
      { key: 'gdpm', group: 'Results (per match)', label: 'Goal difference per match', short: 'Goal Diff', get: t => (t.goalsFor != null && t.goalsAgainst != null && t.matches > 0 ? (t.goalsFor - t.goalsAgainst) / t.matches : null) },
      { key: 'luck', group: 'Results (per match)', label: 'Points minus xPts per match', short: 'Pts − xPts', get: t => (t.points != null && t.expectedPoints != null && t.matches > 0 ? (t.points - t.expectedPoints) / t.matches : null) },
      { key: 'xPosDiff', group: 'League table', label: 'xPosition difference (xPts position − actual)', short: 'xPosition Δ',
        get: t => teamSeasonMetricsFor(sm.current, t)?.xPosDiff ?? null },
      { key: 'tableDiff', group: 'League table', label: 'League table difference (places climbed vs previous season)', short: 'Table Δ',
        get: t => teamSeasonMetricsFor(sm.current, t)?.tableDiff ?? null },
      { key: 'winPct', group: 'Results (per match)', label: 'Win %', short: 'Win %', get: t => (t.wins != null && t.matches > 0 ? 100 * t.wins / t.matches : null) },
      { key: 'lossPct', group: 'Results (per match)', label: 'Loss %', short: 'Loss %', lowerBetter: true, get: t => (t.losses != null && t.matches > 0 ? 100 * t.losses / t.matches : null) },
      { key: 'avgAge', group: 'Squad', label: 'Average age', words: ['Older', 'Younger'], neutral: true, get: t => t.avgAge },
      { key: 'avgXValue', group: 'Squad', label: 'Average xValue', short: 'Avg xValue', fmt: money, neutral: true, get: t => fns.current.getAvgXValue(t.team, t.league) },
      { key: 'totalMV', group: 'Squad', label: 'Squad market value', short: 'Squad Value', fmt: money, neutral: true, get: t => fns.current.getTotalMV(t.team, t.league) },
      { key: 'mvPerf', group: 'Squad', label: '£ performance (league places vs squad value)', short: '£ Performance', get: t => fns.current.getMVPerf(t.team, t.league) },
    ];
    // Improvement: the same numbers as Team Index's Most Improved / Δ column — the
    // selected season vs that team's previous season on file, on the sidebar's
    // "Improve by" metric. Hidden in weighted mode (no previous season to a blend);
    // a team with no previous season is "without data", not 0.
    if (improvementAnchored) {
      f.push(
        { key: 'impDelta', group: 'Improvement (vs previous season)', label: `Improvement Δ · ${improvedMode}`, short: 'Improvement',
          get: t => { const i = fns.current.getImprovement(t); return i ? i.delta : null; } },
        { key: 'impRaw', group: 'Improvement (vs previous season)', label: `Improvement Δ unadjusted · ${improvedMode}`, short: 'Unadjusted Δ',
          get: t => { const i = fns.current.getImprovement(t); return i ? i.rawDelta : null; } },
      );
    }
    for (const [group, names] of Object.entries(TEAM_METRICS)) {
      for (const name of names) {
        const lower = TEAM_LOWER_BETTER.has(`${group}:${name}`);
        f.push({
          key: `mg:${group}:${name}`, group: `Match metrics · ${group}`, metric: true, short: name,
          label: mode === 'pct' ? `${name} (percentile)` : name, pctDomain: mode === 'pct',
          ...(lower ? { lowerBetter: true, pctInverted: true } : {}),
          get: t => metricOf(t, group, name, mode),
        });
      }
    }
    return f;
  }, [scoreLabel, improvedMode, improvementAnchored]);

  const colorModes = useMemo(() => [['style', 'Style'], ['score', `Score (${scoreLabel})`]], [scoreLabel]);
  const colorOf = useCallback((t, mode) => {
    if (mode === 'style') return { g: t.style || 'No Defined Style', color: (styleColors[t.style] || styleColors['No Defined Style'] || { color: '#94a3b8' }).color };
    const v = fns.current.getDisplayScore(t);
    return Number.isFinite(v) ? { g: teamBucket(v), color: teamScoreColor(v) } : { g: 'none', color: '#64748b' };
  }, [styleColors]);
  const legendBase = useCallback(mode => (mode === 'style'
    ? Object.entries(styleColors).map(([k, v]) => ({ key: k, label: k, color: v.color }))
    : [...TEAM_SCORE_BUCKETS, { key: 'none', label: 'No data', color: '#64748b' }]), [styleColors]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 14, padding: '6px 14px', borderBottom: '1px solid #1e2d45', flexShrink: 0 }}>
        <span style={{ fontSize: 9.5, color: '#64748b', alignSelf: 'center' }}>Chart labels:</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#94a3b8', cursor: 'pointer' }} onClick={() => setShowStyleTag(v => !v)}>
          <input type="checkbox" checked={showStyleTag} onChange={() => {}} /> Style tag
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#94a3b8', cursor: 'pointer' }} onClick={() => setShowPhysicalTag(v => !v)}>
          <input type="checkbox" checked={showPhysicalTag} onChange={() => {}} /> Physical style tag
        </label>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <ScatterView items={teams} idOf={teamId} nameOf={teamName} subOf={teamSub} tooltipLines={teamTip} leagueOf={teamLeague}
          strengthOf={t => LEAGUE_STRENGTHS[toDotLeague(t.league)]} labelStorageKey="teams"
          buildFields={buildFields} defaultX="xppm" defaultY="ppm" metricLabel="Raw value"
          colorModes={colorModes} colorOf={colorOf} legendBase={legendBase} scoreQuad={null} targetTiers={null}
          groups={TEAM_GROUPS} noun="team" openLabel="Open team card" onSelect={onSelect} onClose={onClose} contextLabel={contextLabel}
          badgeOf={teamBadge} indexMode/>
      </div>
    </div>
  );
}
