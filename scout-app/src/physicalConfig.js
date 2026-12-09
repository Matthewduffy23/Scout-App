import { leagueLabel } from './cardAssets';

// Single source of truth (JS side) for physical-data scoring: Athletic Grade
// weights/grade words and running-archetype rules. Mirrored verbatim from
// Pipeline\physical_config.py (same numbers, same order) — there is no way to
// share one literal file between Python and JS, so if a number changes in one,
// change it in the other too. The app reads physical.json's already-computed
// fields for display; this file exists so Custom Scatter's own grade-word /
// archetype labelling (legend, colours) stays in lock-step with how the
// pipeline actually computed them, instead of a second hand-copied ladder.

export const MIN_PHYSICAL_MINUTES = 350;

// Athletic Grade: component metrics in a fixed order (matches Pipeline\
// physical_config.py's GRADE_METRICS) and per-position weights over their
// percentiles, keyed by metric name — same shape Custom Scatter's own
// ATHLETIC_GRADE_WEIGHTS used before this file existed, now the one copy both
// read. Each position's weights sum to 100.
export const ATHLETIC_GRADE_METRIC_NAMES = [
  'Sprints p90', 'Sprint m p90', 'HSR m p90', 'Top speed kmh',
  'High intensity %', 'Distance km p90', 'Running m p90',
];
export const GRADE_WEIGHTS = {
  default: { 'Sprints p90': 20, 'Sprint m p90': 15, 'HSR m p90': 20, 'Top speed kmh': 20, 'High intensity %': 10, 'Distance km p90': 10, 'Running m p90': 5 },
  CB:      { 'Sprints p90': 20, 'Sprint m p90': 15, 'HSR m p90': 15, 'Top speed kmh': 30, 'High intensity %': 10, 'Distance km p90': 5, 'Running m p90': 5 },
  FB:      { 'Sprints p90': 20, 'Sprint m p90': 20, 'HSR m p90': 20, 'Top speed kmh': 15, 'High intensity %': 10, 'Distance km p90': 10, 'Running m p90': 5 },
  CM:      { 'Sprints p90': 15, 'Sprint m p90': 15, 'HSR m p90': 20, 'Top speed kmh': 10, 'High intensity %': 10, 'Distance km p90': 15, 'Running m p90': 15 },
  ATT:     { 'Sprints p90': 20, 'Sprint m p90': 20, 'HSR m p90': 15, 'Top speed kmh': 20, 'High intensity %': 15, 'Distance km p90': 5, 'Running m p90': 5 },
  CF:      { 'Sprints p90': 20, 'Sprint m p90': 20, 'HSR m p90': 15, 'Top speed kmh': 25, 'High intensity %': 10, 'Distance km p90': 5, 'Running m p90': 5 },
};
// physical.json never contains a GK row (build_physical.py drops them before
// writing it), so this table only ever sees outfield position groups. Custom
// Scatter's own uploaded-CSV data can still contain GK rows — it excludes
// them explicitly (see CustomScatter.js's athleticGradeOf/archetypeOf).

// League Physical Score weights (league-style-v1) — mirrors Pipeline\
// physical_config.py's LEAGUE_PHYSICAL_WEIGHTS exactly (same numbers, same
// order as ATHLETIC_GRADE_METRIC_NAMES). A deliberately different weighting
// from any GRADE_WEIGHTS position: leans on high-intensity/sprint volume
// (Sprints/Sprint distance/HSR/High intensity % all 20) over Top speed (5)
// or Running distance (5) — a league's typical profile reads better off how
// much high-intensity work gets done than off its fastest outliers' top
// speed. Pipeline-computed only (build_league_styles.py); this JS copy
// exists purely for the tooltip/weights panel to show without hardcoding a
// third copy of the same numbers.
export const LEAGUE_PHYSICAL_WEIGHTS = { 'Sprints p90': 20, 'Sprint m p90': 20, 'HSR m p90': 20, 'Top speed kmh': 5, 'High intensity %': 20, 'Distance km p90': 10, 'Running m p90': 5 };

export const GRADE_BANDS = [
  { min: 90, word: 'Elite', color: '#15803d' },
  { min: 80, word: 'Excellent', color: '#22c55e' },
  { min: 70, word: 'Very Good', color: '#4ade80' },
  { min: 60, word: 'Above Average', color: '#86efac' },
  { min: 50, word: 'Average', color: '#fde047' },
  { min: 40, word: 'Below Average', color: '#fb923c' },
  { min: 30, word: 'Poor', color: '#f87171' },
  { min: 10, word: 'Very Poor', color: '#ef4444' },
  { min: 0, word: 'Extremely Poor', color: '#6b7280' },
];

