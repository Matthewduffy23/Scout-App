// NextMoveSheet.js — "Next Move Sheet" PNG export, a sibling to Quick Card.
// 1920x1080 canvas, Montserrat embed, double-render toPng export pipeline
// (see handleDownload). Up to 3 of 5 sections, fixed render order (Next
// Move, Skill Translation, Physical Translation, Similar Players, Club
// Fit). Dark is the default theme (QuickCard's own palette/panel tokens —
// see THEMES below), Light stays as an alternate with the same structure.
// Everything inside #nms-card-root is laid out in REAL pixels (no viewBox
// scaling) so the on-screen preview (CSS-scaled down for display only) and
// the exported PNG are pixel-identical. Every control that configures the
// sheet lives in the screen-only sidebar, never inside #nms-card-root — the
// canvas only ever shows data, same as QuickCard's own exported PNG.
//
// Reuses league_styles.json + its Next Move math (band cutoffs, style/
// blended distance matrices) exactly as LeagueStyleView.js computes them,
// and physicalConfig.js's live-pool benchmark engine (pctOfSorted's
// isMember=false "outsider" convention) for the Physical Translation
// section. Similar Players reimplements PlayerCard.js's own getSimilar()
// (not imported — importing from PlayerCard.js would be circular, since
// PlayerCard.js is the one mounting this modal) against the same
// SIM_FEATURES/SIM_WEIGHTS/METRIC_TO_LABEL tables from playerSimilarity.js.
// Club Fit reuses clubFit.js's computeClubFit (and its new clubFitBreakdown
// export, added for the Spotlight cards' strengths/weaknesses bullets) —
// the same scoring every other Club Fit surface in the app uses.
import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  LEAGUE_STRENGTHS, scoreBandColor, latestSeasonDetail,
  seasonBucketMatch, CURRENT_SEASON, formatFoot,
  PRESET_LEAGUES, leagueToRegion, leagueToBand,
} from './constants';
import { useIsMobile, deliverPng, preloadCardImages, withExportTimeout, showExportError } from './utils';
import {
  MONTSERRAT_EMBED_CSS, CREST_BASE, countryToIso2, leagueLogo, leagueFlag,
  photoUrl, LEAGUE_DISPLAY_NAMES, TEAM_FOTMOB_MAP, leagueLabel, leagueDisplayName,
  useLeagueNameOverrides, bareLeague,
} from './cardAssets';
import { usePhotoOverrides, PhotoUploadButton, playerKey } from './TeamReport';
import { quickCardSeason, POSITION_LABELS } from './QuickCard';
import { computeClubFit, clubFitBreakdown } from './clubFit';
import { SIM_FEATURES, SIM_WEIGHTS, METRIC_TO_LABEL } from './playerSimilarity';
import {
  PHYSICAL_METRICS, GRADE_WEIGHTS, ATHLETIC_GRADE_METRIC_NAMES, pctOfSorted, physicalFor,
  MIN_PHYSICAL_MINUTES,
} from './physicalConfig';

// ─── Theme ──────────────────────────────────────────────────────────────────
// Dark reuses QuickCard's own tokens verbatim (BG/HEADER_L/HEADER_R/PANEL_BG/
// PANEL_BORDER/PANEL_SHADOW from QuickCard.js) so a Next Move Sheet PNG reads
// as the same family as a Quick Card PNG. Light keeps the identical panel
// structure (same radius/padding/shadow shape), just recoloured for an
// off-white background — never a second layout.
const ACCENT_PINK = '#ff66c4'; // QuickCard.js's own section-title accent
export const THEMES = {
  dark: {
    mode: 'dark',
    bg: '#0a0f1c',
    headerBg: 'linear-gradient(to right, rgb(23,26,77) 0%, rgb(17,22,42) 100%)', headerBorder: '#1e2d45',
    panelBg: 'linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.025))',
    panelBorder: 'rgba(255,255,255,0.13)',
    panelShadow: '0 8px 24px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)',
    text: '#ffffff', textDim: '#9aa3b8', textFaint: '#7580a0',
    gridLine: 'rgba(255,255,255,0.065)', axisLine: 'rgba(255,255,255,0.32)',
    ringColor: '#ffffff', rowAlt: 'rgba(255,255,255,0.03)',
    accent: ACCENT_PINK,
  },
  light: {
    mode: 'light',
    bg: '#f7f5ef',
    headerBg: 'linear-gradient(to right, #ffffff 0%, #f1efe5 100%)', headerBorder: '#e7e4d9',
    panelBg: 'linear-gradient(180deg, rgba(20,20,10,0.02), rgba(20,20,10,0))',
    panelBorder: '#e4e1d4',
    panelShadow: '0 6px 18px rgba(31,28,20,0.08)',
    text: '#1c2230', textDim: '#565f6e', textFaint: '#858e9d',
    gridLine: 'rgba(28,34,48,0.07)', axisLine: '#9aa0ac',
    ringColor: '#15181f', rowAlt: '#faf9f4',
    accent: '#c2298a',
  },
};

// ─── Shared type scale (minimums for a 1920x1080 canvas read from a Canva
// slide: section titles 22, list/table text 15, small labels 13, axis ticks
// 12 — nothing in this file renders smaller than its category's floor) ─────
const FS_TITLE = 22, FS_LIST = 15, FS_LABEL = 13, FS_AXIS = 12;

const UK_LEAGUES = ['England 1.', 'England 2.', 'England 3.', 'Scotland 1.'];
// Next Move chart filters — same five regions/six bands/three presets the
// main app's own sidebar offers (COUNTRY_TO_REGION, GBE_LEAGUE_BANDS,
// PRESET_LEAGUES in constants.js), reused here rather than re-deriving them.
const NM_REGION_OPTIONS = ['Europe', 'South America', 'North America', 'Africa', 'Asia'];
const NM_BAND_OPTIONS = [1, 2, 3, 4, 5, 6];
const NM_PRESET_OPTIONS = ['Top 5 Europe', 'Top 20 Europe', 'UK'];
// A same-origin 1x1 transparent pixel — the safe onError fallback for every
// small thumbnail image below, so a 404'd photo/crest/logo never leaves a
// broken cross-origin <img src> in the DOM for html-to-image to choke on
// during PNG export (one failure mode aborts the WHOLE render).
const BLANK_PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

// Same bare-vs-dot-period league naming convention LeagueStyleView.js
// bridges (league_styles.json has no trailing period; LEAGUE_STRENGTHS /
// player.league do) — only known mismatch is Saudi Arabia 1./2. <-> Saudi 1/2.
const toBareLeague = (dot) => String(dot || '').trim().replace(/^Saudi Arabia(?=\s\d)/, 'Saudi').replace(/\.$/, '');
const toDotLeague = (bare) => String(bare || '').trim().replace(/^Saudi(?=\s\d)/, 'Saudi Arabia') + '.';
const countryOf = (league) => String(league || '').replace(/\s+\d+\.?\s*$/, '').trim();
const normTeamKey = (t) => String(t || '').trim().toLowerCase();
// Some leagues in league_styles.json only cleared the PHYSICAL coverage
// threshold (build_league_styles.py's MIN_TEAMS/MIN_EFFECTIVE_MATCHES), not
// the style/level one — their `leagues[bare]` record exists (physicalScore
// only) but carries no `level` and is absent from styleOrder/blendOrder
// entirely, so every dist comes back null and Next Move looks "broken"
// (empty lists, lone pivot dot) rather than genuinely empty. Verified
// against the live data (2026-12-08): Greece 1, Denmark 2, Ireland 1,
// Israel 1, Portugal 2 — not a league_styles.json/player.league naming
// mismatch (toBareLeague resolves all of them to the right key).
const hasStyleData = (data, bare) => !!(data && data.leagues && data.leagues[bare] && data.leagues[bare].level != null);
// Item 2: a Projection step is either a specific club or a whole league
// (flag/logo + name, optional 3-suggested-clubs sub-list). An unfilled slot
// is still `{kind}` (no team/league) rather than bare null, so the sidebar
// remembers which picker (Club vs League) to show before anything's chosen.
const isPickFilled = (p) => !!(p && (p.kind === 'league' ? p.league : p.team));

// Season label order (duplicated from constants.js's own ALL_SEASONS/SEASON_ORDER
// lists — same season-transition gotcha flagged everywhere else that keeps a
// copy: bump this alongside the others each transition).
const SEASON_ORDER = ['2018-19', '2019-20', '2020-21', '2021-22', '2022-23', '2023-24', '2024-25', '2025-26', '2026-27'];

// ─── Next Move bands (same cutoffs convention as LeagueStyleView.js) ───────
const BAND_INFO = {
  muchHigher: { label: 'Much higher', color: '#16a34a' },
  higher: { label: 'Higher', color: '#4ade80' },
  similar: { label: 'Similar', color: '#eab308' },
  lower: { label: 'Lower', color: '#fb923c' },
  muchLower: { label: 'Much lower', color: '#ef4444' },
};
function bandOf(diff, cutoffs) {
  if (diff == null || !cutoffs) return null;
  const a = Math.abs(diff);
  if (a <= cutoffs.similar) return 'similar';
  if (a <= cutoffs.higher) return diff > 0 ? 'higher' : 'lower';
  return diff > 0 ? 'muchHigher' : 'muchLower';
}

// ─── Quartile colouring (Skill/Physical Translation dots) ─────────────────
const QUARTILE_COLORS = { red: '#ef4444', orange: '#fb923c', yellow: '#eab308', green: '#16a34a' };
const QUARTILE_LEGEND = [
  ['Top 25%', QUARTILE_COLORS.green], ['Above avg', QUARTILE_COLORS.yellow],
  ['Below avg', QUARTILE_COLORS.orange], ['Bottom 25%', QUARTILE_COLORS.red],
];
export function quartilesOf(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const q = (p) => { const idx = (s.length - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx); return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo); };
  return { q1: q(0.25), median: q(0.5), q3: q(0.75) };
}
export function quartileColor(v, q) {
  if (v == null || !q) return '#94a3b8';
  if (v < q.q1) return QUARTILE_COLORS.red;
  if (v < q.median) return QUARTILE_COLORS.orange;
  if (v < q.q3) return QUARTILE_COLORS.yellow;
  return QUARTILE_COLORS.green;
}
// Small colour key shown under the title in Skill/Physical Translation —
// per spec, so a reader can decode the dot colours without the dashed lines
// needing their own legend.
function QuartileLegend({ t }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8, flexWrap: 'nowrap' }}>
      {QUARTILE_LEGEND.map(([label, color]) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0 }} />
          <span style={{ fontSize: FS_LABEL, color: t.textDim, fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Fit grade (A-E) ────────────────────────────────────────────────────────
// Thresholds calibrated against real computeClubFit output across several
// players/roles/levels (a Championship CF's top-300 pool ran ~51-80, a
// World Class CF's ~40-69, a World Class CB's ~49-82 — the % is only
// meaningful relative to one player's own pool, so there's no fixed number
// that's "the best possible fit" for everyone). These bands extend the
// 70/50 green/orange/grey split every other fit % display in this file
// already uses (ClubFitRow, SpotlightCard's own fitPct colour) into five
// tiers rather than inventing a new scale.
const GRADE_THRESHOLDS = [[75, 'A'], [65, 'B'], [50, 'C'], [35, 'D']];
const GRADE_COLORS = { A: '#16a34a', B: '#4ade80', C: '#eab308', D: '#fb923c', E: '#ef4444' };
function fitGrade(pct) {
  if (pct == null) return null;
  for (const [min, g] of GRADE_THRESHOLDS) if (pct >= min) return g;
  return 'E';
}

function round1(v) { return v == null ? null : Math.round(v * 10) / 10; }
function cmToFeet(cm) { const t = Math.round(Number(cm) / 2.54); const f = Math.floor(t / 12); const i = t % 12; return `${f}'${i}"`; }
// Offscreen-canvas text measurement — used by Similar Players to decide
// whether a name fits a given column width before committing to that many
// columns (see SimilarPlayersSection's auto-reduce-to-2 logic).
let _measureCanvas = null;
function textWidth(text, font) {
  if (!_measureCanvas) _measureCanvas = document.createElement('canvas');
  const ctx = _measureCanvas.getContext('2d');
  ctx.font = font;
  return ctx.measureText(String(text || '')).width;
}
// Greedy word-wrap line count at a given font/width — the same algorithm a
// browser's own text wrapping follows, so this is an exact count rather than
// a width-budget guess.
function wrapLineCount(text, font, maxWidth) {
  const words = String(text || '').split(' ').filter(Boolean);
  if (!words.length) return 1;
  const spaceW = textWidth(' ', font);
  let lines = 1, lineW = -1;
  for (const w of words) {
    const ww = textWidth(w, font);
    if (lineW < 0) { lineW = ww; continue; }
    if (lineW + spaceW + ww <= maxWidth) lineW += spaceW + ww;
    else { lines++; lineW = ww; }
  }
  return lines;
}
// Shrinks a font size (down to minFs) until `text` would actually wrap
// within `lines` lines at availW — used by SpotlightCard so a long fit-note
// sentence shrinks to fit a narrow 4-up column instead of being cut off
// mid-sentence.
function fitTextFontSize(text, availW, maxFs, minFs = 10, lines = 2) {
  let fs = maxFs;
  while (fs > minFs && wrapLineCount(text, `400 ${fs}px Montserrat`, availW) > lines) fs -= 1;
  return fs;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const scaleLinear = ([d0, d1], [r0, r1]) => (v) => d1 === d0 ? (r0 + r1) / 2 : r0 + (v - d0) / (d1 - d0) * (r1 - r0);

// "Nice" tick step (1/2/5x10^n) spanning [min,max] with roughly targetCount ticks.
function niceTicks(min, max, targetCount) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const rawStep = span / targetCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const start = Math.ceil(min / step) * step;
  const out = [];
  for (let v = start; v <= max + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out.length ? out : [min];
}
// Greedy vertical label decluttering: nudges labels (sorted by their natural
// y) apart by at least minGap, then clamps the whole stack back inside
// [yMin,yMax] — used so Next Move's highlighted-league labels never overlap.
function declutterY(items, yMin, yMax, minGap) {
  const sorted = items.map(it => ({ ...it, labelY: it.y })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].labelY - sorted[i - 1].labelY < minGap) sorted[i].labelY = sorted[i - 1].labelY + minGap;
  const overflow = sorted.length ? sorted[sorted.length - 1].labelY - yMax : 0;
  if (overflow > 0) for (const s of sorted) s.labelY -= overflow;
  const underflow = sorted.length ? yMin - sorted[0].labelY : 0;
  if (underflow > 0) for (const s of sorted) s.labelY += underflow;
  return sorted;
}
// How many table rows fit in availH given a header/caption chrome height
// and per-row height, clamped to [minCap, defaultCap] — lets every list-style
// section degrade gracefully (fewer rows, never overflow or an empty gap)
// in a short box instead of a single hardcoded row count that only fits the
// tallest case.
function fitRows(availH, chromeH, rowH, defaultCap, minCap = 2) {
  const fit = Math.floor((availH - chromeH) / rowH);
  return clamp(fit, minCap, defaultCap);
}

// ─── league_styles.json / teams_final.json loaders ─────────────────────────
function useLeagueStyles() {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);
  return data;
}
// teams_final.json isn't otherwise loaded on this route (PlayerCard only
// receives players) — fetched on demand, same pattern PlayerPager.js's own
// loadTeams() uses for the Club Fit career-peak weight. Only used here for
// each club's own `style` label (team_hq's one-pager classification) on the
// Club Fit Spotlight cards; every other Club Fit surface already reads it
// the same way.
function useTeamsFinal() {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    fetch('/teams_final.json').then(r => r.ok ? r.json() : [])
      .then(d => setRows(Array.isArray(d) ? d : (d.teams || [])))
      .catch(() => setRows([]));
  }, []);
  return rows;
}
// Copied from TeamCard.js/TeamIndex.js's own STYLE_COLORS — kept in sync by
// hand if those ever add a new label; a label missing here just shows no chip.
const CLUB_STYLE_COLORS = {
  'Possession-Pressing Based': { bg: '#0e2040', color: '#60a5fa' },
  'Possession Based': { bg: '#0a2e33', color: '#22d3ee' },
  'Vertical Possession Approach': { bg: '#1e1b4b', color: '#818cf8' },
  'Pressing': { bg: '#3a1a05', color: '#fb923c' },
  'Long Ball Style': { bg: '#3a2a05', color: '#fbbf24' },
  'Effective-Structured': { bg: '#0a2e17', color: '#4ade80' },
  'Balanced Style': { bg: '#1e293b', color: '#94a3b8' },
  'Mixed': { bg: '#2e1065', color: '#c084fc' },
  'Low Block': { bg: '#3a0a0a', color: '#f87171' },
  'No Defined Style': { bg: '#1e2d45', color: '#64748b' },
};
function teamStyleTag(teamsFinal, team, leagueDot) {
  if (!teamsFinal || !teamsFinal.length) return null;
  const nTeam = normTeamKey(team), nLeague = normTeamKey(toBareLeague(leagueDot));
  const row = teamsFinal.find(r => normTeamKey(r.team) === nTeam && normTeamKey(r.league) === nLeague);
  return (row && row.style) || null;
}
function levelOf(data, leagueDot) {
  const bare = toBareLeague(leagueDot);
  return data?.leagues?.[bare]?.level ?? null;
}

// Pivot-relative rows for every league in league_styles.json, same shape/math
// LeagueStyleView.js's nmRows builds (dist via style or blended matrix,
// levelDiff vs the pivot).
function computeNextMoveRows(data, pivotBare, includePhysical) {
  if (!data || !pivotBare || !data.leagues[pivotBare]) return [];
  const hasBlend = includePhysical && data.distanceMeta.blendOrder.includes(pivotBare);
  const idxOf = new Map((hasBlend ? data.distanceMeta.blendOrder : data.distanceMeta.styleOrder).map((lg, i) => [lg, i]));
  const matrix = hasBlend ? data.blendedDistance : data.styleDistance;
  const pivotRec = data.leagues[pivotBare];
  const i0 = idxOf.get(pivotBare);
  return Object.entries(data.leagues).map(([league, rec]) => {
    const j = idxOf.get(league);
    const dist = league === pivotBare ? 0 : (i0 == null || j == null ? null : matrix[i0][j]);
    const levelDiff = (rec.level != null && pivotRec.level != null) ? round1(rec.level - pivotRec.level) : null;
    return { league, ...rec, dist, levelDiff };
  }).filter(r => r.league !== pivotBare);
}
function pickStepUp(rows, cutoffs, n = 8) {
  return rows.filter(r => r.dist != null && ['higher', 'muchHigher'].includes(bandOf(r.levelDiff, cutoffs)))
    .sort((a, b) => a.dist - b.dist).slice(0, n);
}
// Strict "similar" band, sorted by closest style. If that band is
// genuinely empty for this pivot (can happen for an extreme league with no
// close peer), widen to the N leagues nearest in LEVEL instead of coming
// back empty — a graceful degrade, never a worse answer than "nothing".
function pickSameLevel(rows, cutoffs, n = 8) {
  let r = rows.filter(r => r.dist != null && bandOf(r.levelDiff, cutoffs) === 'similar').sort((a, b) => a.dist - b.dist);
  if (!r.length) r = rows.filter(r => r.dist != null && r.levelDiff != null).sort((a, b) => Math.abs(a.levelDiff) - Math.abs(b.levelDiff));
  return r.slice(0, n);
}
// Add/remove/reorder for a Step up or Same level list — `resolvedIds` is
// that list's CURRENT effective array (auto-picked or already user-edited,
// doesn't matter which to the caller); every action writes a plain array
// back via setIds, which is what flips the list from "auto" to "explicit".
// Adding a league past the current count bumps count (clamped to 6) so the
// newly-added league is actually visible rather than silently hidden.
function makeLeagueListActions(resolvedIds, setIds, count, setCount) {
  return {
    add: (lg) => {
      if (resolvedIds.includes(lg)) return;
      const next = [...resolvedIds, lg];
      setIds(next);
      if (next.length > count) setCount(Math.min(6, next.length));
    },
    remove: (lg) => setIds(resolvedIds.filter(x => x !== lg)),
    move: (lg, dir) => {
      const arr = [...resolvedIds];
      const i = arr.indexOf(lg);
      if (i < 0) return;
      const j = i + dir;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      setIds(arr);
    },
  };
}

// Current-season score pool for one league+position, minMinutes threshold.
function leagueScorePool(players, leagueDot, roleKey, minMinutes = 900) {
  const pts = [];
  for (const p of (players || [])) {
    if (p.roleKey !== roleKey) continue;
    const rows = (p.seasonsDetailAll || []).filter(sd => sd.league === leagueDot && Number(sd.minutes) >= minMinutes
      && sd.score != null && seasonBucketMatch(String(sd.season), CURRENT_SEASON));
    if (!rows.length) continue;
    const sd = rows.reduce((a, b) => (Number(b.minutes) > Number(a.minutes) ? b : a));
    pts.push({ id: p.id, name: p.name, team: p.team, teamFotmobId: p.teamFotmobId, age: sd.age != null ? Number(sd.age) : Number(p.age), score: Number(sd.score) });
  }
  return pts;
}
// Current-season roster at one specific club, for the Club Fit Spotlight
// depth chart — same current-season row selection as leagueScorePool, keyed
// by club instead of by league-wide minutes threshold (every player counts,
// not just the ones who clear a minutes floor, so a thin squad still shows
// what's actually there).
function clubDepth(players, team, leagueDot, roleKey, excludeId) {
  const nTeam = normTeamKey(team);
  const out = [];
  for (const p of (players || [])) {
    if (p.id === excludeId || p.roleKey !== roleKey) continue;
    if (normTeamKey(p.team) !== nTeam || p.league !== leagueDot) continue;
    const rows = (p.seasonsDetailAll || []).filter(sd => sd.league === leagueDot && seasonBucketMatch(String(sd.season), CURRENT_SEASON));
    const sd = rows.length ? rows.reduce((a, b) => (Number(b.minutes) > Number(a.minutes) ? b : a)) : null;
    out.push({ id: p.id, name: p.name, minutes: sd ? (Number(sd.minutes) || 0) : 0, bestScore: p.careerScore != null ? Math.round(p.careerScore) : null });
  }
  return out.sort((a, b) => b.minutes - a.minutes);
}
// Same depth-row shape as clubDepth's own rows, for a player manually added
// from anywhere in the database (not necessarily on this club's roster, and
// possibly with no minutes at all — a new signing). Minutes read off their
// own current-season row wherever they actually played, not this club;
// bestScore falls back to '—' same as clubDepth whenever careerScore is
// missing, so neither field can crash the card on a thin/new player.
function depthRowForPlayer(p) {
  const rows = (p.seasonsDetailAll || []).filter(sd => seasonBucketMatch(String(sd.season), CURRENT_SEASON));
  const sd = rows.length ? rows.reduce((a, b) => (Number(b.minutes) > Number(a.minutes) ? b : a)) : null;
  return { id: p.id, name: p.name, minutes: sd ? (Number(sd.minutes) || 0) : 0, bestScore: p.careerScore != null ? Math.round(p.careerScore) : null };
}

