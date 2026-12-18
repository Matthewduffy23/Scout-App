// planStore.js — per-club localStorage for the 5 new plan pages, same
// "one saved object per club" convention as execSummaryStore/positionReviewStore
// (recruitmentShared.js's makeClubStore) — auto-filled from app data every
// load, persisted edits are just the user's typed overrides.
import { makeClubStore } from '../recruitmentShared';
import { rawMetric, playerKey } from '../TeamReport';

// ─── Per-PLAYER localStorage (Scouting View / Reverse companion overlays) —
// same "one saved object per key" shape as makeClubStore, keyed by
// playerKey(player) instead of clubKey(team): these two pages are reached
// from a player's own profile, not a club's Team Index row.
function loadStore(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
  } catch { return {}; }
}
function saveStore(key, store) {
  try { localStorage.setItem(key, JSON.stringify(store)); return true; } catch { return false; }
}
function makePlayerStore(storageKey) {
  return {
    load(player) { return loadStore(storageKey)[playerKey(player)] || null; },
    save(player, data) {
      const store = loadStore(storageKey);
      store[playerKey(player)] = data;
      const ok = saveStore(storageKey, store);
      if (!ok) alert('Could not save — browser storage is full or blocked.');
      return ok;
    },
  };
}
export const scoutingViewStore = makePlayerStore('scout_scouting_view_v1');
export const followUpStore = makePlayerStore('scout_followup_v1');

export const teamPerformanceStore = makeClubStore('scout_team_performance_v1');
export const positionNeedsStore = makeClubStore('scout_position_needs_v1');
export const targetRoleStore = makeClubStore('scout_target_role_v1');

// ─── Team Performance radar — the full 12-metric pizza (team_hq.py's
// RADAR_METRICS_TEAM in its original, un-trimmed form; TeamReport.js's own
// 9-metric version dropped Points/Expected Points/Long Passes for its tile).
// Clockwise-from-top label order matches mock_team_performance.png exactly.
const PERFORMANCE_METRICS = [
  ['POINTS', null, 'points', false],
  ['XPOINTS', null, 'expectedPoints', false],
  ['XG', 'Attack', 'xG', false],
  ['GOALS', 'Attack', 'Goals Scored', false],
  ['TOUCHES IN BOX', 'Attack', 'Touches in Box', false],
  ['XG AGAINST', 'Defence', 'xG Against', true],
  ['GOALS AGAINST', 'Defence', 'Goals Against', true],
  ['PPDA', 'Pressing', 'PPDA', true],
  ['POSSESSION', 'Possession', 'Possession', false],
  ['PASSES', 'Possession', 'Passes', false],
  ['LONG PASSES', 'Possession', 'Long Passes', false],
  ['PASSES TO F3', 'Possession', 'Passes to Final 3rd', false],
];
export function performanceRadarRows(team, allTeams, metricLabels) {
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  const metrics = (metricLabels && metricLabels.length) ? PERFORMANCE_METRICS.filter(m => metricLabels.includes(m[0])) : PERFORMANCE_METRICS;
  return metrics.map(([label, group, name, invert]) => {
    const v = rawMetric(team, group, name);
    if (v == null) return [label, 50];
    const vals = pool.map(t => rawMetric(t, group, name)).filter(x => x != null);
    if (vals.length < 2) return [label, 50];
    const p = (invert ? vals.filter(x => x >= v).length : vals.filter(x => x <= v).length) / vals.length * 100;
    return [label, Math.max(0, Math.min(100, p))];
  });
}
export const PERFORMANCE_METRIC_LABELS = PERFORMANCE_METRICS.map(m => m[0]);

function leagueTableBand(team, allTeams, fromRank, toRank) {
  return (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season)
    && t.pointsRank != null && t.pointsRank >= fromRank && t.pointsRank <= toRank);
}

// ─── Team Performance radar reference rings — user-defined "team in
// position N" (fromRank === toRank) or "average of positions X-Y", each
// metric expressed as that band's average's own percentile within the league
// (same pool/comparator performanceRadarRows uses), so a ring sits on the
// exact same 0-100 scale as the team's own wedges.
export function performanceCustomRingRows(team, allTeams, fromRank, toRank, metricLabels) {
  const lo = Math.min(fromRank, toRank), hi = Math.max(fromRank, toRank);
  const bandTeams = leagueTableBand(team, allTeams, lo, hi);
  if (!bandTeams.length) return null;
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  const metrics = (metricLabels && metricLabels.length) ? PERFORMANCE_METRICS.filter(m => metricLabels.includes(m[0])) : PERFORMANCE_METRICS;
  const values = metrics.map(([, group, name, invert]) => {
    const vals = bandTeams.map(t => rawMetric(t, group, name)).filter(x => x != null);
    if (!vals.length) return null;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const poolVals = pool.map(t => rawMetric(t, group, name)).filter(x => x != null);
    if (poolVals.length < 2) return null;
    const p = (invert ? poolVals.filter(x => x >= avg).length : poolVals.filter(x => x <= avg).length) / poolVals.length * 100;
    return Math.max(0, Math.min(100, p));
  });
  return values.every(v => v == null) ? null : values;
}
// Flat reference percentile for "the team sitting in league position N" —
// one number, constant across every radar slice (not a per-metric average):
// where that position itself sits in the table, e.g. 18th of 20 teams is
// near the bottom of the percentile scale regardless of any metric. A range
// (fromRank !== toRank) uses its midpoint. Same 0 (bottom) - 100 (top) scale
// as every other percentile on this radar.
export function performanceRankPercentile(team, allTeams, fromRank, toRank) {
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  const leagueSize = pool.length || team.leagueSize;
  if (!leagueSize || leagueSize < 2) return null;
  const rank = (Number(fromRank) + Number(toRank)) / 2;
  return Math.max(0, Math.min(100, ((leagueSize - rank) / (leagueSize - 1)) * 100));
}