export function gradeWord(grade) {
  if (grade == null) return null;
  return (GRADE_BANDS.find(b => grade >= b.min) || GRADE_BANDS[GRADE_BANDS.length - 1]).word;
}

export function gradeColor(grade) {
  if (grade == null) return '#475569';
  return (GRADE_BANDS.find(b => grade >= b.min) || GRADE_BANDS[GRADE_BANDS.length - 1]).color;
}

// Archetype names in rule-precedence order (first match wins in the pipeline) —
// used here only for a stable legend/colour order, not to re-run the rules
// client-side (physical.json already carries each player-season's archetype).
export const ARCHETYPE_ORDER = [
  'Complete Athlete', 'Engine', 'Repeat Sprinter', 'Speedster', 'Intensity Runner',
  'Workhorse', 'Recovery Defender', 'Pace Threat', 'Limited Athlete', 'Balanced', 'Mixed',
];

// Running archetype inputs: each is a cohort percentile (0-100, NOT position-
// weighted like Athletic Grade) — volume/intensity/repeatability average two
// metrics, speed is Top speed alone. Matches Pipeline\physical_config.py's
// ARCHETYPE_INPUTS exactly.
export const ARCHETYPE_INPUT_METRICS = {
  volume: ['Distance km p90', 'Running m p90'],
  intensity: ['HSR m p90', 'High intensity %'],
  repeatability: ['Sprints p90', 'Sprint m p90'],
  speed: ['Top speed kmh'],
};

// First match wins — same order and thresholds as Pipeline\physical_config.py's
// ARCHETYPE_RULES. `pos` restricts a rule to those position groups (empty = any).
// Loosened 2026-11-30 — see physical_config.py's ARCHETYPE_RULES comment for
// the before/after numbers and why (cut Mixed a lot, barely moved Intensity
// Runner/Speedster, made the Repeat Sprinter/Intensity Runner overlap worse —
// known, accepted).
const ARCHETYPE_RULES = [
  ['Complete Athlete', null, (v, i, r, s) => v >= 65 && i >= 65 && r >= 65 && s >= 65],
  ['Engine', null, (v, i, r, s) => v >= 70 && i >= 50],
  ['Repeat Sprinter', null, (v, i, r, s) => r >= 70 && v < 80],
  ['Speedster', null, (v, i, r, s) => s >= 75 && r >= 55 && v < 55],
  ['Intensity Runner', null, (v, i, r, s) => i >= 70 && r >= 50],
  ['Workhorse', null, (v, i, r, s) => v >= 65 && i < 50],
  ['Recovery Defender', new Set(['CB', 'FB']), (v, i, r, s) => s >= 70],
  ['Pace Threat', new Set(['ATT', 'CF']), (v, i, r, s) => s >= 70 && v < 55 && i < 55 && r < 55],
  ['Limited Athlete', null, (v, i, r, s) => v < 40 && i < 40 && r < 40 && s < 40],
  ['Balanced', null, (v, i, r, s) => v >= 40 && i >= 40 && r >= 40 && s >= 40],
];

export function classifyArchetype(posGroup, volume, intensity, repeatability, speed) {
  if ([volume, intensity, repeatability, speed].some(v => v == null)) return null;
  for (const [name, posSet, fn] of ARCHETYPE_RULES) {
    if (posSet && !posSet.has(posGroup)) continue;
    if (fn(volume, intensity, repeatability, speed)) return name;
  }
  return 'Mixed';
}

export const ARCHETYPE_COLORS = {
  'Complete Athlete': '#22c55e',
  'Engine': '#3b82f6',
  'Repeat Sprinter': '#a78bfa',
  'Speedster': '#f59e0b',
  'Intensity Runner': '#ec4899',
  'Workhorse': '#14b8a6',
  'Recovery Defender': '#60a5fa',
  'Pace Threat': '#fb923c',
  'Limited Athlete': '#ef4444',
  'Balanced': '#94a3b8',
  'Mixed': '#64748b',
};

