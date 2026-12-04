// NextMoveSheet.js — "Next Move Sheet" PNG export, a sibling to Quick Card.
// Same canvas (1920x1080), same Montserrat/export pipeline (double toPng
// render — see handleDownload below, same reason QuickCard.js's own
// handleDownload does it twice), same header language. Up to 3 of 5
// sections, picked and reordered into a fixed order (Next Move, Skill
// Translation, Physical Translation, Similar Players, Club Fit).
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
  LEAGUE_STRENGTHS, scoreBandColor, tierLineColor, SCORE_TIERS, latestSeasonDetail,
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
  gradeColor, gradeWord, MIN_PHYSICAL_MINUTES,
} from './physicalConfig';

// ─── Shared look (matches QuickCard.js's own palette) ──────────────────────
const BG = '#0a0f1c';
const HEADER_L = 'rgb(23,26,77)';
const HEADER_R = 'rgb(17,22,42)';
const PANEL_BG = '#07090f';
const PANEL_BORDER = '#131c2e';
const TEXT_DIM = '#9aa3b8';
const TEXT_FAINT = '#64748b';

const UK_LEAGUES = ['England 1.', 'England 2.', 'England 3.', 'Scotland 1.'];
// A same-origin 1x1 transparent pixel — the safe onError fallback for every
// small thumbnail image below (see Photo/Crest), so a 404'd photo/crest
// never leaves a broken cross-origin <img src> in the DOM for html-to-image
// to choke on during PNG export.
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
  similar: { label: 'Similar', color: '#facc15' },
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

function round1(v) { return v == null ? null : Math.round(v * 10) / 10; }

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
function pickStepUp(rows, cutoffs, n = 6) {
  return rows.filter(r => r.dist != null && ['higher', 'muchHigher'].includes(bandOf(r.levelDiff, cutoffs)))
    .sort((a, b) => a.dist - b.dist).slice(0, n);
}
function pickSameLevel(rows, cutoffs, n = 6) {
  return rows.filter(r => r.dist != null && bandOf(r.levelDiff, cutoffs) === 'similar')
    .sort((a, b) => a.dist - b.dist).slice(0, n);
}

// ─── Skill Translation formula ─────────────────────────────────────────────
// translated = score - K * (LS(target) - LS(own)), K derived from the app's
// own SCORE_TIERS/LEAGUE_STRENGTHS calibration (English-pyramid tier gaps:
// PL->Championship is 8 score points over a 21 LEAGUE_STRENGTHS point gap,
// Championship->League One is 5 over 15, League One->League Two is 4 over
// 10 — all ~0.35-0.4; 0.375 (3/8) is the round number in that band). One
// constant, no per-player/per-role adjustment — satisfies "own league
// unchanged, stronger league lower, weaker league higher" by construction
// (own league has the same LS lookup as itself, so delta=0).
export const TRANSLATE_K = 0.375;
export function translateScore(score, ownLeagueDot, targetLeagueDot) {
  if (score == null) return null;
  const ownLs = LEAGUE_STRENGTHS[ownLeagueDot] ?? 50;
  const tgtLs = LEAGUE_STRENGTHS[targetLeagueDot] ?? 50;
  const adj = -TRANSLATE_K * (tgtLs - ownLs);
  return Math.max(1, Math.min(99, Math.round((score + adj) * 10) / 10));
}

