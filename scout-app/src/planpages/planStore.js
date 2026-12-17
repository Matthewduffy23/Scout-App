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
export function performanceRadarRows(team, allTeams) {
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  return PERFORMANCE_METRICS.map(([label, group, name, invert]) => {
    const v = rawMetric(team, group, name);
    if (v == null) return [label, 50];
    const vals = pool.map(t => rawMetric(t, group, name)).filter(x => x != null);
    if (vals.length < 2) return [label, 50];
    const p = (invert ? vals.filter(x => x >= v).length : vals.filter(x => x <= v).length) / vals.length * 100;
    return [label, Math.max(0, Math.min(100, p))];
  });
}

// ─── Team Performance radar reference lines — average of the automatic-
// promotion / play-off / relegation teams in the same league+season, each
// metric expressed as that average's own percentile within the league (same
// pool/comparator performanceRadarRows uses), so a benchmark line sits on the
// exact same 0-100 scale as the team's own wedges. Automatic promotion + play-
// off bands only make sense where the English pyramid's own system applies —
// England 2/3/4/5 (Championship/League One/League Two/National League).
// Relegation is a feature of every league table, so it's always available.
const ENGLAND_PROMO_PLAYOFF_TIERS = new Set(['england 2', 'england 3', 'england 4', 'england 5']);
export function leagueHasPromoPlayoff(league) {
  return ENGLAND_PROMO_PLAYOFF_TIERS.has(String(league || '').trim().toLowerCase().replace(/\.$/, ''));
}
function leagueTableBand(team, allTeams, fromRank, toRank) {
  return (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season)
    && t.pointsRank != null && t.pointsRank >= fromRank && t.pointsRank <= toRank);
}
export function performanceBenchmarkRows(team, allTeams, mode) {
  const size = team.leagueSize || 0;
  let bandTeams;
  if (mode === 'auto2') bandTeams = leagueTableBand(team, allTeams, 1, 2);
  else if (mode === 'playoff6') bandTeams = leagueTableBand(team, allTeams, 3, 6);
  else if (mode === 'playoff8') bandTeams = leagueTableBand(team, allTeams, 3, 8);
  else if (mode === 'releg3') bandTeams = size ? leagueTableBand(team, allTeams, size - 2, size) : [];
  else bandTeams = [];
  if (!bandTeams.length) return null;
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  const values = PERFORMANCE_METRICS.map(([, group, name, invert]) => {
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

// ─── Team Performance overlay (typed fields + strengths/weaknesses chips) ──
export function emptyPerformanceOverlay() {
  return {
    playingStyle: '', strengths: ['', '', '', '', ''], weaknesses: ['', '', '', '', ''],
    showBenchAuto: false, showBenchPlayoff: false, playoffSize: 6, showBenchReleg: false,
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
    compareKey: '',
    showGbe: false,
    keyAttributes: ['', '', '', ''],
    strengths: ['', '', '', ''],
    developmentAreas: ['', '', ''],
  };
}

export function emptyTargetRoleProfile() {
  return {
    role: '', inPossession: '', outOfPossession: '', financesAge: '',
    mustHaves: ['', '', '', ''], niceToHaves: ['', '', '', ''],
    formation: '4-2-3-1', slotId: '',
    roleGroup: 'CB',
  };
}