// Raw physical metrics physical.json carries (key = the JSON field's prefix,
// before '_pct'/'_z' suffixes) — label + unit, `short` for tight spaces (sort
// buttons, table headers). Order matches Custom Scatter's own original
// BREAKDOWN_METRICS/radar order exactly (CustomScatter.js) — every radar
// (Custom Scatter's and PlayerCard's) and every other listing of these 8
// reads this one array, so the order can't drift between them.
export const PHYSICAL_METRICS = [
  { key: 'Distance_km_p90', label: 'Distance per 90 (km)', short: 'Distance' },
  { key: 'Running_m_p90', label: 'Running Distance per 90 (m)', short: 'Running m' },
  { key: 'HSR_m_p90', label: 'High-Speed Running per 90 (m)', short: 'HSR m' },
  { key: 'Sprint_m_p90', label: 'Sprint Distance per 90 (m)', short: 'Sprint m' },
  { key: 'High_intensity_m_p90', label: 'High Intensity Distance per 90 (m)', short: 'HI dist.' },
  { key: 'High_intensity_%', label: 'High Intensity %', short: 'HI %' },
  { key: 'Sprints_p90', label: 'Sprints per 90', short: 'Sprints' },
  { key: 'Top_speed_kmh', label: 'Top Speed (km/h)', short: 'Top speed' },
];

// physical.json keys a player-season as players[String(wyscoutId)][season].
// Build a flat Map once per physical.json load for O(1) lookup from any field
// definition's get(p) — see App.js's physical.json fetch and ScatterChart's
// 'Physical' field group.
// Raw-value formatter for the Physical 16:9 export's compact metric list
// (Item 3) — unit by key shape (the same 8 PHYSICAL_METRICS keys), not a
// per-metric table, since the shape is regular (one of: a %, a km distance,
// a metre distance, top speed, or a plain per-90 count).
export function formatPhysicalRaw(key, v) {
  if (v == null) return null;
  if (key.includes('%')) return `${v.toFixed(1)}%`;
  if (key === 'Top_speed_kmh') return `${v.toFixed(1)} km/h`;
  if (key.endsWith('km_p90')) return `${v.toFixed(2)} km`;
  if (key.endsWith('m_p90')) return `${Math.round(v)} m`;
  return v.toFixed(1);
}

export function physicalFor(physicalData, playerId, season) {
  if (!physicalData) return null;
  const bySeasons = physicalData.players && physicalData.players[String(playerId)];
  return bySeasons ? (bySeasons[season] || null) : null;
}

// The three bases every physical metric can be read/sorted/filtered on —
// "like our normal data"'s Raw score / (implicit percentile) / Outlier
// Search z-mode trio. `suffix` is appended to a PHYSICAL_METRICS key to get
// physical.json's field name for that basis (raw has no suffix).
export const PHYSICAL_VALUE_MODES = [
  { key: 'raw', label: 'Raw', suffix: '' },
  { key: 'pct', label: 'Percentile', suffix: '_pct' },
  { key: 'z', label: 'Z-score', suffix: '_z' },
];

// Reads one PHYSICAL_METRICS key off a physical.json record in the given
// mode ('raw'|'pct'|'z') and pool ('own'|'all') — the one place that suffix-
// mapping happens, so a sort/filter/column never drifts from what the mode/
// pool selectors say they read. Raw is pool-independent (build_physical.py
// never computes a second raw value, only a second percentile/z-score), so
// `pool` only changes anything for 'pct'/'z'. physical.json's all-leagues
// fields use short suffixes (_pA/_zA, not _pct_all/_z_all) — they're new
// with that pool and repeat per metric per player-season, so kept terse to
// hold physical.json's size down (item 5).
export function physicalValue(rec, metricKey, mode, pool = 'own') {
  if (!rec) return null;
  const m = PHYSICAL_VALUE_MODES.find(v => v.key === mode) || PHYSICAL_VALUE_MODES[1];
  if (pool === 'all' && m.key !== 'raw') {
    return rec[metricKey + (m.key === 'pct' ? '_pA' : '_zA')] ?? null;
  }
  return rec[metricKey + m.suffix] ?? null;
}

// Z-based Grade (item 4, league-style-v1): same per-position GRADE_WEIGHTS
// applied to the metric Z-SCORES (not percentiles) — physical.json's own
// '_z'/'_zA' fields, already on the same 50=median/65=+1SD/80=+2SD scale the
// main app's Outlier Search z-mode uses (build_physical.py's z formula is
// exactly that: 50+z*15, clamped 0-100 — same convention, not a different
// one). A weighted AVERAGE of those (not re-ranked to a 0-99 percentile like
// the normal Grade), so it stays a continuous value — the point of it: the
// normal Grade's percentile-rank compresses the whole top of a cohort into a
// handful of 99s, this doesn't.
function physicalZGrade(rec, pool = 'own') {
  if (!rec || !rec.posGroup) return null;
  const weights = GRADE_WEIGHTS[rec.posGroup] || GRADE_WEIGHTS.default;
  let sum = 0, totalW = 0;
  for (const name of ATHLETIC_GRADE_METRIC_NAMES) {
    const key = name.replace(/ /g, '_');
    const z = pool === 'all' ? rec[key + '_zA'] : rec[key + '_z'];
    if (z == null) continue;
    sum += z * weights[name]; totalW += weights[name];
  }
  return totalW > 0 ? Math.round((sum / totalW) * 10) / 10 : null;
}