// Current-season (app's standard 900 min) score pool for one league+position.
function leagueScorePool(players, leagueDot, roleKey) {
  const pts = [];
  for (const p of (players || [])) {
    if (p.roleKey !== roleKey) continue;
    const rows = (p.seasonsDetailAll || []).filter(sd => sd.league === leagueDot && Number(sd.minutes) >= 900
      && sd.score != null && seasonBucketMatch(String(sd.season), CURRENT_SEASON));
    if (!rows.length) continue;
    const sd = rows.reduce((a, b) => (Number(b.minutes) > Number(a.minutes) ? b : a));
    pts.push({ id: p.id, name: p.name, age: sd.age != null ? Number(sd.age) : Number(p.age), score: Number(sd.score) });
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
    const member = { id: p.id, name: p.name, age: sd.age != null ? Number(sd.age) : Number(p.age) };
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
function Photo({ name, team, size = 40 }) {
  return <img src={photoUrl(name, team)} alt="" width={size} height={size}
    style={{ borderRadius: '50%', objectFit: 'cover', background: '#1e2d45', flexShrink: 0 }}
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
  if (!url) return <div style={{ width: w, height: h, flexShrink: 0, background: '#1e2d45', borderRadius: 2 }} />;
  return <img src={url} alt="" width={w} height={h} style={{ objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
    onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />;
}
const SEC_TITLE = { fontSize: 13, fontWeight: 800, color: '#e2e8f4', textTransform: 'uppercase', letterSpacing: '.05em' };
const SEC_SUB = { fontSize: 11, color: TEXT_FAINT, marginTop: 2, marginBottom: 10 };
function SectionFrame({ title, subtitle, children, style }) {
  return (
    <div style={{ background: PANEL_BG, border: `1px solid ${PANEL_BORDER}`, borderRadius: 10, padding: '14px 18px', display: 'flex', flexDirection: 'column', minHeight: 0, ...style }}>
      <div style={SEC_TITLE}>{title}</div>
      <div style={SEC_SUB}>{subtitle}</div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{children}</div>
    </div>
  );
}
const scaleLinear = ([d0, d1], [r0, r1]) => (v) => d1 === d0 ? (r0 + r1) / 2 : r0 + (v - d0) / (d1 - d0) * (r1 - r0);

// ─── SECTION 1: Next Move chart + step-up / same-level lists ──────────────
function NextMoveChart({ rows, cutoffs, pivotLeague, highlightSet }) {
  const W = 760, H = 380, ML = 46, MT = 14, MR = 14, MB = 30;
  const plotW = W - ML - MR, plotH = H - MT - MB;
  const maxDist = Math.max(10, ...rows.map(r => r.dist || 0)) * 1.08;
  const maxAbsDiff = Math.max(cutoffs?.higher || 25, ...rows.map(r => Math.abs(r.levelDiff || 0))) * 1.1;
  const x = scaleLinear([0, maxDist], [ML, ML + plotW]);
  const y = scaleLinear([maxAbsDiff, -maxAbsDiff], [MT, MT + plotH]);
  const bands = cutoffs ? [
    { y0: y(maxAbsDiff), y1: y(cutoffs.higher), c: BAND_INFO.muchHigher.color },
    { y0: y(cutoffs.higher), y1: y(cutoffs.similar), c: BAND_INFO.higher.color },
    { y0: y(cutoffs.similar), y1: y(-cutoffs.similar), c: BAND_INFO.similar.color },
    { y0: y(-cutoffs.similar), y1: y(-cutoffs.higher), c: BAND_INFO.lower.color },
    { y0: y(-cutoffs.higher), y1: y(-maxAbsDiff), c: BAND_INFO.muchLower.color },
  ] : [];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ display: 'block' }}>
      {bands.map((b, i) => <rect key={i} x={ML} y={Math.min(b.y0, b.y1)} width={plotW} height={Math.abs(b.y1 - b.y0)} fill={b.c} opacity={0.14} />)}
      <line x1={ML} y1={y(0)} x2={ML + plotW} y2={y(0)} stroke="#475569" strokeWidth={1} strokeDasharray="4,4" />
      <line x1={ML} y1={MT} x2={ML} y2={MT + plotH} stroke="#334155" strokeWidth={1} />
      <line x1={ML} y1={MT + plotH} x2={ML + plotW} y2={MT + plotH} stroke="#334155" strokeWidth={1} />
      <text x={ML + plotW / 2} y={H - 4} textAnchor="middle" fontSize={11} fill={TEXT_DIM} fontFamily="Montserrat">Style distance from {pivotLeague} →</text>
      <text x={12} y={MT + plotH / 2} textAnchor="middle" fontSize={11} fill={TEXT_DIM} fontFamily="Montserrat" transform={`rotate(-90 12 ${MT + plotH / 2})`}>Level vs {pivotLeague}</text>
      {/* pivot marker at origin */}
      <circle cx={x(0)} cy={y(0)} r={7} fill="#ffffff" stroke="#0a0f1c" strokeWidth={2} />
      <text x={x(0) + 10} y={y(0) + 4} fontSize={11} fontWeight={800} fill="#ffffff" fontFamily="Montserrat">{pivotLeague} (you)</text>
      {rows.filter(r => r.dist != null && r.levelDiff != null).map(r => {
        const hl = highlightSet.has(r.league);
        const band = bandOf(r.levelDiff, cutoffs);
        const c = BAND_INFO[band]?.color || '#94a3b8';
        return (
          <g key={r.league}>
            <circle cx={x(r.dist)} cy={y(r.levelDiff)} r={hl ? 5.5 : 3.2} fill={c} opacity={hl ? 1 : 0.55} stroke={hl ? '#fff' : 'none'} strokeWidth={1} />
            {hl && <text x={x(r.dist) + 7} y={y(r.levelDiff) + 3} fontSize={9.5} fontWeight={700} fill="#e2e8f4" fontFamily="Montserrat">{r.league}</text>}
          </g>
        );
      })}
    </svg>
  );
}
function NextMoveList({ title, rows, pivotLeague }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: '#cbd5e1', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.04em' }}>{title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {rows.length ? rows.map(r => (
          <div key={r.league} style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 6, padding: '5px 9px' }}>
            <Flag league={r.league} w={20} h={13} />
            {leagueLogo(r.league) ? <img src={leagueLogo(r.league)} alt="" width={16} height={16} style={{ objectFit: 'contain' }} /> : null}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#e2e8f4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.league}</div>
              <div style={{ fontSize: 9.5, color: TEXT_FAINT }}>{countryOf(r.league)}</div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: r.levelDiff > 0 ? '#4ade80' : r.levelDiff < 0 ? '#fb923c' : '#94a3b8' }}>{r.levelDiff > 0 ? '+' : ''}{r.levelDiff}</div>
              <div style={{ fontSize: 8.5, color: TEXT_FAINT }}>lvl diff</div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0, width: 38 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#93c5fd' }}>{round1(r.dist)}</div>
              <div style={{ fontSize: 8.5, color: TEXT_FAINT }}>dist</div>
            </div>
          </div>
        )) : <div style={{ fontSize: 10.5, color: TEXT_FAINT }}>None found relative to {pivotLeague}</div>}
      </div>
    </div>
  );
}
function NextMoveSection({ box, data, pivotDot, includePhysical, setIncludePhysical, rows, stepUp, sameLevel }) {
  const pivotBare = toBareLeague(pivotDot);
  const cutoffs = data?.meta?.levelBandCutoffs;
  const highlightSet = useMemo(() => new Set([...stepUp, ...sameLevel].map(r => r.league)), [stepUp, sameLevel]);
  if (!data) return <SectionFrame title="Next Move" subtitle="Loading league styles…" style={box} />;
  return (
    <SectionFrame title="Next Move" subtitle={`Where ${pivotBare} sits vs. every other league, by style and level — pivoted on the player's own league.`} style={box}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: '#94a3b8', marginBottom: 6, cursor: 'pointer' }}>
        <input type="checkbox" checked={includePhysical} onChange={e => setIncludePhysical(e.target.checked)} /> Include physical in similarity
      </label>
      <div style={{ display: 'flex', gap: 14, flex: 1, minHeight: 0 }}>
        <div style={{ flex: '1 1 58%', minWidth: 0 }}><NextMoveChart rows={rows} cutoffs={cutoffs} pivotLeague={pivotBare} highlightSet={highlightSet} /></div>
        <div style={{ flex: '1 1 42%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden' }}>
          <NextMoveList title="Step up, closest in style" rows={stepUp} pivotLeague={pivotBare} />
          <NextMoveList title="Same level, closest in style" rows={sameLevel} pivotLeague={pivotBare} />
        </div>
      </div>
    </SectionFrame>
  );
}

