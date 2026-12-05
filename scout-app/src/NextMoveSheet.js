// NextMoveSheet.js — "Next Move Sheet" PNG export, a sibling to Quick Card.
// 1920x1080 canvas, Montserrat embed, double-render toPng export pipeline
// (see handleDownload). Up to 3 of 5 sections, fixed render order (Next
// Move, Skill Translation, Physical Translation, Similar Players, Club
// Fit). Light/Dark theme (Light default). Everything inside #nms-card-root
// is laid out in REAL pixels (no viewBox scaling) so the on-screen preview
// (CSS-scaled down for display only) and the exported PNG are pixel-identical.
//
// Reuses league_styles.json + its Next Move math (band cutoffs, style/
// blended distance matrices) exactly as LeagueStyleView.js computes them,
// and physicalConfig.js's live-pool benchmark engine (pctOfSorted's
// isMember=false "outsider" convention) for the Physical Translation
// section. Similar Players reimplements PlayerCard.js's own getSimilar()
// (not imported — importing from PlayerCard.js would be circular, since
// PlayerCard.js is the one mounting this modal) against the same
// SIM_FEATURES/SIM_WEIGHTS/METRIC_TO_LABEL tables from playerSimilarity.js.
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
import { computeClubFit } from './clubFit';
import { SIM_FEATURES, SIM_WEIGHTS, METRIC_TO_LABEL } from './playerSimilarity';
import {
  PHYSICAL_METRICS, GRADE_WEIGHTS, ATHLETIC_GRADE_METRIC_NAMES, pctOfSorted, physicalFor,
  MIN_PHYSICAL_MINUTES,
} from './physicalConfig';

// ─── Theme ──────────────────────────────────────────────────────────────────
// Light is the default export look (off-white background, dark text);
// Dark keeps the original QuickCard-style near-black palette. Every piece
// of chrome below reads colour off `t`, never a hardcoded hex, so the
// switch is a single state flip.
const THEMES = {
  light: {
    mode: 'light',
    bg: '#f7f5ef',
    headerBg: '#ffffff', headerBorder: '#e7e4d9',
    panelBg: '#ffffff', panelBorder: '#e4e1d4',
    text: '#1c2230', textDim: '#565f6e', textFaint: '#8a92a0',
    gridLine: '#ece9dd', axisLine: '#9aa0ac',
    ringColor: '#15181f',
    rowAlt: '#faf9f4',
  },
  dark: {
    mode: 'dark',
    bg: '#0a0f1c',
    headerBg: 'linear-gradient(to right, rgb(23,26,77) 0%, rgb(17,22,42) 100%)', headerBorder: '#1e2d45',
    panelBg: '#0d1220', panelBorder: '#1e2d45',
    text: '#e7ebf3', textDim: '#9aa3b8', textFaint: '#687289',
    gridLine: '#1b2638', axisLine: '#475569',
    ringColor: '#ffffff',
    rowAlt: '#0f1526',
  },
};

// ─── Shared type scale (per spec: titles 18, subtitles 12, axis 11, lists 13) ─
const FS_TITLE = 18, FS_SUB = 12, FS_AXIS = 11, FS_LIST = 13;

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
// and per-row height, clamped to [2, defaultCap] — lets every list-style
// section degrade gracefully (fewer rows, never overflow or an empty gap)
// in a short box (e.g. the top full-width row of a 3-section layout)
// instead of a single hardcoded row count that only fits the tallest case.
function fitRows(availH, chromeH, rowH, defaultCap) {
  const fit = Math.floor((availH - chromeH) / rowH);
  return clamp(fit, 2, defaultCap);
}