// ─── Team Performance overlay (typed fields + strengths/weaknesses chips) ──
export function emptyPerformanceOverlay() {
  return {
    // Page title — blank auto-fills "<season> Performance" and tracks the
    // season picker; typing anything here freezes it against further
    // season changes.
    pageTitle: '',
    // Title colour — 'auto' (default) | 'pink' | 'white' | 'black', same
    // shared rule as Target Role (Pitch.js's titleColorFor): Auto stays
    // pink unless a header colour band (below) makes it unreadable, then
    // switches to white; the 3 manual picks always apply as-is, band on or off.
    titleColor: 'auto',
    // Optional header colour band (off by default — page looks exactly as
    // before) — same shared preset system as Squad Depth/Key Targets
    // (Pitch.js's HEADER_COLOR_PRESETS/headerInkFor): headerColor is a hex
    // string, resolved into a background/text/accent set only when this is on.
    showHeaderColor: false, headerColor: null,
    playingStyle: '', playingStyleLabel: '', strengths: ['', '', '', '', ''], weaknesses: ['', '', '', '', ''],
    radarMetrics: PERFORMANCE_METRICS.map(m => m[0]),
    showSnapshot: true, showKeyNumbers: true, showPlayingStyle: true, showStrengths: true, showWeaknesses: true,
    // "4-3-3 (10) · 4-2-3-1 (4)" — auto-filled from the team's own data when
    // available (TeamPerformancePage.js's autoFormationsText), else typed by
    // hand; '' with showFormations off hides the whole line.
    showFormations: false, formationsText: '',
    customRings: [], // [{ id, fromRank, toRank, color, label, hideLabel }], capped at 4
    showMedianRing: false, // one solid, bolder ring fixed at the 50th percentile
    // Empty = the original auto 4-row set (xG/xGA/Possession/PPDA); once the
    // user adds, removes or edits any row this holds the full concrete list
    // (TeamPerformancePage.js's defaultKeyNumberRows()/KEY_NUMBER_PRESETS).
    keyNumberRows: [],
    // Plain display-string overrides for the 4 snapshot stats — blank means
    // "use the auto-computed value" (team.pointsRank/xPointsRank/wins etc.).
    snapshotOverrides: { position: '', xPosition: '', wdl: '', gfga: '' },
    // When on, the W-D-L and GF:GA tiles (slots 3+4) are both removed and
    // replaced by one free-text tile spanning their combined space (e.g.
    // value "Possession-Based", caption "STYLE") — TeamPerformancePage.js's
    // showStyleTile option.
    showStyleTile: false, styleTileValue: '', styleTileCaption: '',
  };
}

// ─── Position Needs — two columns ordered by priority, pulled from Key
// Targets where set, fully editable thereafter (see PositionNeedsPage.js).
export function emptyNeedEntry() {
  return { posBadge: '', title: '', importance: null, reason: '', role: '', ageTag: '', feeTag: '' };
}
export function emptyPositionNeedsOverlay() {
  return { needs: [] }; // [{ id, ...emptyNeedEntry() }]
}

// ─── Target Role — one per target profile (#1, #2…), linked to Position
// Review's own target profiles by (groupKey, bulletIndex).
export function emptyTargetRoleOverlay() {
  return {}; // keyed by `${groupKey}:${bulletIndex}` -> per-profile fields below
}
// ─── Scouting View companion (follows a Quick Card) ────────────────────────
export function emptyScoutingViewOverlay() {
  return {
    keyAttributes: ['', '', '', ''],
    developmentAreas: ['', ''],
    overview: '', currentLevel: '', potential: '',
  };
}