// Athletic Grade for the given pool — 'own' is the normal (position+league+
// season) field, 'all' is build_physical.py's all-leagues (position+season
// only) twin. `mode` ('raw'|'pct'|'z', App.js's physMetricMode) switches to
// the z-based Grade above when 'z' is selected — every other caller (none of
// which has a raw/pct/z metric toggle, e.g. PlayerCard's physical section)
// omits it and keeps the normal percentile-rank Grade.
export function physicalGrade(rec, pool = 'own', mode = 'pct') {
  if (!rec) return null;
  if (mode === 'z') return physicalZGrade(rec, pool);
  return pool === 'all' ? rec.athleticGradeAll : rec.athleticGrade;
}

// Running archetype for the given pool, same own/all split as the grade.
export function physicalArchetype(rec, pool = 'own') {
  if (!rec) return null;
  return pool === 'all' ? rec.archetypeAll : rec.archetype;
}

// League-comparison one-click presets (PlayerCard's physical section and
// Custom Scatter's breakdown/manual-entry panels) — same 5 names the trailing-
// period Wyscout league convention uses elsewhere (e.g. "England 1."), since
// that's exactly how a candidate's own season row names its league.
export const TOP5_LEAGUES = ['England 1.', 'Spain 1.', 'Germany 1.', 'Italy 1.', 'France 1.'];

// Same idea, wider pool: the top 5 plus England 2./Portugal 1./Netherlands 1./
// Belgium 1. — a second one-click preset next to Top 5/All leagues everywhere
// TOP5_LEAGUES is offered.
export const TOP9_EUROPE_LEAGUES = ['England 1.', 'Spain 1.', 'Germany 1.', 'Italy 1.', 'France 1.', 'England 2.', 'Portugal 1.', 'Netherlands 1.', 'Belgium 1.'];

// Benchmark-league overlay colours (physical graph's "league average" lines)
// — fixed, cycled assignment (not random) so the same league keeps the same
// colour across the radar's dashed arcs, the bar ticks, the legend and the PNG.
export const BENCHMARK_COLORS = ['#f472b6', '#38bdf8', '#facc15', '#a78bfa', '#34d399', '#fb923c'];

// Percentile of `val` within `arr` (raw values) via count(<=val)/n*100 — the
// same convention every other client-computed (non-pipeline) percentile in
// this app already uses for a live comparison pool, not pandas' rank(pct=True)
// but close enough for a reference line.
function pctOfRaw(arr, val) {
  if (!arr || !arr.length || val == null) return null;
  return Math.round(arr.filter(v => v <= val).length / arr.length * 100);
}

// Builds benchmark overlay rows for radarRowsSvg's `benchmarks` opt / PctBar's
// `benchmarks` prop. `metricKeys` is the PHYSICAL_METRICS-style key list
// (underscored, e.g. 'Sprints_p90') in the SAME ORDER as the caller's own
// rows/radar — a caller that drops a metric (manual entry has no High
// intensity distance) must pass its own filtered list. `poolRaw` is
// {metricKey: [rawValue, ...]} for the CURRENT comparison pool (own league or
// whatever's active) — benchmark lines rank against that same pool, per the
// feature's own spec ("where that league's average sits within the current
// comparison pool"). `getAvg(league, metricKey)` resolves a benchmark
// league's own raw average for one metric — physical.json's leagueAverages
// for PlayerCard/manual entry, or computed straight from the uploaded CSV for
// Custom Scatter's own breakdown panel (two different data sources, one
// shared ranking/drawing path).
export function buildBenchmarkOverlays(benchmarkLeagues, metricKeys, poolRaw, getAvg) {
  if (!benchmarkLeagues || !benchmarkLeagues.size || !getAvg) return [];
  return [...benchmarkLeagues].sort().map((league, i) => {
    const color = BENCHMARK_COLORS[i % BENCHMARK_COLORS.length];
    const values = metricKeys.map(key => pctOfRaw(poolRaw[key], getAvg(league, key)));
    return { league, color, values };
  }).filter(bm => bm.values.some(v => v != null));
}