// ─── Shared league-picker row for sections 2 & 3 ───────────────────────────
function LeaguePickerRow({ leagues, setLeagues, allLeagueOptions }) {
  return (
    <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
      {leagues.map((lg, i) => (
        <select key={i} value={lg} onChange={e => setLeagues(ls => (ls || leagues).map((x, j) => j === i ? e.target.value : x))}
          style={{ flex: 1, background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 5, color: '#e2e8f4', padding: '3px 6px', fontSize: 10.5 }}>
          {allLeagueOptions.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      ))}
    </div>
  );
}

// ─── SECTION 2: Skill Translation ──────────────────────────────────────────
function MiniScatter({ points, subject, yLabel, yDomainPad = 5, yLines = [], yFmt = v => Math.round(v), colorOf }) {
  const W = 420, H = 260, ML = 34, MT = 10, MR = 10, MB = 26;
  const plotW = W - ML - MR, plotH = H - MT - MB;
  const ages = points.map(p => p.age).concat(subject ? [subject.age] : []).filter(Number.isFinite);
  const ys = points.map(p => p.y).concat(subject ? [subject.y] : []).filter(Number.isFinite);
  const xMin = Math.min(16, ...ages) - 1, xMax = Math.max(34, ...ages) + 1;
  const yMin = Math.min(...ys, ...yLines) - yDomainPad, yMax = Math.max(...ys, ...yLines) + yDomainPad;
  const x = scaleLinear([xMin, xMax], [ML, ML + plotW]);
  const y = scaleLinear([yMax, yMin], [MT, MT + plotH]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ display: 'block' }}>
      <line x1={ML} y1={MT} x2={ML} y2={MT + plotH} stroke="#334155" strokeWidth={1} />
      <line x1={ML} y1={MT + plotH} x2={ML + plotW} y2={MT + plotH} stroke="#334155" strokeWidth={1} />
      <text x={ML + plotW / 2} y={H - 4} textAnchor="middle" fontSize={9.5} fill={TEXT_DIM} fontFamily="Montserrat">Age</text>
      <text x={9} y={MT + plotH / 2} textAnchor="middle" fontSize={9.5} fill={TEXT_DIM} fontFamily="Montserrat" transform={`rotate(-90 9 ${MT + plotH / 2})`}>{yLabel}</text>
      {yLines.map((v, i) => (
        <g key={i}>
          <line x1={ML} y1={y(v)} x2={ML + plotW} y2={y(v)} stroke="#475569" strokeWidth={1} strokeDasharray="3,3" />
          <text x={ML + plotW - 2} y={y(v) - 2} textAnchor="end" fontSize={8} fill="#64748b" fontFamily="Montserrat">{yFmt(v)}</text>
        </g>
      ))}
      {points.map((p, i) => (
        <circle key={p.id || i} cx={x(p.age)} cy={y(p.y)} r={3} fill={colorOf ? colorOf(p.y) : '#60a5fa'} opacity={0.75} />
      ))}
      {subject && (
        <g>
          <circle cx={x(subject.age)} cy={y(subject.y)} r={6.5} fill="#ffffff" stroke="#0a0f1c" strokeWidth={2} />
          <text x={x(subject.age) + 9} y={y(subject.y) + 4} fontSize={10} fontWeight={800} fill="#ffffff" fontFamily="Montserrat">{yFmt(subject.y)}</text>
        </g>
      )}
    </svg>
  );
}
function SkillTranslationSection({ box, player, players, translationLeagues, setTranslationLeagues, allLeagueOptionsDot }) {
  return (
    <SectionFrame title="Skill Translation" subtitle="Estimate, adjusted by league strength — same blanket rule for every player, no individual adjustments." style={box}>
      <LeaguePickerRow leagues={translationLeagues} setLeagues={setTranslationLeagues} allLeagueOptions={allLeagueOptionsDot} />
      <div style={{ display: 'flex', gap: 10, flex: 1, minHeight: 0 }}>
        {translationLeagues.map((lg, i) => {
          const pool = leagueScorePool(players, lg, player.roleKey).filter(p => p.id !== player.id);
          const translated = translateScore(player.careerScore, player.league, lg);
          const avg = pool.length ? pool.reduce((a, b) => a + b.score, 0) / pool.length : null;
          const tierLines = SCORE_TIERS.map(t => t.min).filter(m => pool.some(p => Math.abs(p.score - m) < 20));
          return (
            <div key={lg} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 2, textAlign: 'center' }}>{lg.replace(/\.$/, '')}</div>
              <div style={{ flex: 1, minHeight: 0 }}>
                <MiniScatter
                  points={pool.map(p => ({ id: p.id, age: p.age, y: p.score }))}
                  subject={{ age: Number(player.age), y: translated }}
                  yLabel="Score" yLines={avg != null ? [avg, ...tierLines.slice(0, 2)] : tierLines.slice(0, 2)}
                  colorOf={tierLineColor}
                />
              </div>
              <div style={{ textAlign: 'center', fontSize: 9.5, color: TEXT_FAINT }}>
                {round1(player.careerScore)} → <span style={{ color: '#fff', fontWeight: 800 }}>{translated}</span> ({pool.length} players)
              </div>
            </div>
          );
        })}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 3: Physical Translation ───────────────────────────────────────