// ─── league_styles.json loader ─────────────────────────────────────────────
function useLeagueStyles() {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetch('/league_styles.json').then(r => r.ok ? r.json() : null).then(setData).catch(() => setData(null));
  }, []);
  return data;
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
function Flag({ league, w = 22, h = 14 }) {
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
// absolute children) instead of leaving flexbox to figure it out, which is
// what kept leaving dead space / causing overflow in the first version.
const PANEL_PAD = 20, PANEL_CHROME = 54;
function SectionFrame({ title, titleRight, subtitle, children, style, t }) {
  return (
    <div style={{ background: t.panelBg, border: `1px solid ${t.panelBorder}`, borderRadius: 10, padding: PANEL_PAD, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', minHeight: 0, ...style }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: FS_TITLE, fontWeight: 700, color: t.text, lineHeight: '22px' }}>{title}</div>
        {titleRight}
      </div>
      {subtitle && <div style={{ fontSize: FS_SUB, color: t.textFaint, marginTop: 3, marginBottom: 11, lineHeight: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{subtitle}</div>}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>{children}</div>
    </div>
  );
}
// Inner content box dimensions (real px) available below the title/subtitle,
// inside the panel's own padding — every section uses this instead of flexbox
// for its chart/list layout, so nothing overflows and nothing leaves dead space.
function innerBox(box) {
  return { w: box.width - PANEL_PAD * 2, h: box.height - PANEL_PAD * 2 - PANEL_CHROME };
}

// ─── SECTION 1: Next Move chart + step-up / same-level lists ──────────────
// Real px axes: x = style distance (0 = his own league), y = level
// difference, band shading with the band name on the right edge, dashed
// zero-lines on both axes. Only the pivot + the leagues that appear in
// either list are labelled (collision-avoided via declutterY, with a
// leader line when a label had to move); every other league is a small
// faded, unlabelled dot.
function NextMoveChart({ width: W, height: H, rows, cutoffs, pivotLeague, highlightSet, t }) {
  const ML = 50, MT = 14, MR = 94, MB = 34;
  const plotW = Math.max(10, W - ML - MR), plotH = Math.max(10, H - MT - MB);
  const maxDist = Math.max(10, ...rows.map(r => r.dist || 0)) * 1.08;
  const maxAbsDiff = Math.max(cutoffs?.higher || 25, ...rows.map(r => Math.abs(r.levelDiff || 0))) * 1.12;
  const x = scaleLinear([0, maxDist], [ML, ML + plotW]);
  const y = scaleLinear([maxAbsDiff, -maxAbsDiff], [MT, MT + plotH]);
  const xTicks = niceTicks(0, maxDist, 6);
  const yTicks = niceTicks(-maxAbsDiff, maxAbsDiff, 6);
  const bandDefs = cutoffs ? [
    { key: 'muchHigher', y0: y(maxAbsDiff), y1: y(cutoffs.higher) },
    { key: 'higher', y0: y(cutoffs.higher), y1: y(cutoffs.similar) },
    { key: 'similar', y0: y(cutoffs.similar), y1: y(-cutoffs.similar) },
    { key: 'lower', y0: y(-cutoffs.similar), y1: y(-cutoffs.higher) },
    { key: 'muchLower', y0: y(-cutoffs.higher), y1: y(-maxAbsDiff) },
  ] : [];
  const hl = rows.filter(r => highlightSet.has(r.league) && r.dist != null && r.levelDiff != null);
  const labelItems = declutterY(hl.map(r => ({ key: r.league, x: x(r.dist), y: y(r.levelDiff) })), MT + 6, MT + plotH - 6, 14);
  const labelByKey = new Map(labelItems.map(it => [it.key, it]));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', overflow: 'visible' }}>
      {bandDefs.map(b => <rect key={b.key} x={ML} y={Math.min(b.y0, b.y1)} width={plotW} height={Math.abs(b.y1 - b.y0)} fill={BAND_INFO[b.key].color} opacity={t.mode === 'light' ? 0.12 : 0.16} />)}
      {bandDefs.map(b => {
        const cy = (b.y0 + b.y1) / 2;
        if (Math.abs(b.y1 - b.y0) < 15) return null;
        return <text key={b.key + 'lbl'} x={ML + plotW + 8} y={cy + 3} fontSize={FS_AXIS - 1} fontWeight={700} fill={BAND_INFO[b.key].color} fontFamily="Montserrat">{BAND_INFO[b.key].label}</text>;
      })}
      {yTicks.map(v => <line key={'gy' + v} x1={ML} y1={y(v)} x2={ML + plotW} y2={y(v)} stroke={t.gridLine} strokeWidth={1} />)}
      {xTicks.map(v => <line key={'gx' + v} x1={x(v)} y1={MT} x2={x(v)} y2={MT + plotH} stroke={t.gridLine} strokeWidth={1} />)}
      <line x1={ML} y1={y(0)} x2={ML + plotW} y2={y(0)} stroke={t.axisLine} strokeWidth={1.2} strokeDasharray="5,4" />
      <line x1={x(0)} y1={MT} x2={x(0)} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.2} strokeDasharray="5,4" />
      <line x1={ML} y1={MT} x2={ML} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.3} />
      <line x1={ML} y1={MT + plotH} x2={ML + plotW} y2={MT + plotH} stroke={t.axisLine} strokeWidth={1.3} />
      {xTicks.map(v => <text key={'xt' + v} x={x(v)} y={MT + plotH + 16} textAnchor="middle" fontSize={FS_AXIS} fill={t.textFaint} fontFamily="Montserrat">{v}</text>)}
      {yTicks.map(v => <text key={'yt' + v} x={ML - 8} y={y(v) + 3} textAnchor="end" fontSize={FS_AXIS} fill={t.textFaint} fontFamily="Montserrat">{v > 0 ? '+' : ''}{v}</text>)}
      <text x={ML + plotW / 2} y={H - 4} textAnchor="middle" fontSize={FS_AXIS} fill={t.textDim} fontFamily="Montserrat">Style distance from {pivotLeague} (0 = his league) →</text>
      <text transform={`translate(14 ${MT + plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize={FS_AXIS} fill={t.textDim} fontFamily="Montserrat">Level difference</text>
      {rows.filter(r => r.dist != null && r.levelDiff != null && !highlightSet.has(r.league)).map(r => {
        const band = bandOf(r.levelDiff, cutoffs);
        const c = BAND_INFO[band]?.color || t.textFaint;
        return <circle key={r.league} cx={x(r.dist)} cy={y(r.levelDiff)} r={2.6} fill={c} opacity={0.4} />;
      })}
      {hl.map(r => {
        const band = bandOf(r.levelDiff, cutoffs);
        const c = BAND_INFO[band]?.color || t.textFaint;
        return <circle key={r.league} cx={x(r.dist)} cy={y(r.levelDiff)} r={5} fill={c} stroke={t.panelBg} strokeWidth={1.5} />;
      })}
      {hl.map(r => {
        const it = labelByKey.get(r.league);
        if (!it) return null;
        const dx = x(r.dist), dy = y(r.levelDiff);
        const needsLine = Math.abs(it.labelY - dy) > 4;
        return (
          <g key={r.league + 'lab'}>
            {needsLine && <line x1={dx + 6} y1={dy} x2={dx + 16} y2={it.labelY} stroke={t.textFaint} strokeWidth={1} />}
            <text x={dx + 18} y={it.labelY + 3} fontSize={FS_AXIS} fontWeight={600} fill={t.text} fontFamily="Montserrat">{r.league}</text>
          </g>
        );
      })}
      <circle cx={x(0)} cy={y(0)} r={7} fill={t.ringColor} stroke={t.panelBg} strokeWidth={2.5} />
      <text x={x(0) + 12} y={y(0) - 10} fontSize={FS_AXIS + 1} fontWeight={700} fill={t.text} fontFamily="Montserrat">{pivotLeague}</text>
    </svg>
  );
}
const NM_COLS = { badge: 24, country: 86, level: 52, dist: 56 };
function NextMoveList({ title, rows, n, t }) {
  const shown = rows.slice(0, n);
  const headerCell = { fontSize: FS_AXIS - 1, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 6 }}>{title}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 2px 5px', borderBottom: `1px solid ${t.panelBorder}` }}>
        <div style={{ width: NM_COLS.badge }} />
        <div style={{ flex: 1, minWidth: 0, ...headerCell }}>League</div>
        <div style={{ width: NM_COLS.country, ...headerCell }}>Country</div>
        <div style={{ width: NM_COLS.level, textAlign: 'right', ...headerCell }}>Level</div>
        <div style={{ width: NM_COLS.dist, textAlign: 'right', ...headerCell }}>Dist</div>
      </div>
      {shown.length ? shown.map(r => (
        <div key={r.league} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 2px', borderBottom: `1px solid ${t.panelBorder}` }}>
          <div style={{ width: NM_COLS.badge, display: 'flex', alignItems: 'center' }}><LeagueBadge league={r.league} size={20} /></div>
          <div style={{ flex: 1, minWidth: 0, fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.league}</div>
          <div style={{ width: NM_COLS.country, fontSize: FS_AXIS, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{countryOf(r.league)}</div>
          <div style={{ width: NM_COLS.level, textAlign: 'right', fontSize: FS_AXIS + 1, fontWeight: 700, color: r.levelDiff > 0 ? '#16a34a' : r.levelDiff < 0 ? '#ea580c' : t.textFaint }}>{r.levelDiff > 0 ? '+' : ''}{r.levelDiff}</div>
          <div style={{ width: NM_COLS.dist, textAlign: 'right', fontSize: FS_AXIS + 1, fontWeight: 700, color: '#2563eb' }}>{round1(r.dist)}</div>
        </div>
      )) : <div style={{ fontSize: FS_AXIS + 1, color: t.textFaint, padding: '8px 2px' }}>No qualifying leagues found</div>}
    </div>
  );
}
const NM_LIST_CHROME = 38, NM_ROW_H = 31;
function NextMoveSection({ box, data, pivotDot, includePhysical, setIncludePhysical, rows, stepUp, sameLevel, t }) {
  const pivotBare = toBareLeague(pivotDot);
  const cutoffs = data?.meta?.levelBandCutoffs;
  const highlightSet = useMemo(() => new Set([...stepUp, ...sameLevel].map(r => r.league)), [stepUp, sameLevel]);
  if (!data) return <SectionFrame title="Next Move" subtitle="Loading league styles…" style={box} t={t} />;
  const { w: innerW, h: innerH } = innerBox(box);
  const wide = box.width / box.height > 1.3;
  const gap = 16;
  let chartBox, listsBox, listsDir, rowCap;
  if (wide) {
    const chartW = innerW * 0.62 - gap / 2;
    chartBox = { left: 0, top: 0, width: chartW, height: innerH };
    listsBox = { left: chartW + gap, top: 0, width: innerW - chartW - gap, height: innerH };
    listsDir = 'column';
    rowCap = fitRows((innerH - gap) / 2, NM_LIST_CHROME, NM_ROW_H, 5);
  } else {
    const chartH = innerH * 0.54;
    chartBox = { left: 0, top: 0, width: innerW, height: chartH };
    listsBox = { left: 0, top: chartH + gap, width: innerW, height: innerH - chartH - gap };
    listsDir = 'row';
    rowCap = fitRows(innerH - chartH - gap, NM_LIST_CHROME, NM_ROW_H, 4);
  }
  const titleRight = (
    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: FS_AXIS, color: t.textFaint, cursor: 'pointer', flexShrink: 0 }}>
      <input type="checkbox" checked={includePhysical} onChange={e => setIncludePhysical(e.target.checked)} /> Include physical in similarity
    </label>
  );
  return (
    <SectionFrame title="Next Move" titleRight={titleRight} subtitle={`Where ${pivotBare} sits vs. every other league, by style and level.`} style={box} t={t}>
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
// above Q3); three dashed lines mark those same cutoffs, unlabelled. The
// subject is the same dot colour with a bold ring — no photo, no name, no
// value on the marker itself.
function TranslationChart({ width: W, height: H, points, subject, yDomain, yTicks, yAxisLabel, quartiles, t }) {
  const ML = 48, MT = 10, MR = 10, MB = 36;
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
      {xTicks.map(v => <text key={'xt' + v} x={x(v)} y={MT + plotH + 13} textAnchor="middle" fontSize={FS_AXIS} fill={t.textFaint} fontFamily="Montserrat">{v}</text>)}
      {yTicks.map(v => <text key={'yt' + v} x={ML - 6} y={y(v) + 3} textAnchor="end" fontSize={FS_AXIS} fill={t.textFaint} fontFamily="Montserrat">{v}</text>)}
      <text x={ML + plotW / 2} y={H - 5} textAnchor="middle" fontSize={FS_AXIS} fill={t.textDim} fontFamily="Montserrat">Age</text>
      <text transform={`translate(11 ${MT + plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize={FS_AXIS} fill={t.textDim} fontFamily="Montserrat">{yAxisLabel}</text>
      {qLines.map((v, i) => v != null && <line key={'ql' + i} x1={ML} y1={y(v)} x2={ML + plotW} y2={y(v)} stroke={t.axisLine} strokeWidth={1.2} strokeDasharray="5,3" />)}
      {points.map((p, i) => <circle key={p.id || i} cx={x(ageOf(p))} cy={y(p.y)} r={3.6} fill={colorFor(p.y)} opacity={0.85} />)}
      {subject && <circle cx={x(ageOf(subject))} cy={y(subject.y)} r={7} fill={colorFor(subject.y)} stroke={t.ringColor} strokeWidth={2.5} />}
    </svg>
  );
}

// ─── SECTION 2: Skill Translation ──────────────────────────────────────────
const SKILL_MIN_MINUTES = 400;
function SkillTranslationSection({ box, player, players, translationLeagues, t }) {
  const { w: innerW, h: innerH } = innerBox(box);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const headingH = 20;
  const chartH = innerH - headingH - 4;

  const pools = useMemo(() => translationLeagues.map(lg => leagueScorePool(players, lg, player.roleKey, SKILL_MIN_MINUTES).filter(p => p.id !== player.id)), [translationLeagues, players, player.roleKey, player.id]);
  const allScores = [player.careerScore, ...pools.flat().map(p => p.score)].filter(Number.isFinite);
  const rawMin = Math.min(...allScores), rawMax = Math.max(...allScores);
  const yMin = Math.floor((rawMin - 3) / 5) * 5, yMax = Math.ceil((rawMax + 3) / 5) * 5;
  const yTicks = []; for (let v = yMin; v <= yMax; v += 5) yTicks.push(v);

  return (
    <SectionFrame title="Skill Translation" subtitle="Dashed lines: league quartiles and average · colours by quartile." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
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
  const { w: innerW, h: innerH } = innerBox(box);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const headingH = 20;
  const chartH = innerH - headingH - 4;
  const yTicks = [0, 25, 50, 75, 100];
  return (
    <SectionFrame title="Physical Translation" subtitle="Dashed lines: league quartiles and average · colours by quartile." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {translationLeagues.map(lg => {
          const { members, sorted } = leaguePhysicalPool(players, physicalData, lg, player.roleKey);
          if (members.length < 5) {
            return (
              <div key={lg} style={{ width: colW, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 6 }}>{lg.replace(/\.$/, '')}</div>
                <div style={{ fontSize: FS_AXIS, color: t.textFaint, textAlign: 'center' }}>No physical data for this league</div>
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
const SIM_ROW_H = 40, SIM_HEADER_H = 22;
function SimilarTableHeader({ t }) {
  const cell = { fontSize: FS_AXIS - 1, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_HEADER_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 28 }} />
      <div style={{ flex: 1, minWidth: 0, ...cell }}>Player</div>
      <div style={{ width: 26 }} />
      <div style={{ width: 34, textAlign: 'right', ...cell }}>Score</div>
      <div style={{ width: 42, textAlign: 'right', ...cell }}>Match</div>
    </div>
  );
}
function SimilarPlayerRow({ p, rowH = SIM_ROW_H, photoSize = 28, t }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: rowH, borderBottom: `1px solid ${t.panelBorder}` }}>
      <Photo name={p.name} team={p.team} size={photoSize} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
        <div style={{ fontSize: FS_AXIS - 1, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.team} · {toBareLeague(p.league)} · {p.age}y</div>
      </div>
      <div style={{ width: 26, display: 'flex', justifyContent: 'center' }}><Crest id={p.teamFotmobId} size={18} /></div>
      <div style={{ width: 34, textAlign: 'right', fontSize: FS_LIST, fontWeight: 700, color: scoreBandColor(p.careerScore) }}>{p.careerScore != null ? Math.round(p.careerScore) : '—'}</div>
      <div style={{ width: 42, textAlign: 'right', fontSize: FS_LIST, fontWeight: 700, color: p._sim >= 70 ? '#16a34a' : p._sim >= 50 ? '#ea580c' : t.textFaint }}>{p._sim}%</div>
    </div>
  );
}
const SIM_SHOW_OPTIONS = [3, 5, 8, 10];
function SimilarPlayersSection({ box, player, players, stepUpDotLeagues, showN, setShowN, t }) {
  const ownLeagueSet = useMemo(() => new Set([player.league]), [player.league]);
  const stepUpSet = useMemo(() => new Set(stepUpDotLeagues), [stepUpDotLeagues]);
  const ukSet = useMemo(() => new Set(UK_LEAGUES), []);
  const { w: innerW, h: innerH } = innerBox(box);
  const rowH = clamp(Math.floor((innerH - (SIM_HEADER_H + 22)) / showN), 22, 46);
  const photoSize = clamp(rowH - 12, 18, 30);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const cols = [
    { title: `In ${toBareLeague(player.league)}`, rows: getSimilarForSheet(player, players, ownLeagueSet, showN) },
    { title: 'One step up', rows: stepUpDotLeagues.length ? getSimilarForSheet(player, players, stepUpSet, showN) : [] },
    { title: 'UK', rows: getSimilarForSheet(player, players, ukSet, showN) },
  ];
  const titleRight = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <span style={{ fontSize: FS_AXIS - 1, color: t.textFaint, marginRight: 2 }}>Show</span>
      {SIM_SHOW_OPTIONS.map(n => (
        <button key={n} onClick={() => setShowN(n)}
          style={{ fontSize: FS_AXIS - 1, padding: '3px 9px', borderRadius: 5, cursor: 'pointer',
            border: `1px solid ${showN === n ? '#3b7de8' : t.panelBorder}`, background: showN === n ? (t.mode === 'light' ? '#e9f0fe' : '#0e2040') : 'none', color: showN === n ? '#3b7de8' : t.textFaint, fontWeight: 700 }}>{n}</button>
      ))}
    </div>
  );
  return (
    <SectionFrame title="Similar Players" titleRight={titleRight} subtitle="Reuses the profile's own similarity calculation — percentile + z-score distance, league-strength adjusted." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {cols.map(col => (
          <div key={col.title} style={{ width: colW, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 6 }}>{col.title}</div>
            <SimilarTableHeader t={t} />
            {col.rows.length ? col.rows.map(p => <SimilarPlayerRow key={p.id} p={p} rowH={rowH} photoSize={photoSize} t={t} />) : <div style={{ fontSize: FS_AXIS + 1, color: t.textFaint, padding: '10px 2px' }}>No matches found</div>}
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 5: Club Fit ────────────────────────────────────────────────────
function ClubTableHeader({ t }) {
  const cell = { fontSize: FS_AXIS - 1, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: '.03em' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_HEADER_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 26 }} />
      <div style={{ flex: 1, minWidth: 0, ...cell }}>Club</div>
      <div style={{ width: 42, textAlign: 'right', ...cell }}>Fit</div>
    </div>
  );
}
function ClubFitRow({ team, note, fitPct, t }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: SIM_ROW_H, borderBottom: `1px solid ${t.panelBorder}` }}>
      <div style={{ width: 26, display: 'flex', justifyContent: 'center' }}><Crest id={team.fotmobId} size={22} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: FS_LIST, fontWeight: 600, color: t.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team.team}</div>
        <div style={{ fontSize: FS_AXIS - 1, color: t.textFaint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{toBareLeague(team.league)}{note ? ` · ${note}` : ''}</div>
      </div>
      {fitPct != null && <div style={{ width: 42, textAlign: 'right', fontSize: FS_LIST, fontWeight: 700, color: fitPct >= 70 ? '#16a34a' : fitPct >= 50 ? '#ea580c' : t.textFaint }}>{Math.round(fitPct)}%</div>}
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
const CLUB_FIT_N = 5;
function ClubFitSection({ box, player, players, stepUpDotLeagues, sameLevelDotLeagues, t }) {
  const crestMap = useClubCrestMap(players);
  const { w: innerW, h: innerH } = innerBox(box);
  const gap = 16, colW = (innerW - gap * 2) / 3;
  const dataFit = useMemo(() => {
    const all = computeClubFit(player, players || [], { ukOnly: false, topN: 80 }) || [];
    const ukSet = new Set(UK_LEAGUES), stepSet = new Set(stepUpDotLeagues), sameSet = new Set(sameLevelDotLeagues);
    return {
      uk: all.filter(c => ukSet.has(c.league)).slice(0, CLUB_FIT_N),
      stepup: all.filter(c => stepSet.has(c.league)).slice(0, CLUB_FIT_N),
      samelevel: all.filter(c => sameSet.has(c.league)).slice(0, CLUB_FIT_N),
    };
  }, [player, players, stepUpDotLeagues, sameLevelDotLeagues]);
  const cols = [
    { key: 'uk', title: 'UK', rows: dataFit.uk },
    { key: 'stepup', title: 'Step up', rows: dataFit.stepup },
    { key: 'samelevel', title: 'Same level', rows: dataFit.samelevel },
  ];
  return (
    <SectionFrame title="Club Fit" subtitle="Reuses the app's own Club Fit scoring — best-fitting clubs by league scope." style={box} t={t}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap }}>
        {cols.map(col => (
          <div key={col.key} style={{ width: colW, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div style={{ fontSize: FS_LIST, fontWeight: 700, color: t.text, marginBottom: 6 }}>{col.title}</div>
            <ClubTableHeader t={t} />
            {col.rows.length ? col.rows.map(c => <ClubFitRow key={c.team + c.league} team={{ team: c.team, league: c.league, fotmobId: crestMap.get(`${c.team}|${c.league}`) }} fitPct={c.finalFit} t={t} />) : <div style={{ fontSize: FS_AXIS + 1, color: t.textFaint, padding: '10px 2px' }}>No qualifying clubs found</div>}
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── Header / Footer ────────────────────────────────────────────────────────
const CANVAS_W = 1920, CANVAS_H = 1080, HEADER_H = 150, FOOTER_H = 40, PAD = 32, GAP = 20;
function SheetHeader({ player, t }) {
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
    <div style={{ position: 'absolute', top: 0, left: 0, width: CANVAS_W, height: HEADER_H, background: t.headerBg, borderBottom: `1px solid ${t.headerBorder}`, boxSizing: 'border-box' }}>
      <img src={photoUrl(player.name, player.team)} alt="" style={{ position: 'absolute', left: -6, top: 8, width: 134, height: 134, objectFit: 'cover', objectPosition: 'top', borderRadius: '0 10px 10px 0' }}
        onError={e => { if (e.currentTarget.src.indexOf('/fallback.png') === -1) e.currentTarget.src = '/fallback.png'; }} />
      <div style={{ position: 'absolute', left: 150, top: 12, fontSize: 30, fontWeight: 700, color: t.text, letterSpacing: '-0.4px', whiteSpace: 'nowrap' }}>{player.name}</div>
      <div style={{ position: 'absolute', left: 150, top: 48, fontSize: 15, fontWeight: 600, color: t.textDim }}>{posLabel} · {player.age} yrs</div>
      <div style={{ position: 'absolute', left: 150, top: 72, display: 'flex', alignItems: 'center', gap: 7 }}>
        {flagIso && <img src={`https://flagcdn.com/w40/${flagIso}.png`} alt="" width={20} height={13} style={{ borderRadius: 2 }} />}
        <span style={{ fontSize: 13, color: t.text, fontWeight: 500 }}>{leagueDisplay}</span>
        <span style={{ fontSize: 12, color: t.textFaint }}>· {sd.season || ''}</span>
      </div>
      <div style={{ position: 'absolute', left: 150, top: 95, display: 'flex', alignItems: 'baseline', gap: 9 }}>
        <span style={{ fontSize: 19, fontWeight: 700, color: t.text }}>{statsRow.mins ? statsRow.mins.toLocaleString() : '—'}</span>
        <span style={{ fontSize: 11, color: t.textFaint, textTransform: 'uppercase' }}>mins</span>
        {player.careerScore != null && (
          <span style={{ marginLeft: 8, fontSize: 14, fontWeight: 800, padding: '3px 9px', borderRadius: 6, background: scoreBandColor(player.careerScore), color: '#07090f' }}>{Math.round(player.careerScore)}</span>
        )}
      </div>
      {crestId && (
        <img src={`${CREST_BASE}${crestId}.png`} alt="" style={{ position: 'absolute', right: 206, top: 12, width: 84, height: 112, objectFit: 'contain', filter: t.mode === 'light' ? 'none' : 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))' }}
          onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />
      )}
      <div style={{ position: 'absolute', right: PAD, top: 40, textAlign: 'right' }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: t.text, whiteSpace: 'nowrap' }}>{teamFull}</div>
        <div style={{ fontSize: 11, color: t.textFaint, marginTop: 4 }}>Next Move Sheet</div>
      </div>
    </div>
  );
}
function SheetFooter({ footerText, t }) {
  const date = new Date().toISOString().slice(0, 10);
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 0, width: CANVAS_W, height: FOOTER_H, display: 'flex', alignItems: 'center', padding: `0 ${PAD}px`, fontSize: 11.5, color: t.textFaint, borderTop: `1px solid ${t.panelBorder}` }}>
      <span>Data: Wyscout, Sofascore · {date}</span>
      {footerText ? <span style={{ marginLeft: 16, color: t.textDim }}>{footerText}</span> : null}
    </div>
  );
}

// ─── Layout engine for 1/2/3 sections ──────────────────────────────────────
const BODY_TOP = HEADER_H + GAP, BODY_H = CANVAS_H - HEADER_H - FOOTER_H - GAP * 2, BODY_W = CANVAS_W - PAD * 2;
function layoutBoxes(count) {
  if (count <= 1) return [{ position: 'absolute', left: PAD, top: BODY_TOP, width: BODY_W, height: BODY_H }];
  if (count === 2) {
    const w = (BODY_W - GAP) / 2;
    return [
      { position: 'absolute', left: PAD, top: BODY_TOP, width: w, height: BODY_H },
      { position: 'absolute', left: PAD + w + GAP, top: BODY_TOP, width: w, height: BODY_H },
    ];
  }
  const topH = BODY_H * 0.45, botH = BODY_H - topH - GAP, w2 = (BODY_W - GAP) / 2;
  return [
    { position: 'absolute', left: PAD, top: BODY_TOP, width: BODY_W, height: topH },
    { position: 'absolute', left: PAD, top: BODY_TOP + topH + GAP, width: w2, height: botH },
    { position: 'absolute', left: PAD + w2 + GAP, top: BODY_TOP + topH + GAP, width: w2, height: botH },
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

// ─── Main modal ─────────────────────────────────────────────────────────────
function NextMoveSheetModal({ player, players, onClose, physicalData = null }) {
  const isMobile = useIsMobile();
  const data = useLeagueStyles();
  const pivotBare = toBareLeague(player.league);
  const cutoffs = data?.meta?.levelBandCutoffs;

  const [themeMode, setThemeMode] = useState('light');
  const t = useMemo(() => ({ ...THEMES[themeMode] }), [themeMode]);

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
  const boxes = layoutBoxes(orderedSelected.length);
  const needsLeaguePicker = orderedSelected.some(s => s.needsLeagues);

  const [simShowN, setSimShowN] = useState(5);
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

  const sectionProps = (key, box) => {
    switch (key) {
      case 'nextmove': return { box, data, pivotDot: player.league, includePhysical, setIncludePhysical, rows: nmRows, stepUp, sameLevel, t };
      case 'skill': return { box, player, players, translationLeagues: translationLeagues || [player.league, player.league, player.league], t };
      case 'physical': return { box, player, players, physicalData, translationLeagues: translationLeagues || [], t };
      case 'similar': return { box, player, players, stepUpDotLeagues, showN: simShowN, setShowN: setSimShowN, t };
      case 'clubfit': return { box, player, players, stepUpDotLeagues, sameLevelDotLeagues, t };
      default: return { box, t };
    }
  };
  const SECTION_COMPONENTS = { nextmove: NextMoveSection, skill: SkillTranslationSection, physical: PhysicalTranslationSection, similar: SimilarPlayersSection, clubfit: ClubFitSection };

  const cfgPanelBg = '#09111e', cfgBorder = '#1e2d45', cfgText = '#e2e8f4', cfgFaint = '#64748b';
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: isMobile ? 6 : 16 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: cfgPanelBg, border: `1px solid ${cfgBorder}`, borderRadius: 12, boxShadow: '0 8px 40px rgba(0,0,0,.7)', display: 'flex', flexDirection: isMobile ? 'column' : 'row', maxWidth: '96vw', maxHeight: '94vh', overflow: 'hidden' }}>
        {/* Config panel — screen-only controls live here, never inside #nms-card-root, so they never show up in the PNG */}
        <div style={{ width: isMobile ? '100%' : 300, flexShrink: 0, padding: 18, overflowY: 'auto', borderRight: isMobile ? 'none' : `1px solid ${cfgBorder}`, borderBottom: isMobile ? `1px solid ${cfgBorder}` : 'none', maxHeight: isMobile ? '50vh' : '94vh' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: cfgText, marginBottom: 4 }}>📈 Next Move Sheet</div>
          <div style={{ fontSize: 11.5, color: cfgFaint, marginBottom: 14 }}>{player.name} · {player.team}</div>

          <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.04em' }}>Theme</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
            {['light', 'dark'].map(m => (
              <button key={m} onClick={() => setThemeMode(m)} style={{ flex: 1, textTransform: 'capitalize', fontSize: 11.5, padding: '6px 0', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${themeMode === m ? '#3b7de8' : cfgBorder}`, background: themeMode === m ? '#0e2040' : 'none', color: themeMode === m ? '#93c5fd' : cfgFaint, fontWeight: 700 }}>{m}</button>
            ))}
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Sections (pick up to 3)</div>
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

          {needsLeaguePicker && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.04em' }}>Translation leagues</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                {(translationLeagues || ['', '', '']).map((lg, i) => (
                  <select key={i} value={lg} onChange={e => setTranslationLeagues(ls => (ls || translationLeagues || ['', '', '']).map((x, j) => j === i ? e.target.value : x))}
                    style={{ background: '#0d1220', border: `1px solid ${cfgBorder}`, borderRadius: 5, color: cfgText, padding: '5px 7px', fontSize: 11.5 }}>
                    {allLeagueOptionsDot.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                ))}
              </div>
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
                <SheetHeader player={player} t={t} />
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
const qcInputStyle = { width: '100%', boxSizing: 'border-box', background: '#0d1220', border: '1px solid #1e2d45', borderRadius: 5, color: '#e2e8f4', padding: '6px 8px', fontSize: 11.5 };

export default NextMoveSheetModal;