// Season bracket (item 8, league-style-v1 round 2) — the SAME rule
// constants.js's SEASON_RECENCY_ORDER already encodes (each ALL_SEASONS
// entry paired with its bare-year prefix: '2026-27' <-> '2026'), not a new
// one. A calendar-year league ('2026') and a split-year league ('2026-27')
// are the same real period, so every cross-league physical lookup (a
// benchmark league's average, a pool spanning leagues on different season
// conventions) needs to compare brackets, not raw season strings.
export function seasonBracket(season) {
  return String(season || '').slice(0, 4);
}

// Percentile of `val` within a SORTED-ASCENDING array, AVERAGE-RANK tie
// convention — matches pandas' `rank(pct=True)` exactly (build_physical.py's
// own-league/all-leagues percentiles and Grade re-rank both use it): a tied
// group of size t straddling `lt` strictly-lower values gets the mean of the
// ranks it would span, (lt + (t+1)/2) / n, not the top of its own tie
// (count(<=val) would hand every tied value the SAME top-of-tie rank,
// inflating all of them — this was test (a)'s root cause: the live Custom-
// league comparison used strict count(<=) while the precomputed Own-league
// figure it's meant to match used pandas' average rank, so a cohort with any
// tied metric value — common with integer-ish Sprints/HSR counts in a
// 48-player pool — gave a different Grade for the exact same cohort/player).
// `isMember` (default true) says whether `val`'s owner is ALREADY one of
// `sortedArr`'s own entries: the +1 in (eq+1)/2 above accounts for the
// player's own tie-breaking slot, which only exists when they're actually
// in the array. A player OUTSIDE the pool (e.g. an England 4 CF benchmarked
// against Custom = England 1, isMember=false) has no such slot — ranking him
// with the self-inclusive formula could read just over 100 if he beats every
// single pool member (lt=n, eq=0 -> (n+0.5)/n*100 > 100, the reported bug).
// The non-member formula is the plain midpoint-of-ties rank, (lt + eq/2)/n,
// which is mathematically bounded to [0, 100] — the clamp below is a
// safety net on top of that, not the actual fix.
// Binary search, not a linear filter: liveGradeAndArchetype calls this once
// per metric for EVERY pool member (to re-rank the whole pool's composites),
// so a linear scan here makes pool-building O(n²) — fine for an Own-league
// pool (tens-hundreds of players) but an "All outfield" + "All leagues" pool
// is 15,000+ players, where O(n²) is tens of seconds of blocked UI (hit live
// during testing — n=15045 froze the tab for ~40s). O(log n) fixes it.
export function pctOfSorted(sortedArr, val, isMember = true) {
  if (!sortedArr || !sortedArr.length || val == null) return null;
  const n = sortedArr.length;
  let lo = 0, hi = n;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (sortedArr[mid] < val) lo = mid + 1; else hi = mid; }
  const lt = lo;
  lo = 0; hi = n;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (sortedArr[mid] <= val) lo = mid + 1; else hi = mid; }
  const eq = lo - lt;
  const pct = isMember ? (lt + (eq + 1) / 2) / n * 100 : (lt + eq / 2) / n * 100;
  return Math.min(100, Math.max(0, pct));
}

// Is `player` (their OWN league/position, not the subject of some other
// query) actually inside a live pool built with these params, or would they
// be measured against it from outside? Position always matches by
// construction here — every live pool's roleKey/allOutfield param is always
// derived from the exact player being evaluated (see buildLivePool's
// callers), so a non-GK player can never fail the position half of this —
// only the league restriction (Top 5/Top 9/Custom naming leagues the player
// isn't in) can make them an outsider. `leagueSet` null (Own league/All
// leagues) always includes everyone by construction, so this is only
// non-trivial for Top5/Top9/Custom.
export function isLivePoolMember(player, leagueSet) {
  return !leagueSet || leagueSet.has(player?.league);
}

