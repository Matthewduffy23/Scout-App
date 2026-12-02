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