function PhysicalTranslationSection({ box, player, players, physicalData, translationLeagues }) {
  const noPhys = player.roleKey === 'GK' || !hasAnyPhysicalData(player, physicalData);
  if (noPhys) {
    return (
      <SectionFrame title="Physical Translation" subtitle="Athletic Grade benchmarked against each target league's own players (outsider rule, 0-99, no strength adjustment)." style={box}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: TEXT_FAINT, fontSize: 12 }}>
          {player.roleKey === 'GK' ? 'No physical benchmark for goalkeepers.' : 'No physical data for this player.'}
        </div>
      </SectionFrame>
    );
  }
  const subj = subjectPhysicalRecord(player, physicalData);
  return (
    <SectionFrame title="Physical Translation" subtitle="Athletic Grade benchmarked against each target league's own players (outsider rule, 0-99, no strength adjustment)." style={box}>
      <div style={{ display: 'flex', gap: 10, flex: 1, minHeight: 0 }}>
        {translationLeagues.map(lg => {
          const { members, sorted } = leaguePhysicalPool(players, physicalData, lg, player.roleKey);
          if (members.length < 5) {
            return (
              <div key={lg} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>{lg.replace(/\.$/, '')}</div>
                <div style={{ fontSize: 10.5, color: TEXT_FAINT, textAlign: 'center' }}>No physical data for this league</div>
              </div>
            );
          }
          const composites = members.map(m => compositeOf(sorted, player.roleKey, m, true)).filter(v => v != null);
          const sortedComposites = [...composites].sort((a, b) => a - b);
          const dots = members.map((m, i) => {
            const c = compositeOf(sorted, player.roleKey, m, true);
            if (c == null) return null;
            return { id: m.id, age: m.age, y: Math.round(pctOfSorted(sortedComposites, c, true) * 99 / 100) };
          }).filter(Boolean);
          const isMember = player.league === lg;
          const subjComposite = subj ? compositeOf(sorted, player.roleKey, subj.rec, isMember) : null;
          const subjGrade = subjComposite != null ? Math.round(pctOfSorted(sortedComposites, subjComposite, isMember) * 99 / 100) : null;
          return (
            <div key={lg} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 2, textAlign: 'center' }}>{lg.replace(/\.$/, '')}</div>
              <div style={{ flex: 1, minHeight: 0 }}>
                <MiniScatter points={dots} subject={subjGrade != null ? { age: Number(player.age), y: subjGrade } : null}
                  yLabel="Athletic Grade" yDomainPad={4} colorOf={gradeColor} />
              </div>
              <div style={{ textAlign: 'center', fontSize: 9.5, color: TEXT_FAINT }}>
                {subjGrade != null ? <>Grade <span style={{ color: '#fff', fontWeight: 800 }}>{subjGrade}</span> ({gradeWord(subjGrade)}) vs {members.length} players</> : 'No grade available'}
              </div>
            </div>
          );
        })}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 4: Similar Players ─────────────────────────────────────────────