// ─── Physical Translation: live-pool benchmark engine ──────────────────────
// compositeOf duplicates physicalConfig.js's private compositeOf (inside
// liveGradeAndArchetype) using only its exported pieces — that function
// only ever returns ONE record's final grade, but the chart needs every
// pool member's own grade too (for the dots), so the composite step has to
// be re-usable here.
export function compositeOf(sorted, roleKey, raw, isMember) {
  const weights = GRADE_WEIGHTS[roleKey] || GRADE_WEIGHTS.default;
  let sum = 0, totalW = 0;
  for (const name of ATHLETIC_GRADE_METRIC_NAMES) {
    const key = name.replace(/ /g, '_');
    const val = raw[key];
    if (val == null) continue;
    const pct = pctOfSorted(sorted[key], val, isMember);
    if (pct == null) continue;
    sum += pct * weights[name]; totalW += weights[name];
  }
  return totalW > 0 ? sum / totalW : null;
}
// 350+ min, outfield physical pool for one league+position, for the given
// season bracket (the Physical Translation season selector).
export function leaguePhysicalPool(players, physicalData, leagueDot, roleKey, season) {
  const raw = {}; for (const m of PHYSICAL_METRICS) raw[m.key] = [];
  const members = [];
  if (roleKey === 'GK') return { members, sorted: raw };
  for (const p of (players || [])) {
    if (p.roleKey !== roleKey) continue;
    const rows = (p.seasonsDetailAll || []).filter(sd => sd.league === leagueDot && Number(sd.minutes) >= MIN_PHYSICAL_MINUTES
      && seasonBucketMatch(String(sd.season), season));
    if (!rows.length) continue;
    const sd = rows.reduce((a, b) => (Number(b.minutes) > Number(a.minutes) ? b : a));
    const rec = physicalFor(physicalData, p.id, sd.season);
    if (!rec) continue;
    const member = { id: p.id, name: p.name, team: p.team, teamFotmobId: p.teamFotmobId, age: sd.age != null ? Number(sd.age) : Number(p.age) };
    let any = false;
    for (const m of PHYSICAL_METRICS) { const v = rec[m.key]; if (v != null) { raw[m.key].push(v); member[m.key] = v; any = true; } }
    if (any) members.push(member);
  }
  const sorted = {}; for (const m of PHYSICAL_METRICS) sorted[m.key] = [...raw[m.key]].sort((a, b) => a - b);
  return { members, sorted };
}
// `bucket` restricts the lookup to one season bracket (the Physical
// Translation season selector's '2026-27'/'2025-26' choices) — tries the
// bucket's own literal label first, then its calendar-year twin
// (seasonBracket's convention: '2025-26' and calendar '2025' are the same
// real period). Omit `bucket` to fall back to the newest season with any
// physical record at all.
export function subjectPhysicalRecord(player, physicalData, bucket) {
  const candidates = bucket ? [bucket, bucket.slice(0, 4)] : [...SEASON_ORDER].reverse();
  for (const s of candidates) { const r = physicalFor(physicalData, player.id, s); if (r) return { rec: r, season: s }; }
  return null;
}

// ─── Similar Players (port of PlayerCard.js's getSimilar — see file header) ─
const SIM_MIN_MATCHED = 6;
function simVector(sd, feats, labelMap) {
  const pool = [...(sd.g?.A || []), ...(sd.g?.D || []), ...(sd.g?.P || [])];
  return feats.map(f => { const lbl = labelMap[f]; const item = pool.find(x => x[0] === lbl); return item ? Number(item[1]) : null; });
}
function getSimilarForSheet(player, allPlayers, leagueSet, n = 5) {
  if (!allPlayers?.length) return [];
  const rk = player.roleKey;
  const feats = SIM_FEATURES[rk];
  if (!feats) return [];
  const weights = SIM_WEIGHTS[rk] || {};
  const labelMap = METRIC_TO_LABEL[rk] || {};
  const pSd = latestSeasonDetail(player);
  if (!pSd) return [];
  const pVec = simVector(pSd, feats, labelMap);
  const tgtLs = LEAGUE_STRENGTHS[player.league] || 1e-6;
  let pool = allPlayers.filter(c => c.id !== player.id && c.roleKey === rk);
  if (leagueSet) pool = pool.filter(c => leagueSet.has(c.league));
  const scored = [];
  for (const c of pool) {
    const cSd = latestSeasonDetail(c);
    if (!cSd) continue;
    const cVec = simVector(cSd, feats, labelMap);
    let sumSq = 0, matched = 0;
    for (let i = 0; i < feats.length; i++) {
      if (pVec[i] == null || cVec[i] == null) continue;
      const w = weights[feats[i]] || 1;
      sumSq += ((pVec[i] - cVec[i]) ** 2) * w;
      matched++;
    }
    if (matched < SIM_MIN_MATCHED) continue;
    scored.push({ c, dist: Math.sqrt(sumSq / matched) });
  }
  if (!scored.length) return [];
  const dists = scored.map(s => s.dist);
  const dMin = Math.min(...dists), dMax = Math.max(...dists), range = dMax - dMin;
  return scored.map(({ c, dist }) => {
    const rawSim = (1 - (range > 0 ? (dist - dMin) / range : 0)) * 100;
    const candLs = Math.max(LEAGUE_STRENGTHS[c.league] || 1e-6, 1e-6);
    const ratio = Math.min(candLs / tgtLs, tgtLs / candLs);
    return { ...c, _sim: Math.round(rawSim * (0.8 + 0.2 * ratio)) };
  }).sort((a, b) => b._sim - a._sim).slice(0, n);
}