// Builds a live comparison pool from `players` (the app's roster, each with a
// `.sh` season-history array) + physicalData, for one season bracket — used
// for any benchmark that ISN'T one of physical.json's two precomputed twins
// (own-league-same-position via `athleticGrade`, all-leagues-same-position
// via `athleticGradeAll`): Top 5/Top 9 Europe/Custom league scopes, and the
// All-outfield position scope (any league scope) — physical.json has no
// precomputed field for either, so these are always computed here instead.
// `roleKey` is required unless `allOutfield` is set (every non-GK position
// group counts then). `leagueSet` null = every league (used for the 'all'
// league scope combined with allOutfield, or Top5/Top9/custom pass their own
// set); pass a single-league Set for an 'own league' live pool.
export function buildLivePool(players, physicalData, targetBracket, { roleKey, allOutfield, leagueSet } = {}) {
  const raw = {}; for (const m of PHYSICAL_METRICS) raw[m.key] = [];
  const members = [];
  for (const q of players || []) {
    if (allOutfield) { if (q.roleKey === 'GK') continue; }
    else if (q.roleKey !== roleKey) continue;
    const h = (q.sh || []).find(x => seasonBracket(x.s) === targetBracket);
    if (!h || !h.l) continue;
    if (leagueSet && !leagueSet.has(h.l)) continue;
    const rec = physicalFor(physicalData, q.id, h.s);
    if (!rec) continue;
    const member = { posGroup: q.roleKey };
    let any = false;
    for (const m of PHYSICAL_METRICS) { const v = rec[m.key]; if (v != null) { raw[m.key].push(v); member[m.key] = v; any = true; } }
    if (any) members.push(member);
  }
  // Pre-sorted per metric (pctOfSorted's binary search needs this) — built
  // once per pool here rather than per percentile lookup. An "All outfield"
  // + "All leagues" pool can be 15,000+ members (hit live during testing),
  // so this one-time O(n log n) sort is what keeps every later lookup
  // O(log n) instead of the O(n) linear scan a naive port of the old
  // same-league version used.
  const sorted = {};
  for (const m of PHYSICAL_METRICS) sorted[m.key] = [...raw[m.key]].sort((a, b) => a - b);
  // Robust (median/MAD) stats per metric, for live z-scores — computed once
  // per pool here, same reason as `sorted` above (every live Grade/metric
  // lookup in z-mode would otherwise re-scan the whole pool per row).
  const stats = {};
  for (const m of PHYSICAL_METRICS) stats[m.key] = robustStatsOfSorted(sorted[m.key]);
  return { raw, sorted, stats, members, n: members.length };
}

// Minimum pool size for a z-score to mean anything — same threshold
// build_physical.py's own Z_MIN_POOL uses (median/MAD on fewer than 8 points
// is noise); a smaller pool gets no z at all, same as the pipeline.
const Z_MIN_POOL = 8;