function SimilarPlayerRow({ p }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 6, padding: '5px 8px' }}>
      <Photo name={p.name} team={p.team} size={26} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: '#e2e8f4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
        <div style={{ fontSize: 9, color: TEXT_FAINT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.team} · {p.league} · {p.age}y</div>
      </div>
      <Crest id={p.teamFotmobId} size={16} />
      <div style={{ textAlign: 'right', flexShrink: 0, width: 30 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: scoreBandColor(p.careerScore) }}>{p.careerScore != null ? Math.round(p.careerScore) : '—'}</div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0, width: 32 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: p._sim >= 70 ? '#22c55e' : p._sim >= 50 ? '#f59e0b' : '#64748b' }}>{p._sim}%</div>
      </div>
    </div>
  );
}
function SimilarPlayersSection({ box, player, players, stepUpDotLeagues }) {
  const ownLeagueSet = useMemo(() => new Set([player.league]), [player.league]);
  const stepUpSet = useMemo(() => new Set(stepUpDotLeagues), [stepUpDotLeagues]);
  const ukSet = useMemo(() => new Set(UK_LEAGUES), []);
  const cols = [
    { title: `In ${toBareLeague(player.league)}`, rows: getSimilarForSheet(player, players, ownLeagueSet) },
    { title: 'One step up', rows: stepUpDotLeagues.length ? getSimilarForSheet(player, players, stepUpSet) : [] },
    { title: 'UK', rows: getSimilarForSheet(player, players, ukSet) },
  ];
  return (
    <SectionFrame title="Similar Players" subtitle="Reuses the profile's own similarity calculation — percentile + z-score distance, league-strength adjusted." style={box}>
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        {cols.map(col => (
          <div key={col.title} style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#cbd5e1', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.03em' }}>{col.title}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {col.rows.length ? col.rows.map(p => <SimilarPlayerRow key={p.id} p={p} />) : <div style={{ fontSize: 10, color: TEXT_FAINT }}>No matches found</div>}
            </div>
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── SECTION 5: Club Fit ────────────────────────────────────────────────────
function ClubFitRow({ team, league, fitPct, note }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 6, padding: '5px 8px' }}>
      <Crest id={team.fotmobId} size={22} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: '#e2e8f4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team.team}</div>
        <div style={{ fontSize: 9, color: TEXT_FAINT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team.league}{note ? ` · ${note}` : ''}</div>
      </div>
      {fitPct != null && (
        <div style={{ textAlign: 'right', flexShrink: 0, width: 36 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: fitPct >= 70 ? '#22c55e' : fitPct >= 50 ? '#f59e0b' : '#64748b' }}>{Math.round(fitPct)}%</div>
        </div>
      )}
    </div>
  );
}
// Unique {team, league, fotmobId} clubs derivable from the roster already in
// memory — Manual mode's search list (no separate teams.json fetch needed).
function useClubOptions(players) {
  return useMemo(() => {
    const m = new Map();
    for (const p of (players || [])) {
      if (!p.team) continue;
      const k = `${p.team}|${p.league}`;
      if (!m.has(k)) m.set(k, { team: p.team, league: p.league, fotmobId: p.teamFotmobId });
    }
    return [...m.values()].sort((a, b) => a.team.localeCompare(b.team));
  }, [players]);
}
function ManualClubPicker({ clubOptions, picks, setPicks }) {
  const [q, setQ] = useState('');
  const matches = q.length >= 2 ? clubOptions.filter(c => c.team.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
  return (
    <div style={{ marginBottom: 6, position: 'relative' }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search club…"
        style={{ width: '100%', boxSizing: 'border-box', background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 5, color: '#e2e8f4', padding: '4px 7px', fontSize: 10.5 }} />
      {matches.length > 0 && (
        <div style={{ position: 'absolute', zIndex: 20, top: 26, left: 0, right: 0, background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 6, maxHeight: 160, overflowY: 'auto' }}>
          {matches.map(c => (
            <div key={`${c.team}|${c.league}`} onClick={() => { setPicks(p => p.length < 5 ? [...p, { ...c, note: '' }] : p); setQ(''); }}
              style={{ padding: '5px 8px', fontSize: 10.5, color: '#e2e8f4', cursor: 'pointer' }}>{c.team} <span style={{ color: TEXT_FAINT }}>· {c.league}</span></div>
          ))}
        </div>
      )}
      {picks.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
          <div style={{ flex: 1, fontSize: 10, color: '#cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i + 1}. {p.team}</div>
          <input value={p.note} onChange={e => setPicks(ps => ps.map((x, j) => j === i ? { ...x, note: e.target.value } : x))} placeholder="note (optional)"
            style={{ width: 90, background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 4, color: '#cbd5e1', fontSize: 9.5, padding: '2px 5px' }} />
          <button onClick={() => setPicks(ps => ps.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 11 }}>×</button>
        </div>
      ))}
    </div>
  );
}
function ClubFitSection({ box, player, players, stepUpDotLeagues, sameLevelDotLeagues, clubFitMode, setClubFitMode, manualPicks, setManualPicks }) {
  const clubOptions = useClubOptions(players);
  const dataFit = useMemo(() => {
    if (clubFitMode !== 'data') return { uk: [], stepup: [], samelevel: [] };
    const all = computeClubFit(player, players || [], { ukOnly: false, topN: 80 }) || [];
    const ukSet = new Set(UK_LEAGUES), stepSet = new Set(stepUpDotLeagues), sameSet = new Set(sameLevelDotLeagues);
    return {
      uk: all.filter(c => ukSet.has(c.league)).slice(0, 5),
      stepup: all.filter(c => stepSet.has(c.league)).slice(0, 5),
      samelevel: all.filter(c => sameSet.has(c.league)).slice(0, 5),
    };
  }, [clubFitMode, player, players, stepUpDotLeagues, sameLevelDotLeagues]);
  const cols = [
    { key: 'uk', title: 'UK', dataRows: dataFit.uk },
    { key: 'stepup', title: 'Step up', dataRows: dataFit.stepup },
    { key: 'samelevel', title: 'Same level', dataRows: dataFit.samelevel },
  ];
  return (
    <SectionFrame title="Club Fit" subtitle="Data mode reuses the app's own Club Fit scoring; Manual lets you hand-pick clubs per column." style={box}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        {['data', 'manual'].map(m => (
          <button key={m} onClick={() => setClubFitMode(m)}
            style={{ fontSize: 10, padding: '3px 10px', borderRadius: 5, cursor: 'pointer', textTransform: 'capitalize',
              border: `1px solid ${clubFitMode === m ? '#3b7de8' : PANEL_BORDER}`, background: clubFitMode === m ? '#0e2040' : 'none', color: clubFitMode === m ? '#93c5fd' : '#94a3b8' }}>{m}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        {cols.map(col => (
          <div key={col.key} style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#cbd5e1', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.03em' }}>{col.title}</div>
            {clubFitMode === 'manual' && <ManualClubPicker clubOptions={clubOptions} picks={manualPicks[col.key]} setPicks={fn => setManualPicks(mp => ({ ...mp, [col.key]: typeof fn === 'function' ? fn(mp[col.key]) : fn }))} />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {clubFitMode === 'data'
                ? (col.dataRows.length ? col.dataRows.map(c => <ClubFitRow key={c.team + c.league} team={{ team: c.team, league: c.league }} fitPct={c.finalFit} />) : <div style={{ fontSize: 10, color: TEXT_FAINT }}>No qualifying clubs found</div>)
                : (manualPicks[col.key].length ? manualPicks[col.key].map((c, i) => <ClubFitRow key={i} team={c} note={c.note} />) : <div style={{ fontSize: 10, color: TEXT_FAINT }}>Search and add clubs above</div>)}
            </div>
          </div>
        ))}
      </div>
    </SectionFrame>
  );
}

// ─── Header / Footer (same canvas/colours/fonts as QuickCard.js's header) ──
const CANVAS_W = 1920, CANVAS_H = 1080, HEADER_H = 180, FOOTER_H = 44;
function SheetHeader({ player }) {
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
    <div style={{ position: 'absolute', top: 0, left: 0, width: CANVAS_W, height: HEADER_H, background: `linear-gradient(to right, ${HEADER_L} 0%, ${HEADER_R} 100%)`, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}>
      <img src={photoUrl(player.name, player.team)} alt="" style={{ position: 'absolute', left: -8, top: 10, width: 160, height: 160, objectFit: 'cover', objectPosition: 'top', borderRadius: '0 10px 10px 0' }}
        onError={e => { if (e.currentTarget.src.indexOf('/fallback.png') === -1) e.currentTarget.src = '/fallback.png'; }} />
      <div style={{ position: 'absolute', left: 178, top: 14, fontSize: 36, fontWeight: 700, color: '#fff', letterSpacing: '-0.5px', whiteSpace: 'nowrap' }}>{player.name}</div>
      <div style={{ position: 'absolute', left: 178, top: 58, fontSize: 18, fontWeight: 600, color: '#fff' }}>{posLabel} · {player.age} yrs</div>
      <div style={{ position: 'absolute', left: 178, top: 86, display: 'flex', alignItems: 'center', gap: 8 }}>
        {flagIso && <img src={`https://flagcdn.com/w40/${flagIso}.png`} alt="" width={22} height={14} style={{ borderRadius: 2 }} />}
        <span style={{ fontSize: 16, color: '#fff', fontWeight: 500 }}>{leagueDisplay}</span>
        <span style={{ fontSize: 14, color: TEXT_DIM }}>· {sd.season || ''}</span>
      </div>
      <div style={{ position: 'absolute', left: 178, top: 118, display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontSize: 22, fontWeight: 700, color: '#fff' }}>{statsRow.mins ? statsRow.mins.toLocaleString() : '—'}</span>
        <span style={{ fontSize: 12, color: TEXT_DIM, textTransform: 'uppercase' }}>mins</span>
        {player.careerScore != null && (
          <span style={{ marginLeft: 10, fontSize: 16, fontWeight: 800, padding: '4px 11px', borderRadius: 6, background: scoreBandColor(player.careerScore), color: '#07090f' }}>{Math.round(player.careerScore)}</span>
        )}
      </div>
      {crestId && (
        <img src={`${CREST_BASE}${crestId}.png`} alt="" style={{ position: 'absolute', right: 230, top: 14, width: 110, height: 150, objectFit: 'contain', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))' }}
          onError={e => { e.currentTarget.src = BLANK_PX; e.currentTarget.style.opacity = 0; }} />
      )}
      <div style={{ position: 'absolute', right: 32, top: 60, textAlign: 'right' }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap' }}>{teamFull}</div>
        <div style={{ fontSize: 13, color: TEXT_DIM, marginTop: 4 }}>Next Move Sheet</div>
      </div>
    </div>
  );
}
function SheetFooter({ footerText }) {
  const date = new Date().toISOString().slice(0, 10);
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 0, width: CANVAS_W, height: FOOTER_H, display: 'flex', alignItems: 'center', padding: '0 32px', fontSize: 12, color: TEXT_FAINT, borderTop: `1px solid ${PANEL_BORDER}` }}>
      <span>Data: Wyscout, Sofascore · {date}</span>
      {footerText ? <span style={{ marginLeft: 16, color: '#94a3b8' }}>{footerText}</span> : null}
    </div>
  );
}

// ─── Layout engine for 1/2/3 sections ──────────────────────────────────────
const BODY_TOP = HEADER_H + 14, BODY_H = CANVAS_H - HEADER_H - FOOTER_H - 24, BODY_W = CANVAS_W - 64, GAP = 14;
function layoutBoxes(count) {
  if (count <= 1) return [{ position: 'absolute', left: 32, top: BODY_TOP, width: BODY_W, height: BODY_H }];
  if (count === 2) {
    const w = (BODY_W - GAP) / 2;
    return [
      { position: 'absolute', left: 32, top: BODY_TOP, width: w, height: BODY_H },
      { position: 'absolute', left: 32 + w + GAP, top: BODY_TOP, width: w, height: BODY_H },
    ];
  }
  const topH = BODY_H * 0.46, botH = BODY_H - topH - GAP, w2 = (BODY_W - GAP) / 2;
  return [
    { position: 'absolute', left: 32, top: BODY_TOP, width: BODY_W, height: topH },
    { position: 'absolute', left: 32, top: BODY_TOP + topH + GAP, width: w2, height: botH },
    { position: 'absolute', left: 32 + w2 + GAP, top: BODY_TOP + topH + GAP, width: w2, height: botH },
  ];
}

const SECTION_DEFS = [
  { key: 'nextmove', label: 'Next Move', blurb: 'Where his league stacks up by style and level' },
  { key: 'skill', label: 'Skill Translation', blurb: 'Score estimate in 3 target leagues' },
  { key: 'physical', label: 'Physical Translation', blurb: 'Athletic Grade benchmarked in 3 target leagues' },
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

  const [clubFitMode, setClubFitMode] = useState('data');
  const [manualPicks, setManualPicks] = useState({ uk: [], stepup: [], samelevel: [] });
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
      // sheet embeds dozens of small player/crest thumbnails (Similar
      // Players, Club Fit), several of which 404 in the ordinary course of
      // things — without it, html-to-image's failed img load rejects the
      // WHOLE render (surfaces as a bare DOM Event in the catch below, no
      // PNG produced at all) instead of swapping in a blank pixel.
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
      case 'nextmove': return { box, data, pivotDot: player.league, includePhysical, setIncludePhysical, rows: nmRows, stepUp, sameLevel };
      case 'skill': return { box, player, players, translationLeagues: translationLeagues || [player.league, player.league, player.league], setTranslationLeagues, allLeagueOptionsDot };
      case 'physical': return { box, player, players, physicalData, translationLeagues: translationLeagues || [] };
      case 'similar': return { box, player, players, stepUpDotLeagues };
      case 'clubfit': return { box, player, players, stepUpDotLeagues, sameLevelDotLeagues, clubFitMode, setClubFitMode, manualPicks, setManualPicks };
      default: return { box };
    }
  };
  const SECTION_COMPONENTS = { nextmove: NextMoveSection, skill: SkillTranslationSection, physical: PhysicalTranslationSection, similar: SimilarPlayersSection, clubfit: ClubFitSection };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: isMobile ? 6 : 16 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#09111e', border: '1px solid #1e2d45', borderRadius: 12, boxShadow: '0 8px 40px rgba(0,0,0,.7)', display: 'flex', flexDirection: isMobile ? 'column' : 'row', maxWidth: '96vw', maxHeight: '94vh', overflow: 'hidden' }}>
        {/* Config panel */}
        <div style={{ width: isMobile ? '100%' : 300, flexShrink: 0, padding: 18, overflowY: 'auto', borderRight: isMobile ? 'none' : `1px solid ${PANEL_BORDER}`, borderBottom: isMobile ? `1px solid ${PANEL_BORDER}` : 'none', maxHeight: isMobile ? '40vh' : '94vh' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#e2e8f4', marginBottom: 4 }}>📈 Next Move Sheet</div>
          <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 16 }}>{player.name} · {player.team}</div>

          <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '.04em' }}>Sections (pick up to 3)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 18 }}>
            {SECTION_DEFS.map(s => {
              const checked = selected.includes(s.key);
              const disabled = !checked && selected.length >= 3;
              return (
                <label key={s.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, textAlign: 'left' }}>
                  <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleSection(s.key)} style={{ marginTop: 2 }} />
                  <span>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f4' }}>{s.label}</div>
                    <div style={{ fontSize: 10, color: '#64748b' }}>{s.blurb}</div>
                  </span>
                </label>
              );
            })}
          </div>

          <div style={{ marginBottom: 14, textAlign: 'left' }}>
            <label style={qcLabelStyle}>Footer note (optional)</label>
            <input style={qcInputStyle} value={footerText} onChange={e => setFooterText(e.target.value)} placeholder="e.g. Prepared for Club X" />
          </div>

          <button onClick={handleDownload} disabled={downloading || !orderedSelected.length}
            style={{ width: '100%', background: '#0e2a1c', border: '1px solid #22c55e', color: '#86efac', borderRadius: 7, padding: '10px 0', fontSize: 12.5, fontWeight: 700, cursor: downloading ? 'default' : 'pointer', marginBottom: 8 }}>
            {downloading ? 'Rendering…' : '⬇ Download PNG'}
          </button>
          <button onClick={onClose} style={{ width: '100%', background: 'none', border: '1px solid #1e2d45', color: '#94a3b8', borderRadius: 7, padding: '8px 0', fontSize: 12, cursor: 'pointer' }}>Close</button>
        </div>

        {/* Preview */}
        <div ref={previewWrapRef} style={{ flex: 1, minWidth: 0, overflow: 'auto', background: '#05070d', display: 'flex', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: CANVAS_W * scale, height: CANVAS_H * scale, flexShrink: 0, overflow: 'hidden' }}>
            <div style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
              <div ref={cardRef} id="nms-card-root" style={{ width: CANVAS_W, height: CANVAS_H, background: BG, fontFamily: "'Montserrat', sans-serif", color: '#fff', position: 'relative', boxSizing: 'border-box', overflow: 'hidden' }}>
                <SheetHeader player={player} />
                {orderedSelected.map((s, i) => {
                  const Comp = SECTION_COMPONENTS[s.key];
                  return <Comp key={s.key} {...sectionProps(s.key, boxes[i])} />;
                })}
                <SheetFooter footerText={footerText} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
const qcLabelStyle = { display: 'block', fontSize: 10.5, fontWeight: 700, color: '#94a3b8', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.03em' };
const qcInputStyle = { width: '100%', boxSizing: 'border-box', background: '#0d1220', border: `1px solid ${PANEL_BORDER}`, borderRadius: 5, color: '#e2e8f4', padding: '6px 8px', fontSize: 11.5 };

export default NextMoveSheetModal;
