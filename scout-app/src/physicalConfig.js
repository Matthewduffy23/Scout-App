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
// mode ('raw'|'pct'|'z') — the one place that suffix-mapping happens, so a
// sort/filter/column never drifts from what the mode selector says it reads.
export function physicalValue(rec, metricKey, mode) {
  if (!rec) return null;
  const m = PHYSICAL_VALUE_MODES.find(v => v.key === mode) || PHYSICAL_VALUE_MODES[1];
  return rec[metricKey + m.suffix] ?? null;
}