// Robust median/MAD (+ plain mean/SD fallback for a MAD==0 pool, e.g. most
// members sharing one value) of a SORTED-ASCENDING array — the exact
// convention build_physical.py's own z-score columns use (robust first,
// mean/SD only when MAD can't tell ties apart). Computed once per pool per
// metric (buildLivePool, above), not per lookup.
function robustStatsOfSorted(sortedArr) {
  if (!sortedArr || sortedArr.length < Z_MIN_POOL) return null;
  const n = sortedArr.length;
  const medianOf = arr => { const m = arr.length; return m % 2 ? arr[(m - 1) / 2] : (arr[m / 2 - 1] + arr[m / 2]) / 2; };
  const median = medianOf(sortedArr);
  const absDevs = sortedArr.map(v => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = medianOf(absDevs) * 1.4826;
  const mean = sortedArr.reduce((a, b) => a + b, 0) / n;
  const variance = sortedArr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n;
  const sd = Math.sqrt(variance);
  return { median, mad, mean, sd, n };
}

// Z-score percentile (50 + z*15, clamped 0-100) of `val` against a pool's
// own robust stats — build_physical.py's Outlier-Search convention (50 =
// cohort median, 65 = +1 robust SD, 80 = +2). Unlike pctOfSorted, this
// needs no member/non-member distinction: a location/scale estimate of the
// pool doesn't depend on whether `val` is itself one of the pool's own
// entries, only on the pool's own composition — which already correctly
// excludes an outside player (buildLivePool never added them), giving
// "measured against, not added to" automatically, the same rule percentiles
// now also follow.
export function zPctOfStats(stats, val) {
  if (!stats || val == null) return null;
  let z;
  if (stats.mad > 0) z = (val - stats.median) / stats.mad;
  else if (stats.sd > 0) z = (val - stats.mean) / stats.sd;
  else return null;
  return Math.min(100, Math.max(0, 50 + z * 15));
}

// Live Z-score Grade (item 2, round 2): position weights applied to the
// metric z-scores (already on the 50+z*15 scale) — same shape/formula as
// the existing physicalZGrade() above for the two precomputed pools, now for
// any live pool (Top5/Top9/Custom/All-outfield). A weighted AVERAGE, not a
// re-ranked 0-99 percentile — the whole point of z-mode is a continuous
// score with no pile-up of ties at 99.
export function liveZGrade(pool, rawRecord, roleKey) {
  if (!pool || !roleKey || !rawRecord) return null;
  const weights = GRADE_WEIGHTS[roleKey] || GRADE_WEIGHTS.default;
  let sum = 0, totalW = 0;
  for (const name of ATHLETIC_GRADE_METRIC_NAMES) {
    const key = name.replace(/ /g, '_');
    const val = rawRecord[key];
    if (val == null) continue;
    const z = zPctOfStats(pool.stats?.[key], val);
    if (z == null) continue;
    sum += z * weights[name]; totalW += weights[name];
  }
  return totalW > 0 ? Math.round((sum / totalW) * 10) / 10 : null;
}

// Per-metric live z-score rows [[underscoredKey, zPct], ...] — same shape
// livePercentileRows uses, for callers that show the raw/pct/z metric-basis
// toggle (App.js's sidebar table).
export function liveZRows(pool, rawRecord) {
  const keys = [], zs = [];
  for (const m of PHYSICAL_METRICS) {
    const z = zPctOfStats(pool?.stats?.[m.key], rawRecord?.[m.key]);
    if (z == null) continue;
    keys.push(m.key); zs.push(Math.round(z));
  }
  return { keys, zs };
}

// Live Grade + Archetype for one player's raw record against a live pool —
// same two-pass method (percentile each metric -> position-weighted
// composite -> re-rank composites to 0-99) PlayerCard's league-comparison
// recompute used before this was lifted out here, so App.js's table (Top5/
// Top9/Custom/All-outfield benchmarks) and PlayerCard's profile share the
// exact same math instead of two hand-written copies drifting apart. Grade
// always uses the player's OWN position weights (GRADE_WEIGHTS[roleKey]),
// even when the pool itself is all-outfield (item 2's spec) — only which
// members get ranked against changes, never the weighting.
// `isMember` (default true, see isLivePoolMember above): whether `rawRecord`
// is actually inside `pool`, or an outsider being measured against it (e.g.
// an England 4 CF vs Custom = England 1) — every pool MEMBER is always
// ranked self-inclusively when the shared composites array is built (each
// one genuinely is in that pool, by definition of being in pool.members),
// only the SUBJECT's own composite/metric lookups need the non-member
// formula when they're the outsider.
export function liveGradeAndArchetype(pool, rawRecord, roleKey, isMember = true) {
  if (!pool || !pool.members?.length || !roleKey || !rawRecord) return { grade: null, archetype: null };
  const weights = GRADE_WEIGHTS[roleKey] || GRADE_WEIGHTS.default;
  const compositeOf = (raw, member) => {
    let sum = 0, totalW = 0;
    for (const name of ATHLETIC_GRADE_METRIC_NAMES) {
      const key = name.replace(/ /g, '_');
      const val = raw[key];
      if (val == null) continue;
      const pct = pctOfSorted(pool.sorted[key], val, member);
      if (pct == null) continue;
      sum += pct * weights[name]; totalW += weights[name];
    }
    return totalW > 0 ? sum / totalW : null;
  };
  // Sorted composites cached ON the pool object, keyed by roleKey (weights
  // depend on it) — a live benchmark's Grade is resolved once per TABLE ROW
  // (App.js's resolvePhysBenchmark), so without this a shared pool's
  // 15,000-member composite set would be rebuilt and re-sorted on every
  // single row instead of once per distinct pool+position. Every member
  // here IS actually in the pool, so this always builds with isMember=true,
  // independent of whether the CALLER's own subject happens to be one.
  pool._compositeCache = pool._compositeCache || new Map();
  let composites = pool._compositeCache.get(roleKey);
  if (!composites) {
    composites = pool.members.map(m => compositeOf(m, true)).filter(v => v != null).sort((a, b) => a - b);
    pool._compositeCache.set(roleKey, composites);
  }
  const ownComposite = compositeOf(rawRecord, isMember);
  if (ownComposite == null || !composites.length) return { grade: null, archetype: null };
  const grade = Math.round(pctOfSorted(composites, ownComposite, isMember) * 99 / 100);
  const pct = key => pctOfSorted(pool.sorted[key], rawRecord[key], isMember);
  const avgOf = (a, b) => (a != null && b != null) ? (a + b) / 2 : null;
  const volume = avgOf(pct('Distance_km_p90'), pct('Running_m_p90'));
  const intensity = avgOf(pct('HSR_m_p90'), pct('High_intensity_%'));
  const repeatability = avgOf(pct('Sprints_p90'), pct('Sprint_m_p90'));
  const speed = pct('Top_speed_kmh');
  const archetype = [volume, intensity, repeatability, speed].some(v => v == null) ? null : classifyArchetype(roleKey, volume, intensity, repeatability, speed);
  return { grade, archetype };
}

// Per-metric percentile rows [[underscoredKey, pct], ...] for one raw record
// against a live pool — same shape PlayerCard's own-pool physRadarRows uses,
// minus the label (callers attach their own label table, e.g. PHYSICAL_METRIC_LABEL).
// `isMember` — see liveGradeAndArchetype above.
export function livePercentileRows(pool, rawRecord, isMember = true) {
  const keys = [], pcts = [];
  for (const m of PHYSICAL_METRICS) {
    const pct = pctOfSorted(pool?.sorted?.[m.key], rawRecord?.[m.key], isMember);
    if (pct == null) continue;
    keys.push(m.key); pcts.push(Math.round(pct));
  }
  return { keys, pcts };
}

// Minimum live-pool size (item 3's "< 20 players in a position group" warning)
// below which a Grade/percentile is still shown but flagged as thin.
export const THIN_BENCHMARK_POOL = 20;

// The 5 benchmark league-scope choices (item 3) in sidebar/profile order.
export const BENCHMARK_MODES = [
  { key: 'own', label: 'Own league' },
  { key: 'top5', label: 'Top 5 Leagues' },
  { key: 'top9', label: 'Top 9 Europe' },
  { key: 'all', label: 'All leagues' },
  { key: 'custom', label: 'Custom' },
];

// Single source for the comparison text everywhere a physical benchmark is
// shown (item 1 — the bug this fixes was each surface wording this slightly
// differently, one of them actively wrong: "vs England 1. CMs · All-leagues
// pool" when the pool was actually all leagues). Always states the REAL
// league scope and, when allOutfield, says so instead of a position code.
export function benchmarkLabel({ mode, customLeagues, allOutfield, roleKey, n, ownLeague }) {
  const nTxt = n != null ? ` (n=${n})` : '';
  const roleTxt = roleKey ? `${roleKey}s` : 'players';
  const scopeOf = () => {
    if (mode === 'top5') return 'Top 5 Leagues';
    if (mode === 'top9') return 'Top 9 Europe';
    if (mode === 'all') return 'all leagues';
    if (mode === 'custom') return (customLeagues && customLeagues.size) ? [...customLeagues].sort().map(leagueLabel).join(', ') : 'all leagues';
    return ownLeague || 'own league';
  };
  if (allOutfield) return `vs all outfield players in ${scopeOf()}${nTxt}`;
  if (mode === 'all') return `vs all leagues' ${roleTxt}${nTxt}`;
  if (mode === 'custom' && !(customLeagues && customLeagues.size)) return `vs all leagues' ${roleTxt}${nTxt}`;
  return `vs ${scopeOf()} ${roleTxt}${nTxt}`;
}

// `getAvg` for PlayerCard's/manual entry's physical.json-backed data —
// leagueAverages/leagueAveragesByPosition key each metric by its ORIGINAL
// name (spaces, e.g. "Sprints p90"), not the JSON record's underscored
// field, converted here. `posGroup` (item 3) picks the position-matched
// average (leagueAveragesByPosition) so a CB's benchmark line compares
// against the benchmark league's OWN CBs, not its all-outfield blend —
// falls back to the all-position average if that position's pool is too
// thin to have its own entry (build_physical.py drops no minimum here
// beyond the usual per-league-season floor, but a position slice of a
// small league can still come up empty).
export function physicalLeagueAvgFn(physicalData, season, posGroup) {
  return (league, key) => {
    // build_physical.py's leagueAverages is keyed by Sofascore's own "Wyscout
    // league" field, which (unlike the players master / roster .sh[].l
    // convention everything else here uses) carries NO trailing period
    // ("England 1", not "England 1.") — stripped here, the one place a
    // benchmark league name crosses from one convention to the other.
    const normLeague = league.replace(/\.$/, '');
    const bracket = seasonBracket(season);
    const metricName = key.replace(/_/g, ' ');
    if (physicalData && posGroup) {
      const byPos = physicalData.leagueAveragesByPosition && physicalData.leagueAveragesByPosition[`${normLeague}|${bracket}|${posGroup}`];
      if (byPos) return byPos[metricName];
    }
    const avg = physicalData && physicalData.leagueAverages && physicalData.leagueAverages[`${normLeague}|${bracket}`];
    return avg ? avg[metricName] : null;
  };
}