// ─── Small visual atoms ─────────────────────────────────────────────────────
// Swaps to the local /fallback.png on a 404 rather than just hiding the
// element — a hidden-but-still-broken <img src> is exactly what made the
// PNG export abort entirely (html-to-image's per-image fetch rejects the
// WHOLE render on some failure modes even with imagePlaceholder set); a
// same-origin fallback image never hits that path, and it reads better on
// screen too (silhouette beats a blank gap).
function Photo({ name, team, size = 40, ring, override }) {
  return <img src={override || photoUrl(name, team)} alt="" width={size} height={size}
    style={{ borderRadius: '50%', objectFit: 'cover', background: '#c7cad1', flexShrink: 0, boxSizing: 'border-box', ...(ring ? { border: `3px solid ${ring}` } : {}) }}
    onError={e => { if (e.currentTarget.src.indexOf('/fallback.png') === -1) e.currentTarget.src = '/fallback.png'; }} />;
}
// Same reasoning as Photo's onError above: swap to an inline, same-origin
// 1x1 pixel rather than leaving a broken cross-origin src in the DOM for a
// 404'd crest, so a PNG export of a column full of smaller clubs never hits
// the same "whole render aborts" failure mode.
function Crest({ id, size = 22 }) {
  if (!id) return <div style={{ width: size, height: size, flexShrink: 0 }} />;
  return <img src={`${CREST_BASE}${id}.png`} alt="" width={size} height={size}
    style={{ objectFit: 'contain', flexShrink: 0 }} onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />;
}
function Flag({ league, w = 20, h = 13 }) {
  const url = leagueFlag(league, 40);
  if (!url) return <div style={{ width: w, height: h, flexShrink: 0, background: '#cbd5e1', borderRadius: 2 }} />;
  return <img src={url} alt="" width={w} height={h} style={{ objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
    onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />;
}
// League badge with a flag fallback: several league logos 404 (wrong/missing
// crest file) even though LEAGUE_LOGOS has an entry — onError swaps the SAME
// <img> to the country flag instead of leaving a blank broken image, so a
// league is never shown with nothing at all.
function LeagueBadge({ league, size = 22 }) {
  const logo = leagueLogo(league);
  const flagUrl = leagueFlag(league, 40);
  if (!logo) return <Flag league={league} w={size} h={Math.round(size * 0.64)} />;
  return <img src={logo} alt="" width={size} height={size} style={{ objectFit: 'contain', flexShrink: 0 }}
    onError={e => {
      if (flagUrl && e.currentTarget.src !== flagUrl) { e.currentTarget.onerror = null; e.currentTarget.src = flagUrl; e.currentTarget.style.objectFit = 'cover'; e.currentTarget.style.borderRadius = '2px'; e.currentTarget.width = size; e.currentTarget.height = Math.round(size * 0.64); }
      else { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }
    }} />;
}

// ─── Section chrome ─────────────────────────────────────────────────────────
// Content-area chrome a title+subtitle actually take, in real px — used so
// callers can compute an exact pixel-sized inner content box (position:
// absolute children) instead of leaving flexbox to figure it out. Panel
// tokens (radius/padding/shadow) match QuickCard.js's own PANEL_RADIUS/
// PANEL_PAD/PANEL_SHADOW exactly.
const SEC_PAD = 22, SEC_RADIUS = 14;
const PANEL_CHROME = 59; // title line (28) + subtitle gap(4)+line(17)+margin(10)
function SectionFrame({ title, titleRight, subtitle, children, style, t }) {
  return (
    <div style={{ background: t.panelBg, border: `1px solid ${t.panelBorder}`, borderRadius: SEC_RADIUS, boxShadow: t.panelShadow, padding: SEC_PAD, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', minHeight: 0, ...style }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: FS_TITLE, fontWeight: 700, color: t.accent, lineHeight: '28px' }}>{title}</div>
        {titleRight}
      </div>
      {subtitle && <div style={{ fontSize: FS_LABEL, color: t.textFaint, marginTop: 4, marginBottom: 10, lineHeight: '17px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{subtitle}</div>}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>{children}</div>
    </div>
  );
}
// Inner content box dimensions (real px) available below the title/subtitle,
// inside the panel's own padding — every section uses this instead of flexbox
// for its chart/list layout, so nothing overflows and nothing leaves dead
// space. `extra` reserves additional chrome above the content (e.g. the
// quartile legend row in Skill/Physical Translation).
function innerBox(box, extra = 0) {
  return { w: box.width - SEC_PAD * 2, h: box.height - SEC_PAD * 2 - PANEL_CHROME - extra };
}

// ─── SECTION 1: Next Move chart + step-up / same-level lists ──────────────
// Real px axes: x = style distance (0 = his own league), y = level
// difference, band shading with the band name on the right edge, dashed
// zero-lines on both axes. Only the pivot + the leagues that appear in
// either list are labelled (collision-avoided via declutterY, with a
// leader line when a label had to move); every other league is a small
// faded, unlabelled dot. Gridlines are drawn BEFORE the band tint so the
// colour washes cleanly over them instead of the lines cutting across it.
function NextMoveChart({ width: W, height: H, rows, cutoffs, pivotLeague, highlightSet, t }) {
  const ML = 54, MT = 14, MR = 102, MB = 38;
  const plotW = Math.max(10, W - ML - MR), plotH = Math.max(10, H - MT - MB);
  const maxDist = Math.max(10, ...rows.map(r => r.dist || 0)) * 1.08;
  const maxAbsDiff = Math.max(cutoffs?.higher || 25, ...rows.map(r => Math.abs(r.levelDiff || 0))) * 1.12;
  const x = scaleLinear([0, maxDist], [ML, ML + plotW]);
  const y = scaleLinear([maxAbsDiff, -maxAbsDiff], [MT, MT + plotH]);
  const xTicks = niceTicks(0, maxDist, 4);
  const yTicks = niceTicks(-maxAbsDiff, maxAbsDiff, 4);
  const bandDefs = cutoffs ? [
    { key: 'muchHigher', y0: y(maxAbsDiff), y1: y(cutoffs.higher) },
    { key: 'higher', y0: y(cutoffs.higher), y1: y(cutoffs.similar) },
    { key: 'similar', y0: y(cutoffs.similar), y1: y(-cutoffs.similar) },
    { key: 'lower', y0: y(-cutoffs.similar), y1: y(-cutoffs.higher) },
    { key: 'muchLower', y0: y(-cutoffs.higher), y1: y(-maxAbsDiff) },
  ] : [];
  const hl = rows.filter(r => highlightSet.has(r.league) && r.dist != null && r.levelDiff != null);
  // Collision avoidance covers the pivot's own label too (a PIVOT_KEY sentinel,
  // not a real league name, so it can never collide with one) — otherwise the
  // subject league's bold label could land on top of a same-level neighbour
  // sitting at a near-zero style distance. minGap=20 clears FS_LABEL(13px)
  // text with real line-height breathing room; 16 let two-line pairs touch.
  const PIVOT_KEY = '__pivot__';
  const declutterInput = [{ key: PIVOT_KEY, x: x(0), y: y(0) }, ...hl.map(r => ({ key: r.league, x: x(r.dist), y: y(r.levelDiff) }))];
  const labelItems = declutterY(declutterInput, MT + 6, MT + plotH - 6, 20);
  const labelByKey = new Map(labelItems.map(it => [it.key, it]));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', overflow: 'visible' }}>
      {yTicks.map(v => <line key={'gy' + v} x1={ML} y1={y(v)} x2={ML + plotW} y2={y(v)} stroke={t.gridLine} strokeWidth={1} />)}
      {xTicks.map(v => <line key={'gx' + v} x1={x(v)} y1={MT} x2={x(v)} y2={MT + plotH} stroke={t.gridLine} strokeWidth={1} />)}
      {bandDefs.map(b => <rect key={b.key} x={ML} y={Math.min(b.y0, b.y1)} width={plotW} height={Math.abs(b.y1 - b.y0)} fill={BAND_INFO[b.key].color} opacity={t.mode === 'light' ? 0.08 : 0.11} />)}
      {bandDefs.map(b => {
        const cy = (b.y0 + b.y1) / 2;
        if (Math.abs(b.y1 - b.y0) < 15) return null;
        return <text key={b.key + 'lbl'} x={ML + plotW + 8} y={cy + 4} fontSize={FS_AXIS} fontWeight={700} fill={BAND_INFO[b.key].color} fontFamily="Montserrat">{BAND_INFO[b.key].label}</text>;
      })}
      <line x1={ML} y1={y(0)} x2={ML + plotW} y2={y(0)} stroke={t.axisLine} strokeWidth={1.2} strokeDasharray="5,4" />
      <line x1={x(0)} y1={MT} x2={x(0)} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.2} strokeDasharray="5,4" />
      <line x1={ML} y1={MT} x2={ML} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.3} />
      <line x1={ML} y1={MT + plotH} x2={ML + plotW} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.3} />
      {xTicks.map(v => <text key={'xt' + v} x={x(v)} y={MT + plotH + 18} textAnchor="middle" fontSize={FS_AXIS} fill={t.textFaint} fontFamily="Montserrat">{v}</text>)}
      {yTicks.map(v => <text key={'yt' + v} x={ML - 9} y={y(v) + 4} textAnchor="end" fontSize={FS_AXIS} fill={t.textFaint} fontFamily="Montserrat">{v > 0 ? '+' : ''}{v}</text>)}
      <text x={ML + plotW / 2} y={H - 4} textAnchor="middle" fontSize={FS_AXIS} fill={t.textDim} fontFamily="Montserrat">Style distance from {pivotLeague} (0 = his league) →</text>
      <text transform={`translate(15 ${MT + plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize={FS_AXIS} fill={t.textDim} fontFamily="Montserrat">Level difference</text>
      {rows.filter(r => r.dist != null && r.levelDiff != null && !highlightSet.has(r.league)).map(r => {
        const band = bandOf(r.levelDiff, cutoffs);
        const c = BAND_INFO[band]?.color || t.textFaint;
        return <circle key={r.league} cx={x(r.dist)} cy={y(r.levelDiff)} r={2.6} fill={c} opacity={0.4} />;
      })}
      {hl.map(r => {
        const band = bandOf(r.levelDiff, cutoffs);
        const c = BAND_INFO[band]?.color || t.textFaint;
        return <circle key={r.league} cx={x(r.dist)} cy={y(r.levelDiff)} r={5} fill={c} stroke={t.panelBorder} strokeWidth={1.5} />;
      })}
      {hl.map(r => {
        const it = labelByKey.get(r.league);
        if (!it) return null;
        const dx = x(r.dist), dy = y(r.levelDiff);
        return (
          <g key={r.league + 'lab'}>
            <line x1={dx + 6} y1={dy} x2={dx + 16} y2={it.labelY} stroke={t.textFaint} strokeWidth={1} />
            <text x={dx + 18} y={it.labelY + 4} fontSize={FS_LABEL} fontWeight={600} fill={t.text} fontFamily="Montserrat">{leagueLabel(r.league)}</text>
          </g>
        );
      })}
      <circle cx={x(0)} cy={y(0)} r={9} fill="none" stroke={t.bg} strokeWidth={2.5} />
      <circle cx={x(0)} cy={y(0)} r={7} fill={t.ringColor} stroke={t.bg} strokeWidth={1} />
      {(() => {
        const it = labelByKey.get(PIVOT_KEY);
        const dx = x(0), dy = y(0);
        if (!it) return null;
        return (
          <g>
            <line x1={dx + 8} y1={dy} x2={dx + 18} y2={it.labelY} stroke={t.textFaint} strokeWidth={1} />
            <text x={dx + 20} y={it.labelY + 4} fontSize={FS_LABEL + 1} fontWeight={800} fill={t.text} fontFamily="Montserrat">{pivotLeague}</text>
          </g>
        );
      })()}
    </svg>
  );
}
const NM_COLS = { badge: 28, flag: 20, country: 90, level: 60, dist: 64 };
function NextMoveList({ title, rows, n, t }) {
  const shown = rows.slice(0, n);
  const headerCell = { fontSize: FS_LABEL, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 6 }}>{title}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 2px 6px', borderBottom: `1px solid ${t.panelBorder}` }}>
        <div style={{ width: NM_COLS.badge }} />
        <div style={{ flex: 1, minWidth: 0, ...headerCell }}>League</div>
        <div style={{ width: NM_COLS.country, ...headerCell }}>Country</div>
        <div style={{ width: NM_COLS.level, textAlign: 'right', ...headerCell }}>Level</div>
        <div style={{ width: NM_COLS.dist, textAlign: 'right', ...headerCell }}>Dist</div>
      </div>
      {shown.length ? shown.map(r => (
        <div key={r.league} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 2px', borderBottom: `1px solid ${t.panelBorder}` }}>
          <div style={{ width: NM_COLS.badge, display: 'flex', alignItems: 'center' }}><LeagueBadge league={r.league} size={22} /></div>
          <div style={{ flex: 1, minWidth: 0, fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{leagueLabel(r.league)}</div>
          <div style={{ width: NM_COLS.country, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Flag league={r.league} w={18} h={12} />
            <span style={{ fontSize: FS_LABEL, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{countryOf(r.league)}</span>
          </div>
          <div style={{ width: NM_COLS.level, textAlign: 'right', fontSize: FS_LABEL + 1, fontWeight: 700, color: r.levelDiff > 0 ? '#16a34a' : r.levelDiff < 0 ? '#ea580c' : t.textFaint }}>{r.levelDiff > 0 ? '+' : ''}{r.levelDiff}</div>
          <div style={{ width: NM_COLS.dist, textAlign: 'right', fontSize: FS_LABEL + 1, fontWeight: 700, color: '#2563eb' }}>{round1(r.dist)}</div>
        </div>
      )) : <div style={{ fontSize: FS_LABEL, color: t.textFaint, padding: '8px 2px' }}>No qualifying leagues found</div>}
    </div>
  );
}
const NM_LIST_CHROME = 50, NM_ROW_H = 40;
function NextMoveSection({ box, data, pivotDot, rows, stepUp, sameLevel, t }) {
  const pivotBare = toBareLeague(pivotDot);
  const pivotLabel = leagueLabel(pivotDot);
  const cutoffs = data?.meta?.levelBandCutoffs;
  const highlightSet = useMemo(() => new Set([...stepUp, ...sameLevel].map(r => r.league)), [stepUp, sameLevel]);
  if (!data) return <SectionFrame title="Next Move" subtitle="Loading league styles…" style={box} t={t} />;
  if (!hasStyleData(data, pivotBare)) {
    return (
      <SectionFrame title="Next Move" subtitle={`Not enough match data yet to place ${pivotLabel} by style/level.`} style={box} t={t}>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}>
          <div style={{ textAlign: 'center', maxWidth: 560 }}>
            <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 8 }}>{pivotLabel} hasn't cleared the coverage threshold yet</div>
            <div style={{ fontSize: FS_LABEL, color: t.textFaint, lineHeight: 1.5 }}>
              Style/level comparisons need a minimum amount of tracked match data per league. {pivotLabel} isn't there yet, so a step-up/same-level list can't be calculated reliably. It will appear automatically once enough matches are tracked.
            </div>
          </div>
        </div>
      </SectionFrame>
    );
  }
  const { w: innerW, h: innerH } = innerBox(box);
  const wide = box.width / box.height > 1.3;
  const gap = 16;
  // Default cap tracks whatever the sidebar's "how many" controls actually
  // asked for (up to 6 each) — fitRows still gracefully reduces it if the
  // box is too short to fit that many rows, same degrade as everywhere else.
  const wantRows = Math.max(stepUp.length, sameLevel.length, 4);
  let chartBox, listsBox, listsDir, rowCap;
  if (wide) {
    const chartW = innerW * 0.6 - gap / 2;
    chartBox = { left: 0, top: 0, width: chartW, height: innerH };
    listsBox = { left: chartW + gap, top: 0, width: innerW - chartW - gap, height: innerH };
    listsDir = 'column';
    rowCap = fitRows((innerH - gap) / 2, NM_LIST_CHROME, NM_ROW_H, wantRows);
  } else {
    const chartH = innerH * 0.52;
    chartBox = { left: 0, top: 0, width: innerW, height: chartH };
    listsBox = { left: 0, top: chartH + gap, width: innerW, height: innerH - chartH - gap };
    listsDir = 'row';
    rowCap = fitRows(innerH - chartH - gap, NM_LIST_CHROME, NM_ROW_H, wantRows);
  }
  return (
    <SectionFrame title="Next Move" subtitle={`Where ${pivotLabel} sits vs. every other league, by style and level.`} style={box} t={t}>
      <div style={{ position: 'absolute', ...chartBox }}>
        <NextMoveChart width={chartBox.width} height={chartBox.height} rows={rows} cutoffs={cutoffs} pivotLeague={pivotLabel} highlightSet={highlightSet} t={t} />
      </div>
      <div style={{ position: 'absolute', ...listsBox, display: 'flex', flexDirection: listsDir, gap: 14 }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0 }}><NextMoveList title="Step up, closest in style" rows={stepUp} n={rowCap} t={t} /></div>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0 }}><NextMoveList title="Same level, closest in style" rows={sameLevel} n={rowCap} t={t} /></div>
      </div>
    </SectionFrame>
  );
}

// ─── Shared mini-chart for Skill & Physical Translation ────────────────────
// Real px axes (x = age 16-40, ticks every 4; y = whatever domain/ticks the
// caller passes — shared across both Skill and Physical panels). Every pool
// member is a plain dot coloured by where it falls in this column's own
// quartile split (red below Q1, orange Q1→median, yellow median→Q3, green
// above Q3); three dashed lines mark those same cutoffs, unlabelled (the
// QuartileLegend above the chart explains the colours instead). The subject
// is the same dot colour with a bold ring plus a background-colour halo
// behind it, so it reads clearly against a cluster of other dots on either
// theme.
function TranslationChart({ width: W, height: H, points, subject, yDomain, yTicks, yAxisLabel, quartiles, t }) {
  const ML = 54, MT = 10, MR = 10, MB = 40;
  const plotW = Math.max(10, W - ML - MR), plotH = Math.max(10, H - MT - MB);
  const xTicks = [16, 20, 24, 28, 32, 36, 40];
  const x = scaleLinear([16, 40], [ML, ML + plotW]);
  const [yMin, yMax] = yDomain;
  const y = scaleLinear([yMax, yMin], [MT, MT + plotH]);
  const ageOf = (p) => clamp(p.age, 16, 40);
  const colorFor = (v) => quartileColor(v, quartiles);
  const qLines = quartiles ? [quartiles.q1, quartiles.median, quartiles.q3] : [];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', overflow: 'visible' }}>
      {yTicks.map(v => <line key={'gy' + v} x1={ML} y1={y(v)} x2={ML + plotW} y2={y(v)} stroke={t.gridLine} strokeWidth={1} />)}
      {xTicks.map(v => <line key={'gx' + v} x1={x(v)} y1={MT} x2={x(v)} y2={MT + plotH} stroke={t.gridLine} strokeWidth={1} />)}
      <line x1={ML} y1={MT} x2={ML} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.2} />
      <line x1={ML} y1={MT + plotH} x2={ML + plotW} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.2} />
      {xTicks.map(v => <text key={'xt' + v} x={x(v)} y={MT + plotH + 17} textAnchor="middle" fontSize={FS_LABEL} fill={t.textFaint} fontFamily="Montserrat">{v}</text>)}
      {yTicks.map(v => <text key={'yt' + v} x={ML - 8} y={y(v) + 4} textAnchor="end" fontSize={FS_LABEL} fill={t.textFaint} fontFamily="Montserrat">{v}</text>)}
      <text x={ML + plotW / 2} y={H - 4} textAnchor="middle" fontSize={FS_LABEL} fill={t.textDim} fontFamily="Montserrat">Age</text>
      <text transform={`translate(13 ${MT + plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize={FS_LABEL} fill={t.textDim} fontFamily="Montserrat">{yAxisLabel}</text>
      {qLines.map((v, i) => v != null && <line key={'ql' + i} x1={ML} y1={y(v)} x2={ML + plotW} y2={y(v)} stroke={t.axisLine} strokeWidth={1.2} strokeDasharray="5,3" />)}
      {points.map((p, i) => <circle key={p.id || i} cx={x(ageOf(p))} cy={y(p.y)} r={3.8} fill={colorFor(p.y)} opacity={0.85} />)}
      {subject && <circle cx={x(ageOf(subject))} cy={y(subject.y)} r={10} fill="none" stroke={t.bg} strokeWidth={2.5} />}
      {subject && <circle cx={x(ageOf(subject))} cy={y(subject.y)} r={7.5} fill={colorFor(subject.y)} stroke={t.ringColor} strokeWidth={3} />}
    </svg>
  );
}

const TRANS_LEGEND_H = 28;
// ─── SECTION 2: Skill Translation ──────────────────────────────────────────
const SKILL_MIN_MINUTES = 400;
function SkillTranslationSection({ box, player, players, translationLeagues, showLegend, t }) {
  const legendH = showLegend ? TRANS_LEGEND_H : 0;
  const { w: innerW, h: innerH } = innerBox(box, legendH);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const headingH = 24;
  const chartH = innerH - headingH - 4;

  const pools = useMemo(() => translationLeagues.map(lg => leagueScorePool(players, lg, player.roleKey, SKILL_MIN_MINUTES).filter(p => p.id !== player.id)), [translationLeagues, players, player.roleKey, player.id]);
  const allScores = [player.careerScore, ...pools.flat().map(p => p.score)].filter(Number.isFinite);
  const rawMin = Math.min(...allScores), rawMax = Math.max(...allScores);
  const yMin = Math.floor((rawMin - 3) / 5) * 5, yMax = Math.ceil((rawMax + 3) / 5) * 5;
  const yTicks = []; for (let v = yMin; v <= yMax; v += 5) yTicks.push(v);

  return (
    <SectionFrame title="Skill Translation" subtitle="Dashed lines: league quartiles and average." style={box} t={t}>
      {showLegend && <div style={{ position: 'absolute', top: 0, left: 0 }}><QuartileLegend t={t} /></div>}
      <div style={{ position: 'absolute', top: legendH, left: 0, width: innerW, height: innerH, display: 'flex', gap }}>
        {translationLeagues.map((lg, i) => {
          const pool = pools[i];
          const quartiles = quartilesOf(pool.map(p => p.score));
          return (
            <div key={lg} style={{ width: colW, display: 'flex', flexDirection: 'column' }}>
              <div style={{ height: headingH, fontSize: FS_LIST, fontWeight: 700, color: t.text, textAlign: 'center' }}>{lg.replace(/\.$/, '')}</div>
              <div style={{ height: chartH }}>
                <TranslationChart width={colW} height={chartH} points={pool.map(p => ({ id: p.id, age: p.age, y: p.score }))}
                  subject={{ age: Number(player.age), y: player.careerScore }}
                  yDomain={[yMin, yMax]} yTicks={yTicks} yAxisLabel="Career score" quartiles={quartiles} t={t} />
              </div>
            </div>
          );
        })}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 3: Physical Translation ───────────────────────────────────────
function PhysicalTranslationSection({ box, player, players, physicalData, translationLeagues, showLegend, season = CURRENT_SEASON, t }) {
  const subj = player.roleKey === 'GK' ? null : subjectPhysicalRecord(player, physicalData, season);
  const noPhys = player.roleKey === 'GK' || !subj;
  const subtitlePrefix = `Athletic Grade · ${season}`;
  if (noPhys) {
    return (
      <SectionFrame title="Physical Translation" subtitle={`${subtitlePrefix} · benchmarked against each league's own players (outsider rule, 0-99).`} style={box} t={t}>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textFaint, fontSize: FS_LIST }}>
          {player.roleKey === 'GK' ? 'No physical benchmark for goalkeepers.' : `No physical data for ${season}.`}
        </div>
      </SectionFrame>
    );
  }
  const legendH = showLegend ? TRANS_LEGEND_H : 0;
  const { w: innerW, h: innerH } = innerBox(box, legendH);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const headingH = 24;
  const chartH = innerH - headingH - 4;
  const yTicks = [0, 25, 50, 75, 100];
  return (
    <SectionFrame title="Physical Translation" subtitle={`${subtitlePrefix} · Dashed lines: league quartiles and average.`} style={box} t={t}>
      {showLegend && <div style={{ position: 'absolute', top: 0, left: 0 }}><QuartileLegend t={t} /></div>}
      <div style={{ position: 'absolute', top: legendH, left: 0, width: innerW, height: innerH, display: 'flex', gap }}>
        {translationLeagues.map(lg => {
          const { members, sorted } = leaguePhysicalPool(players, physicalData, lg, player.roleKey, season);
          if (members.length < 5) {
            return (
              <div key={lg} style={{ width: colW, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 6 }}>{lg.replace(/\.$/, '')}</div>
                <div style={{ fontSize: FS_LABEL, color: t.textFaint, textAlign: 'center' }}>No physical data for this league</div>
              </div>
            );
          }
          const composites = members.map(m => compositeOf(sorted, player.roleKey, m, true)).filter(v => v != null);
          const sortedComposites = [...composites].sort((a, b) => a - b);
          const dots = members.map(m => {
            const c = compositeOf(sorted, player.roleKey, m, true);
            if (c == null) return null;
            return { id: m.id, age: m.age, y: Math.round(pctOfSorted(sortedComposites, c, true) * 99 / 100) };
          }).filter(Boolean);
          const quartiles = quartilesOf(dots.map(d => d.y));
          const isMember = player.league === lg;
          const subjComposite = subj ? compositeOf(sorted, player.roleKey, subj.rec, isMember) : null;
          const subjGrade = subjComposite != null ? Math.round(pctOfSorted(sortedComposites, subjComposite, isMember) * 99 / 100) : null;
          return (
            <div key={lg} style={{ width: colW, display: 'flex', flexDirection: 'column' }}>
              <div style={{ height: headingH, fontSize: FS_LIST, fontWeight: 700, color: t.text, textAlign: 'center' }}>{lg.replace(/\.$/, '')}</div>
              <div style={{ height: chartH }}>
                <TranslationChart width={colW} height={chartH} points={dots}
                  subject={subjGrade != null ? { age: Number(player.age), y: subjGrade } : null}
                  yDomain={[0, 100]} yTicks={yTicks} yAxisLabel="Athletic Grade" quartiles={quartiles} t={t} />
              </div>
            </div>
          );
        })}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 4: Similar Players ─────────────────────────────────────────────
const SIM_ROW_H = 46, SIM_HEADER_H = 24;
function SimilarTableHeader({ t }) {
  const cell = { fontSize: FS_LABEL, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_HEADER_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 28 }} />
      <div style={{ width: 16 }} />
      <div style={{ flex: 1, minWidth: 0, ...cell }}>Player</div>
      <div style={{ width: 44, textAlign: 'right', ...cell }}>Score</div>
      <div style={{ width: 8, flexShrink: 0 }} />
      <div style={{ width: 58, textAlign: 'right', ...cell }}>Match</div>
    </div>
  );
}
// Two-line row: full name on its own line, "club · league · age" below it,
// a small club crest sitting before the name (not a separate trailing
// column) — no name is ever truncated. See SimilarPlayersSection's
// auto-reduce-to-2-columns logic, which widens the column first if a name
// wouldn't fit at the requested column count. Every size here scales off
// rowH (same approach as ClubFitRow) so a 3-per-column board reads as big
// rows and an 8-10-per-column board stays compact, with no unused gap at
// the panel's bottom either way.
function SimilarPlayerRow({ p, rowH = SIM_ROW_H, t, photoOverrides }) {
  const photoSize = clamp(Math.round(rowH * 0.6), 20, 64);
  const crestSize = clamp(Math.round(rowH * 0.32), 14, 30);
  const nameFs = clamp(Math.round(rowH * 0.27), 13, 22);
  const metaFs = clamp(Math.round(rowH * 0.19), 11, 15);
  const numFs = clamp(Math.round(rowH * 0.24), 13, 19);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: rowH, borderBottom: `1px solid ${t.panelBorder}` }}>
      <Photo name={p.name} team={p.team} size={photoSize} override={photoOverrides && photoOverrides[playerKey(p)]} />
      <Crest id={p.teamFotmobId} size={crestSize} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: nameFs, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
        <div style={{ fontSize: metaFs, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.team} · {leagueLabel(p.league)} · {p.age}y</div>
      </div>
      <div style={{ width: 44, textAlign: 'right', fontSize: numFs, fontWeight: 700, color: scoreBandColor(p.careerScore) }}>{p.careerScore != null ? Math.round(p.careerScore) : '—'}</div>
      <div style={{ width: 8, flexShrink: 0 }} />
      <div style={{ width: 58, textAlign: 'right', fontSize: numFs, fontWeight: 700, color: p._sim == null ? t.textFaint : p._sim >= 70 ? '#16a34a' : p._sim >= 50 ? '#ea580c' : t.textFaint }}>{p._sim != null ? `${p._sim}%` : '—'}</div>
    </div>
  );
}
const SIM_SHOW_OPTIONS = [3, 5, 8, 10];
const SIM_COLUMN_DEFS = [
  { key: 'own', label: (player) => `In ${leagueLabel(player.league)}` },
  { key: 'stepup', label: () => 'One step up' },
  { key: 'samelevel', label: () => 'Same level' },
  { key: 'uk', label: () => 'UK' },
];
// manualIds: ordered player ids the user searched for and added to THIS
// column — pinned first (in that order), then auto matches fill the rest,
// skipping any id already manually pinned. manualSimById looks up each
// manual pick's real match% from a full-pool ranking computed once at the
// section level (see SimilarPlayersSection's fullRanked) — null (shown as
// "—") if the pick doesn't clear SIM_MIN_MATCHED against this player at all.
function simColumnRows(key, ctx) {
  const { player, players, stepUpDotLeagues, sameLevelDotLeagues, perCol, manualIds = [], manualSimById } = ctx;
  let leagueSet = null;
  if (key === 'own') leagueSet = new Set([player.league]);
  else if (key === 'stepup') leagueSet = stepUpDotLeagues.length ? new Set(stepUpDotLeagues) : null;
  else if (key === 'samelevel') leagueSet = sameLevelDotLeagues.length ? new Set(sameLevelDotLeagues) : null;
  else if (key === 'uk') leagueSet = new Set(UK_LEAGUES);
  const manualSet = new Set(manualIds);
  const autoN = perCol + manualIds.length;
  let autoRows = leagueSet ? getSimilarForSheet(player, players, leagueSet, autoN) : [];
  let widened = false;
  if (!autoRows.length) { autoRows = getSimilarForSheet(player, players, null, autoN); widened = true; }
  autoRows = autoRows.filter(r => !manualSet.has(r.id));
  const manualPlayers = manualIds.map(id => players.find(p => p.id === id)).filter(Boolean)
    .map(p => ({ ...p, _sim: manualSimById ? (manualSimById.get(p.id) ?? null) : null, _manual: true }));
  const rows = [...manualPlayers, ...autoRows].slice(0, perCol);
  return { rows, widened };
}
// Diacritic-folded player search over the full roster, restricted to the
// target's own roleKey (Similar Players compares like-for-like) — same
// fold/debounce-free pattern as useClubSearch above.
function usePlayerSearchChoices(players, query, roleKey, excludeIds) {
  return useMemo(() => {
    const fold = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const q = fold((query || '').trim());
    if (q.length < 2) return [];
    const out = [];
    for (const p of (players || [])) {
      if (!p || p.roleKey !== roleKey || excludeIds.includes(p.id)) continue;
      if (!fold(p.name).includes(q)) continue;
      out.push(p);
      if (out.length >= 30) break;
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [players, query, roleKey, excludeIds]);
}
// Same diacritic-folded search, but across every position/roleKey — Depth
// picks are squad-fit additions (a target club's CB depth might reasonably
// include a converted FB, a youth CM, etc.), not a like-for-like comparison,
// so it must not be restricted to the subject's own roleKey the way Similar
// Players' usePlayerSearchChoices above is.
function useAnyPlayerSearchChoices(players, query, excludeIds) {
  return useMemo(() => {
    const fold = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const q = fold((query || '').trim());
    if (q.length < 2) return [];
    const out = [];
    for (const p of (players || [])) {
      if (!p || excludeIds.includes(p.id)) continue;
      if (!fold(p.name).includes(q)) continue;
      out.push(p);
      if (out.length >= 30) break;
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [players, query, excludeIds]);
}
// Per-column manual-add editor: search any player in the database, reorder
// (↑↓) or remove the ones already added — mirrors LeagueListEditor's own
// add/remove/reorder pattern so it looks and behaves the same way.
function SimPlayerListEditor({ label, playerIds, players, roleKey, onAdd, onRemove, onMove, cfgText, cfgFaint, cfgBorder, photoOverrides, setPhotoOverrides }) {
  const [query, setQuery] = useState('');
  const choices = usePlayerSearchChoices(players, query, roleKey, playerIds);
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label} — manual adds</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
        {playerIds.map((id, i) => {
          const p = players.find(x => x.id === id);
          if (!p) return null;
          return (
            <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: FS_LABEL, color: cfgText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              {photoOverrides && <PhotoUploadButton playerKeyVal={playerKey(p)} photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides} />}
              <button type="button" disabled={i === 0} onClick={() => onMove(id, -1)} style={{ ...tinyBtn(cfgBorder, cfgFaint), opacity: i === 0 ? 0.35 : 1 }}>↑</button>
              <button type="button" disabled={i === playerIds.length - 1} onClick={() => onMove(id, 1)} style={{ ...tinyBtn(cfgBorder, cfgFaint), opacity: i === playerIds.length - 1 ? 0.35 : 1 }}>↓</button>
              <button type="button" onClick={() => onRemove(id)} style={tinyBtn(cfgBorder, '#f87171')}>✕</button>
            </div>
          );
        })}
        {!playerIds.length && <div style={{ fontSize: 10.5, color: cfgFaint, fontStyle: 'italic' }}>None added.</div>}
      </div>
      <input style={qcInputStyle} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search any player…" />
      {choices.length > 0 && (
        <div style={{ border: `1px solid ${cfgBorder}`, borderRadius: 6, marginTop: 4, maxHeight: 150, overflowY: 'auto', background: '#0e1e38' }}>
          {choices.map(p => (
            <div key={p.id} onClick={() => { onAdd(p.id); setQuery(''); }}
              style={{ padding: '6px 9px', fontSize: FS_LABEL, color: '#e2e8f4', cursor: 'pointer', borderBottom: '1px solid #13233d' }}>
              {p.name}<span style={{ color: '#64748b' }}> — {p.team}, {leagueLabel(p.league)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function SimilarPlayersSection({ box, player, players, stepUpDotLeagues, sameLevelDotLeagues, columns, perCol, manualByCol, t, photoOverrides }) {
  const requested = columns.length ? columns : ['own'];
  const { w: innerW, h: innerH } = innerBox(box);
  // No upper clamp — rows fill whatever height the panel gives them (same
  // "available height / count" rule ClubFitColumnsSection's rowH uses), so
  // a 3-per-column board reads as big rows with no empty gap at the bottom.
  const rowH = Math.max(28, (innerH - (SIM_HEADER_H + 24)) / perCol);
  const gap = 16;

  // Full-pool ranking, computed once and only when at least one column has
  // a manual pick — used purely to look up a manual pick's real match%
  // (getSimilarForSheet's own topN would otherwise cut them off before they
  // ever got ranked).
  const anyManual = Object.values(manualByCol || {}).some(ids => ids && ids.length);
  const fullRanked = useMemo(() => anyManual ? getSimilarForSheet(player, players, null, players.length || 1) : [], [anyManual, player, players]);
  const manualSimById = useMemo(() => new Map(fullRanked.map(r => [r.id, r._sim])), [fullRanked]);

  const buildCols = (keys) => keys.map(key => {
    const def = SIM_COLUMN_DEFS.find(d => d.key === key);
    const manualIds = (manualByCol && manualByCol[key]) || [];
    const { rows, widened } = simColumnRows(key, { player, players, stepUpDotLeagues, sameLevelDotLeagues, perCol, manualIds, manualSimById });
    return { key, title: def.label(player), rows, widened };
  });

  let activeCols = requested, n = activeCols.length, colW = (innerW - gap * (n - 1)) / n, cols = buildCols(activeCols);
  // No name is ever cut: if the requested column count leaves less room for
  // the name text than the longest name on the sheet actually needs, fall
  // back to 2 (wider) columns instead of truncating.
  if (n > 2) {
    const photoSize = clamp(Math.round(rowH * 0.6), 20, 64);
    const nameFs = clamp(Math.round(rowH * 0.27), 13, 22);
    const rowChrome = photoSize + 16 /* crest */ + 44 /* score */ + 58 /* match */ + 8 /* spacer */ + 40 /* flex gaps */;
    const nameBudget = colW - rowChrome;
    const font = `600 ${nameFs}px Montserrat`;
    const longestName = Math.max(0, ...cols.flatMap(c => c.rows.map(p => textWidth(p.name, font))));
    if (longestName > nameBudget) {
      activeCols = activeCols.slice(0, 2);
      n = 2;
      colW = (innerW - gap * (n - 1)) / n;
      cols = buildCols(activeCols);
    }
  }
  return (
    <SectionFrame title="Similar Players" subtitle="Percentile + z-score distance, league-strength adjusted." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {cols.map(col => (
          <div key={col.key} style={{ width: colW, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: col.widened ? 2 : 6 }}>{col.title}</div>
            {col.widened && <div style={{ fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic', marginBottom: 4 }}>widened — no match in scope</div>}
            <SimilarTableHeader t={t} />
            {col.rows.map(p => <SimilarPlayerRow key={p.id} p={p} rowH={rowH} t={t} photoOverrides={photoOverrides} />)}
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 5: Club Fit ────────────────────────────────────────────────────
// No "League" text column — a flag replaces it (see ClubFitRow), so this
// header has nothing to label there beyond the flag's own width.
function ClubTableHeader({ t }) {
  const cell = { fontSize: FS_LABEL, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_HEADER_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 26 }} />
      <div style={{ flex: 1, minWidth: 0, ...cell }}>Club</div>
      <div style={{ width: 26 }} />
      <div style={{ width: 54, textAlign: 'right', ...cell }}>Fit</div>
    </div>
  );
}
// Row height fills whatever the panel gives it (see ClubFitColumnsSection —
// rowH = available height / count), so a 3-per-column board reads as big,
// card-like rows while an 8-per-column board stays compact; every size here
// scales off rowH rather than a fixed constant. No league text column (it
// used to truncate club names to make room) — just a flag, freeing the name
// to wrap onto a second line instead of ellipsis-ing.
function ClubFitRow({ team, fitPct, showMode = 'grade', rowH = SIM_ROW_H, colW, t }) {
  const crestSize = clamp(Math.round(rowH * 0.5), 18, 64);
  const flagW = clamp(Math.round(rowH * 0.26), 16, 38);
  const fitFs = clamp(Math.round(rowH * 0.22), 14, 34);
  // Font size comes off rowH first, then gets shrunk (never below 12) until
  // the longest SINGLE WORD in the name actually fits the column — a tall,
  // narrow column (big rows, 3-up columns) would otherwise size the text
  // off row height alone and only discover mid-word overflow at render
  // time, which is exactly the awkward "Manches-ter City" break this guards
  // against (overflowWrap:break-word still breaks a too-wide single word).
  let nameFs = clamp(Math.round(rowH * 0.2), 13, 30);
  if (colW) {
    const nameBudget = Math.max(40, colW - 26 - 26 - 54 - 24);
    const longestWord = team.team.split(' ').reduce((a, b) => (b.length > a.length ? b : a), '');
    while (nameFs > 12 && textWidth(longestWord, `600 ${nameFs}px Montserrat`) > nameBudget) nameFs -= 1;
  }
  // Plain wrap + a 2-line-tall clip — never line-clamp (it renders its own
  // "…" on overflow, which is exactly what a club name must never show).
  const nameLineH = Math.round(nameFs * 1.2);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: rowH, borderBottom: `1px solid ${t.panelBorder}`, boxSizing: 'border-box' }}>
      <div style={{ width: 26, flexShrink: 0, display: 'flex', justifyContent: 'center' }}><Crest id={team.fotmobId} size={crestSize} /></div>
      <div style={{ flex: 1, minWidth: 0, maxHeight: Math.min(rowH, nameLineH * 2), fontSize: nameFs, lineHeight: `${nameLineH}px`, fontWeight: 600, color: t.text, whiteSpace: 'normal', overflowWrap: 'break-word', overflow: 'hidden' }}>{team.team}</div>
      <div style={{ width: 26, flexShrink: 0, display: 'flex', justifyContent: 'center' }}><LeagueBadge league={team.league} size={flagW} /></div>
      {showMode === 'grade' ? (
        <div style={{ width: 54, flexShrink: 0, textAlign: 'right', fontSize: fitFs, fontWeight: 800, color: fitGrade(fitPct) ? GRADE_COLORS[fitGrade(fitPct)] : t.textFaint }}>{fitGrade(fitPct) || '—'}</div>
      ) : (
        <div style={{ width: 54, flexShrink: 0, textAlign: 'right', fontSize: fitFs, fontWeight: 700, color: fitPct == null ? t.textFaint : fitPct >= 70 ? '#16a34a' : fitPct >= 50 ? '#ea580c' : t.textFaint }}>{fitPct != null ? `${Math.round(fitPct)}%` : '—'}</div>
      )}
    </div>
  );
}
// team|league → fotmobId lookup off the roster already in memory, so Club
// Fit's crests (computeClubFit itself returns no fotmobId) use the exact
// same crest source as every other section.
function useClubCrestMap(players) {
  return useMemo(() => {
    const m = new Map();
    for (const p of (players || [])) {
      if (!p.team) continue;
      const k = `${p.team}|${p.league}`;
      if (!m.has(k)) m.set(k, p.teamFotmobId);
    }
    return m;
  }, [players]);
}
const CF_COLUMN_DEFS = [
  { key: 'uk', label: 'UK' },
  { key: 'stepup', label: 'Step up' },
  { key: 'samelevel', label: 'Same level' },
  { key: 'mypicks', label: 'My picks' },
];
function cfColumnRows(key, ctx) {
  const { clubFitAll, stepUpDotLeagues, sameLevelDotLeagues, perCol, myPicks } = ctx;
  if (key === 'mypicks') {
    const rows = (myPicks || []).slice(0, perCol).map(pick => {
      const found = clubFitAll.find(c => normTeamKey(c.team) === normTeamKey(pick.team) && c.league === pick.league);
      return found || { team: pick.team, league: pick.league, finalFit: null };
    });
    return { rows, widened: false };
  }
  const leagueSet = key === 'uk' ? new Set(UK_LEAGUES) : key === 'stepup' ? new Set(stepUpDotLeagues) : new Set(sameLevelDotLeagues);
  let rows = clubFitAll.filter(c => leagueSet.has(c.league)).slice(0, perCol);
  let widened = false;
  if (!rows.length) { rows = clubFitAll.slice(0, perCol); widened = true; }
  return { rows, widened };
}
function ClubFitColumnsSection({ box, clubFitAll, stepUpDotLeagues, sameLevelDotLeagues, perCol, columns, myPicks, crestMap, showMode, t }) {
  const effective = columns.filter(k => k !== 'mypicks' || (myPicks && myPicks.length)).length
    ? columns.filter(k => k !== 'mypicks' || (myPicks && myPicks.length))
    : ['uk'];
  const { w: innerW, h: innerH } = innerBox(box);
  const n = effective.length;
  const gap = 16, colW = (innerW - gap * (n - 1)) / n;
  const cols = effective.map(key => {
    const def = CF_COLUMN_DEFS.find(d => d.key === key);
    const { rows, widened } = cfColumnRows(key, { clubFitAll, stepUpDotLeagues, sameLevelDotLeagues, perCol, myPicks });
    return { key, title: def.label, rows, widened };
  });
  // Row height fills the panel for whatever count is chosen (3 columns of
  // clubs read as big, card-like rows; 8 stays compact) — see ClubFitRow,
  // which scales crest/text size off rowH. A fixed chrome height is reserved
  // in EVERY column (the "widened" note slot included, blank when unused)
  // regardless of whether that particular column actually widened, so every
  // column's table header — and every row below it — lines up on one grid.
  const TITLE_H = 24, WIDENED_H = 16;
  const chrome = TITLE_H + WIDENED_H + SIM_HEADER_H;
  const rowH = Math.max(20, (innerH - chrome) / perCol);
  return (
    <SectionFrame title="Club Fit" subtitle="Reuses the app's own Club Fit scoring — best-fitting clubs by league scope." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {cols.map(col => (
          <div key={col.key} style={{ width: colW, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ height: TITLE_H, lineHeight: `${TITLE_H}px`, fontSize: FS_LIST, fontWeight: 700, color: t.text }}>{col.title}</div>
            <div style={{ height: WIDENED_H, lineHeight: `${WIDENED_H}px`, fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic', overflow: 'hidden', whiteSpace: 'nowrap' }}>
              {col.widened ? 'widened — showing overall best fits' : ''}
            </div>
            <ClubTableHeader t={t} />
            {col.rows.map(c => <ClubFitRow key={c.team + c.league} rowH={rowH} colW={colW} team={{ team: c.team, league: c.league, fotmobId: crestMap.get(`${c.team}|${c.league}`) }} fitPct={c.finalFit} showMode={showMode} t={t} />)}
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── Club Fit Spotlight ─────────────────────────────────────────────────────
// Every size here is shared across all 3 cards (computed once in
// ClubFitSpotlightSection), not per-card — that's what keeps row 1 of every
// card, row 2 of every card, etc. at the same y. ROW1 fits a 2-line club
// name; BULLET/NOTE are tall enough for 2 lines of wrapped text so neither
// ever needs an ellipsis.
const SPOT_ROW1_H = 64, SPOT_ROW2_H = 26, SPOT_DIVIDER_H = 9, SPOT_DEPTH_HEAD_H = 18,
  SPOT_DEPTH_ROW_H = 19, SPOT_BULLETS_HEAD_H = 18, SPOT_BULLET_H = 44, SPOT_NOTE_H = 40, SPOT_GAP = 7,
  SPOT_GAP_LG = 18; // extra breathing room specifically between the depth block and Fit notes
// Depth is grouped by roleKey (the same coarse group clubDepth/computeClubFit
// use), not the exact raw position token — POSITION_LABELS is keyed by the
// raw token (RB/LCB/DMF/...) and doesn't cover every roleKey value, so this
// is its own small map rather than a lookup that would come back undefined
// for FB/CM/ATT/ST.
const ROLE_GROUP_LABELS = { GK: 'Goalkeeper', CB: 'Centre Back', FB: 'Full Back', CM: 'Central Midfield', ATT: 'Winger / AM', CF: 'Striker' };
// Plural, short form for fit-note sentences ("...their current CFs") — kept
// separate from ROLE_GROUP_LABELS since that one needs the singular full name.
const ROLE_GROUP_PLURAL = { GK: 'GKs', CB: 'CBs', FB: 'FBs', CM: 'CMs', ATT: 'wingers/AMs', CF: 'CFs' };
// Style tag -> career-label substrings that matter most for how that club
// plays, so a Spotlight card's auto fit notes lean on the stats that
// actually define its style rather than picking by raw percentile gap
// alone ("prefer metrics that matter for that club's style tag").
const STYLE_METRIC_HINTS = {
  'Possession-Pressing Based': ['Pass', 'Progressive', 'PAdj Interceptions'],
  'Possession Based': ['Pass', 'Progressive Pass', 'Passes to F3rd', 'Smart Pass'],
  'Vertical Possession Approach': ['Progressive', 'Forward Pass', 'Passes to F3rd'],
  'Pressing': ['PAdj Interceptions', 'Defensive Duel', 'Accelerations'],
  'Long Ball Style': ['Aerial', 'Long Pass'],
  'Effective-Structured': ['Pass %', 'Defensive Duel'],
  'Low Block': ['Defensive Duel', 'Aerial', 'Shots Blocked'],
};
function styleMatches(label, styleTag) {
  const hints = STYLE_METRIC_HINTS[styleTag];
  return !!hints && hints.some(h => label.includes(h));
}
// Real-number formatting for a career-label metric: percentage labels
// (already 0-100) round to a whole number with a trailing "%"; everything
// else is a per-90 count/rate, 2dp under 3 (xG/xA-scale) else 1dp.
function fmtMetricValue(raw, label) {
  if (raw == null) return '—';
  if (/%$/.test(label)) return `${Math.round(raw)}%`;
  return Math.abs(raw) < 3 ? raw.toFixed(2) : raw.toFixed(1);
}
const metricWord = (label) => String(label).replace(/,?\s*%$/, '').trim();
// Proper scouting-statement fit note with real numbers, e.g. "Would be
// their top CF for xG (0.52 vs 0.41 p90)", "Less involved in Passes than
// their CFs (14 vs 22 p90)" — see clubFitBreakdown's tgtRaw/clubRaw/isTop.
function fitNoteSentence(d, roleKey) {
  const who = ROLE_GROUP_PLURAL[roleKey] || 'squad';
  const roleSing = ROLE_GROUP_LABELS[roleKey] || 'player';
  const suffix = /%$/.test(d.label) ? '' : ' p90';
  const tgtStr = fmtMetricValue(d.tgtRaw, d.label);
  const clubStr = fmtMetricValue(d.clubRaw, d.label);
  const word = metricWord(d.label);
  const cmp = d.clubRaw != null ? ` (${tgtStr} vs ${clubStr}${suffix})` : ` (${tgtStr}${suffix})`;
  if (d.kind === 'up') {
    if (d.isTop) return `Top ${roleSing} for ${word}${cmp}`;
    return `Stronger in ${word} than their ${who}${cmp}`;
  }
  return `Less involved in ${word} than their ${who}${cmp}`;
}
// Default fit-note bullets: 2 strongest + 1 weakest, with a style-tag-aware
// re-sort first (metrics matching the club's style tag are preferred among
// otherwise-comparable candidates) — the starting point a sidebar edit then
// overrides. Only bullets with a club-squad raw average get generated (no
// number to quote otherwise).
function defaultSpotlightBullets(breakdownAll, roleKey, styleTag) {
  const withNums = breakdownAll.filter(d => d.clubRaw != null);
  const pickPreferred = (pool, n) => {
    if (!styleTag) return pool.slice(0, n);
    const styled = pool.filter(d => styleMatches(d.label, styleTag));
    const rest = pool.filter(d => !styleMatches(d.label, styleTag));
    return [...styled, ...rest].slice(0, n);
  };
  const strengthsPool = withNums.filter(d => d.diff > 0); // diff-desc already
  const weakPool = [...withNums.filter(d => d.diff < 0)].sort((a, b) => a.diff - b.diff); // most-negative first
  const strengths = pickPreferred(strengthsPool, 2);
  const weak = pickPreferred(weakPool, 1);
  const picked = [...strengths.map(d => ({ ...d, kind: 'up' })), ...weak.map(d => ({ ...d, kind: 'down' }))].slice(0, 4);
  return picked.map((d, i) => ({ id: `auto-${i}-${d.label}`, text: fitNoteSentence(d, roleKey), kind: d.kind, checked: true, custom: false }));
}
// Style tag to actually show: a sidebar override wins outright; otherwise the
// team_hq label, auto-hidden when it's literally "No Defined Style" (nothing
// to show) unless the user explicitly un-hides it.
function resolveStyleTag(auto, edit) {
  const override = (edit?.styleTagOverride || '').trim();
  const text = override || auto || '';
  const autoHidden = !override && (!auto || auto === 'No Defined Style');
  const hidden = edit?.styleTagHidden != null ? edit.styleTagHidden : autoHidden;
  return { text, hidden };
}
function levelChip(diff, t) {
  if (diff == null) return null;
  const color = diff > 1 ? '#16a34a' : diff < -1 ? '#ea580c' : t.textFaint;
  return (
    <span style={{ fontSize: FS_LABEL, fontWeight: 700, color, border: `1px solid ${color}55`, borderRadius: 10, padding: '2px 8px', whiteSpace: 'nowrap' }}>
      Level {diff > 0 ? '+' : ''}{diff}
    </span>
  );
}
// Purely presentational — every editable bit (style tag, which depth rows,
// which fit-note bullets, the one-line note) arrives already resolved from
// the modal's spotlightEdits state, so this never reads sidebar state itself.
// depthRows/bulletRows/hasDepthBlock are shared across every card in the
// section (see ClubFitSpotlightSection) — this card always renders exactly
// that many slots, filling with blank space past its own last real row, so
// every block sits at the same y as its neighbours regardless of how much
// data THIS club actually has.
function SpotlightCard({ club, crestMap, roleLabel, lvlDiff, styleTag, depthList, depthHidden, noDepthCandidates, bullets, noBulletCandidates, note, hasDepthBlock, depthRows, depthRowH = SPOT_DEPTH_ROW_H, bulletRows, bulletRowH = SPOT_BULLET_H, spreadEvenly, grade, showMode, width, height, t }) {
  const fitPct = club.finalFit;
  const styleColors = (styleTag && !styleTag.hidden && styleTag.text) ? (CLUB_STYLE_COLORS[styleTag.text] || { bg: t.rowAlt, color: t.textDim }) : null;
  const pctColor = fitPct == null ? t.textFaint : fitPct >= 70 ? '#16a34a' : fitPct >= 50 ? '#ea580c' : t.textFaint;

  return (
    <div style={{ width, height, boxSizing: 'border-box', background: t.rowAlt, border: `1px solid ${t.panelBorder}`, borderRadius: 10, padding: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: spreadEvenly ? 'space-between' : 'flex-start' }}>
      <div style={{ height: SPOT_ROW1_H, marginBottom: SPOT_GAP, display: 'flex', alignItems: 'center', gap: 10 }}>
        <Crest id={crestMap.get(`${club.team}|${club.league}`)} size={42} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Plain wrap, never line-clamp — a club name is never cut with "…". */}
          <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, lineHeight: '17px', maxHeight: 34, whiteSpace: 'normal', overflowWrap: 'break-word', overflow: 'hidden' }}>{club.team}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, marginTop: 2 }}>
            <LeagueBadge league={club.league} size={16} />
            <span style={{ fontSize: FS_LABEL, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{leagueLabel(club.league)}</span>
          </div>
        </div>
        {showMode === 'grade' ? (
          grade
            ? <div style={{ fontSize: 26, fontWeight: 800, color: GRADE_COLORS[grade], flexShrink: 0 }}>{grade}</div>
            : <div style={{ fontSize: 12, fontWeight: 700, color: t.textFaint, flexShrink: 0, textAlign: 'right', maxWidth: 70, lineHeight: '14px' }}>Pick a grade</div>
        ) : (
          <div style={{ fontSize: 22, fontWeight: 800, color: pctColor, flexShrink: 0 }}>{fitPct != null ? `${Math.round(fitPct)}%` : '—'}</div>
        )}
      </div>
      <div style={{ height: SPOT_ROW2_H, marginBottom: SPOT_GAP, display: 'flex', alignItems: 'center', gap: 6 }}>
        {styleColors && <span style={{ fontSize: FS_LABEL, fontWeight: 600, background: styleColors.bg, color: styleColors.color, borderRadius: 10, padding: '2px 9px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flexShrink: 1 }}>{styleTag.text}</span>}
        <div style={{ flexShrink: 0 }}>{levelChip(lvlDiff, t)}</div>
      </div>
      <div style={{ height: SPOT_DIVIDER_H, marginBottom: SPOT_GAP, borderTop: `1px solid ${t.panelBorder}` }} />
      {hasDepthBlock && (
        <>
          <div style={{ height: SPOT_DEPTH_HEAD_H, fontSize: FS_LABEL, fontWeight: 700, color: t.text, textTransform: 'uppercase', letterSpacing: '.03em' }}>
            {depthHidden ? '' : `Depth — ${roleLabel}`}
          </div>
          {Array.from({ length: depthRows }).map((_, i) => {
            const p = depthHidden ? null : depthList[i];
            if (p) return (
              <div key={p.id} style={{ height: depthRowH, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: FS_LABEL, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                <span style={{ fontSize: FS_AXIS, color: t.textFaint, flexShrink: 0 }}>{p.minutes ? `${p.minutes.toLocaleString()}′` : '—'}</span>
                <span style={{ fontSize: FS_LABEL, fontWeight: 700, color: p.bestScore != null ? scoreBandColor(p.bestScore) : t.textFaint, flexShrink: 0, width: 26, textAlign: 'right' }}>{p.bestScore ?? '—'}</span>
              </div>
            );
            if (i === 0 && !depthHidden && noDepthCandidates) return (
              <div key={i} style={{ height: depthRowH, display: 'flex', alignItems: 'center', fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic' }}>No other data for this position.</div>
            );
            return <div key={i} style={{ height: depthRowH }} />; // blank filler — keeps every card's blocks below at the same y
          })}
        </>
      )}
      <div style={{ height: SPOT_BULLETS_HEAD_H, marginTop: hasDepthBlock ? SPOT_GAP_LG : SPOT_GAP, fontSize: FS_LABEL, fontWeight: 700, color: t.text, textTransform: 'uppercase', letterSpacing: '.03em' }}>
        Fit notes
      </div>
      {Array.from({ length: bulletRows }).map((_, i) => {
        const b = bullets[i];
        if (b) {
          // Real-number fit notes run longer than the old percentile-only
          // text, and a 4-up board's columns are much narrower than a 1-up
          // one — shrink the font (never below 10px) rather than cut the
          // sentence off mid-number. maxLines comes off the ACTUAL row
          // height this section allocated (bulletRowH, which itself shrinks
          // on a short card — see ClubFitSpotlightSection) rather than a
          // fixed 3, so a note always wraps to fit the slot it was given.
          const bulletTextW = Math.max(40, width - 14 * 2 - 22);
          const maxLines = Math.max(1, Math.floor((bulletRowH - 2) / (FS_LABEL * 1.18)));
          const bFs = fitTextFontSize(b.text, bulletTextW, FS_LABEL, 10, maxLines);
          const bLineH = Math.round(bFs * 1.18);
          return (
            <div key={b.id || i} style={{ height: bulletRowH, display: 'flex', alignItems: 'flex-start', gap: 6, boxSizing: 'border-box', paddingTop: 2 }}>
              <span style={{ color: b.kind === 'up' ? '#16a34a' : '#ef4444', fontSize: FS_AXIS, flexShrink: 0, lineHeight: `${bLineH}px` }}>{b.kind === 'up' ? '▲' : '▼'}</span>
              {/* Wraps up to maxLines, plain overflow:hidden past that — never an ellipsis. */}
              <span style={{ flex: 1, minWidth: 0, fontSize: bFs, color: t.text, lineHeight: `${bLineH}px`, maxHeight: Math.min(bulletRowH, bLineH * maxLines), whiteSpace: 'normal', overflowWrap: 'break-word', overflow: 'hidden' }}>{b.text}</span>
            </div>
          );
        }
        if (i === 0 && noBulletCandidates) return (
          <div key={i} style={{ height: bulletRowH, display: 'flex', alignItems: 'center', fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic' }}>Not enough squad data for a comparison.</div>
        );
        return <div key={i} style={{ height: bulletRowH }} />;
      })}
      {/* A note is screen-only until someone writes one — never a sidebar-hint
          placeholder baked into the PNG. Wraps up to 2 lines, never an ellipsis.
          Skipped entirely (not even an empty reserved slot) when spreadEvenly —
          the section decided no card in this set has a note, so the card's own
          flex justify-content:space-between already spreads the real blocks
          down the card instead of leaving this slot's height dead at the bottom. */}
      {!spreadEvenly && (
        <div style={{ height: SPOT_NOTE_H, marginTop: SPOT_GAP, boxSizing: 'border-box', borderTop: note ? `1px dashed ${t.panelBorder}` : 'none', paddingTop: note ? 6 : 0 }}>
          {note && <span style={{ fontSize: FS_LABEL, color: t.text, lineHeight: '15px', maxHeight: 30, display: 'block', whiteSpace: 'normal', overflowWrap: 'break-word', overflow: 'hidden' }}>{note}</span>}
        </div>
      )}
    </div>
  );
}
function ClubFitSpotlightSection({ box, clubsInfo, roleLabel, showMode, t }) {
  const { w: innerW, h: innerH } = innerBox(box);
  const gap = 16;
  const n = Math.max(clubsInfo.length, 1);
  const colW = (innerW - gap * (n - 1)) / n;

  // Shared block sizing — computed ONCE from the section's own height, then
  // applied identically to every card (see SpotlightCard), which is what
  // makes the cards line up row for row instead of each card sizing its own
  // blocks off its own content. If NONE of the cards have a note, the NOTE
  // block is skipped entirely (not just left blank) and its height is freed
  // up for SpotlightCard's own justify-content:space-between to spread the
  // real blocks evenly down the card instead of leaving it all as dead space
  // at the bottom — safe to do section-wide only when it's true for every
  // card, so alignment across cards is never broken.
  const rawMaxDepth = clubsInfo.length ? Math.max(0, ...clubsInfo.map(c => c.depthHidden ? 0 : c.depthList.length)) : 0;
  const rawMaxBullets = clubsInfo.length ? Math.max(0, ...clubsInfo.map(c => c.bullets.length)) : 0;
  const hasDepthBlock = rawMaxDepth > 0;
  const spreadEvenly = clubsInfo.length > 0 && clubsInfo.every(c => !c.note);
  const fixedNonList = SPOT_ROW1_H + SPOT_GAP + SPOT_ROW2_H + SPOT_GAP + SPOT_DIVIDER_H + SPOT_GAP
    + (hasDepthBlock ? SPOT_DEPTH_HEAD_H + SPOT_GAP_LG : 0) + SPOT_BULLETS_HEAD_H + SPOT_GAP + (spreadEvenly ? 0 : SPOT_NOTE_H);
  const remaining = Math.max(0, innerH - fixedNonList);
  // Every ticked fit note (up to 4) and every depth row (up to 4) always
  // gets its own slot — a note is never dropped for lack of space. Instead
  // the two blocks split whatever vertical room a short card (a quarter
  // panel, say) actually has, weighted so bullets (which may wrap to
  // several lines) get roughly double a depth row's share; each block's OWN
  // row height is what then shrinks (and, for notes, the font — see
  // SpotlightCard's fitTextFontSize call) rather than its row count.
  const depthRows = hasDepthBlock ? clamp(rawMaxDepth, 1, 4) : 0;
  const bulletRows = clamp(Math.max(rawMaxBullets, 1), 1, 4);
  const depthWeight = depthRows * 0.85, bulletWeight = bulletRows * 1.6;
  const totalWeight = depthWeight + bulletWeight || 1;
  const depthRowH = depthRows ? clamp((remaining * depthWeight / totalWeight) / depthRows, 12, SPOT_DEPTH_ROW_H) : 0;
  const bulletRowH = bulletRows ? clamp((remaining * bulletWeight / totalWeight) / bulletRows, 20, 56) : SPOT_BULLET_H;

  return (
    <SectionFrame title="Club Fit" titleRight={<span style={{ fontSize: FS_LABEL, color: t.textFaint, fontWeight: 600 }}>Spotlight</span>} subtitle="Hand-picked clubs — fit, style, squad depth and note." style={box} t={t}>
      {clubsInfo.length ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
          {clubsInfo.map(info => (
            <SpotlightCard key={info.key} club={info.club} crestMap={info.crestMap} roleLabel={roleLabel}
              lvlDiff={info.lvlDiff} styleTag={info.styleTag}
              depthList={info.depthList} depthHidden={info.depthHidden} noDepthCandidates={info.noDepthCandidates}
              bullets={info.bullets} noBulletCandidates={info.noBulletCandidates}
              note={info.note} hasDepthBlock={hasDepthBlock} depthRows={depthRows} depthRowH={depthRowH}
              bulletRows={bulletRows} bulletRowH={bulletRowH}
              spreadEvenly={spreadEvenly} grade={info.grade} showMode={showMode}
              width={colW} height={innerH} t={t} />
          ))}
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textFaint, fontSize: FS_LIST }}>
          Pick up to 4 clubs in the sidebar.
        </div>
      )}
    </SectionFrame>
  );
}

// ─── Projection (Phase B) ───────────────────────────────────────────────────
// Default "what to improve" points for a target club: clubFitBreakdown's
// already-exported per-metric gaps (player's own-league percentile vs that
// specific club's own players at his position), most-negative first — the
// biggest gaps vs what's "typical" for that club's squad. A deliberate
// blanket simplification of "typical starter in the target league": the
// target CLUB's own players stand in for "the league", reusing the exact
// engine Club Fit Spotlight's own default bullets already read (one
// implementation, not a second hand-rolled league-wide pool) rather than
// building a separate league-position benchmark pool from scratch.
function defaultProjectionImprovePoints(breakdownAll, roleKey, n = 3) {
  return breakdownAll
    .filter(d => d.clubRaw != null && d.diff < 0)
    .sort((a, b) => a.diff - b.diff)
    .slice(0, n)
    .map(d => fitNoteSentence({ ...d, kind: 'down' }, roleKey));
}
// Item 2 redesign: bigger centred crests/logos, name+league under each step,
// arrows+timeframe centred between steps, no fit grades (dropped per spec —
// the sidebar's own grade override lived only here, so it's gone, not just
// hidden). crestSize shrinks as more steps are on the canvas so 2 or 3 steps
// never crowd a 1920-wide card.
function ProjectionClubBadge({ crestId, team, league, isCurrent, crestSize, t }) {
  return (
    <div style={{ width: crestSize + 110, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <Crest id={crestId} size={crestSize} />
      <div style={{ fontSize: FS_TITLE, fontWeight: 800, color: t.text, marginTop: 14, lineHeight: 1.25, maxWidth: crestSize + 100 }}>{team}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7, minWidth: 0 }}>
        <LeagueBadge league={league} size={18} />
        <span style={{ fontSize: FS_LIST, color: t.textFaint, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{leagueLabel(league)}</span>
      </div>
      {isCurrent && <div style={{ fontSize: FS_LABEL, color: t.textFaint, fontWeight: 700, marginTop: 12, textTransform: 'uppercase', letterSpacing: '.05em' }}>Current club</div>}
    </div>
  );
}
// A league-wide step (Item 2: "each step can be a CLUB or a LEAGUE") — flag/
// logo + name, with an optional "Show 3 suggested clubs" sub-list (auto from
// Club Fit for that league, editable per slot in the sidebar).
function ProjectionLeagueBadge({ info, crestSize, crestMap, t }) {
  return (
    <div style={{ width: crestSize + 130, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <LeagueBadge league={info.league} size={crestSize} />
      <div style={{ fontSize: FS_TITLE, fontWeight: 800, color: t.text, marginTop: 14, lineHeight: 1.25 }}>{leagueLabel(info.league)}</div>
      <div style={{ fontSize: FS_LIST, color: t.textFaint, marginTop: 6 }}>{countryOf(info.league)}</div>
      {info.showSuggested && info.suggestedClubs.length > 0 && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 9, width: '100%' }}>
          <div style={{ fontSize: FS_LABEL, color: t.textFaint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>Clubs to target</div>
          {info.suggestedClubs.map(c => (
            <div key={`${c.team}|${c.league}`} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
              <Crest id={crestMap.get(`${c.team}|${c.league}`)} size={24} />
              <span style={{ fontSize: FS_LIST - 1, color: t.text, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.team}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function ProjectionArrow({ timeframe, improvePoints, t }) {
  return (
    <div style={{ flex: '1 1 140px', minWidth: 130, maxWidth: 260, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 8 }}>
      <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.accent, marginBottom: 12, whiteSpace: 'nowrap' }}>{timeframe}</div>
      <svg width="100%" height="12" viewBox="0 0 100 12" preserveAspectRatio="none" style={{ display: 'block', width: '100%' }}>
        <line x1="2" y1="6" x2="92" y2="6" stroke={t.axisLine} strokeWidth="2" />
        <path d="M 84 1 L 94 6 L 84 11" fill="none" stroke={t.axisLine} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {improvePoints.length > 0 && (
        <div style={{ marginTop: 14, width: '100%', boxSizing: 'border-box', padding: '0 8px' }}>
          {improvePoints.map((pt, i) => (
            <div key={i} style={{ fontSize: FS_LIST - 1, color: t.textDim, lineHeight: 1.4, marginBottom: 7, textAlign: 'center' }}>
              <span style={{ color: t.accent }}>• </span>{pt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
// `picks`: [{ key, kind:'club'|'league', club?, league?, crestId?, timeframe,
// improvePoints, showSuggested?, suggestedClubs? }], one per chosen step
// (2-3), already resolved by the modal (edited timeframe/improve points/
// suggested clubs merged in, same convention as spotlightClubInfo).
function ProjectionSection({ box, player, picks, crestMap, showCurrent = true, t }) {
  // Box count drives crest size — the current-club badge counts as one of
  // the boxes only when it's actually shown, so turning it off doesn't
  // shrink the remaining boxes as if a box were still there.
  const totalBoxes = picks.length + (showCurrent ? 1 : 0);
  const crestSize = totalBoxes <= 2 ? 88 : totalBoxes === 3 ? 76 : 64;
  return (
    <SectionFrame title="Projection" subtitle="Pathway to 2-3 target clubs or leagues, with what to improve and a timeframe for each step." style={box} t={t}>
      {picks.length ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: 6, overflow: 'hidden', padding: '10px 8px' }}>
          {showCurrent && <ProjectionClubBadge crestId={player.teamFotmobId} team={player.team} league={player.league} isCurrent crestSize={crestSize} t={t} />}
          {picks.map((info, i) => (
            <React.Fragment key={info.key}>
              {/* The first step's arrow carries "what to improve vs. his current
                  club" — meaningless with no current-club box on screen, so it's
                  the one arrow skipped when showCurrent is off; every later arrow
                  (step-to-step) is unaffected. */}
              {(showCurrent || i > 0) && <ProjectionArrow timeframe={info.timeframe} improvePoints={info.improvePoints} t={t} />}
              {info.kind === 'league'
                ? <ProjectionLeagueBadge info={info} crestSize={crestSize} crestMap={crestMap} t={t} />
                : <ProjectionClubBadge crestId={info.crestId} team={info.club.team} league={info.club.league} crestSize={crestSize} t={t} />}
            </React.Fragment>
          ))}
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textFaint, fontSize: FS_LIST }}>
          Pick 2-3 target clubs or leagues in the sidebar.
        </div>
      )}
    </SectionFrame>
  );
}

// ─── Header / Footer ────────────────────────────────────────────────────────
const CANVAS_W = 1920, CANVAS_H = 1080, FOOTER_H = 40, PAD = 32, GAP = 20;
const HEADER_H = { full: 176, slim: 56, none: 0 };
const CORNER_TAG_H = 24;
// "·" separator used throughout the header meta lines — a plain span so it
// inherits whatever size/colour the surrounding flex row already set.
function Dot({ color }) { return <span style={{ color, flexShrink: 0 }}>·</span>; }
function SheetHeaderFull({ player, hideScore, t, photoOverrides }) {
  const { sd, sdLeague, statsRow } = useMemo(() => quickCardSeason(player, {}), [player]);
  const teamFull = sd.team || (statsRow.team && statsRow.team !== 'nan' ? statsRow.team : '') || player.team;
  // Crest must follow the season's own club, not always the player's CURRENT
  // one — a season row at a different club (two-club season, since-moved
  // player) needs that club's own FotMob id (same cross-season fix
  // QuickCard.js/PlayerScoutingCard.js apply), else the crest silently shows
  // whichever club teamFotmobId points to regardless of what's displayed.
  const normTeam = (s) => s ? s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim() : '';
  const crestId = teamFull === player.team ? player.teamFotmobId : (TEAM_FOTMOB_MAP[teamFull] || TEAM_FOTMOB_MAP[normTeam(teamFull)] || '');
  const rawPosToken = (player.position || '').split(',')[0].trim();
  const posLabel = POSITION_LABELS[rawPosToken] || rawPosToken;
  const leagueDisplay = leagueDisplayName(sdLeague);
  const natFlagIso = countryToIso2(player.birthCountry);
  const foot = formatFoot(player.foot);
  const heightStr = player.height ? cmToFeet(player.height) : '';
  const TEXT_LEFT = 164;
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: CANVAS_W, height: HEADER_H.full, background: t.headerBg, borderBottom: `1px solid ${t.headerBorder}`, boxSizing: 'border-box' }}>
      <img src={(photoOverrides && photoOverrides[playerKey(player)]) || photoUrl(player.name, player.team)} alt="" style={{ position: 'absolute', left: -8, top: 9, width: 158, height: 158, objectFit: 'cover', objectPosition: 'center top', borderRadius: '0 12px 12px 0' }}
        onError={e => { if (e.currentTarget.src.indexOf('/fallback.png') === -1) e.currentTarget.src = '/fallback.png'; }} />
      <div style={{ position: 'absolute', left: TEXT_LEFT, top: 16, fontSize: 44, fontWeight: 700, color: t.text, lineHeight: 1, letterSpacing: '-0.6px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 820 }}>{player.name}</div>
      <div style={{ position: 'absolute', left: TEXT_LEFT, top: 66, display: 'flex', alignItems: 'center', gap: 8, fontSize: 20, whiteSpace: 'nowrap' }}>
        <span style={{ color: t.text, fontWeight: 600 }}>{posLabel}</span>
        <Dot color={t.textFaint} />
        <span style={{ color: t.textDim, fontWeight: 500 }}>{player.age} yrs</span>
        {natFlagIso && <><Dot color={t.textFaint} /><img src={`https://flagcdn.com/w40/${natFlagIso}.png`} alt="" width={24} height={16} style={{ borderRadius: 2, flexShrink: 0 }} /></>}
        {foot !== '—' && <><Dot color={t.textFaint} /><span style={{ color: t.textDim, fontWeight: 500 }}>{foot}</span></>}
        {heightStr && <><Dot color={t.textFaint} /><span style={{ color: t.textDim, fontWeight: 500 }}>{heightStr}</span></>}
      </div>
      <div style={{ position: 'absolute', left: TEXT_LEFT, top: 100, display: 'flex', alignItems: 'center', gap: 8 }}>
        <LeagueBadge league={sdLeague} size={22} />
        <span style={{ fontSize: 17, color: t.text, fontWeight: 600, whiteSpace: 'nowrap' }}>{leagueDisplay}</span>
        <span style={{ fontSize: FS_LABEL, color: t.textFaint }}>{sd.season || ''}</span>
      </div>
      <div style={{ position: 'absolute', left: TEXT_LEFT, top: 134, display: 'flex', alignItems: 'baseline', gap: 9 }}>
        <span style={{ fontSize: 19, fontWeight: 700, color: t.text }}>{statsRow.mins ? statsRow.mins.toLocaleString() : '—'}</span>
        <span style={{ fontSize: FS_AXIS, color: t.textFaint, textTransform: 'uppercase' }}>mins</span>
        {!hideScore && player.careerScore != null && (
          <span style={{ marginLeft: 8, fontSize: FS_LIST, fontWeight: 800, padding: '4px 11px', borderRadius: 6, background: scoreBandColor(player.careerScore), color: '#07090f' }}>{Math.round(player.careerScore)}</span>
        )}
      </div>
      {/* Club identity sits right after the player column (divider + crest +
          name), never pinned to the far canvas edge — this sheet has far
          less to show than Quick Card's header, so right-anchoring it left a
          wide dead gap between the two blocks at full 1920px width. */}
      <div style={{ position: 'absolute', left: 610, top: 24, bottom: 24, width: 1, background: t.headerBorder }} />
      {crestId && (
        <img src={`${CREST_BASE}${crestId}.png`} alt="" style={{ position: 'absolute', left: 650, top: 20, width: 100, height: 132, objectFit: 'contain', filter: t.mode === 'light' ? 'none' : 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))' }}
          onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />
      )}
      <div style={{ position: 'absolute', left: crestId ? 766 : 650, top: 62, maxWidth: 480 }}>
        <div style={{ fontSize: 24, fontWeight: 800, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{teamFull}</div>
        <div style={{ fontSize: 13, color: t.textFaint, marginTop: 8, textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>Next Step</div>
      </div>
    </div>
  );
}
// One clean title bar: just the player's name + the sheet's own label, same
// line — nothing else (no photo, crest, league or score). For dropping the
// sheet into a slide where the body sections carry all the real content.
function SheetHeaderSlim({ player, t }) {
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: CANVAS_W, height: HEADER_H.slim, background: t.headerBg, borderBottom: `1px solid ${t.headerBorder}`, boxSizing: 'border-box', display: 'flex', alignItems: 'baseline', padding: `0 ${PAD}px`, gap: 10 }}>
      <span style={{ fontSize: 30, fontWeight: 700, color: t.text, whiteSpace: 'nowrap' }}>{player.name}</span>
      <span style={{ fontSize: 19, fontWeight: 500, color: t.textDim, whiteSpace: 'nowrap' }}>Next Step</span>
    </div>
  );
}
// 'none' header mode: ONLY "Player · Next Step" as a small title top-left —
// no photo, no score, every pixel of the canvas otherwise belongs to sections.
function CornerTag({ player, t }) {
  return (
    <div style={{ position: 'absolute', left: PAD, top: PAD - 4, height: CORNER_TAG_H, display: 'flex', alignItems: 'baseline', gap: 6 }}>
      <span style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text }}>{player.name}</span>
      <span style={{ fontSize: FS_LABEL, fontWeight: 500, color: t.textFaint }}>· Next Step</span>
    </div>
  );
}
function SheetFooter({ footerText, t }) {
  const date = new Date().toISOString().slice(0, 10);
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 0, width: CANVAS_W, height: FOOTER_H, display: 'flex', alignItems: 'center', padding: `0 ${PAD}px`, fontSize: FS_LABEL, color: t.textFaint, borderTop: `1px solid ${t.panelBorder}` }}>
      <span>Data: Wyscout, Sofascore · {date}</span>
      {footerText ? <span style={{ marginLeft: 16, color: t.textDim }}>{footerText}</span> : null}
    </div>
  );
}

// ─── Layout engine for 1/2/3 sections ──────────────────────────────────────
function layoutBoxes(count, bodyTop, bodyH) {
  const bodyW = CANVAS_W - PAD * 2;
  if (count <= 1) return [{ position: 'absolute', left: PAD, top: bodyTop, width: bodyW, height: bodyH }];
  if (count === 2) {
    const w = (bodyW - GAP) / 2;
    return [
      { position: 'absolute', left: PAD, top: bodyTop, width: w, height: bodyH },
      { position: 'absolute', left: PAD + w + GAP, top: bodyTop, width: w, height: bodyH },
    ];
  }
  if (count === 4) {
    // Clean 2×2 grid, four equal quarter panels — every section already
    // sizes its own chart/rows/fonts off its box (innerBox/fitRows/the
    // Spotlight row budget below), so a quarter panel degrades the same way
    // a short box already does elsewhere rather than needing a special case.
    const w = (bodyW - GAP) / 2, h = (bodyH - GAP) / 2;
    return [
      { position: 'absolute', left: PAD, top: bodyTop, width: w, height: h },
      { position: 'absolute', left: PAD + w + GAP, top: bodyTop, width: w, height: h },
      { position: 'absolute', left: PAD, top: bodyTop + h + GAP, width: w, height: h },
      { position: 'absolute', left: PAD + w + GAP, top: bodyTop + h + GAP, width: w, height: h },
    ];
  }
  const topH = bodyH * 0.45, botH = bodyH - topH - GAP, w2 = (bodyW - GAP) / 2;
  return [
    { position: 'absolute', left: PAD, top: bodyTop, width: bodyW, height: topH },
    { position: 'absolute', left: PAD, top: bodyTop + topH + GAP, width: w2, height: botH },
    { position: 'absolute', left: PAD + w2 + GAP, top: bodyTop + topH + GAP, width: w2, height: botH },
  ];
}

const SECTION_DEFS = [
  { key: 'nextmove', label: 'Next Move', blurb: 'Where his league stacks up by style and level' },
  { key: 'skill', label: 'Skill Translation', blurb: 'Career score in 3 target leagues', needsLeagues: true },
  { key: 'physical', label: 'Physical Translation', blurb: 'Athletic Grade benchmarked in 3 target leagues', needsLeagues: true },
  { key: 'similar', label: 'Similar Players', blurb: 'Closest matches, by league scope' },
  { key: 'clubfit', label: 'Club Fit', blurb: 'Best-fitting clubs, by league scope' },
  { key: 'projection', label: 'Projection', blurb: 'Pathway to 2-3 target clubs, with fit grades' },
];
const MONTSERRAT_ID = 'nms-montserrat-embed';
let _montserratPromise = null;
function ensureMontserratEmbedded() {
  if (_montserratPromise) return _montserratPromise;
  _montserratPromise = (async () => {
    if (!document.getElementById(MONTSERRAT_ID)) {
      const style = document.createElement('style');
      style.id = MONTSERRAT_ID;
      style.textContent = MONTSERRAT_EMBED_CSS;
      document.head.appendChild(style);
    }
    try {
      await Promise.all([400, 500, 600, 700, 800].map(w => document.fonts.load(`${w} 16px Montserrat`)));
      await document.fonts.ready;
    } catch (e) { /* non-fatal */ }
  })();
  return _montserratPromise;
}

// Diacritic-folded club search over the roster already in memory, same
// convention QuickCard.js's own teamPickChoices uses — deduped by
// team+league (not just team) since several names are shared by two real
// clubs (Arsenal England 1 / Argentina 2, etc).
function useClubSearch(players, query) {
  return useMemo(() => {
    const fold = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const q = fold((query || '').trim());
    if (q.length < 2) return [];
    const seen = new Set();
    const out = [];
    for (const p of (players || [])) {
      if (!p || !p.team) continue;
      const key = `${p.team}|${p.league}`;
      if (seen.has(key)) continue;
      if (!fold(p.team).includes(q)) continue;
      seen.add(key);
      out.push({ team: p.team, league: p.league });
      if (out.length >= 30) break;
    }
    return out.sort((a, b) => a.team.localeCompare(b.team));
  }, [players, query]);
}
// Small search+pick control shared by the Club Fit "My picks" column and the
// Spotlight club slots — mirrors QuickCard.js's own teamPick/teamPickQuery
// pattern so it looks and behaves like the rest of the app's club pickers.
export function ClubPickerInput({ players, value, onChange, placeholder = 'Search any club…' }) {
  const [q, setQ] = useState('');
  const choices = useClubSearch(players, q);
  if (value) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ ...qcInputStyle, flex: 1, display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value.team}<span style={{ color: '#64748b' }}> — {leagueLabel(value.league)}</span></span>
        </div>
        <button type="button" onClick={() => onChange(null)} style={{ padding: '6px 9px', background: 'none', border: '1px solid #1e2d45', borderRadius: 6, color: '#f87171', fontSize: FS_AXIS, cursor: 'pointer', flexShrink: 0 }}>✕</button>
      </div>
    );
  }
  return (
    <div>
      <input style={qcInputStyle} value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} />
      {q.trim().length >= 2 && (
        <div style={{ border: '1px solid #1e2d45', borderRadius: 6, marginTop: 4, maxHeight: 150, overflowY: 'auto', background: '#0e1e38' }}>
          {choices.length ? choices.map(c => (
            <div key={`${c.team}|${c.league}`} onClick={() => { onChange(c); setQ(''); }}
              style={{ padding: '6px 9px', fontSize: FS_LABEL, color: '#e2e8f4', cursor: 'pointer', borderBottom: '1px solid #13233d' }}>
              {c.team}<span style={{ color: '#64748b' }}> — {leagueLabel(c.league)}</span>
            </div>
          )) : <div style={{ padding: '6px 9px', fontSize: FS_AXIS, color: '#64748b' }}>No match.</div>}
        </div>
      )}
    </div>
  );
}
// Same search-as-you-type convention as useClubSearch/ClubPickerInput above,
// for a Projection league-step (Item 2: a step can be a whole league, not
// just one club).
function useLeagueSearch(players, query) {
  return useMemo(() => {
    const q = String(query || '').trim().toLowerCase();
    if (q.length < 1) return [];
    const seen = new Set();
    const out = [];
    for (const p of (players || [])) {
      if (!p || !p.league || seen.has(p.league)) continue;
      if (!p.league.toLowerCase().includes(q)) continue;
      seen.add(p.league);
      out.push(p.league);
    }
    return out.sort((a, b) => toBareLeague(a).localeCompare(toBareLeague(b))).slice(0, 30);
  }, [players, query]);
}
export function LeaguePickerInput({ players, value, onChange, placeholder = 'Search any league…' }) {
  const [q, setQ] = useState('');
  const choices = useLeagueSearch(players, q);
  if (value) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ ...qcInputStyle, flex: 1, display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{leagueLabel(value)}</span>
        </div>
        <button type="button" onClick={() => onChange(null)} style={{ padding: '6px 9px', background: 'none', border: '1px solid #1e2d45', borderRadius: 6, color: '#f87171', fontSize: FS_AXIS, cursor: 'pointer', flexShrink: 0 }}>✕</button>
      </div>
    );
  }
  return (
    <div>
      <input style={qcInputStyle} value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} />
      {q.trim().length >= 1 && (
        <div style={{ border: '1px solid #1e2d45', borderRadius: 6, marginTop: 4, maxHeight: 150, overflowY: 'auto', background: '#0e1e38' }}>
          {choices.length ? choices.map(lg => (
            <div key={lg} onClick={() => { onChange(lg); setQ(''); }}
              style={{ padding: '6px 9px', fontSize: FS_LABEL, color: '#e2e8f4', cursor: 'pointer', borderBottom: '1px solid #13233d' }}>
              {leagueLabel(lg)}
            </div>
          )) : <div style={{ padding: '6px 9px', fontSize: FS_AXIS, color: '#64748b' }}>No match.</div>}
        </div>
      )}
    </div>
  );
}
// Generic "pick N columns (min 1) + rows per column" sidebar control, shared
// by Similar Players and Club Fit's Columns mode.
function ColumnAndCountPicker({ defs, columns, setColumns, perCol, setPerCol, countOptions, cfgText, cfgFaint, cfgBorder }) {
  const toggle = (key) => setColumns(cols => {
    if (cols.includes(key)) return cols.length > 1 ? cols.filter(k => k !== key) : cols;
    return [...cols, key];
  });
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 10 }}>
        {defs.map(d => (
          <label key={d.key} style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
            <input type="checkbox" checked={columns.includes(d.key)} onChange={() => toggle(d.key)} />
            <span style={{ fontSize: FS_LABEL, color: cfgText }}>{d.label}</span>
          </label>
        ))}
      </div>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Clubs per column</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {countOptions.map(n => (
          <button key={n} type="button" onClick={() => setPerCol(n)} style={{ flex: 1, fontSize: FS_LABEL, padding: '5px 0', borderRadius: 5, cursor: 'pointer',
            border: `1px solid ${perCol === n ? '#3b7de8' : cfgBorder}`, background: perCol === n ? '#0e2040' : 'none', color: perCol === n ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{n}</button>
        ))}
      </div>
    </>
  );
}
function tinyBtn(border, color) {
  return { padding: '3px 7px', background: 'none', border: `1px solid ${border}`, borderRadius: 5, color, fontSize: 10.5, cursor: 'pointer', flexShrink: 0 };
}
// Item 3: rename any league shown on this sheet — "Germany 1" -> "Bundesliga".
// Writes through cardAssets.js's leagueNameOverrides (one localStorage-backed
// map, keyed by bare league code), which leagueLabel()/leagueDisplayName()
// already check first — so a rename here is picked up everywhere those are
// called (this sheet's own header/tables/Projection/Club Fit, and every
// other export sheet too), persists across sessions, and needs no per-sheet
// plumbing. `leagues` is the deduped list of league strings actually in use
// on the current sheet right now, passed in by the modal.
function LeagueNamesEditor({ leagues, cfgText, cfgFaint, cfgBorder }) {
  const [overrides, setOverride] = useLeagueNameOverrides();
  if (!leagues.length) return null;
  return (
    <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.04em' }}>League names</div>
      <div style={{ fontSize: 10.5, color: cfgFaint, marginBottom: 8, lineHeight: 1.4 }}>Rename any league on this sheet — saved, and reused everywhere, next time too.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {leagues.map(lg => {
          const key = bareLeague(lg);
          const current = overrides[key] || '';
          return (
            <div key={lg} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 80, flexShrink: 0, fontSize: FS_LABEL, color: cfgFaint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{key}</span>
              <input style={{ ...qcInputStyle, flex: 1 }} value={current} placeholder={leagueDisplayName(lg)}
                onChange={e => setOverride(lg, e.target.value)} />
              {current && <button type="button" onClick={() => setOverride(lg, '')} style={tinyBtn(cfgBorder, '#f87171')}>✕</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
// Step up / Same level sidebar editor: reorder (↑↓), remove (✕), search-add
// restricted to `poolRows` (already filtered by the chart's own Region/Band/
// preset/min-strength filters — a filtered-out league can't be searched for
// here, matching "can't appear in the lists"), and a 2-6 count picker.
function LeagueListEditor({ label, leagues, poolRows, count, setCount, onAdd, onRemove, onMove, cfgText, cfgFaint, cfgBorder }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const candidates = q.length ? poolRows.filter(r => !leagues.includes(r.league) && r.league.toLowerCase().includes(q)).slice(0, 8) : [];
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
        {leagues.map((lg, i) => (
          <div key={lg} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: FS_LABEL, color: cfgText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lg}</span>
            <button type="button" disabled={i === 0} onClick={() => onMove(lg, -1)} style={{ ...tinyBtn(cfgBorder, cfgFaint), opacity: i === 0 ? 0.35 : 1 }}>↑</button>
            <button type="button" disabled={i === leagues.length - 1} onClick={() => onMove(lg, 1)} style={{ ...tinyBtn(cfgBorder, cfgFaint), opacity: i === leagues.length - 1 ? 0.35 : 1 }}>↓</button>
            <button type="button" onClick={() => onRemove(lg)} style={tinyBtn(cfgBorder, '#f87171')}>✕</button>
          </div>
        ))}
        {!leagues.length && <div style={{ fontSize: 10.5, color: cfgFaint, fontStyle: 'italic' }}>None selected.</div>}
      </div>
      <input style={qcInputStyle} value={query} onChange={e => setQuery(e.target.value)} placeholder="Add a league…" />
      {candidates.length > 0 && (
        <div style={{ border: `1px solid ${cfgBorder}`, borderRadius: 6, marginTop: 4, maxHeight: 150, overflowY: 'auto', background: '#0e1e38' }}>
          {candidates.map(r => (
            <div key={r.league} onClick={() => { onAdd(r.league); setQuery(''); }}
              style={{ padding: '6px 9px', fontSize: FS_LABEL, color: '#e2e8f4', cursor: 'pointer', borderBottom: '1px solid #13233d' }}>{leagueLabel(r.league)}</div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        {[2, 3, 4, 5, 6].map(n => (
          <button key={n} type="button" onClick={() => setCount(n)} style={{ flex: 1, fontSize: FS_LABEL, padding: '4px 0', borderRadius: 5, cursor: 'pointer',
            border: `1px solid ${count === n ? '#3b7de8' : cfgBorder}`, background: count === n ? '#0e2040' : 'none', color: count === n ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{n}</button>
        ))}
      </div>
    </div>
  );
}
// Full per-club Spotlight editor: style tag (pick/custom/hide), depth
// (tick/untick, search-add, reorder, 1-4 count, hide) and fit-note bullets
// (tick/untick, flip ▲/▼, edit text, add up to 4 total, remove) — every
// control here writes into the modal's spotlightEdits via the callbacks
// passed in; nothing here is read directly by the canvas (see
// spotlightClubInfo in NextMoveSheetModal, which resolves these edits).
function SpotlightClubEditor({
  index, base, info, edit, roleKey, players, note, onNoteChange, onPickChange,
  onToggleBullet, onFlipBullet, onEditBulletText, onRemoveBullet, onAddBullet,
  onToggleDepth, onMoveDepth, onAddFreeDepth, onSetDepthCount, onSetDepthHidden, onSetStyleOverride, onSetStyleHidden, onSetGradeOverride,
  cfgText, cfgFaint, cfgBorder,
}) {
  const [bulletDraft, setBulletDraft] = useState('');
  const [depthQuery, setDepthQuery] = useState('');
  const [freeName, setFreeName] = useState('');
  const [freeMinutes, setFreeMinutes] = useState('');
  const [freeScore, setFreeScore] = useState('');

  const bulletsList = edit.bullets || defaultSpotlightBullets(base.breakdownAll, roleKey, base.autoStyle);
  const checkedCount = bulletsList.filter(b => b.checked).length;
  const depthCount = edit.depthCount ?? 3;
  const depthHidden = !!edit.depthHidden;
  const depthIds = edit.depthIds ?? base.depthAll.slice(0, depthCount).map(p => p.id);
  const depthFreeText = edit.depthFreeText || {};
  const styleOverrideRaw = edit.styleTagOverride || '';
  const styleOptions = Object.keys(CLUB_STYLE_COLORS);
  // Searches every player in the database (any position, any club, any
  // minutes — a new signing has none yet), not just this club's current
  // roster or the subject's own position group, so any off-roster, thin-
  // minutes or different-position player can still be added to the depth list.
  const depthCandidates = useAnyPlayerSearchChoices(players, depthQuery, depthIds);

  return (
    <div style={{ marginBottom: 14, paddingBottom: 14, borderBottom: index < 3 ? `1px solid ${cfgBorder}` : 'none' }}>
      <label style={qcLabelStyle}>Club {index + 1}</label>
      <ClubPickerInput players={players} value={{ team: base.club.team, league: base.club.league }} onChange={onPickChange} />

      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, textTransform: 'uppercase', letterSpacing: '.04em' }}>
          Fit grade {!info.gradeIsOverride && info.grade ? <span style={{ color: cfgFaint, fontWeight: 500, textTransform: 'none' }}>(auto {info.grade})</span> : null}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 5, marginBottom: 12 }}>
        <button type="button" onClick={() => onSetGradeOverride(null)} style={{ flex: 1.4, fontSize: 10.5, padding: '5px 0', borderRadius: 5, cursor: 'pointer',
          border: `1px solid ${!edit.gradeOverride ? '#3b7de8' : cfgBorder}`, background: !edit.gradeOverride ? '#0e2040' : 'none', color: !edit.gradeOverride ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>Auto</button>
        {['A', 'B', 'C', 'D', 'E'].map(g => (
          <button key={g} type="button" onClick={() => onSetGradeOverride(g)} style={{ flex: 1, fontSize: 10.5, padding: '5px 0', borderRadius: 5, cursor: 'pointer',
            border: `1px solid ${edit.gradeOverride === g ? GRADE_COLORS[g] : cfgBorder}`, background: edit.gradeOverride === g ? `${GRADE_COLORS[g]}22` : 'none',
            color: edit.gradeOverride === g ? GRADE_COLORS[g] : cfgFaint, fontWeight: 700 }}>{g}</button>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, textTransform: 'uppercase', letterSpacing: '.04em' }}>Style tag</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
          <input type="checkbox" checked={!info.styleTag.hidden} onChange={e => onSetStyleHidden(!e.target.checked)} />
          <span style={{ fontSize: 10.5, color: cfgFaint }}>show</span>
        </label>
      </div>
      <select value={styleOptions.includes(styleOverrideRaw) ? styleOverrideRaw : (styleOverrideRaw ? '__custom__' : '')}
        onChange={e => onSetStyleOverride(e.target.value === '__custom__' ? (styleOverrideRaw || ' ') : e.target.value)}
        style={{ width: '100%', background: '#0d1220', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: cfgText, padding: '5px 7px', fontSize: FS_LABEL, marginBottom: 5 }}>
        <option value="">Auto ({base.autoStyle || 'No Defined Style'})</option>
        {styleOptions.map(o => <option key={o} value={o}>{o}</option>)}
        <option value="__custom__">Custom…</option>
      </select>
      {!styleOptions.includes(styleOverrideRaw) && styleOverrideRaw && (
        <input style={qcInputStyle} value={styleOverrideRaw.trim()} onChange={e => onSetStyleOverride(e.target.value)} placeholder="Custom style tag…" />
      )}

      <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, textTransform: 'uppercase', letterSpacing: '.04em' }}>Depth</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
          <input type="checkbox" checked={!depthHidden} onChange={e => onSetDepthHidden(!e.target.checked)} />
          <span style={{ fontSize: 10.5, color: cfgFaint }}>show</span>
        </label>
      </div>
      {!depthHidden && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6, maxHeight: 130, overflowY: 'auto' }}>
            {depthIds.map((id, i) => {
              const free = depthFreeText[id];
              const p = free ? null : (base.depthAll.find(x => x.id === id) || (players || []).find(x => x.id === id));
              const label = free ? free.name : p?.name;
              if (!label) return null;
              return (
                <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input type="checkbox" checked onChange={() => onToggleDepth(id)} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: FS_LABEL, color: cfgText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}{free ? <span style={{ color: cfgFaint }}> (typed)</span> : null}</span>
                  <button type="button" disabled={i === 0} onClick={() => onMoveDepth(id, -1)} style={{ ...tinyBtn(cfgBorder, cfgFaint), opacity: i === 0 ? 0.35 : 1 }}>↑</button>
                  <button type="button" disabled={i === depthIds.length - 1} onClick={() => onMoveDepth(id, 1)} style={{ ...tinyBtn(cfgBorder, cfgFaint), opacity: i === depthIds.length - 1 ? 0.35 : 1 }}>↓</button>
                </div>
              );
            })}
            {!depthIds.length && <div style={{ fontSize: 10.5, color: cfgFaint, fontStyle: 'italic' }}>None selected.</div>}
          </div>
          <input style={qcInputStyle} value={depthQuery} onChange={e => setDepthQuery(e.target.value)} placeholder="Add any player (any club, any minutes)…" />
          {depthCandidates.length > 0 && (
            <div style={{ border: `1px solid ${cfgBorder}`, borderRadius: 6, marginTop: 4, maxHeight: 150, overflowY: 'auto', background: '#0e1e38' }}>
              {depthCandidates.map(p => (
                <div key={p.id} onClick={() => { onToggleDepth(p.id); setDepthQuery(''); }}
                  style={{ padding: '6px 9px', fontSize: FS_LABEL, color: '#e2e8f4', cursor: 'pointer', borderBottom: '1px solid #13233d' }}>
                  {p.name}<span style={{ color: '#64748b' }}> · {ROLE_GROUP_LABELS[p.roleKey] || p.roleKey} · {p.team} · {leagueLabel(p.league)}</span>
                </div>
              ))}
            </div>
          )}
          {/* Not in the database — a free-text name, mixed into the same
              ordered depthIds list (above) as any real player and reordered
              the same way. Minutes/score are optional; the card shows "—"
              for whichever is left blank. */}
          <div style={{ marginTop: 8, padding: 8, border: `1px dashed ${cfgBorder}`, borderRadius: 6 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Not in the database? Type a name</div>
            <input style={qcInputStyle} value={freeName} onChange={e => setFreeName(e.target.value)} placeholder="Player name…" />
            <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
              <input style={{ ...qcInputStyle, flex: 1 }} value={freeMinutes} onChange={e => setFreeMinutes(e.target.value)} placeholder="Minutes (optional)" />
              <input style={{ ...qcInputStyle, flex: 1 }} value={freeScore} onChange={e => setFreeScore(e.target.value)} placeholder="Score (optional)" />
              <button type="button" onClick={() => {
                if (!freeName.trim()) return;
                onAddFreeDepth({ name: freeName, minutes: freeMinutes, score: freeScore });
                setFreeName(''); setFreeMinutes(''); setFreeScore('');
              }} style={tinyBtn(cfgBorder, '#93c5fd')}>+ Add</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            {[1, 2, 3, 4].map(n => (
              <button key={n} type="button" onClick={() => onSetDepthCount(n)} style={{ flex: 1, fontSize: FS_LABEL, padding: '4px 0', borderRadius: 5, cursor: 'pointer',
                border: `1px solid ${depthCount === n ? '#3b7de8' : cfgBorder}`, background: depthCount === n ? '#0e2040' : 'none', color: depthCount === n ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{n}</button>
            ))}
          </div>
        </>
      )}

      <div style={{ marginTop: 12, fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.04em' }}>Fit notes ({checkedCount}/4)</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {bulletsList.map(b => (
          <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input type="checkbox" checked={b.checked} onChange={() => onToggleBullet(b.id)} />
            <button type="button" onClick={() => onFlipBullet(b.id)} style={tinyBtn(cfgBorder, b.kind === 'up' ? '#4ade80' : '#f87171')}>{b.kind === 'up' ? '▲' : '▼'}</button>
            <input style={{ ...qcInputStyle, flex: 1, fontSize: 11 }} value={b.text} onChange={e => onEditBulletText(b.id, e.target.value)} />
            <button type="button" onClick={() => onRemoveBullet(b.id)} style={tinyBtn(cfgBorder, '#f87171')}>✕</button>
          </div>
        ))}
        {!bulletsList.length && <div style={{ fontSize: 10.5, color: cfgFaint, fontStyle: 'italic' }}>No fit-note bullets yet.</div>}
      </div>
      {checkedCount < 4 && (
        <div style={{ display: 'flex', gap: 5, marginTop: 6 }}>
          <input style={{ ...qcInputStyle, flex: 1 }} value={bulletDraft} onChange={e => setBulletDraft(e.target.value)} placeholder="Add a custom bullet…" />
          <button type="button" onClick={() => { if (bulletDraft.trim()) { onAddBullet(bulletDraft); setBulletDraft(''); } }} style={tinyBtn(cfgBorder, '#93c5fd')}>+</button>
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <label style={qcLabelStyle}>Note</label>
        <input style={{ ...qcInputStyle, fontStyle: 'italic' }} value={note} onChange={e => onNoteChange(e.target.value)} placeholder="One-line note for this club…" />
      </div>
    </div>
  );
}

// ─── Main modal ─────────────────────────────────────────────────────────────
function NextMoveSheetModal({ player, players, onClose, physicalData = null, onNeedFullGroup = null }) {
  const isMobile = useIsMobile();
  // Subscribed here (value unused) purely so a rename typed into the League
  // names editor re-renders the whole sheet immediately — every leagueLabel()/
  // leagueDisplayName() call below picks a fresh value off localStorage on
  // every render already, but nothing else here was listening for the change.
  useLeagueNameOverrides();
  const data = useLeagueStyles();
  const teamsFinal = useTeamsFinal();
  const pivotBare = toBareLeague(player.league);
  const pivotLabel = leagueLabel(player.league);
  const cutoffs = data?.meta?.levelBandCutoffs;

  // Every textWidth()-based layout measurement in this file (Similar
  // Players' 2-column fallback, ClubFitRow's long-word shrink, SpotlightCard's
  // fit-note font-shrink) assumes the canvas it measures against is already
  // using Montserrat — true only once ensureMontserratEmbedded() resolves.
  // Previously that only ran at download time, so the FIRST render (the one
  // that decides font sizes baked into this render pass) measured against
  // whatever fallback font the browser had on hand, then never recomputed
  // once Montserrat actually loaded — the live Montserrat glyphs are wider,
  // so a size chosen against the fallback metrics could still overflow.
  // Loading it on mount and forcing one re-render once ready fixes every one
  // of those measurements, not just this component's own.
  const [, setFontsReady] = useState(false);
  useEffect(() => { ensureMontserratEmbedded().then(() => setFontsReady(true)); }, []);

  const [themeMode, setThemeMode] = useState('dark');
  const t = useMemo(() => ({ ...THEMES[themeMode] }), [themeMode]);
  const [headerMode, setHeaderMode] = useState('full');
  const [hideScorePill, setHideScorePill] = useState(false);
  // Same global, localStorage-persisted playerKey -> data URL map Position
  // Review/Squad Depth/Key Targets/Executive Summary all share — a photo
  // uploaded here shows up there too, and vice versa.
  const [photoOverrides, setPhotoOverrides] = usePhotoOverrides();

  const [includePhysical, setIncludePhysical] = useState(false);
  const nmRows = useMemo(() => data ? computeNextMoveRows(data, pivotBare, includePhysical) : [], [data, pivotBare, includePhysical]);

  // Next Move chart filters — Region / Band / preset / min league strength.
  // These apply to the chart itself (filtered-out leagues just aren't in
  // nmRowsFiltered, so they vanish from the scatter) and, by the same token,
  // to the Step up / Same level pools and their league-search candidates
  // below: a filtered-out league can't be auto-picked, searched for, or
  // added. Default is everything in (empty sets, no preset, floor 0).
  const [filterRegions, setFilterRegions] = useState(() => new Set());
  const [filterBands, setFilterBands] = useState(() => new Set());
  const [filterPreset, setFilterPreset] = useState('');
  const [minLeagueStrength, setMinLeagueStrength] = useState(0);
  const nmRowsFiltered = useMemo(() => {
    if (!filterRegions.size && !filterBands.size && !filterPreset && !minLeagueStrength) return nmRows;
    const presetSet = filterPreset ? PRESET_LEAGUES[filterPreset] : null;
    return nmRows.filter(r => {
      const dot = toDotLeague(r.league);
      if (filterRegions.size && !filterRegions.has(leagueToRegion(dot))) return false;
      if (filterBands.size && !filterBands.has(leagueToBand(dot))) return false;
      if (presetSet && !presetSet.has(dot)) return false;
      if (minLeagueStrength > 0 && (LEAGUE_STRENGTHS[dot] || 0) < minLeagueStrength) return false;
      return true;
    });
  }, [nmRows, filterRegions, filterBands, filterPreset, minLeagueStrength]);

  // Step up / Same level — user-editable ordered lists of bare league names.
  // null means "untouched": derive from the auto pick (closest in style,
  // among leagues that qualify for that band) at the current count. Once the
  // user adds, removes or reorders a league, the explicit array takes over
  // and `count` just caps how many of it are shown/highlighted — see
  // makeLeagueListActions below.
  const [stepUpCount, setStepUpCount] = useState(4);
  const [stepUpIds, setStepUpIds] = useState(null);
  const [sameLevelCount, setSameLevelCount] = useState(4);
  const [sameLevelIds, setSameLevelIds] = useState(null);
  const stepUpPool = useMemo(() => pickStepUp(nmRowsFiltered, cutoffs, 40), [nmRowsFiltered, cutoffs]);
  const sameLevelPool = useMemo(() => pickSameLevel(nmRowsFiltered, cutoffs, 40), [nmRowsFiltered, cutoffs]);
  const stepUpResolvedIds = useMemo(() => stepUpIds ?? stepUpPool.slice(0, stepUpCount).map(r => r.league), [stepUpIds, stepUpPool, stepUpCount]);
  const sameLevelResolvedIds = useMemo(() => sameLevelIds ?? sameLevelPool.slice(0, sameLevelCount).map(r => r.league), [sameLevelIds, sameLevelPool, sameLevelCount]);
  const nmRowByLeague = useMemo(() => new Map(nmRowsFiltered.map(r => [r.league, r])), [nmRowsFiltered]);
  const stepUp = useMemo(() => stepUpResolvedIds.map(lg => nmRowByLeague.get(lg)).filter(Boolean).slice(0, stepUpCount), [stepUpResolvedIds, nmRowByLeague, stepUpCount]);
  const sameLevel = useMemo(() => sameLevelResolvedIds.map(lg => nmRowByLeague.get(lg)).filter(Boolean).slice(0, sameLevelCount), [sameLevelResolvedIds, nmRowByLeague, sameLevelCount]);
  const stepUpActions = makeLeagueListActions(stepUpResolvedIds, setStepUpIds, stepUpCount, setStepUpCount);
  const sameLevelActions = makeLeagueListActions(sameLevelResolvedIds, setSameLevelIds, sameLevelCount, setSameLevelCount);

  const stepUpDotLeagues = useMemo(() => stepUp.map(r => toDotLeague(r.league)), [stepUp]);
  const sameLevelDotLeagues = useMemo(() => sameLevel.map(r => toDotLeague(r.league)), [sameLevel]);
  const allLeagueOptionsDot = useMemo(() => data ? Object.keys(data.leagues).map(toDotLeague).sort() : [player.league], [data]);

  const [translationLeagues, setTranslationLeagues] = useState(null);
  useEffect(() => {
    if (translationLeagues || !data) return;
    const auto = [...stepUp, ...sameLevel].slice(0, 3).map(r => toDotLeague(r.league));
    while (auto.length < 3 && allLeagueOptionsDot.length) auto.push(allLeagueOptionsDot.find(l => !auto.includes(l)) || allLeagueOptionsDot[0]);
    setTranslationLeagues(auto);
  }, [data, stepUp, sameLevel, allLeagueOptionsDot, translationLeagues]);

  const [selected, setSelected] = useState(['nextmove']);
  const toggleSection = (key) => setSelected(s => s.includes(key) ? s.filter(k => k !== key) : (s.length >= 4 ? s : [...s, key]));
  // Similar Players / Club Fit / Projection compare the subject against every
  // other player in the group — same full-tier need as PlayerCard's own
  // Similar Players section (see App.js's wantsCrossPlayerData).
  useEffect(() => {
    if (onNeedFullGroup && selected.some(k => k === 'similar' || k === 'clubfit' || k === 'projection')) onNeedFullGroup();
  }, [selected, onNeedFullGroup]);
  const orderedSelected = SECTION_DEFS.filter(s => selected.includes(s.key));
  const needsLeaguePicker = orderedSelected.some(s => s.needsLeagues);

  // Similar Players config
  const [simColumns, setSimColumns] = useState(['own', 'stepup', 'uk']);
  const [simPerCol, setSimPerCol] = useState(5);
  // Per-column manual adds: { [colKey]: [playerId, ...] }, in display order —
  // pinned ahead of that column's auto matches (see simColumnRows).
  const [simManual, setSimManual] = useState({});
  const simManualAdd = (col, id) => setSimManual(m => (m[col] || []).includes(id) ? m : { ...m, [col]: [...(m[col] || []), id] });
  const simManualRemove = (col, id) => setSimManual(m => ({ ...m, [col]: (m[col] || []).filter(x => x !== id) }));
  const simManualMove = (col, id, dir) => setSimManual(m => {
    const arr = [...(m[col] || [])];
    const i = arr.indexOf(id);
    if (i < 0) return m;
    const j = i + dir;
    if (j < 0 || j >= arr.length) return m;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    return { ...m, [col]: arr };
  });

  // Skill/Physical Translation quartile-dot colour key — default on.
  const [showLegend, setShowLegend] = useState(true);
  // Physical Translation season bracket — switches both the player's own
  // physical record and the three target leagues' pools together.
  const [physSeason, setPhysSeason] = useState(CURRENT_SEASON);

  // Club Fit config
  const [clubFitMode, setClubFitMode] = useState('columns'); // 'columns' | 'spotlight'
  const [clubFitShowMode, setClubFitShowMode] = useState('grade'); // 'grade' | 'pct' — both Columns and Spotlight
  const [clubFitColumns, setClubFitColumns] = useState(['uk', 'stepup', 'samelevel']);
  const [clubFitPerCol, setClubFitPerCol] = useState(5);
  const [clubFitMyPicks, setClubFitMyPicks] = useState([]);
  const [myPickDraft, setMyPickDraft] = useState(null);
  const [spotlightPicks, setSpotlightPicks] = useState(null); // null until auto-filled
  const [spotlightNotes, setSpotlightNotes] = useState({});
  // Per-club sidebar edits for the Spotlight cards, keyed by "team|league":
  // { bullets, styleTagOverride, styleTagHidden, depthIds, depthCount, depthHidden }.
  // Undefined fields fall back to the computed default (see spotlightClubInfo
  // below) — only touched fields are ever written here.
  const [spotlightEdits, setSpotlightEdits] = useState({});

  const crestMap = useClubCrestMap(players);
  const clubFitAll = useMemo(() => computeClubFit(player, players || [], { ukOnly: false, topN: 300 }), [player, players]);
  useEffect(() => {
    if (spotlightPicks || !clubFitAll.length) return;
    setSpotlightPicks(clubFitAll.slice(0, 4).map(c => ({ team: c.team, league: c.league })));
  }, [clubFitAll, spotlightPicks]);
  const setSpotlightPick = (i, val) => setSpotlightPicks(ps => { const next = [...(ps || [null, null, null, null])]; next[i] = val; return next.filter(Boolean); });

  // One resolved info object per Spotlight pick: the raw data (breakdown,
  // depth roster, team-style label, level gap) plus every edit already
  // applied, so both the sidebar editor and the canvas read the exact same
  // thing. Recomputed only when the picks or underlying data change — not
  // on every keystroke, since edits live in spotlightEdits and are merged
  // in below rather than inside this memo.
  const spotlightBase = useMemo(() => {
    return (spotlightPicks || []).map(pick => {
      const club = clubFitAll.find(c => normTeamKey(c.team) === normTeamKey(pick.team) && c.league === pick.league) || { team: pick.team, league: pick.league, finalFit: null };
      const key = `${club.team}|${club.league}`;
      const breakdownAll = clubFitBreakdown(player, players, club.team, club.league);
      const depthAll = clubDepth(players, club.team, club.league, player.roleKey, player.id);
      const autoStyle = teamStyleTag(teamsFinal, club.team, club.league);
      const lvlDiff = data ? round1(levelOf(data, club.league) - levelOf(data, player.league)) : null;
      return { key, club, breakdownAll, depthAll, autoStyle, lvlDiff };
    });
  }, [spotlightPicks, clubFitAll, player, players, teamsFinal, data]);

  const spotlightClubInfo = useMemo(() => spotlightBase.map(base => {
    const edit = spotlightEdits[base.key] || {};
    const bulletsAll = edit.bullets || defaultSpotlightBullets(base.breakdownAll, player.roleKey, base.autoStyle);
    const depthCount = edit.depthCount ?? 3;
    const depthIds = edit.depthIds ?? base.depthAll.slice(0, depthCount).map(p => p.id);
    const depthFreeText = edit.depthFreeText || {};
    const depthList = depthIds.map(id => {
      const free = depthFreeText[id];
      if (free) return { id, name: free.name, minutes: free.minutes != null ? Number(free.minutes) : null, bestScore: free.score != null ? Number(free.score) : null, free: true };
      const onRoster = base.depthAll.find(p => p.id === id);
      if (onRoster) return onRoster;
      const full = (players || []).find(p => p.id === id);
      return full ? depthRowForPlayer(full) : null;
    }).filter(Boolean).slice(0, depthCount);
    return {
      key: base.key, club: base.club, lvlDiff: base.lvlDiff, crestMap,
      styleTag: resolveStyleTag(base.autoStyle, edit),
      bullets: bulletsAll.filter(b => b.checked),
      noBulletCandidates: bulletsAll.length === 0,
      depthList, depthHidden: !!edit.depthHidden,
      noDepthCandidates: base.depthAll.length === 0,
      note: spotlightNotes[base.key] || '',
      grade: edit.gradeOverride || fitGrade(base.club.finalFit) || null,
      gradeIsOverride: !!edit.gradeOverride,
    };
  }), [spotlightBase, spotlightEdits, spotlightNotes, crestMap, player.roleKey, players]);

  // Mutators the sidebar editor calls — each reads the live default (via
  // spotlightBase) the first time a club is touched, then only ever edits
  // the stored copy from there on.
  const spotlightBaseByKey = useMemo(() => new Map(spotlightBase.map(b => [b.key, b])), [spotlightBase]);
  const mutateBullets = (key, updater) => setSpotlightEdits(prev => {
    const base = spotlightBaseByKey.get(key);
    const cur = prev[key] || {};
    const list = cur.bullets || defaultSpotlightBullets(base?.breakdownAll || [], player.roleKey, base?.autoStyle);
    return { ...prev, [key]: { ...cur, bullets: updater(list) } };
  });
  const toggleBulletChecked = (key, id) => mutateBullets(key, list => list.map(b => b.id === id ? { ...b, checked: !b.checked } : b));
  const flipBulletKind = (key, id) => mutateBullets(key, list => list.map(b => b.id === id ? { ...b, kind: b.kind === 'up' ? 'down' : 'up' } : b));
  const editBulletText = (key, id, text) => mutateBullets(key, list => list.map(b => b.id === id ? { ...b, text } : b));
  const removeBullet = (key, id) => mutateBullets(key, list => list.filter(b => b.id !== id));
  const addCustomBullet = (key, text) => mutateBullets(key, list => {
    if (!text.trim() || list.filter(b => b.checked).length >= 4) return list;
    return [...list, { id: `custom-${Date.now()}`, text: text.trim(), kind: 'up', checked: true, custom: true }];
  });

  const mergeClubEdit = (key, patch) => setSpotlightEdits(prev => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  const depthIdsFor = (key) => {
    const base = spotlightBaseByKey.get(key);
    const edit = spotlightEdits[key] || {};
    const depthCount = edit.depthCount ?? 3;
    return edit.depthIds ?? (base ? base.depthAll.slice(0, depthCount).map(p => p.id) : []);
  };
  const toggleDepthPlayer = (key, id) => {
    const ids = depthIdsFor(key);
    if (ids.includes(id)) { mergeClubEdit(key, { depthIds: ids.filter(x => x !== id) }); return; }
    const next = [...ids, id];
    const curCount = (spotlightEdits[key] || {}).depthCount ?? 3;
    mergeClubEdit(key, { depthIds: next, depthCount: next.length > curCount ? Math.min(4, next.length) : curCount });
  };
  // Adds a depth-chart entry for a player not in the database at all — a
  // free-text name with optional minutes/score (shown as "—" when blank,
  // same convention as a real player's missing bestScore). Stored separately
  // from depthIds (which stays a flat ordered array of ids, real or free) so
  // reorder/remove (onMoveDepth/the existing checkbox) work on it exactly
  // like a real player, no separate code path needed there.
  const addFreeDepthPlayer = (key, { name, minutes, score }) => {
    if (!name || !name.trim()) return;
    const ids = depthIdsFor(key);
    const id = `free-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const edit = spotlightEdits[key] || {};
    const toNum = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
    const depthFreeText = { ...(edit.depthFreeText || {}), [id]: { name: name.trim(), minutes: toNum(minutes), score: toNum(score) } };
    const next = [...ids, id];
    const curCount = edit.depthCount ?? 3;
    mergeClubEdit(key, { depthIds: next, depthFreeText, depthCount: next.length > curCount ? Math.min(4, next.length) : curCount });
  };
  const moveDepthPlayer = (key, id, dir) => {
    const ids = [...depthIdsFor(key)];
    const i = ids.indexOf(id);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    mergeClubEdit(key, { depthIds: ids });
  };
  const setDepthCount = (key, n) => mergeClubEdit(key, { depthCount: n });
  const setDepthHidden = (key, hidden) => mergeClubEdit(key, { depthHidden: hidden });
  const setStyleTagOverride = (key, text) => mergeClubEdit(key, { styleTagOverride: text });
  const setStyleTagHidden = (key, hidden) => mergeClubEdit(key, { styleTagHidden: hidden });
  const setGradeOverride = (key, grade) => mergeClubEdit(key, { gradeOverride: grade || null });

  // ── Projection (Phase B, redesigned Item 2) ───────────────────────────────
  // 2-3 steps, each a club OR a whole league, same clubFitAll-lookup +
  // breakdown convention as Spotlight above (one engine, not a second copy)
  // — defaults to the player's top 2 overall club fits once clubFitAll is
  // ready. An unfilled slot is `{kind}` (no team/league), never bare null,
  // so the sidebar remembers which picker to show before anything's chosen
  // (see isPickFilled above).
  const [projectionPicks, setProjectionPicks] = useState(null); // null until auto-filled
  const [projectionEdits, setProjectionEdits] = useState({}); // key -> { timeframe, improvePoints, showSuggested, suggestedClubs }
  const [projectionShowCurrent, setProjectionShowCurrent] = useState(true); // Item 3: "Start from current club"
  useEffect(() => {
    if (projectionPicks || !clubFitAll.length) return;
    // Never default a step to the player's own league — a step must be an
    // actual move. Prefer the best Club Fit match inside each Next Move
    // "step up" league first (closest in style + higher level, in that
    // order), then pad out to 2 with the next-best Club Fit overall.
    const ownLeague = player.league;
    const seen = new Set();
    const picks = [];
    for (const lg of stepUpDotLeagues) {
      if (lg === ownLeague) continue;
      const best = clubFitAll.find(c => c.league === lg);
      const key = best && `${best.team}|${best.league}`;
      if (best && !seen.has(key)) { picks.push(best); seen.add(key); }
      if (picks.length >= 2) break;
    }
    if (picks.length < 2) {
      for (const c of clubFitAll) {
        if (c.league === ownLeague) continue;
        const key = `${c.team}|${c.league}`;
        if (seen.has(key)) continue;
        picks.push(c); seen.add(key);
        if (picks.length >= 2) break;
      }
    }
    setProjectionPicks(picks.map(c => ({ kind: 'club', team: c.team, league: c.league })));
  }, [clubFitAll, projectionPicks, stepUpDotLeagues, player.league]);
  const setProjectionPickClub = (i, val) => setProjectionPicks(ps => {
    const next = [...(ps || [])];
    next[i] = val ? { kind: 'club', team: val.team, league: val.league } : { kind: 'club' };
    return next;
  });
  const setProjectionPickLeague = (i, leagueStr) => setProjectionPicks(ps => {
    const next = [...(ps || [])];
    next[i] = leagueStr ? { kind: 'league', league: leagueStr } : { kind: 'league' };
    return next;
  });
  const setProjectionPickKind = (i, kind) => setProjectionPicks(ps => {
    const next = [...(ps || [])];
    next[i] = { kind };
    return next;
  });
  const addProjectionSlot = () => setProjectionPicks(ps => (ps && ps.length < 3) ? [...ps, { kind: 'club' }] : (ps || [{ kind: 'club' }]));
  const removeProjectionSlot = (i) => setProjectionPicks(ps => (ps || []).filter((_, j) => j !== i));

  const projectionBase = useMemo(() => {
    return (projectionPicks || []).filter(isPickFilled).map(pick => {
      if (pick.kind === 'league') {
        const key = `league|${pick.league}`;
        const leagueClubs = clubFitAll.filter(c => c.league === pick.league).sort((a, b) => (b.finalFit || 0) - (a.finalFit || 0));
        const topClub = leagueClubs[0] || null;
        const breakdownAll = topClub ? clubFitBreakdown(player, players, topClub.team, topClub.league) : [];
        return { key, kind: 'league', league: pick.league, leagueClubs, breakdownAll };
      }
      const club = clubFitAll.find(c => normTeamKey(c.team) === normTeamKey(pick.team) && c.league === pick.league) || { team: pick.team, league: pick.league, finalFit: null };
      const key = `${club.team}|${club.league}`;
      const breakdownAll = clubFitBreakdown(player, players, club.team, club.league);
      return { key, kind: 'club', club, breakdownAll };
    });
  }, [projectionPicks, clubFitAll, player, players]);
  const projectionBaseByKey = useMemo(() => new Map(projectionBase.map(b => [b.key, b])), [projectionBase]);

  const projectionClubInfo = useMemo(() => projectionBase.map(base => {
    const edit = projectionEdits[base.key] || {};
    const improvePoints = edit.improvePoints ?? defaultProjectionImprovePoints(base.breakdownAll, player.roleKey);
    const timeframe = edit.timeframe ?? '12–18 months';
    if (base.kind === 'league') {
      const defaultSuggested = base.leagueClubs.slice(0, 3).map(c => ({ team: c.team, league: c.league }));
      const suggestedClubs = (edit.suggestedClubs ?? defaultSuggested).map((sc, i) => sc || defaultSuggested[i] || null).filter(Boolean);
      return {
        key: base.key, kind: 'league', league: base.league, timeframe, improvePoints,
        showSuggested: edit.showSuggested ?? false,
        suggestedClubs,
      };
    }
    return {
      key: base.key, kind: 'club', club: base.club, crestId: crestMap.get(base.key),
      timeframe, improvePoints,
    };
  }), [projectionBase, projectionEdits, player.roleKey, crestMap]);

  // Item 3: every league actually in play on the sheet right now — the
  // player's own, Next Move's Step up/Same level picks (Club Fit's columns
  // draw from these same two lists, so covered for free), and Projection's
  // resolved steps — deduped, feeding the League names editor below.
  const sheetLeagues = useMemo(() => {
    const seen = new Map();
    const add = (lg) => { const k = bareLeague(lg); if (k && !seen.has(k)) seen.set(k, lg); };
    add(player.league);
    stepUpResolvedIds.forEach(add);
    sameLevelResolvedIds.forEach(add);
    if (selected.includes('projection')) {
      projectionClubInfo.forEach(info => add(info.kind === 'league' ? info.league : info.club.league));
    }
    return [...seen.values()];
  }, [player.league, stepUpResolvedIds, sameLevelResolvedIds, projectionClubInfo, selected]);

  const mergeProjectionEdit = (key, patch) => setProjectionEdits(prev => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  const setProjectionTimeframe = (key, tf) => mergeProjectionEdit(key, { timeframe: tf });
  const setProjectionSuggestedToggle = (key, show) => mergeProjectionEdit(key, { showSuggested: show });
  const setProjectionSuggestedClub = (key, i, val) => {
    const base = projectionBaseByKey.get(key);
    const defaultSuggested = base ? base.leagueClubs.slice(0, 3).map(c => ({ team: c.team, league: c.league })) : [];
    const cur = (projectionEdits[key] || {}).suggestedClubs ?? defaultSuggested;
    const next = [...cur]; next[i] = val;
    mergeProjectionEdit(key, { suggestedClubs: next });
  };
  const setProjectionImprovePoint = (key, i, text) => {
    const base = projectionBaseByKey.get(key);
    const cur = (projectionEdits[key] || {}).improvePoints ?? defaultProjectionImprovePoints(base?.breakdownAll || [], player.roleKey);
    const next = [...cur]; next[i] = text;
    mergeProjectionEdit(key, { improvePoints: next });
  };
  const addProjectionImprovePoint = (key) => {
    const base = projectionBaseByKey.get(key);
    const cur = (projectionEdits[key] || {}).improvePoints ?? defaultProjectionImprovePoints(base?.breakdownAll || [], player.roleKey);
    if (cur.length >= 3) return;
    mergeProjectionEdit(key, { improvePoints: [...cur, ''] });
  };
  const removeProjectionImprovePoint = (key, i) => {
    const base = projectionBaseByKey.get(key);
    const cur = (projectionEdits[key] || {}).improvePoints ?? defaultProjectionImprovePoints(base?.breakdownAll || [], player.roleKey);
    mergeProjectionEdit(key, { improvePoints: cur.filter((_, j) => j !== i) });
  };

  const [footerText, setFooterText] = useState('');
  const [downloading, setDownloading] = useState(false);

  const cardRef = useRef(null);
  const previewWrapRef = useRef(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const update = () => { if (previewWrapRef.current) setScale(Math.max(0.28, Math.min(1, previewWrapRef.current.offsetWidth / CANVAS_W))); };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const handleDownload = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      await withExportTimeout((async () => {
        await ensureMontserratEmbedded();
        const { toPng } = await import('html-to-image');
        // Every remote thumbnail (dozens of them — players, crests, badges, several
        // of which 404 in the ordinary course of things) resolved or swapped for a
        // local fallback within a timeout BEFORE toPng runs, so a stalled mobile
        // connection can no longer hang the whole export forever. imagePlaceholder
        // stays as the second line of defence for anything that still 404s outright.
        await preloadCardImages(cardRef.current, { timeoutMs: isMobile ? 8000 : 15000 });
        const opts = {
          width: CANVAS_W, height: CANVAS_H, pixelRatio: 1, cacheBust: true, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
          imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        };
        const dataUrl = await toPng(cardRef.current, opts);
        await deliverPng(dataUrl, `${player.name.replace(/\s+/g, '_')}_next_move_sheet.png`);
      })(), 20000);
    } catch (e) {
      console.error(e);
      showExportError(e && e.message === 'timeout'
        ? "This is taking too long — check your connection and try again."
        : "Couldn't generate the sheet. Check your connection and try again.");
    }
    finally { setDownloading(false); }
  };

  const bodyTop = HEADER_H[headerMode] + (headerMode === 'none' ? CORNER_TAG_H + PAD + 8 : GAP);
  const bodyH = CANVAS_H - bodyTop - FOOTER_H - GAP;
  const boxes = layoutBoxes(orderedSelected.length, bodyTop, bodyH);

  const sectionProps = (key, box) => {
    switch (key) {
      case 'nextmove': return { box, data, pivotDot: player.league, rows: nmRowsFiltered, stepUp, sameLevel, t };
      case 'skill': return { box, player, players, translationLeagues: translationLeagues || [player.league, player.league, player.league], showLegend, t };
      case 'physical': return { box, player, players, physicalData, translationLeagues: translationLeagues || [], showLegend, season: physSeason, t };
      case 'similar': return { box, player, players, stepUpDotLeagues, sameLevelDotLeagues, columns: simColumns, perCol: simPerCol, manualByCol: simManual, t, photoOverrides };
      case 'clubfit': return clubFitMode === 'spotlight'
        ? { box, clubsInfo: spotlightClubInfo, roleLabel: ROLE_GROUP_LABELS[player.roleKey] || player.roleKey, showMode: clubFitShowMode, t }
        : { box, clubFitAll, stepUpDotLeagues, sameLevelDotLeagues, perCol: clubFitPerCol, columns: clubFitColumns, myPicks: clubFitMyPicks, crestMap, showMode: clubFitShowMode, t };
      case 'projection': return { box, player, picks: projectionClubInfo, crestMap, showCurrent: projectionShowCurrent, t };
      default: return { box, t };
    }
  };
  const SECTION_COMPONENTS = {
    nextmove: NextMoveSection, skill: SkillTranslationSection, physical: PhysicalTranslationSection,
    similar: SimilarPlayersSection, clubfit: clubFitMode === 'spotlight' ? ClubFitSpotlightSection : ClubFitColumnsSection,
    projection: ProjectionSection,
  };

  const cfgPanelBg = '#09111e', cfgBorder = '#1e2d45', cfgText = '#e2e8f4', cfgFaint = '#64748b';
  const sectionLabel = { fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.04em' };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: isMobile ? 6 : 16 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: cfgPanelBg, border: `1px solid ${cfgBorder}`, borderRadius: 12, boxShadow: '0 8px 40px rgba(0,0,0,.7)', display: 'flex', flexDirection: isMobile ? 'column' : 'row', maxWidth: '96vw', maxHeight: '94vh', overflow: 'hidden' }}>
        {/* Config panel — screen-only controls live here, never inside #nms-card-root, so they never show up in the PNG */}
        <div style={{ width: isMobile ? '100%' : 320, flexShrink: 0, padding: 18, overflowY: 'auto', borderRight: isMobile ? 'none' : `1px solid ${cfgBorder}`, borderBottom: isMobile ? `1px solid ${cfgBorder}` : 'none', maxHeight: isMobile ? '50vh' : '94vh' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: cfgText, marginBottom: 4 }}>📈 Next Move Sheet</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: FS_AXIS, color: cfgFaint }}>{player.name} · {player.team}</span>
            <PhotoUploadButton playerKeyVal={playerKey(player)} photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides} />
          </div>

          <div style={sectionLabel}>Theme</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {['dark', 'light'].map(m => (
              <button key={m} onClick={() => setThemeMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: FS_LABEL, padding: '6px 0', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${themeMode === m ? '#3b7de8' : cfgBorder}`, background: themeMode === m ? '#0e2040' : 'none', color: themeMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
            ))}
          </div>

          <div style={sectionLabel}>Header</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: headerMode === 'full' ? 8 : 16 }}>
            {['full', 'slim', 'none'].map(m => (
              <button key={m} onClick={() => setHeaderMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: FS_LABEL, padding: '6px 0', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${headerMode === m ? '#3b7de8' : cfgBorder}`, background: headerMode === m ? '#0e2040' : 'none', color: headerMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
            ))}
          </div>
          {headerMode === 'full' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', marginBottom: 16 }}>
              <input type="checkbox" checked={hideScorePill} onChange={e => setHideScorePill(e.target.checked)} />
              <span style={{ fontSize: FS_LABEL, color: cfgText }}>Hide score pill</span>
            </label>
          )}

          <div style={sectionLabel}>Sections (pick up to 4)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {SECTION_DEFS.map(s => {
              const checked = selected.includes(s.key);
              const disabled = !checked && selected.length >= 4;
              return (
                <label key={s.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, textAlign: 'left' }}>
                  <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleSection(s.key)} style={{ marginTop: 2 }} />
                  <span>
                    <div style={{ fontSize: 12, fontWeight: 700, color: cfgText }}>{s.label}</div>
                    <div style={{ fontSize: 10, color: cfgFaint }}>{s.blurb}</div>
                  </span>
                </label>
              );
            })}
          </div>

          {selected.includes('nextmove') && (
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={includePhysical} onChange={e => setIncludePhysical(e.target.checked)} />
                <span style={{ fontSize: FS_LABEL, color: cfgText }}>Next Move: include physical in similarity</span>
              </label>
            </div>
          )}

          {selected.includes('nextmove') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Next Move chart filters</div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Regions</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
                {NM_REGION_OPTIONS.map(r => (
                  <label key={r} style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                    <input type="checkbox" checked={filterRegions.has(r)} onChange={() => setFilterRegions(s => { const next = new Set(s); next.has(r) ? next.delete(r) : next.add(r); return next; })} />
                    <span style={{ fontSize: FS_LABEL, color: cfgText }}>{r}</span>
                  </label>
                ))}
              </div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Bands</div>
              <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
                {NM_BAND_OPTIONS.map(b => (
                  <button key={b} type="button" onClick={() => setFilterBands(s => { const next = new Set(s); next.has(b) ? next.delete(b) : next.add(b); return next; })}
                    style={{ flex: 1, fontSize: FS_LABEL, padding: '4px 0', borderRadius: 5, cursor: 'pointer',
                      border: `1px solid ${filterBands.has(b) ? '#3b7de8' : cfgBorder}`, background: filterBands.has(b) ? '#0e2040' : 'none', color: filterBands.has(b) ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{b}</button>
                ))}
              </div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Preset</div>
              <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
                {NM_PRESET_OPTIONS.map(p => (
                  <button key={p} type="button" onClick={() => setFilterPreset(cur => cur === p ? '' : p)}
                    style={{ flex: 1, fontSize: 10.5, padding: '5px 2px', borderRadius: 5, cursor: 'pointer',
                      border: `1px solid ${filterPreset === p ? '#3b7de8' : cfgBorder}`, background: filterPreset === p ? '#0e2040' : 'none', color: filterPreset === p ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{p}</button>
                ))}
              </div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Min league strength ({minLeagueStrength})</div>
              <input type="range" min={0} max={101} value={minLeagueStrength} onChange={e => setMinLeagueStrength(Number(e.target.value))} style={{ width: '100%' }} />
            </div>
          )}

          {selected.includes('nextmove') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Next Move lists</div>
              <LeagueListEditor label="Step up" leagues={stepUpResolvedIds} poolRows={nmRowsFiltered}
                count={stepUpCount} setCount={setStepUpCount} onAdd={stepUpActions.add} onRemove={stepUpActions.remove} onMove={stepUpActions.move}
                cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />
              <LeagueListEditor label="Same level" leagues={sameLevelResolvedIds} poolRows={nmRowsFiltered}
                count={sameLevelCount} setCount={setSameLevelCount} onAdd={sameLevelActions.add} onRemove={sameLevelActions.remove} onMove={sameLevelActions.move}
                cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />
            </div>
          )}

          <LeagueNamesEditor leagues={sheetLeagues} cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />

          {needsLeaguePicker && (
            <div style={{ marginBottom: 16 }}>
              <div style={sectionLabel}>Translation leagues</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                {(translationLeagues || ['', '', '']).map((lg, i) => (
                  <select key={i} value={lg} onChange={e => setTranslationLeagues(ls => (ls || translationLeagues || ['', '', '']).map((x, j) => j === i ? e.target.value : x))}
                    style={{ background: '#0d1220', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: cfgText, padding: '5px 7px', fontSize: FS_LABEL }}>
                    {allLeagueOptionsDot.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                ))}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={showLegend} onChange={e => setShowLegend(e.target.checked)} />
                <span style={{ fontSize: FS_LABEL, color: cfgText }}>Show quartile legend (Skill/Physical)</span>
              </label>
            </div>
          )}

          {selected.includes('physical') && (
            <div style={{ marginBottom: 16 }}>
              <div style={sectionLabel}>Physical Translation season</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {['2026-27', '2025-26'].map(s => (
                  <button key={s} type="button" onClick={() => setPhysSeason(s)}
                    style={{ flex: 1, fontSize: FS_LABEL, padding: '6px 0', borderRadius: 6, cursor: 'pointer',
                      border: `1px solid ${physSeason === s ? '#3b7de8' : cfgBorder}`, background: physSeason === s ? '#0e2040' : 'none', color: physSeason === s ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{s}</button>
                ))}
              </div>
            </div>
          )}

          {selected.includes('similar') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Similar Players</div>
              <ColumnAndCountPicker defs={SIM_COLUMN_DEFS.map(d => ({ key: d.key, label: d.key === 'own' ? `In ${pivotLabel}` : d.label() }))}
                columns={simColumns} setColumns={setSimColumns} perCol={simPerCol} setPerCol={setSimPerCol}
                countOptions={SIM_SHOW_OPTIONS} cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />
              {simColumns.map(key => {
                const def = SIM_COLUMN_DEFS.find(d => d.key === key);
                return (
                  <SimPlayerListEditor key={key} label={key === 'own' ? `In ${pivotLabel}` : def.label()}
                    playerIds={simManual[key] || []} players={players} roleKey={player.roleKey}
                    onAdd={id => simManualAdd(key, id)} onRemove={id => simManualRemove(key, id)} onMove={(id, dir) => simManualMove(key, id, dir)}
                    cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder}
                    photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides} />
                );
              })}
            </div>
          )}

          {selected.includes('clubfit') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Club Fit</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                {['columns', 'spotlight'].map(m => (
                  <button key={m} onClick={() => setClubFitMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: FS_LABEL, padding: '6px 0', borderRadius: 5, cursor: 'pointer',
                    border: `1px solid ${clubFitMode === m ? '#3b7de8' : cfgBorder}`, background: clubFitMode === m ? '#0e2040' : 'none', color: clubFitMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
                ))}
              </div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>Show as</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                {[['grade', 'Grade'], ['pct', '%']].map(([m, label]) => (
                  <button key={m} onClick={() => setClubFitShowMode(m)} style={{ flex: 1, fontSize: FS_LABEL, padding: '6px 0', borderRadius: 5, cursor: 'pointer',
                    border: `1px solid ${clubFitShowMode === m ? '#3b7de8' : cfgBorder}`, background: clubFitShowMode === m ? '#0e2040' : 'none', color: clubFitShowMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{label}</button>
                ))}
              </div>
              {clubFitMode === 'columns' ? (
                <>
                  <ColumnAndCountPicker defs={CF_COLUMN_DEFS} columns={clubFitColumns} setColumns={setClubFitColumns}
                    perCol={clubFitPerCol} setPerCol={setClubFitPerCol} countOptions={[3, 5, 8]}
                    cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />
                  {clubFitColumns.includes('mypicks') && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: cfgFaint, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.04em' }}>My picks ({clubFitMyPicks.length})</div>
                      {clubFitMyPicks.map((p, i) => (
                        <div key={`${p.team}|${p.league}`} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                          <span style={{ flex: 1, fontSize: FS_LABEL, color: cfgText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.team} <span style={{ color: cfgFaint }}>— {leagueLabel(p.league)}</span></span>
                          <button type="button" onClick={() => setClubFitMyPicks(ps => ps.filter((_, j) => j !== i))} style={{ padding: '4px 8px', background: 'none', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: '#f87171', fontSize: 10.5, cursor: 'pointer' }}>✕</button>
                        </div>
                      ))}
                      {clubFitMyPicks.length < 8 && (
                        <ClubPickerInput players={players} value={myPickDraft} onChange={v => { if (v) { setClubFitMyPicks(ps => [...ps, v]); setMyPickDraft(null); } else setMyPickDraft(null); }} />
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ fontSize: 10.5, color: cfgFaint, marginBottom: 10, lineHeight: 1.4 }}>Pick up to 4 clubs — defaults to the player's top 4 overall fits. Style, depth and fit notes are editable per club below.</div>
                  {[0, 1, 2, 3].map(i => {
                    const pick = (spotlightPicks || [])[i] || null;
                    if (!pick) {
                      return (
                        <div key={i} style={{ marginBottom: 14 }}>
                          <label style={qcLabelStyle}>Club {i + 1}</label>
                          <ClubPickerInput players={players} value={null} onChange={v => setSpotlightPick(i, v)} />
                        </div>
                      );
                    }
                    const base = spotlightBase.find(b => normTeamKey(b.club.team) === normTeamKey(pick.team) && b.club.league === pick.league);
                    const info = base ? spotlightClubInfo.find(c => c.key === base.key) : null;
                    if (!base || !info) return <div key={i} style={{ marginBottom: 14, fontSize: 10.5, color: cfgFaint, fontStyle: 'italic' }}>Loading…</div>;
                    return (
                      <SpotlightClubEditor key={base.key} index={i} base={base} info={info} edit={spotlightEdits[base.key] || {}} roleKey={player.roleKey} players={players}
                        note={spotlightNotes[base.key] || ''} onNoteChange={v => setSpotlightNotes(ns => ({ ...ns, [base.key]: v }))}
                        onPickChange={v => setSpotlightPick(i, v)}
                        onToggleBullet={id => toggleBulletChecked(base.key, id)}
                        onFlipBullet={id => flipBulletKind(base.key, id)}
                        onEditBulletText={(id, text) => editBulletText(base.key, id, text)}
                        onRemoveBullet={id => removeBullet(base.key, id)}
                        onAddBullet={text => addCustomBullet(base.key, text)}
                        onToggleDepth={id => toggleDepthPlayer(base.key, id)}
                        onMoveDepth={(id, dir) => moveDepthPlayer(base.key, id, dir)}
                        onAddFreeDepth={entry => addFreeDepthPlayer(base.key, entry)}
                        onSetDepthCount={n => setDepthCount(base.key, n)}
                        onSetDepthHidden={h => setDepthHidden(base.key, h)}
                        onSetStyleOverride={txt => setStyleTagOverride(base.key, txt)}
                        onSetStyleHidden={h => setStyleTagHidden(base.key, h)}
                        onSetGradeOverride={g => setGradeOverride(base.key, g)}
                        cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />
                    );
                  })}
                </>
              )}
            </div>
          )}

          {selected.includes('projection') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Projection</div>
              <div style={{ fontSize: 10.5, color: cfgFaint, marginBottom: 10, lineHeight: 1.4 }}>
                Pick 2-3 steps, each a club or a whole league — defaults to the player's top club fits. "What to
                improve" is auto-suggested from his biggest gaps vs a typical player there (blanket rule); edit freely.
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  <input type="checkbox" checked={projectionShowCurrent} onChange={e => setProjectionShowCurrent(e.target.checked)} />
                  <span style={{ fontSize: FS_LABEL, color: cfgText }}>Start from current club</span>
                </label>
              </div>
              {(projectionPicks || []).map((pick, i) => {
                const filled = isPickFilled(pick);
                const kind = (pick && pick.kind) || 'club';
                const kindToggle = (
                  <div style={{ display: 'flex', gap: 5, marginTop: 8, marginBottom: 8 }}>
                    <button type="button" onClick={() => setProjectionPickKind(i, 'club')} style={{ flex: 1, fontSize: 10.5, padding: '5px 0', borderRadius: 5, cursor: 'pointer',
                      border: `1px solid ${kind === 'club' ? '#3b7de8' : cfgBorder}`, background: kind === 'club' ? '#0e2040' : 'none', color: kind === 'club' ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>Club</button>
                    <button type="button" onClick={() => setProjectionPickKind(i, 'league')} style={{ flex: 1, fontSize: 10.5, padding: '5px 0', borderRadius: 5, cursor: 'pointer',
                      border: `1px solid ${kind === 'league' ? '#3b7de8' : cfgBorder}`, background: kind === 'league' ? '#0e2040' : 'none', color: kind === 'league' ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>League</button>
                  </div>
                );
                if (!filled) {
                  return (
                    <div key={i} style={{ marginBottom: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <label style={qcLabelStyle}>Step {i + 1}</label>
                        {(projectionPicks || []).length > 2 && (
                          <button type="button" onClick={() => removeProjectionSlot(i)} style={{ padding: '2px 7px', background: 'none', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: '#f87171', fontSize: 10, cursor: 'pointer' }}>Remove</button>
                        )}
                      </div>
                      {kindToggle}
                      {kind === 'league'
                        ? <LeaguePickerInput players={players} value={null} onChange={v => setProjectionPickLeague(i, v)} />
                        : <ClubPickerInput players={players} value={null} onChange={v => setProjectionPickClub(i, v)} />}
                    </div>
                  );
                }
                const base = kind === 'league'
                  ? projectionBase.find(b => b.kind === 'league' && b.league === pick.league)
                  : projectionBase.find(b => b.kind === 'club' && normTeamKey(b.club.team) === normTeamKey(pick.team) && b.club.league === pick.league);
                const info = base ? projectionClubInfo.find(c => c.key === base.key) : null;
                if (!base || !info) return <div key={i} style={{ marginBottom: 14, fontSize: 10.5, color: cfgFaint, fontStyle: 'italic' }}>Loading…</div>;
                return (
                  <div key={base.key} style={{ marginBottom: 14, paddingBottom: 14, borderBottom: i < (projectionPicks.length - 1) ? `1px solid ${cfgBorder}` : 'none' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <label style={qcLabelStyle}>Step {i + 1}</label>
                      {(projectionPicks || []).length > 2 && (
                        <button type="button" onClick={() => removeProjectionSlot(i)} style={{ padding: '2px 7px', background: 'none', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: '#f87171', fontSize: 10, cursor: 'pointer' }}>Remove</button>
                      )}
                    </div>
                    {kindToggle}
                    {kind === 'league'
                      ? <LeaguePickerInput players={players} value={pick.league} onChange={v => setProjectionPickLeague(i, v)} />
                      : <ClubPickerInput players={players} value={{ team: base.club.team, league: base.club.league }} onChange={v => setProjectionPickClub(i, v)} />}

                    <label style={{ ...qcLabelStyle, marginTop: 10, display: 'block' }}>Timeframe</label>
                    <input style={qcInputStyle} value={info.timeframe} onChange={e => setProjectionTimeframe(base.key, e.target.value)} placeholder="12–18 months" />

                    {kind === 'league' && (
                      <div style={{ marginTop: 10 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                          <input type="checkbox" checked={info.showSuggested} onChange={e => setProjectionSuggestedToggle(base.key, e.target.checked)} />
                          <span style={{ fontSize: 10.5, color: cfgText }}>Show 3 suggested clubs</span>
                        </label>
                        {info.showSuggested && (
                          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {[0, 1, 2].map(si => (
                              <ClubPickerInput key={si} players={players} value={info.suggestedClubs[si] || null}
                                onChange={v => setProjectionSuggestedClub(base.key, si, v)} placeholder={`Suggested club ${si + 1}…`} />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <label style={{ ...qcLabelStyle, display: 'block', marginBottom: 5, marginTop: 10 }}>What to improve ({info.improvePoints.length}/3)</label>
                    {info.improvePoints.map((pt, pi) => (
                      <div key={pi} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                        <input style={{ ...qcInputStyle, flex: 1 }} value={pt} onChange={e => setProjectionImprovePoint(base.key, pi, e.target.value)} />
                        <button type="button" onClick={() => removeProjectionImprovePoint(base.key, pi)} style={{ padding: '4px 8px', background: 'none', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: '#f87171', fontSize: 10.5, cursor: 'pointer' }}>✕</button>
                      </div>
                    ))}
                    {info.improvePoints.length < 3 && (
                      <button type="button" onClick={() => addProjectionImprovePoint(base.key)} style={{ padding: '4px 9px', background: 'none', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: cfgFaint, fontSize: 10.5, cursor: 'pointer' }}>+ Add point</button>
                    )}
                  </div>
                );
              })}
              {(projectionPicks || []).length < 3 && (
                <button type="button" onClick={addProjectionSlot} style={{ width: '100%', padding: '6px 0', background: 'none', border: `1px dashed ${cfgBorder}`, borderRadius: 6, color: cfgFaint, fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>+ Add a 3rd step</button>
              )}
            </div>
          )}

          <div style={{ marginBottom: 14, textAlign: 'left' }}>
            <label style={qcLabelStyle}>Footer note (optional)</label>
            <input style={qcInputStyle} value={footerText} onChange={e => setFooterText(e.target.value)} placeholder="e.g. Prepared for Club X" />
          </div>

          <button onClick={handleDownload} disabled={downloading || !orderedSelected.length}
            style={{ width: '100%', background: '#0e2a1c', border: '1px solid #22c55e', color: '#86efac', borderRadius: 7, padding: '10px 0', fontSize: 12.5, fontWeight: 700, cursor: downloading ? 'default' : 'pointer', marginBottom: 8 }}>
            {downloading ? 'Rendering…' : '⬇ Download PNG'}
          </button>
          <button onClick={onClose} style={{ width: '100%', background: 'none', border: `1px solid ${cfgBorder}`, color: cfgFaint, borderRadius: 7, padding: '8px 0', fontSize: 12, cursor: 'pointer' }}>Close</button>
        </div>

        {/* Preview */}
        <div ref={previewWrapRef} style={{ flex: 1, minWidth: 0, overflow: 'auto', background: '#05070d', display: 'flex', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: CANVAS_W * scale, height: CANVAS_H * scale, flexShrink: 0, overflow: 'hidden' }}>
            <div style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
              <div ref={cardRef} id="nms-card-root" style={{ width: CANVAS_W, height: CANVAS_H, background: t.bg, fontFamily: "'Montserrat', sans-serif", color: t.text, position: 'relative', boxSizing: 'border-box', overflow: 'hidden' }}>
                {headerMode === 'full' && <SheetHeaderFull player={player} hideScore={hideScorePill} t={t} photoOverrides={photoOverrides} />}
                {headerMode === 'slim' && <SheetHeaderSlim player={player} t={t} />}
                {headerMode === 'none' && <CornerTag player={player} t={t} />}
                {orderedSelected.map((s, i) => {
                  const Comp = SECTION_COMPONENTS[s.key];
                  return <Comp key={s.key} {...sectionProps(s.key, boxes[i])} />;
                })}
                <SheetFooter footerText={footerText} t={t} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
const qcLabelStyle = { display: 'block', fontSize: 10.5, fontWeight: 700, color: '#94a3b8', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.03em' };
const qcInputStyle = { width: '100%', boxSizing: 'border-box', background: '#0d1220', border: '1px solid #1e2d45', borderRadius: 5, color: '#e2e8f4', padding: '6px 8px', fontSize: FS_LABEL };

export default NextMoveSheetModal;