// ─── Follow-up page — a quiet slide after a Quick Card or Scouting Card.
// `variant` picks which blocks render below the shared comparison/physical
// radars: 'quickCard' (written Key Attributes/Strengths/Development Areas) or
// 'scoutingCard' (style hexagons + career chart + team context + optional
// GBE). `compareKey` is playerKey(comparePlayer) — restored by looking the
// player up in the full roster passed to the page, not stored as a full
// object (which would go stale the moment that player's own data refreshes).
export function emptyFollowUpOverlay() {
  return {
    variant: 'quickCard',
    // Optional header colour band (off by default) — same shared preset
    // system as Squad Depth/Key Targets (Pitch.js's
    // HEADER_COLOR_PRESETS/headerInkFor).
    showHeaderColor: false, headerColor: null,
    compareKey: '',
    compareMetrics: [], // chosen metric labels for the comparison radar; [] = sensible defaults
    subjectSeason: '', // '' = latest-with-data, else one of ALL_SEASONS
    compareSeason: '',
    // Second-panel layout: 'physical' (default) or 'dualCompare' (a second
    // comparison radar, its own player/season/metrics, replaces the
    // Physical Profile panel entirely).
    layout: 'physical',
    compareKey2: '',
    compareSeason2: '',
    compareMetrics2: [],
    showGbe: false,
    showCareerForecast: false,
    keyAttributesText: '',
    strengthsText: '',
    developmentAreasText: '',
  };
}

export function emptyTargetRoleProfile() {
  return {
    // Overrides the auto title ("#1 CB" / "New Target Profile") — edited
    // inline on the page itself, no separate naming step.
    titleOverride: '',
    // Title colour — 'auto' (default) | 'pink' | 'white' | 'black'. Auto
    // stays pink unless a header colour band (below) makes it unreadable,
    // then switches to white; the 3 manual picks always apply as-is, band
    // on or off — a deliberate choice is never auto-contrasted away.
    titleColor: 'auto',
    // Optional header colour band (off by default) — same shared preset
    // system as Squad Depth/Key Targets (Pitch.js's
    // HEADER_COLOR_PRESETS/headerInkFor).
    showHeaderColor: false, headerColor: null,
    // Optional mini pitch in the header band's empty middle gap — off by
    // default. miniPitchFormation reuses the same FORMATIONS table as the
    // position-badge picker (its own, independent choice); miniPitchSlots is
    // the set of slot ids (formation-specific) the user has clicked to
    // highlight. miniPitchColorMode picks how a highlighted dot is coloured:
    // 'plain' = every highlighted dot uses miniPitchColor (one swatch, pink
    // default); 'priority' = each highlighted slot has its own colour from
    // miniPitchSlotPriority (slot id -> one of the 4 priority hexes).
    // Unhighlighted dots are always grey, either mode.
    showMiniPitch: false, miniPitchFormation: '4-2-3-1', miniPitchSlots: [],
    miniPitchColorMode: 'plain', miniPitchColor: '#ff66c4', miniPitchSlotPriority: {},
    role: '', roleInTeam: '', inPossession: '', outOfPossession: '', financesAge: '',
    inPossessionLabel: '', outOfPossessionLabel: '', financesAgeLabel: '',
    // Finances & age is an optional 3rd section, off by default — "+ Add
    // section" on the page switches this on (title stays editable either way).
    showFinancesAge: false,
    // Profile snapshot strip — small key/value items, each hidden when blank.
    // One row, equal-width columns by default; snapshotWrapTwoRows opts back
    // into the old fixed-3-column wrapping layout. priorityNote is a short
    // extra note rendered beside the Priority value (not counted in its own
    // word cap) — moved to its own full-width line if it won't fit alongside
    // the other items.
    age: '', budget: '', contract: '', foot: '', priority: '', priorityColor: '', priorityNote: '',
    snapshotWrapTwoRows: false,
    mustHaves: ['', '', '', ''], niceToHaves: ['', '', '', ''],
    mustHavesLabel: '', niceToHavesLabel: '',
    formation: '4-2-3-1', slotId: '', badgeOverride: '', hideBadge: false,
    // badgeOverride can list several positions comma-separated (e.g. "LCB,
    // RCB, LB") — each becomes its own chip; this fades every chip after
    // the first to ~55% opacity so the primary position stays dominant.
    fadeSecondaryPositions: false,
    roleGroup: 'CB',
    // TEAM STYLE half can read a different team+season than the page's own
    // club (e.g. working on one club's target role but showing a new
    // manager's previous team's style) — blank = this page's own team.
    teamStyleTeam: '', teamStyleLeague: '', teamStyleSeason: '',
    // ROLE DEMAND half's source: the default 'demand' team-average, or
    // 'player' to show one searched-for player's own percentiles on the
    // same role metrics instead (rolePlayer* identifies them uniquely).
    roleSource: 'demand',
    rolePlayerName: '', rolePlayerTeam: '', rolePlayerLeague: '', rolePlayerSeason: '',
    // Which of the chosen player's own seasons the radar reads — blank
    // means whichever season he has most recently played (same recency
    // rule as everywhere else in the app, constants.js's latestSeasonDetail).
    rolePlayerDisplaySeason: '',
    captionText: '',
  };
}
