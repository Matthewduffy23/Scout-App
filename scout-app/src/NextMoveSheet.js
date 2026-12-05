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
  seasonBucketMatch, CURRENT_SEASON,
} from './constants';
import { useIsMobile, deliverPng } from './utils';
import {
  MONTSERRAT_EMBED_CSS, CREST_BASE, leagueToCountry, countryToIso2, leagueLogo, leagueFlag,
  photoUrl, LEAGUE_DISPLAY_NAMES, TEAM_FOTMOB_MAP,
} from './cardAssets';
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
const THEMES = {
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
function quartilesOf(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const q = (p) => { const idx = (s.length - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx); return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo); };
  return { q1: q(0.25), median: q(0.5), q3: q(0.75) };
}
function quartileColor(v, q) {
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

function round1(v) { return v == null ? null : Math.round(v * 10) / 10; }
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

// ─── Physical Translation: live-pool benchmark engine ──────────────────────
// compositeOf duplicates physicalConfig.js's private compositeOf (inside
// liveGradeAndArchetype) using only its exported pieces — that function
// only ever returns ONE record's final grade, but the chart needs every
// pool member's own grade too (for the dots), so the composite step has to
// be re-usable here.
function compositeOf(sorted, roleKey, raw, isMember) {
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
// Current-season, 350+ min, outfield physical pool for one league+position.
function leaguePhysicalPool(players, physicalData, leagueDot, roleKey) {
  const raw = {}; for (const m of PHYSICAL_METRICS) raw[m.key] = [];
  const members = [];
  if (roleKey === 'GK') return { members, sorted: raw };
  for (const p of (players || [])) {
    if (p.roleKey !== roleKey) continue;
    const rows = (p.seasonsDetailAll || []).filter(sd => sd.league === leagueDot && Number(sd.minutes) >= MIN_PHYSICAL_MINUTES
      && seasonBucketMatch(String(sd.season), CURRENT_SEASON));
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
function subjectPhysicalRecord(player, physicalData) {
  for (const s of [...SEASON_ORDER].reverse()) { const r = physicalFor(physicalData, player.id, s); if (r) return { rec: r, season: s }; }
  return null;
}
function hasAnyPhysicalData(player, physicalData) {
  return !!subjectPhysicalRecord(player, physicalData);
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
function Photo({ name, team, size = 40, ring }) {
  return <img src={photoUrl(name, team)} alt="" width={size} height={size}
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
  const labelItems = declutterY(hl.map(r => ({ key: r.league, x: x(r.dist), y: y(r.levelDiff) })), MT + 6, MT + plotH - 6, 16);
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
        const needsLine = Math.abs(it.labelY - dy) > 4;
        return (
          <g key={r.league + 'lab'}>
            {needsLine && <line x1={dx + 6} y1={dy} x2={dx + 16} y2={it.labelY} stroke={t.textFaint} strokeWidth={1} />}
            <text x={dx + 18} y={it.labelY + 4} fontSize={FS_LABEL} fontWeight={600} fill={t.text} fontFamily="Montserrat">{r.league}</text>
          </g>
        );
      })}
      <circle cx={x(0)} cy={y(0)} r={9} fill="none" stroke={t.bg} strokeWidth={2.5} />
      <circle cx={x(0)} cy={y(0)} r={7} fill={t.ringColor} stroke={t.bg} strokeWidth={1} />
      <text x={x(0) + 12} y={y(0) - 11} fontSize={FS_LABEL + 1} fontWeight={800} fill={t.text} fontFamily="Montserrat">{pivotLeague}</text>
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
          <div style={{ flex: 1, minWidth: 0, fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.league}</div>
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
  const cutoffs = data?.meta?.levelBandCutoffs;
  const highlightSet = useMemo(() => new Set([...stepUp, ...sameLevel].map(r => r.league)), [stepUp, sameLevel]);
  if (!data) return <SectionFrame title="Next Move" subtitle="Loading league styles…" style={box} t={t} />;
  const { w: innerW, h: innerH } = innerBox(box);
  const wide = box.width / box.height > 1.3;
  const gap = 16;
  let chartBox, listsBox, listsDir, rowCap;
  if (wide) {
    const chartW = innerW * 0.6 - gap / 2;
    chartBox = { left: 0, top: 0, width: chartW, height: innerH };
    listsBox = { left: chartW + gap, top: 0, width: innerW - chartW - gap, height: innerH };
    listsDir = 'column';
    rowCap = fitRows((innerH - gap) / 2, NM_LIST_CHROME, NM_ROW_H, 5);
  } else {
    const chartH = innerH * 0.52;
    chartBox = { left: 0, top: 0, width: innerW, height: chartH };
    listsBox = { left: 0, top: chartH + gap, width: innerW, height: innerH - chartH - gap };
    listsDir = 'row';
    rowCap = fitRows(innerH - chartH - gap, NM_LIST_CHROME, NM_ROW_H, 4);
  }
  return (
    <SectionFrame title="Next Move" subtitle={`Where ${pivotBare} sits vs. every other league, by style and level.`} style={box} t={t}>
      <div style={{ position: 'absolute', ...chartBox }}>
        <NextMoveChart width={chartBox.width} height={chartBox.height} rows={rows} cutoffs={cutoffs} pivotLeague={pivotBare} highlightSet={highlightSet} t={t} />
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
function SkillTranslationSection({ box, player, players, translationLeagues, t }) {
  const { w: innerW, h: innerH } = innerBox(box, TRANS_LEGEND_H);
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
      <div style={{ position: 'absolute', top: 0, left: 0 }}><QuartileLegend t={t} /></div>
      <div style={{ position: 'absolute', top: TRANS_LEGEND_H, left: 0, width: innerW, height: innerH, display: 'flex', gap }}>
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
function PhysicalTranslationSection({ box, player, players, physicalData, translationLeagues, t }) {
  const noPhys = player.roleKey === 'GK' || !hasAnyPhysicalData(player, physicalData);
  if (noPhys) {
    return (
      <SectionFrame title="Physical Translation" subtitle="Athletic Grade benchmarked against each league's own players (outsider rule, 0-99)." style={box} t={t}>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textFaint, fontSize: FS_LIST }}>
          {player.roleKey === 'GK' ? 'No physical benchmark for goalkeepers.' : 'No physical data for this player.'}
        </div>
      </SectionFrame>
    );
  }
  const subj = subjectPhysicalRecord(player, physicalData);
  const { w: innerW, h: innerH } = innerBox(box, TRANS_LEGEND_H);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const headingH = 24;
  const chartH = innerH - headingH - 4;
  const yTicks = [0, 25, 50, 75, 100];
  return (
    <SectionFrame title="Physical Translation" subtitle="Dashed lines: league quartiles and average." style={box} t={t}>
      <div style={{ position: 'absolute', top: 0, left: 0 }}><QuartileLegend t={t} /></div>
      <div style={{ position: 'absolute', top: TRANS_LEGEND_H, left: 0, width: innerW, height: innerH, display: 'flex', gap }}>
        {translationLeagues.map(lg => {
          const { members, sorted } = leaguePhysicalPool(players, physicalData, lg, player.roleKey);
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
const SIM_ROW_H = 42, SIM_HEADER_H = 24;
function SimilarTableHeader({ t }) {
  const cell = { fontSize: FS_LABEL, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_HEADER_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 28 }} />
      <div style={{ flex: 1, minWidth: 0, ...cell }}>Player</div>
      <div style={{ width: 26 }} />
      <div style={{ width: 44, textAlign: 'right', ...cell }}>Score</div>
      <div style={{ width: 8, flexShrink: 0 }} />
      <div style={{ width: 58, textAlign: 'right', ...cell }}>Match</div>
    </div>
  );
}
function SimilarPlayerRow({ p, rowH = SIM_ROW_H, photoSize = 28, t }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: rowH, borderBottom: `1px solid ${t.panelBorder}` }}>
      <Photo name={p.name} team={p.team} size={photoSize} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
        <div style={{ fontSize: FS_LABEL, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.team} · {toBareLeague(p.league)} · {p.age}y</div>
      </div>
      <div style={{ width: 26, display: 'flex', justifyContent: 'center' }}><Crest id={p.teamFotmobId} size={18} /></div>
      <div style={{ width: 44, textAlign: 'right', fontSize: FS_LIST, fontWeight: 700, color: scoreBandColor(p.careerScore) }}>{p.careerScore != null ? Math.round(p.careerScore) : '—'}</div>
      <div style={{ width: 8, flexShrink: 0 }} />
      <div style={{ width: 58, textAlign: 'right', fontSize: FS_LIST, fontWeight: 700, color: p._sim >= 70 ? '#16a34a' : p._sim >= 50 ? '#ea580c' : t.textFaint }}>{p._sim}%</div>
    </div>
  );
}
const SIM_SHOW_OPTIONS = [3, 5, 8, 10];
const SIM_COLUMN_DEFS = [
  { key: 'own', label: (player) => `In ${toBareLeague(player.league)}` },
  { key: 'stepup', label: () => 'One step up' },
  { key: 'samelevel', label: () => 'Same level' },
  { key: 'uk', label: () => 'UK' },
];
function simColumnRows(key, ctx) {
  const { player, players, stepUpDotLeagues, sameLevelDotLeagues, perCol } = ctx;
  let leagueSet = null;
  if (key === 'own') leagueSet = new Set([player.league]);
  else if (key === 'stepup') leagueSet = stepUpDotLeagues.length ? new Set(stepUpDotLeagues) : null;
  else if (key === 'samelevel') leagueSet = sameLevelDotLeagues.length ? new Set(sameLevelDotLeagues) : null;
  else if (key === 'uk') leagueSet = new Set(UK_LEAGUES);
  let rows = leagueSet ? getSimilarForSheet(player, players, leagueSet, perCol) : [];
  let widened = false;
  if (!rows.length) { rows = getSimilarForSheet(player, players, null, perCol); widened = true; }
  return { rows, widened };
}
function SimilarPlayersSection({ box, player, players, stepUpDotLeagues, sameLevelDotLeagues, columns, perCol, t }) {
  const activeCols = columns.length ? columns : ['own'];
  const { w: innerW, h: innerH } = innerBox(box);
  const n = activeCols.length;
  const rowH = clamp(Math.floor((innerH - (SIM_HEADER_H + 30)) / perCol), 24, 48);
  const photoSize = clamp(rowH - 14, 20, 32);
  const gap = 16, colW = (innerW - gap * (n - 1)) / n;
  const cols = activeCols.map(key => {
    const def = SIM_COLUMN_DEFS.find(d => d.key === key);
    const { rows, widened } = simColumnRows(key, { player, players, stepUpDotLeagues, sameLevelDotLeagues, perCol });
    return { key, title: def.label(player), rows, widened };
  });
  return (
    <SectionFrame title="Similar Players" subtitle="Percentile + z-score distance, league-strength adjusted." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {cols.map(col => (
          <div key={col.key} style={{ width: colW, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: col.widened ? 2 : 6 }}>{col.title}</div>
            {col.widened && <div style={{ fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic', marginBottom: 4 }}>widened — no match in scope</div>}
            <SimilarTableHeader t={t} />
            {col.rows.map(p => <SimilarPlayerRow key={p.id} p={p} rowH={rowH} photoSize={photoSize} t={t} />)}
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 5: Club Fit ────────────────────────────────────────────────────
function ClubTableHeader({ t }) {
  const cell = { fontSize: FS_LABEL, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_HEADER_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 26 }} />
      <div style={{ flex: 1, minWidth: 0, ...cell }}>Club</div>
      <div style={{ width: 90, ...cell }}>League</div>
      <div style={{ width: 48, textAlign: 'right', ...cell }}>Fit</div>
    </div>
  );
}
function ClubFitRow({ team, fitPct, rowH = SIM_ROW_H, t }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: rowH, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 26, display: 'flex', justifyContent: 'center' }}><Crest id={team.fotmobId} size={22} /></div>
      <div style={{ flex: 1, minWidth: 0, fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team.team}</div>
      <div style={{ width: 90, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <Flag league={team.league} w={18} h={12} />
        <span style={{ fontSize: FS_LABEL, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{toBareLeague(team.league)}</span>
      </div>
      <div style={{ width: 48, textAlign: 'right', fontSize: FS_LIST, fontWeight: 700, color: fitPct == null ? t.textFaint : fitPct >= 70 ? '#16a34a' : fitPct >= 50 ? '#ea580c' : t.textFaint }}>{fitPct != null ? `${Math.round(fitPct)}%` : '—'}</div>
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
function ClubFitColumnsSection({ box, clubFitAll, stepUpDotLeagues, sameLevelDotLeagues, perCol, columns, myPicks, crestMap, t }) {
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
  const rowH = clamp(Math.floor((innerH - (SIM_HEADER_H + 30)) / perCol), 24, 48);
  return (
    <SectionFrame title="Club Fit" subtitle="Reuses the app's own Club Fit scoring — best-fitting clubs by league scope." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {cols.map(col => (
          <div key={col.key} style={{ width: colW, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: col.widened ? 2 : 6 }}>{col.title}</div>
            {col.widened && <div style={{ fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic', marginBottom: 4 }}>widened — showing overall best fits</div>}
            <ClubTableHeader t={t} />
            {col.rows.map(c => <ClubFitRow key={c.team + c.league} rowH={rowH} team={{ team: c.team, league: c.league, fotmobId: crestMap.get(`${c.team}|${c.league}`) }} fitPct={c.finalFit} t={t} />)}
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── Club Fit Spotlight ─────────────────────────────────────────────────────
const SPOT_ROW1_H = 50, SPOT_ROW2_H = 26, SPOT_DIVIDER_H = 9, SPOT_DEPTH_HEAD_H = 18,
  SPOT_DEPTH_ROW_H = 19, SPOT_BULLETS_HEAD_H = 18, SPOT_BULLET_H = 17, SPOT_NOTE_H = 22, SPOT_GAP = 7;
// Depth is grouped by roleKey (the same coarse group clubDepth/computeClubFit
// use), not the exact raw position token — POSITION_LABELS is keyed by the
// raw token (RB/LCB/DMF/...) and doesn't cover every roleKey value, so this
// is its own small map rather than a lookup that would come back undefined
// for FB/CM/ATT/ST.
const ROLE_GROUP_LABELS = { GK: 'Goalkeeper', CB: 'Centre Back', FB: 'Full Back', CM: 'Central Midfield', ATT: 'Winger / AM', ST: 'Striker' };
function levelChip(diff, t) {
  if (diff == null) return null;
  const color = diff > 1 ? '#16a34a' : diff < -1 ? '#ea580c' : t.textFaint;
  return (
    <span style={{ fontSize: FS_LABEL, fontWeight: 700, color, border: `1px solid ${color}55`, borderRadius: 10, padding: '2px 8px', whiteSpace: 'nowrap' }}>
      Level {diff > 0 ? '+' : ''}{diff}
    </span>
  );
}
function SpotlightCard({ club, player, players, data, teamsFinal, crestMap, note, width, height, t }) {
  const pivotBare = toBareLeague(player.league);
  const fitPct = club.finalFit;
  const style = teamStyleTag(teamsFinal, club.team, club.league);
  const styleColors = (style && CLUB_STYLE_COLORS[style]) || null;
  const lvlDiff = data ? round1(levelOf(data, club.league) - levelOf(data, player.league)) : null;
  const depthAll = useMemo(() => clubDepth(players, club.team, club.league, player.roleKey, player.id), [players, club.team, club.league, player.roleKey, player.id]);
  const breakdownAll = useMemo(() => clubFitBreakdown(player, players, club.team, club.league), [player, players, club.team, club.league]);

  const fixedChrome = SPOT_ROW1_H + SPOT_ROW2_H + SPOT_DIVIDER_H + SPOT_DEPTH_HEAD_H + SPOT_BULLETS_HEAD_H + SPOT_NOTE_H + SPOT_GAP * 6;
  const remaining = Math.max(0, height - fixedChrome);
  const depthCap = fitRows(remaining * 0.55, 0, SPOT_DEPTH_ROW_H, 5);
  const bulletsCap = fitRows(remaining * 0.45, 0, SPOT_BULLET_H, 3, 1);
  const depth = depthAll.slice(0, depthCap);
  const strengths = breakdownAll.filter(d => d.diff > 0).slice(0, 2);
  const weak = breakdownAll.filter(d => d.diff < 0).slice(-1);
  const bullets = [...strengths.map(d => ({ ...d, kind: 'up' })), ...weak.map(d => ({ ...d, kind: 'down' }))].slice(0, bulletsCap);

  return (
    <div style={{ width, height, boxSizing: 'border-box', background: t.rowAlt, border: `1px solid ${t.panelBorder}`, borderRadius: 10, padding: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: SPOT_ROW1_H, marginBottom: SPOT_GAP, display: 'flex', alignItems: 'center', gap: 10 }}>
        <Crest id={crestMap.get(`${club.team}|${club.league}`)} size={42} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{club.team}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <Flag league={club.league} w={17} h={11} />
            <span style={{ fontSize: FS_LABEL, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{toBareLeague(club.league)}</span>
          </div>
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, color: fitPct == null ? t.textFaint : fitPct >= 70 ? '#16a34a' : fitPct >= 50 ? '#ea580c' : t.textFaint, flexShrink: 0 }}>
          {fitPct != null ? `${Math.round(fitPct)}%` : '—'}
        </div>
      </div>
      <div style={{ height: SPOT_ROW2_H, marginBottom: SPOT_GAP, display: 'flex', alignItems: 'center', gap: 6 }}>
        {styleColors && <span style={{ fontSize: FS_LABEL, fontWeight: 600, background: styleColors.bg, color: styleColors.color, borderRadius: 10, padding: '2px 9px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flexShrink: 1 }}>{style}</span>}
        <div style={{ flexShrink: 0 }}>{levelChip(lvlDiff, t)}</div>
      </div>
      <div style={{ height: SPOT_DIVIDER_H, marginBottom: SPOT_GAP, borderTop: `1px solid ${t.panelBorder}` }} />
      <div style={{ height: SPOT_DEPTH_HEAD_H, fontSize: FS_LABEL, fontWeight: 700, color: t.text, textTransform: 'uppercase', letterSpacing: '.03em' }}>
        Depth — {ROLE_GROUP_LABELS[player.roleKey] || player.roleKey}
      </div>
      {depth.length ? depth.map(p => (
        <div key={p.id} style={{ height: SPOT_DEPTH_ROW_H, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: FS_LABEL, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
          <span style={{ fontSize: FS_AXIS, color: t.textFaint, flexShrink: 0 }}>{p.minutes ? `${p.minutes.toLocaleString()}′` : '—'}</span>
          <span style={{ fontSize: FS_LABEL, fontWeight: 700, color: p.bestScore != null ? scoreBandColor(p.bestScore) : t.textFaint, flexShrink: 0, width: 26, textAlign: 'right' }}>{p.bestScore ?? '—'}</span>
        </div>
      )) : <div style={{ height: SPOT_DEPTH_ROW_H, fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic' }}>No other data for this position.</div>}
      <div style={{ height: SPOT_BULLETS_HEAD_H, marginTop: SPOT_GAP, fontSize: FS_LABEL, fontWeight: 700, color: t.text, textTransform: 'uppercase', letterSpacing: '.03em' }}>
        Fit notes
      </div>
      {bullets.length ? bullets.map((b, i) => (
        <div key={i} style={{ height: SPOT_BULLET_H, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ color: b.kind === 'up' ? '#16a34a' : '#ef4444', fontSize: FS_AXIS, flexShrink: 0 }}>{b.kind === 'up' ? '▲' : '▼'}</span>
          <span style={{ fontSize: FS_LABEL, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.label} {b.diff > 0 ? '+' : ''}{b.diff}pp</span>
        </div>
      )) : <div style={{ height: SPOT_BULLET_H, fontSize: FS_AXIS, color: t.textFaint, fontStyle: 'italic' }}>Not enough squad data for a comparison.</div>}
      <div style={{ height: SPOT_NOTE_H, marginTop: SPOT_GAP, display: 'flex', alignItems: 'center', borderTop: `1px dashed ${t.panelBorder}`, paddingTop: 6 }}>
        <span style={{ fontSize: FS_LABEL, color: note ? t.text : t.textFaint, fontStyle: note ? 'normal' : 'italic', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {note || 'Add a note in the sidebar…'}
        </span>
      </div>
    </div>
  );
}
function ClubFitSpotlightSection({ box, picks, clubFitAll, player, players, data, teamsFinal, crestMap, notes, t }) {
  const { w: innerW, h: innerH } = innerBox(box);
  const gap = 16;
  const clubs = (picks || []).map(pick => clubFitAll.find(c => normTeamKey(c.team) === normTeamKey(pick.team) && c.league === pick.league) || { team: pick.team, league: pick.league, finalFit: null });
  const n = Math.max(clubs.length, 1);
  const colW = (innerW - gap * (n - 1)) / n;
  return (
    <SectionFrame title="Club Fit" titleRight={<span style={{ fontSize: FS_LABEL, color: t.textFaint, fontWeight: 600 }}>Spotlight</span>} subtitle="Hand-picked clubs — fit, style, squad depth and note." style={box} t={t}>
      {clubs.length ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
          {clubs.map(c => (
            <SpotlightCard key={c.team + c.league} club={c} player={player} players={players} data={data} teamsFinal={teamsFinal} crestMap={crestMap}
              note={notes?.[`${c.team}|${c.league}`] || ''} width={colW} height={innerH} t={t} />
          ))}
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textFaint, fontSize: FS_LIST }}>
          Pick up to 3 clubs in the sidebar.
        </div>
      )}
    </SectionFrame>
  );
}

// ─── Header / Footer ────────────────────────────────────────────────────────
const CANVAS_W = 1920, CANVAS_H = 1080, FOOTER_H = 40, PAD = 32, GAP = 20;
const HEADER_H = { full: 150, slim: 56, none: 0 };
const CORNER_TAG_H = 30;
function SheetHeaderFull({ player, t }) {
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
  const leagueDisplay = LEAGUE_DISPLAY_NAMES[sdLeague] || sdLeague;
  const flagIso = countryToIso2(leagueToCountry(sdLeague));
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: CANVAS_W, height: HEADER_H.full, background: t.headerBg, borderBottom: `1px solid ${t.headerBorder}`, boxSizing: 'border-box' }}>
      <img src={photoUrl(player.name, player.team)} alt="" style={{ position: 'absolute', left: -6, top: 8, width: 134, height: 134, objectFit: 'cover', objectPosition: 'top', borderRadius: '0 10px 10px 0' }}
        onError={e => { if (e.currentTarget.src.indexOf('/fallback.png') === -1) e.currentTarget.src = '/fallback.png'; }} />
      <div style={{ position: 'absolute', left: 150, top: 12, fontSize: 30, fontWeight: 700, color: t.text, letterSpacing: '-0.4px', whiteSpace: 'nowrap' }}>{player.name}</div>
      <div style={{ position: 'absolute', left: 150, top: 48, fontSize: FS_LIST, fontWeight: 600, color: t.textDim }}>{posLabel} · {player.age} yrs</div>
      <div style={{ position: 'absolute', left: 150, top: 72, display: 'flex', alignItems: 'center', gap: 7 }}>
        {flagIso && <img src={`https://flagcdn.com/w40/${flagIso}.png`} alt="" width={20} height={13} style={{ borderRadius: 2 }} />}
        <span style={{ fontSize: FS_LABEL, color: t.text, fontWeight: 500 }}>{leagueDisplay}</span>
        <span style={{ fontSize: FS_AXIS, color: t.textFaint }}>· {sd.season || ''}</span>
      </div>
      <div style={{ position: 'absolute', left: 150, top: 95, display: 'flex', alignItems: 'baseline', gap: 9 }}>
        <span style={{ fontSize: 19, fontWeight: 700, color: t.text }}>{statsRow.mins ? statsRow.mins.toLocaleString() : '—'}</span>
        <span style={{ fontSize: FS_AXIS, color: t.textFaint, textTransform: 'uppercase' }}>mins</span>
        {player.careerScore != null && (
          <span style={{ marginLeft: 8, fontSize: FS_LIST, fontWeight: 800, padding: '3px 9px', borderRadius: 6, background: scoreBandColor(player.careerScore), color: '#07090f' }}>{Math.round(player.careerScore)}</span>
        )}
      </div>
      {crestId && (
        <img src={`${CREST_BASE}${crestId}.png`} alt="" style={{ position: 'absolute', right: 206, top: 12, width: 84, height: 112, objectFit: 'contain', filter: t.mode === 'light' ? 'none' : 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))' }}
          onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />
      )}
      <div style={{ position: 'absolute', right: PAD, top: 40, textAlign: 'right' }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: t.text, whiteSpace: 'nowrap' }}>{teamFull}</div>
        <div style={{ fontSize: FS_AXIS, color: t.textFaint, marginTop: 4 }}>Next Move Sheet</div>
      </div>
    </div>
  );
}
// Single 56px line: photo, name, crest, position, age, league, score —
// for dropping the sheet straight into a Canva slide without a big banner.
function SheetHeaderSlim({ player, t }) {
  const { sd, sdLeague, statsRow } = useMemo(() => quickCardSeason(player, {}), [player]);
  const teamFull = sd.team || (statsRow.team && statsRow.team !== 'nan' ? statsRow.team : '') || player.team;
  const rawPosToken = (player.position || '').split(',')[0].trim();
  const posLabel = POSITION_LABELS[rawPosToken] || rawPosToken;
  const leagueDisplay = LEAGUE_DISPLAY_NAMES[sdLeague] || sdLeague;
  const crestId = teamFull === player.team ? player.teamFotmobId : player.teamFotmobId;
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: CANVAS_W, height: HEADER_H.slim, background: t.headerBg, borderBottom: `1px solid ${t.headerBorder}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', padding: `0 ${PAD}px`, gap: 14 }}>
      <Photo name={player.name} team={player.team} size={38} />
      <span style={{ fontSize: 19, fontWeight: 700, color: t.text, whiteSpace: 'nowrap' }}>{player.name}</span>
      <span style={{ fontSize: FS_LIST, color: t.textDim }}>{posLabel} · {player.age}y</span>
      <div style={{ width: 1, height: 22, background: t.headerBorder, flexShrink: 0 }} />
      <Crest id={crestId} size={26} />
      <span style={{ fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap' }}>{teamFull}</span>
      <span style={{ fontSize: FS_LABEL, color: t.textFaint }}>{leagueDisplay}</span>
      <div style={{ flex: 1 }} />
      {player.careerScore != null && (
        <span style={{ fontSize: FS_LIST, fontWeight: 800, padding: '4px 11px', borderRadius: 6, background: scoreBandColor(player.careerScore), color: '#07090f' }}>{Math.round(player.careerScore)}</span>
      )}
    </div>
  );
}
// Tiny name tag used in 'none' header mode — sections get the whole canvas;
// this just identifies whose sheet it is, sitting in the corner above where
// the first panel starts.
function CornerTag({ player, t }) {
  return (
    <div style={{ position: 'absolute', left: PAD, top: PAD - 2, height: CORNER_TAG_H, display: 'flex', alignItems: 'center', gap: 8 }}>
      <Photo name={player.name} team={player.team} size={24} />
      <span style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text }}>{player.name}</span>
      {player.careerScore != null && (
        <span style={{ fontSize: FS_LABEL, fontWeight: 800, padding: '2px 8px', borderRadius: 6, background: scoreBandColor(player.careerScore), color: '#07090f' }}>{Math.round(player.careerScore)}</span>
      )}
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
function ClubPickerInput({ players, value, onChange, placeholder = 'Search any club…' }) {
  const [q, setQ] = useState('');
  const choices = useClubSearch(players, q);
  if (value) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ ...qcInputStyle, flex: 1, display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value.team}<span style={{ color: '#64748b' }}> — {toBareLeague(value.league)}</span></span>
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
              {c.team}<span style={{ color: '#64748b' }}> — {toBareLeague(c.league)}</span>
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

// ─── Main modal ─────────────────────────────────────────────────────────────
function NextMoveSheetModal({ player, players, onClose, physicalData = null }) {
  const isMobile = useIsMobile();
  const data = useLeagueStyles();
  const teamsFinal = useTeamsFinal();
  const pivotBare = toBareLeague(player.league);
  const cutoffs = data?.meta?.levelBandCutoffs;

  const [themeMode, setThemeMode] = useState('dark');
  const t = useMemo(() => ({ ...THEMES[themeMode] }), [themeMode]);
  const [headerMode, setHeaderMode] = useState('full');

  const [includePhysical, setIncludePhysical] = useState(false);
  const nmRows = useMemo(() => data ? computeNextMoveRows(data, pivotBare, includePhysical) : [], [data, pivotBare, includePhysical]);
  const stepUp = useMemo(() => pickStepUp(nmRows, cutoffs), [nmRows, cutoffs]);
  const sameLevel = useMemo(() => pickSameLevel(nmRows, cutoffs), [nmRows, cutoffs]);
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
  const toggleSection = (key) => setSelected(s => s.includes(key) ? s.filter(k => k !== key) : (s.length >= 3 ? s : [...s, key]));
  const orderedSelected = SECTION_DEFS.filter(s => selected.includes(s.key));
  const needsLeaguePicker = orderedSelected.some(s => s.needsLeagues);

  // Similar Players config
  const [simColumns, setSimColumns] = useState(['own', 'stepup', 'uk']);
  const [simPerCol, setSimPerCol] = useState(5);

  // Club Fit config
  const [clubFitMode, setClubFitMode] = useState('columns'); // 'columns' | 'spotlight'
  const [clubFitColumns, setClubFitColumns] = useState(['uk', 'stepup', 'samelevel']);
  const [clubFitPerCol, setClubFitPerCol] = useState(5);
  const [clubFitMyPicks, setClubFitMyPicks] = useState([]);
  const [myPickDraft, setMyPickDraft] = useState(null);
  const [spotlightPicks, setSpotlightPicks] = useState(null); // null until auto-filled
  const [spotlightNotes, setSpotlightNotes] = useState({});

  const crestMap = useClubCrestMap(players);
  const clubFitAll = useMemo(() => computeClubFit(player, players || [], { ukOnly: false, topN: 300 }), [player, players]);
  useEffect(() => {
    if (spotlightPicks || !clubFitAll.length) return;
    setSpotlightPicks(clubFitAll.slice(0, 3).map(c => ({ team: c.team, league: c.league })));
  }, [clubFitAll, spotlightPicks]);
  const setSpotlightPick = (i, val) => setSpotlightPicks(ps => { const next = [...(ps || [null, null, null])]; next[i] = val; return next.filter(Boolean); });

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
      await ensureMontserratEmbedded();
      const { toPng } = await import('html-to-image');
      // imagePlaceholder matters here more than it does for QuickCard: this
      // sheet embeds dozens of small player/crest/badge thumbnails, several
      // of which 404 in the ordinary course of things — without it, a
      // failed img load can reject the WHOLE render instead of swapping in
      // a blank pixel (see Photo/Crest/LeagueBadge's own onError fallbacks,
      // the first line of defence; this is the second).
      const opts = {
        width: CANVAS_W, height: CANVAS_H, pixelRatio: 1, cacheBust: true, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      // Double render — the clone's computed-style bake needs Montserrat
      // already loaded (same root cause QuickCard.js's own handleDownload
      // comment explains); the first call is thrown away on purpose.
      await toPng(cardRef.current, opts);
      const dataUrl = await toPng(cardRef.current, opts);
      await deliverPng(dataUrl, `${player.name.replace(/\s+/g, '_')}_next_move_sheet.png`);
    } catch (e) { console.error(e); }
    finally { setDownloading(false); }
  };

  const bodyTop = HEADER_H[headerMode] + (headerMode === 'none' ? CORNER_TAG_H + PAD + 8 : GAP);
  const bodyH = CANVAS_H - bodyTop - FOOTER_H - GAP;
  const boxes = layoutBoxes(orderedSelected.length, bodyTop, bodyH);

  const sectionProps = (key, box) => {
    switch (key) {
      case 'nextmove': return { box, data, pivotDot: player.league, rows: nmRows, stepUp, sameLevel, t };
      case 'skill': return { box, player, players, translationLeagues: translationLeagues || [player.league, player.league, player.league], t };
      case 'physical': return { box, player, players, physicalData, translationLeagues: translationLeagues || [], t };
      case 'similar': return { box, player, players, stepUpDotLeagues, sameLevelDotLeagues, columns: simColumns, perCol: simPerCol, t };
      case 'clubfit': return clubFitMode === 'spotlight'
        ? { box, picks: spotlightPicks, clubFitAll, player, players, data, teamsFinal, crestMap, notes: spotlightNotes, t }
        : { box, clubFitAll, stepUpDotLeagues, sameLevelDotLeagues, perCol: clubFitPerCol, columns: clubFitColumns, myPicks: clubFitMyPicks, crestMap, t };
      default: return { box, t };
    }
  };
  const SECTION_COMPONENTS = {
    nextmove: NextMoveSection, skill: SkillTranslationSection, physical: PhysicalTranslationSection,
    similar: SimilarPlayersSection, clubfit: clubFitMode === 'spotlight' ? ClubFitSpotlightSection : ClubFitColumnsSection,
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
          <div style={{ fontSize: FS_AXIS, color: cfgFaint, marginBottom: 14 }}>{player.name} · {player.team}</div>

          <div style={sectionLabel}>Theme</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {['dark', 'light'].map(m => (
              <button key={m} onClick={() => setThemeMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: FS_LABEL, padding: '6px 0', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${themeMode === m ? '#3b7de8' : cfgBorder}`, background: themeMode === m ? '#0e2040' : 'none', color: themeMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
            ))}
          </div>

          <div style={sectionLabel}>Header</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
            {['full', 'slim', 'none'].map(m => (
              <button key={m} onClick={() => setHeaderMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: FS_LABEL, padding: '6px 0', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${headerMode === m ? '#3b7de8' : cfgBorder}`, background: headerMode === m ? '#0e2040' : 'none', color: headerMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
            ))}
          </div>

          <div style={sectionLabel}>Sections (pick up to 3)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {SECTION_DEFS.map(s => {
              const checked = selected.includes(s.key);
              const disabled = !checked && selected.length >= 3;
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
            </div>
          )}

          {selected.includes('similar') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Similar Players</div>
              <ColumnAndCountPicker defs={SIM_COLUMN_DEFS.map(d => ({ key: d.key, label: d.key === 'own' ? `In ${pivotBare}` : d.label() }))}
                columns={simColumns} setColumns={setSimColumns} perCol={simPerCol} setPerCol={setSimPerCol}
                countOptions={SIM_SHOW_OPTIONS} cfgText={cfgText} cfgFaint={cfgFaint} cfgBorder={cfgBorder} />
            </div>
          )}

          {selected.includes('clubfit') && (
            <div style={{ marginBottom: 16, border: `1px solid ${cfgBorder}`, borderRadius: 8, padding: 10 }}>
              <div style={sectionLabel}>Club Fit</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                {['columns', 'spotlight'].map(m => (
                  <button key={m} onClick={() => setClubFitMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: FS_LABEL, padding: '6px 0', borderRadius: 5, cursor: 'pointer',
                    border: `1px solid ${clubFitMode === m ? '#3b7de8' : cfgBorder}`, background: clubFitMode === m ? '#0e2040' : 'none', color: clubFitMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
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
                          <span style={{ flex: 1, fontSize: FS_LABEL, color: cfgText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.team} <span style={{ color: cfgFaint }}>— {toBareLeague(p.league)}</span></span>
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
                  <div style={{ fontSize: 10.5, color: cfgFaint, marginBottom: 10, lineHeight: 1.4 }}>Pick up to 3 clubs — defaults to the player's top 3 overall fits.</div>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ marginBottom: 10 }}>
                      <label style={qcLabelStyle}>Club {i + 1}</label>
                      <ClubPickerInput players={players} value={(spotlightPicks || [])[i] || null} onChange={v => setSpotlightPick(i, v)} />
                      {(spotlightPicks || [])[i] && (
                        <input style={{ ...qcInputStyle, marginTop: 5, fontStyle: 'italic' }}
                          value={spotlightNotes[`${spotlightPicks[i].team}|${spotlightPicks[i].league}`] || ''}
                          onChange={e => setSpotlightNotes(ns => ({ ...ns, [`${spotlightPicks[i].team}|${spotlightPicks[i].league}`]: e.target.value }))}
                          placeholder="One-line note for this club…" />
                      )}
                    </div>
                  ))}
                </>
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
                {headerMode === 'full' && <SheetHeaderFull player={player} t={t} />}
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
