import React, { useState, useCallback, useMemo, useEffect } from 'react';
import Papa from 'papaparse';
import { ScatterView, percentilePool } from './ScatterChart';
import { TEAM_FOTMOB_MAP, CREST_BASE, teamCrest, leagueLogo, leagueLabel } from './cardAssets';
import { matchTeamName, readBadgeFixes, writeBadgeFixes, fixKey, foldName } from './teamNameMatch';
import { leagueToBand, leagueToRegion, PRESET_LEAGUES, LEAGUE_STRENGTHS, ALL_LEAGUES } from './constants';
import { radarRowsSvg, radarColor, preloadImages } from './TeamReport';
import { ensureMontserratEmbedded, MONTSERRAT_EMBED_CSS } from './CoachCard';
import { esc } from './TeamSimilarCalc';
import { deliverPng, Photo, photoUrl } from './utils';
import { ATHLETIC_GRADE_METRIC_NAMES, GRADE_WEIGHTS, MIN_PHYSICAL_MINUTES, gradeWord, gradeColor,
  classifyArchetype, physicalFor, TOP5_LEAGUES, TOP9_EUROPE_LEAGUES, buildBenchmarkOverlays, physicalLeagueAvgFn, seasonBracket } from './physicalConfig';
import { ALL_SEASONS } from './constants';
import { leaguePhysicalPool, compositeOf, subjectPhysicalRecord, quartilesOf, quartileColor } from './NextMoveSheet';
import KeyTargetsBoard from './KeyTargetsBoard';
import ExecutiveSummary from './ExecutiveSummary';
import PositionReview from './PositionReview';

// ─── "vs Top 5 leagues" dot-scatter (Phase A item 3) ───────────────────────
// Same live-pool benchmark engine as Next Move Sheet's own Physical
// Translation section (leaguePhysicalPool/compositeOf, imported above, not
// re-derived) — age on x, composite Athletic Grade (0-99, outsider rule) on
// y, dots quartile-coloured within that league's own pool, subject ringed.
// Plain SVG-string output (not JSX) since exportPhysicalCard builds its
// whole card as an innerHTML string for html-to-image, same convention as
// radarRowsSvg.
function clamp01range(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function translationDotsSvg(w, h, points, subject, quartiles) {
  const ML = 38, MT = 8, MR = 8, MB = 26;
  const plotW = Math.max(10, w - ML - MR), plotH = Math.max(10, h - MT - MB);
  const x = (age) => ML + ((clamp01range(age, 16, 40) - 16) / 24) * plotW;
  const y = (v) => MT + ((100 - clamp01range(v, 0, 100)) / 100) * plotH;
  const yTicks = [0, 25, 50, 75, 100];
  const xTicks = [16, 24, 32, 40];
  const colorFor = (v) => (v == null || !quartiles) ? '#94a3b8' : quartileColor(v, quartiles);
  let svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block">`;
  yTicks.forEach(v => { svg += `<line x1="${ML}" y1="${y(v)}" x2="${ML + plotW}" y2="${y(v)}" stroke="#1e2d45" stroke-width="1"/>`; });
  svg += `<line x1="${ML}" y1="${MT}" x2="${ML}" y2="${MT + plotH}" stroke="#334155" stroke-width="1.2"/>`;
  svg += `<line x1="${ML}" y1="${MT + plotH}" x2="${ML + plotW}" y2="${MT + plotH}" stroke="#334155" stroke-width="1.2"/>`;
  yTicks.forEach(v => { svg += `<text x="${ML - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748b" font-family="Montserrat">${v}</text>`; });
  xTicks.forEach(v => { svg += `<text x="${x(v)}" y="${MT + plotH + 18}" text-anchor="middle" font-size="11" fill="#64748b" font-family="Montserrat">${v}</text>`; });
  if (quartiles) {
    [quartiles.q1, quartiles.median, quartiles.q3].forEach(v => {
      if (v == null) return;
      svg += `<line x1="${ML}" y1="${y(v)}" x2="${ML + plotW}" y2="${y(v)}" stroke="#334155" stroke-width="1" stroke-dasharray="4,3"/>`;
    });
  }
  points.forEach(p => { if (p.y == null) return; svg += `<circle cx="${x(p.age).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="3.2" fill="${colorFor(p.y)}" opacity="0.85"/>`; });
  if (subject && subject.y != null) {
    svg += `<circle cx="${x(subject.age).toFixed(1)}" cy="${y(subject.y).toFixed(1)}" r="8.5" fill="none" stroke="#09111e" stroke-width="2.2"/>`;
    svg += `<circle cx="${x(subject.age).toFixed(1)}" cy="${y(subject.y).toFixed(1)}" r="6.5" fill="${colorFor(subject.y)}" stroke="#ffffff" stroke-width="2.4"/>`;
  }
  svg += `</svg>`;
  return svg;
}
// `columns`: [{ label, points:[{age,y}], subject:{age,y}, quartiles }] — one
// per benchmark league, rendered as a row of equal-width mini-charts.
function top5ScatterHtml(w, h, columns, esc_) {
  const n = Math.max(1, columns.length);
  const gap = 18;
  const colW = (w - gap * (n - 1)) / n;
  const headingH = 20;
  const chartH = h - headingH - 4;
  return `<div style="display:flex;gap:${gap}px;width:${w}px;height:${h}px">
    ${columns.map(col => `
      <div style="width:${colW}px;height:${h}px;flex-shrink:0;display:flex;flex-direction:column">
        <div style="height:${headingH}px;font-size:13px;font-weight:700;color:#e2e8f4;text-align:center;overflow:hidden;white-space:nowrap">${esc_(col.label)}</div>
        <div style="height:${chartH}px">${translationDotsSvg(colW, chartH, col.points, col.subject, col.quartiles)}</div>
      </div>`).join('')}
  </div>`;
}
// Builds the 5 TOP5_LEAGUES columns' worth of pool/subject/quartile data for
// the "vs Top 5 leagues" scatter — same leaguePhysicalPool/compositeOf calls
// Next Move Sheet's own Physical Translation section makes, so this reads as
// the exact same benchmark, not an approximation of it. Returns [] if the
// player has no roleKey/physical record (caller should fall back to the radar).
export function buildTop5PhysicalScatterColumns(player, players, physicalData, season) {
  if (!player?.roleKey || player.roleKey === 'GK') return [];
  const subj = subjectPhysicalRecord(player, physicalData, season);
  if (!subj) return [];
  return TOP5_LEAGUES.map(lg => {
    const { members, sorted } = leaguePhysicalPool(players, physicalData, lg, player.roleKey, season);
    if (members.length < 5) return { label: lg.replace(/\.$/, ''), points: [], subject: null, quartiles: null };
    const points = members.map(m => ({ age: m.age, y: compositeOf(sorted, player.roleKey, m, true) }));
    const quartiles = quartilesOf(points.map(p => p.y).filter(Number.isFinite));
    const subjectY = compositeOf(sorted, player.roleKey, subj.rec, false);
    return { label: lg.replace(/\.$/, ''), points, subject: { age: Number(player.age), y: subjectY }, quartiles };
  });
}

// Custom Scatter: upload any CSV (one label column + any number of numeric
// columns) and plot it with the same engine as the real scatter charts —
// but with every score-specific thing (tiers, quadrant bands, Target Level,
// Group-by-Team, league/season filters) stripped out, since there's no
// scoring system behind an arbitrary upload. Nothing here touches pipeline
// data, is saved, or persists between visits — it's in-memory React state
// for the life of this tab only.

const MAX_FILE_BYTES = 30 * 1024 * 1024; // 30MB — comfortably covers a 50k-row physical-data export
const MIN_COERCE_RATE = 0.6; // a column counts as numeric if most non-blank cells coerce

// Bounded cost: matchTeamName's fallback passes scan every known club (~3,400) per
// name — fine for a short list of team names, but a physical-data upload can have
// tens of thousands of unique Player names, and running that scan for every one of
// them would lock up the tab. Past this many unique labels, only the cheap exact/
// alias/normalised checks run (see teamNameMatch.js's `skipFuzzy`).
const MAX_NAMES_FOR_FUZZY_MATCH = 3000;

// Recognised filter/breakdown columns — matched case-insensitively, with the
// aliases a Sofascore-style export may use. A filter whose column isn't present
// in the uploaded CSV just doesn't render (see `filterCols` below).
const FILTER_FIELD_DEFS = [
  { id: 'season', names: ['season'] },
  { id: 'league', names: ['league'] },
  { id: 'team', names: ['team'] },
  { id: 'posGroup', names: ['position group', 'pos group', 'positiongroup'] },
  { id: 'position', names: ['position'] },
  { id: 'age', names: ['age'] },
  { id: 'minutes', names: ['minutes', 'minutes played'] },
  { id: 'wyLeague', names: ['wyscout league'] },
  { id: 'wyPlayer', names: ['wyscout player'] },
  { id: 'wyTeam', names: ['wyscout team'] },
];
const POSITION_GROUPS = ['GK', 'CB', 'FB', 'CM', 'ATT', 'CF'];
const DEFAULT_MIN_MINUTES = 450;
const LEAGUE_BANDS = [1, 2, 3, 4, 5, 6];
const LEAGUE_REGIONS = ['Europe', 'South America', 'North America', 'Africa', 'Asia'];
// leagueToBand/leagueToRegion (constants.js) key off the Wyscout "Country N." naming
// (trailing period) — the CSV's own Wyscout league column arrives without one
// ("England 2", not "England 2."), so it's normalised before either lookup.
const normWyLeague = l => { const t = String(l || '').trim(); return t && !t.endsWith('.') ? `${t}.` : t; };

// Player breakdown panel: every numeric physical metric it shows a percentile bar
// for, in display order. Matched case-insensitively against the uploaded CSV's
// numeric columns — any not present are just skipped.
const BREAKDOWN_METRICS = ['Distance km p90', 'Running m p90', 'HSR m p90', 'Sprint m p90',
  'High intensity m p90', 'High intensity %', 'Sprints p90', 'Top speed kmh'];
// Plain-English display name for each physical metric — used for both the radar
// spokes and the percentile bars below them, keyed by the lowercased CSV column
// name. Everything here except Top speed/High intensity % is a per-90 figure
// (see NO_PER90_NOTE), which the panel/export note under the radar explains.
export const PHYSICAL_METRIC_LABEL = {
  'distance km p90': 'Distance covered', 'running m p90': 'Running distance', 'hsr m p90': 'High-speed running',
  'sprint m p90': 'Sprint distance', 'high intensity m p90': 'High-intensity distance', 'high intensity %': 'High intensity %',
  'sprints p90': 'Sprints', 'top speed kmh': 'Top speed',
};
export const NO_PER90_NOTE = new Set(['high intensity %', 'top speed kmh']);

// ── Athletic grade ───────────────────────────────────────────────────────────
// Position-weighted average of the player's percentiles against their cohort.
// 'High intensity m p90' is deliberately excluded — it's HSR + Sprint, so
// weighting it too would double-count both. Weights/metric order/minutes floor/
// grade words now live in physicalConfig.js — the same table
// Pipeline\build_physical.py uses — not a second hand-copied ladder here.
// Colour still comes from radarColor (TeamReport.js) — the same red-orange-
// yellow-green ramp the radar wedges/value pills/percentile bars use, so one
// value is always one colour everywhere on this card; gradeWord's bands are
// just the words, not a second colour scale.

// Raw weighted average of the player's percentiles (metricPP) — no GK/minutes
// gating here, since this also runs for every OTHER member of the ranking cohort
// while building it (see athleticGradeOf below). `weightCols` is
// ATHLETIC_GRADE_METRIC_NAMES resolved to this upload's actual column keys (same
// order); `metricPP` is any percentilePool instance (the panel's own cohort, or
// the scatter-wide one) — both expose the same `.make(key, valOf, flip)` call.
function athleticCompositeOf(p, metricPP, weightCols) {
  if (!metricPP || !weightCols) return null;
  const table = GRADE_WEIGHTS[p.__posGroup] || GRADE_WEIGHTS.default;
  let sum = 0, totalW = 0;
  for (let i = 0; i < ATHLETIC_GRADE_METRIC_NAMES.length; i++) {
    const key = weightCols[i], w = table[ATHLETIC_GRADE_METRIC_NAMES[i]] || 0;
    const pct = metricPP.make(key, q => q[key], false)(p);
    if (pct == null) return null;
    sum += pct * w; totalW += w;
  }
  return totalW > 0 ? sum / totalW : null;
}
// GKs never get a grade (their physical demands don't match these weights), and
// a grade needs a real sample — MIN_PHYSICAL_MINUTES raw minutes, independent of
// the page's own (lower default) Minimum minutes filter. A weighted average of
// percentiles compresses towards 50, so the composite above is itself re-ranked
// as a percentile within rankPP — the same cohort (Position group + League/All +
// Season), but restricted to other qualifying, non-GK rows, so the final grade
// spans a true spread instead of bunching in the middle. Scaled 0-99 and
// rounded, like every other score in the app, rather than left as a 0-100 float.
function athleticGradeOf(p, metricPP, rankPP, weightCols) {
  if (!metricPP || !rankPP || !weightCols || p.__posGroup === 'GK') return null;
  if (p.__minutes == null || p.__minutes < MIN_PHYSICAL_MINUTES) return null;
  if (athleticCompositeOf(p, metricPP, weightCols) == null) return null;
  const pctRank = rankPP.make('__athleticComposite', q => athleticCompositeOf(q, metricPP, weightCols), false)(p);
  return pctRank == null ? null : Math.round(pctRank * 99 / 100);
}

// Running archetype: unweighted cohort percentiles (not position-weighted like
// the grade above) of the same 7 columns, paired into volume/intensity/
// repeatability/speed and classified by physicalConfig.js's shared rules — see
// Pipeline\build_physical.py's identical ARCHETYPE_INPUTS/ARCHETYPE_RULES.
// `weightCols` is ATHLETIC_GRADE_METRIC_NAMES's resolved columns (same order:
// Sprints, Sprint m, HSR m, Top speed, HI%, Distance, Running), reused as-is —
// archetype needs exactly those same 7, just regrouped and never re-ranked.
function archetypeOf(p, metricPP, weightCols) {
  if (!metricPP || !weightCols || p.__posGroup === 'GK') return null;
  const pct = i => metricPP.make(weightCols[i], q => q[weightCols[i]], false)(p);
  const [sprints, sprintM, hsrM, topSpeed, hiPct, distance, running] = weightCols.map((_, i) => pct(i));
  if ([sprints, sprintM, hsrM, topSpeed, hiPct, distance, running].some(v => v == null)) return null;
  const volume = (distance + running) / 2, intensity = (hsrM + hiPct) / 2,
    repeatability = (sprints + sprintM) / 2, speed = topSpeed;
  return { name: classifyArchetype(p.__posGroup, volume, intensity, repeatability, speed),
    volume, intensity, repeatability, speed };
}

const normHeader = s => String(s || '').trim().toLowerCase();
function findHeader(headers, names) {
  for (const h of headers) if (names.includes(normHeader(h))) return h;
  return null;
}
// "England / Championship" -> "Championship" (cohort-size text reads better without the country).
const leagueShort = l => (l && l.includes('/') ? l.split('/').pop().trim() : l);
// radarColor returns "rgb(r,g,b)" — this gives the Athletic grade badge a tinted
// background/border in that exact colour without a second colour system.
const toRgba = (rgbStr, a) => rgbStr.replace('rgb(', 'rgba(').replace(/\)$/, `,${a})`);

// "31.25%" -> 31.25, "1,234.5" -> 1234.5, "" / "N/A" / "-" -> null
function coerceNum(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (s === '' || s === '-' || /^n\/?a$/i.test(s)) return null;
  const cleaned = s.replace(/%/g, '').replace(/,/g, '').trim();
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

// Classifies each CSV header as numeric (enough cells coerce) or text, and
// flags numeric columns whose raw cells were "%"-formatted so the axis can
// still show them that way.
function classifyColumns(headers, rows) {
  return headers.map(key => {
    let seen = 0, coerced = 0, pct = 0;
    for (const row of rows) {
      const raw = row[key];
      if (raw == null || String(raw).trim() === '') continue;
      seen++;
      const v = coerceNum(raw);
      if (v != null) { coerced++; if (String(raw).includes('%')) pct++; }
    }
    const numeric = seen > 0 && coerced / seen >= MIN_COERCE_RATE;
    return { key, numeric, isPercent: numeric && pct === coerced && coerced > 0 };
  });
}

function parseCsvText(text) {
  // Strip a leading UTF-8 BOM — otherwise it rides along on the first header's
  // name (e.g. "﻿Player") and that column fails every match against it.
  const clean = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  const res = Papa.parse(clean, { header: true, skipEmptyLines: true });
  if (res.errors && res.errors.length && (!res.data || !res.data.length)) {
    throw new Error(res.errors[0].message || 'Could not parse this file as CSV.');
  }
  const headers = res.meta.fields || [];
  if (!headers.length) throw new Error('No columns found — check the file has a header row.');
  const rawRows = res.data.filter(r => Object.values(r).some(v => v != null && String(v).trim() !== ''));
  if (!rawRows.length) throw new Error('No data rows found under the header.');

  const cols = classifyColumns(headers, rawRows);
  const numericCols = cols.filter(c => c.numeric);
  const labelCol = cols.find(c => !c.numeric) || null;
  if (numericCols.length < 2) {
    throw new Error(`Found ${numericCols.length} numeric column${numericCols.length === 1 ? '' : 's'} — need at least 2 to plot a scatter. Columns seen: ${headers.join(', ')}`);
  }

  // Filter/breakdown columns (Season, League, Team, Position group, Age, Minutes):
  // resolved once here, by name, independently of the generic numeric/label
  // classification above — Age and Minutes are numeric axes too, but also need a
  // fixed key filters can read regardless of what the CSV happened to call them.
  const filterCols = {};
  for (const def of FILTER_FIELD_DEFS) filterCols[def.id] = findHeader(headers, def.names);

  const items = rawRows.map((row, i) => {
    const label = labelCol ? String(row[labelCol.key] ?? '').trim() || `Row ${i + 1}` : `Row ${i + 1}`;
    const p = { __id: `${label}__${i}`, __label: label };
    for (const c of numericCols) p[c.key] = coerceNum(row[c.key]);
    p.__season = filterCols.season ? String(row[filterCols.season] ?? '').trim() : null;
    p.__league = filterCols.league ? String(row[filterCols.league] ?? '').trim() : null;
    p.__team = filterCols.team ? String(row[filterCols.team] ?? '').trim() : null;
    p.__posGroup = filterCols.posGroup ? String(row[filterCols.posGroup] ?? '').trim() : null;
    p.__position = filterCols.position ? String(row[filterCols.position] ?? '').trim() : null;
    p.__age = filterCols.age ? coerceNum(row[filterCols.age]) : null;
    p.__minutes = filterCols.minutes ? coerceNum(row[filterCols.minutes]) : null;
    p.__wyLeague = filterCols.wyLeague ? String(row[filterCols.wyLeague] ?? '').trim() : null;
    p.__wyPlayer = filterCols.wyPlayer ? String(row[filterCols.wyPlayer] ?? '').trim() : null;
    p.__wyTeam = filterCols.wyTeam ? String(row[filterCols.wyTeam] ?? '').trim() : null;
    return p;
  });

  return { items, numericCols, labelCol, rowCount: items.length, filterCols };
}

// Show badges only when the label column looks like club names.
const MIN_BADGE_MATCHES = 3, MIN_BADGE_SHARE = 0.3;

// Same search as the Scouting Card's "Badge (search any club)" picker: any club in
// the data (name — league), plus any other club in the crest map.
function ClubBadgePicker({ players, onPick, autoFocus }) {
  const [q, setQ] = useState('');
  const choices = useMemo(() => {
    const fq = foldName(q.trim());
    if (fq.length < 2) return [];
    const seen = new Set(), out = [];
    const add = (team, league, url) => {
      const k = team.toLowerCase();
      if (seen.has(k) || !url || !foldName(team).includes(fq)) return;
      seen.add(k); out.push({ team, league, url });
    };
    for (const p of (players || [])) {
      if (out.length >= 10) break;
      if (p && p.team) add(p.team, p.league || '', teamCrest(p.team) || (p.teamFotmobId ? `${CREST_BASE}${p.teamFotmobId}.png` : ''));
    }
    for (const [team, id] of Object.entries(TEAM_FOTMOB_MAP)) {
      if (out.length >= 10) break;
      if (team !== team.toLowerCase() || !/[a-z]/.test(team)) add(team, '', `${CREST_BASE}${id}.png`);
    }
    return out;
  }, [players, q]);
  return (
    <div style={{ position:'relative', width:240 }}>
      <input aria-label="Badge (search any club)" autoFocus={autoFocus} value={q} onChange={e => setQ(e.target.value)} placeholder="Badge (search any club)…"
        style={{ background:'#0d1220', border:'1px solid #1e2d45', borderRadius:5, color:'#e2e8f4', padding:'4px 7px', fontSize:11, outline:'none', width:'100%' }}/>
      {q.trim().length >= 2 && (
        <div style={{ position:'absolute', zIndex:20, left:0, right:0, border:'1px solid #1e2d45', borderRadius:6, marginTop:2, maxHeight:168, overflowY:'auto', background:'#0e1e38' }}>
          {choices.length ? choices.map(t => (
            <div key={`${t.team}|${t.league}`} onClick={() => { onPick(t); setQ(''); }}
              style={{ display:'flex', alignItems:'center', gap:6, padding:'5px 8px', fontSize:11, color:'#e2e8f4', cursor:'pointer', borderBottom:'1px solid #13233d' }}>
              <img src={t.url} alt="" style={{ width:16, height:16, objectFit:'contain' }} onError={e => { e.target.style.visibility = 'hidden'; }}/>
              {t.team}<span style={{ color:'#64748b' }}> — {t.league ? leagueLabel(t.league) : '—'}</span>
            </div>
          )) : <div style={{ padding:'6px 9px', fontSize:11, color:'#64748b' }}>No match.</div>}
        </div>
      )}
    </div>
  );
}

const noColorOf = () => ({ g: 'all', color: '#64748b' });
const noLegend = () => [];
const customId = p => p.__id;
const customName = p => p.__label;
const customSub = () => '';
const customTip = () => [];
const customLeague = p => p.__league;
// Same league-name normalization TeamIndex.js's own toDotLeague() uses (not
// imported — TeamIndex.js doesn't import CustomScatter.js, but kept local
// and consistent for the same reason TeamScatter.js duplicates it).
const normLg = l => String(l || '').trim().replace(/\.$/, '').toLowerCase();
const NORM_TO_DOT = {};
for (const l of ALL_LEAGUES) NORM_TO_DOT[normLg(l)] = l;
const customStrength = p => (p.__league ? LEAGUE_STRENGTHS[NORM_TO_DOT[normLg(p.__league)] || p.__league] : null);

// Searchable multi-select dropdown for the League/Team filters — no existing
// component in the app does a generic multi-pick list, so this is new, but kept
// small and styled off the same `sel`/`btn` look the rest of the page uses.
function FilterMultiSelect({ label, options, selected, onChange, btn }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const fq = q.trim().toLowerCase();
  const shown = fq ? options.filter(o => o.toLowerCase().includes(fq)) : options;
  const toggle = o => { const s = new Set(selected); s.has(o) ? s.delete(o) : s.add(o); onChange(s); };
  return (
    <div style={{ position:'relative' }}>
      <button type="button" style={{ ...btn, ...(selected.size ? { borderColor:'#3b7de8', color:'#93c5fd' } : {}) }} onClick={() => setOpen(v => !v)}>
        {label}{selected.size ? ` (${selected.size})` : ''} ▾
      </button>
      {open && (
        <div style={{ position:'absolute', zIndex:30, top:'100%', left:0, marginTop:3, width:230, background:'#0d1220', border:'1px solid #1e2d45', borderRadius:6, boxShadow:'0 6px 20px rgba(0,0,0,.5)' }}>
          <div style={{ padding:6 }}>
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`}
              style={{ width:'100%', background:'#0a0f1a', border:'1px solid #1e2d45', borderRadius:4, color:'#e2e8f4', padding:'4px 6px', fontSize:11, outline:'none', boxSizing:'border-box' }}/>
          </div>
          <div style={{ maxHeight:220, overflowY:'auto' }}>
            {shown.length ? shown.map(o => (
              <label key={o} style={{ display:'flex', alignItems:'center', gap:6, padding:'4px 8px', fontSize:11, color:'#e2e8f4', cursor:'pointer' }}>
                <input type="checkbox" checked={selected.has(o)} onChange={() => toggle(o)}/>
                <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{o}</span>
              </label>
            )) : <div style={{ padding:'6px 9px', fontSize:10.5, color:'#64748b' }}>No match.</div>}
          </div>
          <div style={{ borderTop:'1px solid #1e2d45', padding:6, display:'flex', justifyContent:'space-between' }}>
            <button type="button" disabled={!selected.size} onClick={() => onChange(new Set())}
              style={{ background:'none', border:'none', color:'#f87171', fontSize:10.5, cursor:'pointer', opacity: selected.size ? 1 : 0.4 }}>Clear</button>
            <button type="button" onClick={() => setOpen(false)} style={{ background:'none', border:'none', color:'#93c5fd', fontSize:10.5, cursor:'pointer' }}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Same visual shape as the shared percentile Bar (TeamCard.js/PlayerCard.js —
// label left, track, number, raw value), but coloured with radarColor so a given
// percentile always reads as the same colour as its radar wedge/value pill/grade
// badge on this card — the shared Bar is wired to the app's other colour scale
// (divColor) and can't be recoloured, so this is its own small component instead
// of a prop it doesn't have.
// `benchmarks`: optional [{ color, pct }] — one tick per benchmark league at
// that league's average position on THIS bar's scale, same colours as the
// radar's dashed arcs for the same leagues (see radarBenchmarkColor).
export function PctBar({ label, pct, val, benchmarks }) {
  const v = Math.round(pct || 0), col = radarColor(v);
  return (
    <div style={{ display:'flex', alignItems:'center', gap:8, minHeight:20 }}>
      <div style={{ width:138, fontSize:11, color:'#cbd5e1', textAlign:'right', flexShrink:0 }}>{label}</div>
      <div style={{ flex:1, background:'#0c1120', borderRadius:3, height:7, position:'relative' }}>
        <div style={{ width:`${v}%`, height:'100%', borderRadius:3, background:col, transition:'width 0.4s' }}/>
        <div style={{ position:'absolute', left:'50%', top:-1, width:1, height:9, background:'#1e2d45' }}/>
        {(benchmarks || []).map((bm, i) => bm.pct == null ? null : (
          <div key={i} style={{ position:'absolute', left:`${Math.min(100, Math.max(0, bm.pct))}%`, top:-2, width:2, height:11, background:bm.color, transform:'translateX(-1px)' }}/>
        ))}
      </div>
      <div style={{ width:26, fontSize:11, fontWeight:800, color:col, textAlign:'right', flexShrink:0 }}>{v}</div>
      {val != null && <div style={{ width:50, fontSize:8, color:'#475569', textAlign:'right', flexShrink:0 }}>{val}</div>}
    </div>
  );
}

// Prominent header badge — same radarColor scale as the wedges/bars, so a given
// Athletic grade always reads as the same colour everywhere on the card.
function GradeBadge({ grade }) {
  const col = grade != null ? radarColor(grade) : '#475569';
  return (
    <div style={{ width:112, flexShrink:0, boxSizing:'border-box', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:2, textAlign:'center', padding:'10px 8px', borderRadius:14, border:`1px solid ${grade != null ? toRgba(col, 0.5) : '#1e2d45'}`, background: grade != null ? toRgba(col, 0.12) : 'transparent' }}>
      <div style={{ fontSize:9.5, fontWeight:700, letterSpacing:'0.07em', textTransform:'uppercase', color:'#94a3b8' }}>Grade</div>
      <div style={{ fontSize:36, fontWeight:900, lineHeight:1, color:col }}>{grade != null ? grade : '—'}</div>
      {grade != null && <div style={{ fontSize:12, fontWeight:700, color:col }}>{gradeWord(grade)}</div>}
    </div>
  );
}

// Builds and downloads the "Physical profile" card PNG — the ONE layout both
// this page's own Download button and PlayerCard.js's physical-profile
// section use (see that file's exportPhysicalPng), so there's a single
// implementation rather than two hand-synced copies. Every player-specific
// value is a parameter; the only side effects are the DOM scratch element,
// the Montserrat/toPng/deliverPng calls, and the download itself.
// `cohortLine` is optional ("vs 74 Championship FBs, 2026-27" — omit for no
// line). `archetypeName` is the running archetype alone (e.g. "Speedster"),
// never paired with anything else, on this card.
export async function exportPhysicalCard({
  label, team, league, season, position, age, minutes,
  athleticGrade, archetypeName, radarRows, cohortLine, hasPer90Note, benchmarks = [],
  headerPhotoUrl, headerCrestUrl, headerLeagueLogoUrl, filenamePrefix = 'physical',
  gradeCohortLabel, // optional — "vs England 1. CFs" (PlayerCard's live-pool recompute, item 6); omitted elsewhere.
  gradeLabel = 'Athletic grade', // League Profile's own metric is "Physical index", not a grade on an individual — same badge, different caption.
  size = 'portrait', // 'portrait' (1080×1350, unchanged) | 'wide' (1920×1080, for a Canva slide — same radar/header pieces, laid out side by side instead of stacked).
  top5ScatterColumns = null, // 'wide' only — buildTop5PhysicalScatterColumns() output; when non-empty, the right column now shows the radar AND this (Item 3 redesign: alongside, not a swap).
  metricRows = [], // 'wide' only (Item 3 redesign) — [{label, short, pct, raw}], same metrics as radarRows plus each one's raw value, for the left panel's compact metric list.
}) {
  if (!radarRows || !radarRows.length) return;
  await ensureMontserratEmbedded();
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const urls = [headerPhotoUrl, headerCrestUrl, headerLeagueLogoUrl, '/fallback.png'].filter(Boolean);
  let imgs = {};
  try { imgs = await preloadImages([...new Set(urls)]); } catch (e) { /* image-less beats no export */ }
  const roundImg = (u, size) => {
    const d = (u && imgs[u]) || imgs['/fallback.png'];
    return d ? `<img src="${d}" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;background:#111827;flex-shrink:0"/>`
      : `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#111827;flex-shrink:0"></div>`;
  };
  const iconImg = (u, size) => { const d = u && imgs[u]; return d ? `<img src="${d}" style="width:${size}px;height:${size}px;object-fit:contain;flex-shrink:0"/>` : ''; };
  const gradeCol = athleticGrade != null ? radarColor(athleticGrade) : '#475569';
  const gradeBadge = `
    <div style="width:190px;height:170px;flex-shrink:0;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;border-radius:18px;border:1px solid ${athleticGrade != null ? toRgba(gradeCol, 0.5) : '#1e2d45'};background:${athleticGrade != null ? toRgba(gradeCol, 0.12) : 'transparent'}">
      <div style="font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#94a3b8">${esc(gradeLabel)}</div>
      <div style="font-size:76px;font-weight:900;line-height:1;color:${gradeCol}">${athleticGrade != null ? athleticGrade : '—'}</div>
      ${gradeCohortLabel ? `<div style="font-size:15px;font-weight:700;color:${gradeCol};line-height:1.25;max-height:38px;overflow:hidden;padding:0 6px">${esc(gradeCohortLabel)}</div>`
        : athleticGrade != null ? `<div style="font-size:20px;font-weight:800;color:${gradeCol}">${esc(gradeWord(athleticGrade))}</div>` : ''}
    </div>`;
  // Position/Age/Minutes are always short (a code, a number, a number) and
  // stay on one line. Archetype is the one open-ended value here (up to
  // "Recovery Defender"/"Complete Athlete") — never truncated: a wider flex
  // share, a smaller font, and free to wrap onto a second line instead of
  // ellipsis-ing.
  // Position/Age/Minutes/Archetype all share one font size/weight/line-height
  // now (23px/800) so none of them look smaller or baseline-misaligned next
  // to the others. Position and Archetype are the two open-ended strings
  // (multi-position "LCB, RCB", or up to "Recovery Defender") — both wrap
  // instead of truncating with "…", and shrink one step when long so a
  // wrap is the exception, not the default.
  const STAT_FONT = 23, STAT_FONT_LONG = 18;
  const stat = (lbl, value) => `<div style="flex:1 1 0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><div style="font-size:13px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#64748b;white-space:nowrap">${lbl}</div><div style="font-size:${STAT_FONT}px;font-weight:800;color:#e2e8f4;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(value)}</div></div>`;
  const wrapStat = (lbl, value, flexShare) => `<div style="flex:${flexShare} 1 0;min-width:0"><div style="font-size:13px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#64748b;white-space:nowrap">${lbl}</div><div style="font-size:${String(value).length > 11 ? STAT_FONT_LONG : STAT_FONT}px;font-weight:800;color:#e2e8f4;margin-top:4px;line-height:1.2">${esc(value)}</div></div>`;
  const archetypeStat = (value) => wrapStat('Archetype', value, 1.7);
  const positionStat = (value) => wrapStat('Position', value, 1.3);
  const stats = [position && positionStat(position),
    age != null && stat('Age', age),
    minutes != null && stat('Minutes', minutes),
    archetypeName && archetypeStat(archetypeName)].filter(Boolean).join('');
  const EXPORT_LABEL_GAP = 18, EXPORT_FONT = 22;
  const el = document.createElement('div');
  let CARD_W, CARD_H;
  if (size === 'wide') {
    // 1920×1080, same canvas Quick Card/Next Move Sheet export at, for
    // dropping straight into a Canva slide. Full redesign (Item 3): a fixed
    // ~35%-wide left panel (photo/name/club/league/position/age/minutes/
    // archetype/Athletic Grade, THEN a compact value+percentile list for
    // every metric filling whatever room is left — the old layout left a
    // big empty gap here) and a right column that's JUST the chart area.
    // `top5ScatterColumns` (non-empty) no longer SWAPS the radar out — the
    // right column splits into a radar row on top and the Top 5 leagues
    // scatter row below, so both are on the canvas together, never
    // overlapping. Footer (benchmark legend/per-90 note/source+date) is
    // its own full-width band under BOTH columns, not nested in the left
    // one, so it lines up with the whole grid instead of just half of it.
    CARD_W = 1920; CARD_H = 1080;
    const CARD_PAD = 40, COL_GAP = 36, FOOTER_GAP = 16;
    const contentW = CARD_W - CARD_PAD * 2;
    const useScatter = top5ScatterColumns && top5ScatterColumns.length > 0;
    const benchmarkLegendWide = (!useScatter && benchmarks.length) ? `<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
      ${benchmarks.map(bm => `<div style="display:flex;align-items:center;gap:7px;font-size:13px;color:#94a3b8"><div style="width:18px;height:3px;background:${bm.color};flex-shrink:0"></div>${esc(leagueLabel(bm.league))} avg</div>`).join('')}
    </div>` : '';
    const FOOTER_H = (hasPer90Note || (!useScatter && benchmarks.length)) ? 76 : 40;
    const bodyH = CARD_H - CARD_PAD * 2 - FOOTER_H - FOOTER_GAP;
    const LEFT_W = Math.round((contentW - COL_GAP) * 0.35);
    const RIGHT_W = contentW - COL_GAP - LEFT_W;

    const SCATTER_GAP = 22;
    const radarBoxW = RIGHT_W;
    const radarBoxH = useScatter ? Math.round(bodyH * 0.58) : bodyH;
    const scatterBoxH = useScatter ? (bodyH - radarBoxH - SCATTER_GAP) : 0;
    // Font size (and so label-reserved space) now scales with the box
    // instead of a flat 22px regardless of how big the box actually is —
    // the old fixed size is what produced oversized-looking labels once
    // the scatter row shrank the radar's share of the right column.
    const radarFontSize = Math.max(14, Math.min(22, Math.round(Math.min(radarBoxW, radarBoxH) / 32)));
    const radarSvg = radarRowsSvg(radarBoxW, radarBoxH, radarRows, { wrapLabels: true, labelGap: EXPORT_LABEL_GAP, fontSize: radarFontSize, benchmarks });
    const scatterHtml = useScatter ? top5ScatterHtml(radarBoxW, scatterBoxH, top5ScatterColumns, esc) : '';

    // Compact metric list (Item 3): value + percentile per metric, filling
    // whatever vertical space the left panel has left below the grade badge.
    const metricListHtml = metricRows.length ? `
      <div style="margin-top:16px;flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column">
        <div style="display:flex;align-items:center;gap:10px;padding-bottom:6px;border-bottom:1px solid #1e2d45;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#475569;flex-shrink:0">
          <div style="flex:1;min-width:0">Metric</div><div style="width:40px;text-align:right">Pct</div><div style="width:72px;text-align:right">Value</div>
        </div>
        ${metricRows.map(m => `
          <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #141e30;flex-shrink:0">
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;justify-content:center">
              <div style="font-size:14px;font-weight:600;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.short || m.label)}</div>
              <div style="height:5px;border-radius:3px;background:#1e2d45;overflow:hidden"><div style="width:${Math.max(0, Math.min(100, m.pct ?? 0))}%;height:100%;background:${m.pct != null ? radarColor(m.pct) : '#475569'}"></div></div>
            </div>
            <div style="width:40px;text-align:right;font-size:13px;font-weight:800;color:${m.pct != null ? radarColor(m.pct) : '#64748b'};flex-shrink:0">${m.pct != null ? Math.round(m.pct) : '—'}</div>
            <div style="width:72px;text-align:right;font-size:13px;font-weight:600;color:#94a3b8;flex-shrink:0">${esc(m.rawText ?? '—')}</div>
          </div>`).join('')}
      </div>` : '<div style="flex:1;min-height:0"></div>';

    el.setAttribute('style', `width:${CARD_W}px;height:${CARD_H}px;box-sizing:border-box;padding:${CARD_PAD}px;background:#09111e;color:#e2e8f4;font-family:Montserrat,sans-serif;display:flex;flex-direction:column;position:fixed;left:-10000px;top:0`);
    el.innerHTML = `
      <div style="height:${bodyH}px;flex-shrink:0;display:flex;flex-direction:row;gap:${COL_GAP}px">
        <div style="width:${LEFT_W}px;flex-shrink:0;height:${bodyH}px;display:flex;flex-direction:column;min-height:0">
          <div style="display:flex;align-items:center;gap:14px;flex-shrink:0">
            ${roundImg(headerPhotoUrl, 84)}
            <div style="flex:1;min-width:0">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#64748b">Physical profile${useScatter ? ' · vs Top 5 leagues' : ''}</div>
              <div style="font-size:28px;font-weight:800;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(label)}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:15px;font-weight:500;color:#94a3b8;flex-shrink:0">${iconImg(headerCrestUrl, 19)}<span>${esc(team || '')}</span></div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:5px;font-size:15px;font-weight:500;color:#94a3b8;flex-shrink:0">${iconImg(headerLeagueLogoUrl, 19)}<span>${esc([league, season].filter(Boolean).join(' · '))}</span></div>
          <div style="display:flex;align-items:flex-start;gap:14px;margin-top:14px;flex-wrap:wrap;flex-shrink:0">${stats}</div>
          ${cohortLine ? `<div style="margin-top:10px;font-size:14px;font-weight:500;color:#cbd5e1;flex-shrink:0">${esc(cohortLine)}</div>` : ''}
          <div style="margin-top:14px;flex-shrink:0;display:flex;justify-content:center">${gradeBadge}</div>
          ${metricListHtml}
        </div>
        <div style="width:${RIGHT_W}px;flex-shrink:0;height:${bodyH}px;display:flex;flex-direction:column;gap:${SCATTER_GAP}px;min-height:0">
          <div style="width:${radarBoxW}px;height:${radarBoxH}px;flex-shrink:0;position:relative;display:flex;align-items:center;justify-content:center">${radarSvg}</div>
          ${useScatter ? `<div style="width:${radarBoxW}px;height:${scatterBoxH}px;flex-shrink:0;display:flex;flex-direction:column">
            <div style="font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#64748b;margin-bottom:6px;flex-shrink:0">vs Top 5 leagues · Athletic Grade by age</div>
            <div style="flex:1;min-height:0">${scatterHtml}</div>
          </div>` : ''}
        </div>
      </div>
      <div style="flex-shrink:0;margin-top:${FOOTER_GAP}px;padding-top:14px;border-top:1px solid #1e2d45">
        ${(hasPer90Note || benchmarkLegendWide) ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:10px">
          <div style="font-size:12px;color:#64748b">${hasPer90Note ? 'Per 90 minutes, except Top speed and High intensity %' : ''}</div>
          ${benchmarkLegendWide}
        </div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#64748b;">
          <span>Data: Sofascore</span><span>${esc(date)}</span>
        </div>
      </div>`;
  } else {
    CARD_W = 1080; CARD_H = 1350;
    const CARD_PAD = 56, EXPORT_RADIUS = 330;
    const radarBoxW = CARD_W - CARD_PAD * 2, radarBoxH = 840;
    const radarSvg = radarRowsSvg(radarBoxW, radarBoxH, radarRows, { wrapLabels: true, radius: EXPORT_RADIUS, labelGap: EXPORT_LABEL_GAP, fontSize: EXPORT_FONT, benchmarks });
    const benchmarkLegend = benchmarks.length ? `<div style="display:flex;gap:16px;justify-content:center;flex-wrap:wrap;margin-top:10px">
      ${benchmarks.map(bm => `<div style="display:flex;align-items:center;gap:6px;font-size:14px;color:#94a3b8"><div style="width:20px;height:3px;background:${bm.color}"></div>${esc(leagueLabel(bm.league))} avg</div>`).join('')}
    </div>` : '';
    el.setAttribute('style', `width:${CARD_W}px;height:${CARD_H}px;box-sizing:border-box;padding:${CARD_PAD}px;background:#09111e;color:#e2e8f4;font-family:Montserrat,sans-serif;display:flex;flex-direction:column;position:fixed;left:-10000px;top:0`);
    el.innerHTML = `
      <div style="display:flex;align-items:center;gap:20px;flex-shrink:0">
        ${roundImg(headerPhotoUrl, 130)}
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#64748b">Physical profile</div>
          <div style="font-size:44px;font-weight:800;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(label)}</div>
          <div style="display:flex;align-items:center;gap:10px;margin-top:10px;font-size:20px;font-weight:500;color:#94a3b8">${iconImg(headerCrestUrl, 26)}<span>${esc(team || '')}</span></div>
          <div style="display:flex;align-items:center;gap:10px;margin-top:6px;font-size:20px;font-weight:500;color:#94a3b8">${iconImg(headerLeagueLogoUrl, 26)}<span>${esc([league, season].filter(Boolean).join(' · '))}</span></div>
          <div style="display:flex;align-items:flex-start;gap:20px;margin-top:18px">${stats}</div>
        </div>
        ${gradeBadge}
      </div>
      <div style="border-top:1px solid #1e2d45;margin-top:24px;flex-shrink:0"></div>
      <div style="position:relative;width:${radarBoxW}px;height:${radarBoxH}px;margin:32px auto 0;flex-shrink:0">${radarSvg}</div>
      <!-- Comparison line + per-90 note + footer move as one group, pushed to the
           card's bottom via margin-top:auto (absorbs whatever slack the fixed
           header+radar leave, instead of the radar's old flex:1 centering
           swallowing it and leaving this text sitting high with little room
           under the chart) — cohortLine/note now sit just above the footer. -->
      <div style="margin-top:auto;flex-shrink:0">
        <div style="text-align:center;">
          ${cohortLine ? `<div style="font-size:22px;font-weight:500;color:#cbd5e1">${esc(cohortLine)}</div>` : ''}
          ${hasPer90Note ? '<div style="font-size:15px;color:#64748b;margin-top:6px">Per 90 minutes, except Top speed and High intensity %</div>' : ''}
          ${benchmarkLegend}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:28px;font-size:14px;color:#64748b;">
          <span>Data: Sofascore</span><span>${esc(date)}</span>
        </div>
      </div>`;
  }
  document.body.appendChild(el);
  try {
    const { toPng } = await import('html-to-image');
    const opts = { width: CARD_W, height: CARD_H, pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, style: { position: 'static', left: '0', top: '0' } };
    await toPng(el, opts); // first pass warms the font cache (same as the other cards)
    const dataUrl = await toPng(el, opts);
    const slug = s => String(s).replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
    if (dataUrl) await deliverPng(dataUrl, `${filenamePrefix}_${slug(label)}_${slug(season || '')}${size === 'wide' ? '_16x9' : ''}.png`);
  } finally { el.remove(); }
}

export default function CustomScatter({ players = [], physicalData = null }) {
  // 'board' is a sibling screen, not a CSV view — declared first and branched
  // on only at the final return (below every other hook in this component),
  // so every hook below still runs unconditionally on every render regardless
  // of which mode is active, and toggling modes never changes the hook count.
  const [scatterMode, setScatterMode] = useState('scatter'); // 'scatter' | 'board'
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null); // { items, numericCols, labelCol, rowCount }
  const [error, setError] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback((text, name) => {
    setBusy(true); setError('');
    try {
      const result = parseCsvText(text);
      setParsed(result);
      setFileName(name);
    } catch (e) {
      setError(e.message || 'Could not read this CSV.');
      setParsed(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const onFile = useCallback(async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ''; // allow re-selecting the same file after Clear
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError(`That file is ${(file.size / 1e6).toFixed(1)}MB — please keep uploads under ${MAX_FILE_BYTES / 1e6}MB.`); return; }
    const text = await file.text();
    load(text, file.name);
  }, [load]);

  const onPasteLoad = useCallback(() => {
    if (!pasteText.trim()) return;
    load(pasteText, 'Pasted CSV');
  }, [pasteText, load]);

  // Per-column overrides — relabelling and inverting only ever touch these,
  // never parsed.items or the column's own key, so data/column matching is
  // untouched.
  const [labelOverrides, setLabelOverrides] = useState({}); // {colKey: displayLabel}
  const [invertCols, setInvertCols] = useState(() => new Set()); // colKeys plotted mirrored
  const [showColumnEditor, setShowColumnEditor] = useState(false);

  const clear = useCallback(() => {
    setParsed(null); setFileName(''); setError(''); setPasteText('');
    setLabelOverrides({}); setInvertCols(new Set()); setShowColumnEditor(false); setBadgePanel(false); setFixing(null);
    setSelSeasons(new Set()); setSelLeagues(new Set()); setSelTeams(new Set()); setSelPosGroups(new Set());
    setActiveBands(new Set()); setActiveRegions(new Set()); setActivePresets(new Set());
    setAgeMin(''); setAgeMax(''); setMinMinutes(DEFAULT_MIN_MINUTES); setSelectedPlayer(null); setCohortScope('league');
  }, []);

  const renameCol = useCallback((key, value) => setLabelOverrides(prev => ({ ...prev, [key]: value })), []);
  const toggleInvert = useCallback(key => setInvertCols(prev => { const s = new Set(prev); s.has(key) ? s.delete(key) : s.add(key); return s; }), []);

  // ── Filters (Season / League / Team / Position group / Age / Minimum minutes) ──
  // Generic: each control only shows up when its column was found in the upload
  // (parsed.filterCols). The result is what actually gets plotted — Sample, the
  // row count, median split, the badge list and the exported PNG all read it,
  // not the raw upload.
  const filterCols = parsed?.filterCols || {};
  const [selSeasons, setSelSeasons] = useState(() => new Set());
  const [selLeagues, setSelLeagues] = useState(() => new Set());
  const [selTeams, setSelTeams] = useState(() => new Set());
  const [selPosGroups, setSelPosGroups] = useState(() => new Set());
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [minMinutes, setMinMinutes] = useState(DEFAULT_MIN_MINUTES);
  const [activeBands, setActiveBands] = useState(() => new Set());
  const [activeRegions, setActiveRegions] = useState(() => new Set());
  const [activePresets, setActivePresets] = useState(() => new Set()); // PRESET_LEAGUES keys

  // true/false/null: null means "no Wyscout league to judge it by" (never excludes
  // a row unless a band/region/preset filter is actually active — see the callers below).
  const bandOk = useCallback(p => {
    if (!activeBands.size) return true;
    if (!p.__wyLeague) return false;
    return activeBands.has(leagueToBand(normWyLeague(p.__wyLeague)));
  }, [activeBands]);
  const regionOk = useCallback(p => {
    if (!activeRegions.size) return true;
    if (!p.__wyLeague) return false;
    return activeRegions.has(leagueToRegion(normWyLeague(p.__wyLeague)));
  }, [activeRegions]);
  // Multiple presets selected = OR between them (same convention as every other
  // multi-select pill group on this page) — matches PRESET_LEAGUES exactly, the
  // same quick-filter sets App.js/TeamSimilarCalc.js/PlayerSimilarCalc.js use.
  const presetOk = useCallback(p => {
    if (!activePresets.size) return true;
    if (!p.__wyLeague) return false;
    const normed = normWyLeague(p.__wyLeague);
    for (const name of activePresets) if (PRESET_LEAGUES[name]?.has(normed)) return true;
    return false;
  }, [activePresets]);

  const minMinutesNum = minMinutes === '' ? null : Number(minMinutes);
  // Base pool every league-shaped filter's "has data" check reads — Season + Min
  // minutes only (not Band/Region/Preset/League/Team/Age/Position, so those controls
  // don't hide each other's options; only the League dropdown narrows further, below).
  const seasonMinutesPool = useMemo(() => {
    if (!parsed) return [];
    return parsed.items.filter(p =>
      (!filterCols.season || !selSeasons.size || selSeasons.has(p.__season)) &&
      (!filterCols.minutes || minMinutesNum == null || (p.__minutes != null && p.__minutes >= minMinutesNum)));
  }, [parsed, filterCols.season, filterCols.minutes, selSeasons, minMinutesNum]);

  const availableSeasons = useMemo(() => (!parsed || !filterCols.season) ? []
    : [...new Set(parsed.items.map(p => p.__season).filter(Boolean))].sort().reverse(), [parsed, filterCols.season]);
  const bandsWithData = useMemo(() => {
    if (!filterCols.wyLeague) return new Set();
    const s = new Set();
    for (const p of seasonMinutesPool) if (p.__wyLeague) s.add(leagueToBand(normWyLeague(p.__wyLeague)));
    return s;
  }, [seasonMinutesPool, filterCols.wyLeague]);
  const regionsWithData = useMemo(() => {
    if (!filterCols.wyLeague) return new Set();
    const s = new Set();
    for (const p of seasonMinutesPool) if (p.__wyLeague) s.add(leagueToRegion(normWyLeague(p.__wyLeague)));
    return s;
  }, [seasonMinutesPool, filterCols.wyLeague]);
  const presetsWithData = useMemo(() => {
    if (!filterCols.wyLeague) return new Set();
    const wyLeagues = new Set();
    for (const p of seasonMinutesPool) if (p.__wyLeague) wyLeagues.add(normWyLeague(p.__wyLeague));
    const s = new Set();
    for (const name of Object.keys(PRESET_LEAGUES)) if ([...wyLeagues].some(l => PRESET_LEAGUES[name].has(l))) s.add(name);
    return s;
  }, [seasonMinutesPool, filterCols.wyLeague]);
  // Narrowed by Season/Min minutes (has-data) and the active Band/Region/Preset
  // filters, so the League picker only offers leagues actually reachable right now.
  const availableLeagues = useMemo(() => {
    if (!parsed || !filterCols.league) return [];
    const pool = filterCols.wyLeague && (activeBands.size || activeRegions.size || activePresets.size)
      ? seasonMinutesPool.filter(p => bandOk(p) && regionOk(p) && presetOk(p)) : seasonMinutesPool;
    return [...new Set(pool.map(p => p.__league).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }, [parsed, filterCols.league, filterCols.wyLeague, seasonMinutesPool, activeBands, activeRegions, activePresets, bandOk, regionOk, presetOk]);
  const availableTeams = useMemo(() => {
    if (!parsed || !filterCols.team) return [];
    const pool = selLeagues.size && filterCols.league ? parsed.items.filter(p => selLeagues.has(p.__league)) : parsed.items;
    return [...new Set(pool.map(p => p.__team).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }, [parsed, filterCols.team, filterCols.league, selLeagues]);
  // Narrowing the league selection can leave a selected team no longer on offer.
  useEffect(() => {
    if (!selTeams.size) return;
    const avail = new Set(availableTeams);
    setSelTeams(prev => { const next = new Set([...prev].filter(t => avail.has(t))); return next.size === prev.size ? prev : next; });
  }, [availableTeams]);
  // Same for a selected league that a Season/Band/Region/Preset change just made unreachable.
  useEffect(() => {
    if (!selLeagues.size) return;
    const avail = new Set(availableLeagues);
    setSelLeagues(prev => { const next = new Set([...prev].filter(l => avail.has(l))); return next.size === prev.size ? prev : next; });
  }, [availableLeagues]);

  const filteredItems = useMemo(() => {
    if (!parsed) return [];
    const minAge = ageMin === '' ? null : Number(ageMin), maxAge = ageMax === '' ? null : Number(ageMax);
    return parsed.items.filter(p => {
      if (filterCols.season && selSeasons.size && !selSeasons.has(p.__season)) return false;
      if (filterCols.league && selLeagues.size && !selLeagues.has(p.__league)) return false;
      if (filterCols.team && selTeams.size && !selTeams.has(p.__team)) return false;
      if (filterCols.posGroup && selPosGroups.size && !selPosGroups.has(p.__posGroup)) return false;
      if (filterCols.age && minAge != null && !(p.__age != null && p.__age >= minAge)) return false;
      if (filterCols.age && maxAge != null && !(p.__age != null && p.__age <= maxAge)) return false;
      if (filterCols.minutes && minMinutesNum != null && !(p.__minutes != null && p.__minutes >= minMinutesNum)) return false;
      if (filterCols.wyLeague && !bandOk(p)) return false;
      if (filterCols.wyLeague && !regionOk(p)) return false;
      if (filterCols.wyLeague && !presetOk(p)) return false;
      return true;
    });
  }, [parsed, filterCols, selSeasons, selLeagues, selTeams, selPosGroups, ageMin, ageMax, minMinutesNum, bandOk, regionOk, presetOk]);

  // ── Badges by team name ────────────────────────────────────────────────
  const [badgeFixes, setBadgeFixes] = useState(readBadgeFixes); // manual fixes, saved in this browser
  const [badgePanel, setBadgePanel] = useState(false);
  const [fixing, setFixing] = useState(null); // name whose picker is open
  const setFix = useCallback((name, v) => setBadgeFixes(prev => {
    const next = { ...prev };
    if (v === undefined) delete next[fixKey(name)]; else next[fixKey(name)] = v;
    writeBadgeFixes(next);
    return next;
  }), []);
  const badgeMatches = useMemo(() => {
    if (!parsed || !parsed.labelCol) return null;
    const names = [...new Set(filteredItems.map(p => p.__label))];
    // Past MAX_NAMES_FOR_FUZZY_MATCH, only the cheap checks run — see matchTeamName's
    // `skipFuzzy` and the comment on the constant above.
    const skipFuzzy = names.length > MAX_NAMES_FOR_FUZZY_MATCH;
    const byName = new Map();
    for (const name of names) {
      const fix = badgeFixes[fixKey(name)];
      if (fix) byName.set(name, fix.none ? { url: null, how: 'manual', manualNone: true } : { url: fix.url, key: fix.team, how: 'manual' });
      else byName.set(name, matchTeamName(name, { skipFuzzy }) || { url: null });
    }
    const matched = names.filter(n => byName.get(n).url).length;
    const autoMatched = names.filter(n => byName.get(n).url && byName.get(n).how !== 'manual').length;
    const looksLikeTeams = autoMatched >= Math.min(MIN_BADGE_MATCHES, names.length) && autoMatched / names.length >= MIN_BADGE_SHARE;
    return { names, byName, matched, looksLikeTeams };
  }, [parsed, filteredItems, badgeFixes]);
  const badgeOf = useMemo(() => (badgeMatches && (badgeMatches.looksLikeTeams || (Object.keys(badgeFixes).length > 0 && badgeMatches.matched > 0))
    ? p => badgeMatches.byName.get(p.__label)?.url || null : null), [badgeMatches, badgeFixes]);

  const [defaultX, defaultY] = useMemo(() => {
    if (!parsed) return [null, null];
    return [parsed.numericCols[0].key, parsed.numericCols[1].key];
  }, [parsed]);

  // ── Player breakdown panel (click a dot, or pick from "Highlight a player") ──
  const [selectedPlayer, setSelectedPlayer] = useState(null); // the clicked row, or null when closed
  const [cohortScope, setCohortScope] = useState('league'); // 'league' | 'all'
  // "Same position / All outfield" (item 2) — orthogonal to cohortScope/
  // compareLeagues: every place below that matches selectedPlayer's own
  // __posGroup instead counts every non-GK row when this is 'all'.
  const [posScope, setPosScope] = useState('same'); // 'same' | 'all'
  // Multi-select "compare against other leagues" — when non-empty, overrides
  // cohortScope entirely: the breakdown pool becomes exactly these league(s)
  // (same position+season+minutes filters still apply), one flat group, not
  // further split by league. Empty = normal League/All leagues behaviour.
  const [compareLeagues, setCompareLeagues] = useState(() => new Set());
  // Tracks which (if any) one-click preset produced compareLeagues, purely
  // for the cohortLine/PNG text ("vs Top 5 Leagues" reads better than
  // listing all 5) — the multi-select itself always sets this to 'custom'.
  const [comparePreset, setComparePreset] = useState('own');
  // Benchmark overlay leagues (dashed radar arcs / bar ticks) — independent
  // of compareLeagues: which pool the player is shown against vs which other
  // leagues' own averages get drawn as reference lines on top of it.
  const [benchmarkLeagues, setBenchmarkLeagues] = useState(() => new Set());
  // Live breakdown panel only — the PNG export always draws the radar
  // (exportPhysicalCard's own layout), this just changes what's on screen.
  const [chartView, setChartView] = useState('radar'); // 'radar' | 'bars'
  // Comparison radar: a second player, same Position group + Season as
  // selectedPlayer (enforced in compareSuggestions) so it can read off the
  // exact same `cohort.pp`/`athleticRankPool` below — one shared pool, so
  // both players' numbers are directly comparable and never drift from a
  // second, separately-built cohort. Cleared whenever selectedPlayer changes,
  // since that's what the shared pool is scoped to.
  const [comparePlayer, setComparePlayer] = useState(null);
  const [compareQuery, setCompareQuery] = useState('');
  useEffect(() => { setComparePlayer(null); setCompareQuery(''); }, [selectedPlayer]);
  const openBreakdown = useCallback(p => setSelectedPlayer(p), []);

  // The exact physical metrics the panel shows, in order — whichever of them exist
  // in this upload (matched case-insensitively against the numeric columns).
  const breakdownFields = useMemo(() => (!parsed ? [] :
    BREAKDOWN_METRICS.map(name => parsed.numericCols.find(c => normHeader(c.key) === normHeader(name))).filter(Boolean)), [parsed]);

  // Athletic grade needs ALL 7 weighted metrics present as real columns in this
  // upload (not just whichever ones happen to exist) — resolved once, in the
  // fixed ATHLETIC_GRADE_METRIC_NAMES order, so weight[i] always lines up with key[i].
  const athleticWeightCols = useMemo(() => {
    if (!parsed) return null;
    const cols = ATHLETIC_GRADE_METRIC_NAMES.map(name => parsed.numericCols.find(c => normHeader(c.key) === normHeader(name)));
    return cols.every(Boolean) ? cols.map(c => c.key) : null;
  }, [parsed]);
  // Scatter-wide percentile pool for the Athletic grade axis/colour field: every
  // row's own (Position group, Season, League) cohort, computed once in a single
  // pass (percentilePool groups internally) rather than per point. Grading needs a
  // real minutes column to enforce the 900+ minimum, so this is null without one.
  const athleticGradePP = useMemo(() => {
    if (!parsed || !athleticWeightCols || !filterCols.minutes) return null;
    const pool = parsed.items.filter(p => minMinutesNum == null || (p.__minutes != null && p.__minutes >= minMinutesNum));
    return percentilePool(pool, p => `${p.__posGroup || ''}||${p.__season || ''}||${filterCols.league ? (p.__league || '') : ''}`);
  }, [parsed, filterCols.minutes, filterCols.league, minMinutesNum, athleticWeightCols]);
  // Ranking cohort for the scatter field: same (Position group, Season, League) key,
  // but restricted to the MIN_PHYSICAL_MINUTES+, non-GK rows the composite is
  // re-ranked against — see athleticGradeOf's comment for why this second pool exists.
  const athleticRankPP = useMemo(() => {
    if (!parsed || !athleticWeightCols || !filterCols.minutes) return null;
    const pool = parsed.items.filter(p => p.__posGroup !== 'GK' && p.__minutes != null && p.__minutes >= MIN_PHYSICAL_MINUTES);
    return percentilePool(pool, p => `${p.__posGroup || ''}||${p.__season || ''}||${filterCols.league ? (p.__league || '') : ''}`);
  }, [parsed, filterCols.minutes, filterCols.league, athleticWeightCols]);

  // Percentile pool for the selected player: same Position group + Season, meeting
  // the Minimum minutes filter — reuses percentilePool (same mid-rank method/colour
  // scale as every other percentile bar in the app), scoped to their own league
  // unless "All leagues" is chosen.
  const cohort = useMemo(() => {
    if (!selectedPlayer || !parsed) return null;
    let pool = parsed.items.filter(p =>
      (posScope === 'all' ? p.__posGroup !== 'GK' : (!filterCols.posGroup || p.__posGroup === selectedPlayer.__posGroup)) &&
      (!filterCols.season || p.__season === selectedPlayer.__season) &&
      (!filterCols.minutes || minMinutesNum == null || (p.__minutes != null && p.__minutes >= minMinutesNum)));
    if (compareLeagues.size) {
      pool = pool.filter(p => compareLeagues.has(p.__league));
      return { pp: percentilePool(pool, null), size: pool.length, activeItems: pool };
    }
    const byLeague = cohortScope === 'league' && !!filterCols.league;
    const pp = percentilePool(pool, byLeague ? (p => p.__league) : null);
    const activeItems = byLeague ? pool.filter(p => p.__league === selectedPlayer.__league) : pool;
    return { pp, size: activeItems.length, activeItems };
  }, [selectedPlayer, parsed, filterCols, cohortScope, minMinutesNum, compareLeagues, posScope]);

  // Ranking cohort for the panel/export grade — same shape as athleticRankPP
  // above, but scoped to the selected player's own Position group/Season and
  // respecting the League/All leagues toggle, same as `cohort` itself.
  const athleticRankPool = useMemo(() => {
    if (!selectedPlayer || !parsed || !athleticWeightCols) return null;
    let pool = parsed.items.filter(p =>
      p.__posGroup !== 'GK' &&
      (posScope === 'all' || !filterCols.posGroup || p.__posGroup === selectedPlayer.__posGroup) &&
      (!filterCols.season || p.__season === selectedPlayer.__season) &&
      p.__minutes != null && p.__minutes >= MIN_PHYSICAL_MINUTES);
    if (compareLeagues.size) {
      pool = pool.filter(p => compareLeagues.has(p.__league));
      return percentilePool(pool, null);
    }
    const byLeague = cohortScope === 'league' && !!filterCols.league;
    return percentilePool(pool, byLeague ? (p => p.__league) : null);
  }, [selectedPlayer, parsed, filterCols, cohortScope, athleticWeightCols, compareLeagues, posScope]);

  // Panel/export grade: same cohort as the bars/radar above (respects League/All
  // leagues). The scatter's own axis field (in buildFields) uses athleticGradePP/
  // athleticRankPP instead, which are always League-scoped per point.
  const athleticGrade = useMemo(() => (selectedPlayer && cohort && athleticRankPool
    ? athleticGradeOf(selectedPlayer, cohort.pp, athleticRankPool, athleticWeightCols) : null),
    [selectedPlayer, cohort, athleticRankPool, athleticWeightCols]);
  // Running archetype: same cohort as the grade/radar (cohort.pp, League/All
  // leagues respected), but unweighted and never re-ranked — see archetypeOf.
  const archetype = useMemo(() => (selectedPlayer && cohort
    ? archetypeOf(selectedPlayer, cohort.pp, athleticWeightCols) : null),
    [selectedPlayer, cohort, athleticWeightCols]);

  // "vs 74 Championship FBs, 2026-27" — shared by the live panel and the exported card.
  const cohortLine = useMemo(() => {
    if (!selectedPlayer || !cohort) return '';
    const seasonWord = selectedPlayer.__season ? `, ${selectedPlayer.__season}` : '';
    const posWord = posScope === 'all' ? 'outfield players' : (selectedPlayer.__posGroup ? `${selectedPlayer.__posGroup}s` : 'rows');
    if (compareLeagues.size) {
      const leagueWord = comparePreset === 'top5' ? 'Top 5 Leagues' : comparePreset === 'top9' ? 'Top 9 Europe' : comparePreset === 'all' ? 'All leagues' : [...compareLeagues].sort().join(', ');
      return `vs ${cohort.size} ${leagueWord} ${posWord}${seasonWord}`;
    }
    const leagueWord = cohortScope === 'league' && filterCols.league ? `${leagueShort(selectedPlayer.__league)} ` : '';
    const allLeaguesNote = cohortScope === 'all' && filterCols.league ? ' (all leagues)' : '';
    return `vs ${cohort.size} ${leagueWord}${posWord}${allLeaguesNote}${seasonWord}`;
  }, [selectedPlayer, cohort, cohortScope, filterCols.league, compareLeagues, comparePreset, posScope]);

  // Radar rows for the breakdown panel: [label, percentile] — plain metric names,
  // no percentile on the wedge itself (the bars below carry the numbers). Same
  // cohort as the bars, so the League/All-leagues toggle moves both.
  const radarRows = useMemo(() => {
    if (!selectedPlayer || !cohort) return [];
    return breakdownFields.map(c => {
      const pct = cohort.pp.make(c.key, p => p[c.key], false)(selectedPlayer);
      if (pct == null) return null;
      return [PHYSICAL_METRIC_LABEL[normHeader(c.key)] || c.key, pct];
    }).filter(Boolean);
  }, [selectedPlayer, cohort, breakdownFields]);
  // Same filter as radarRows above, kept in lockstep by construction (not by
  // sharing the array) so benchmark values line up index-for-index with
  // whatever rows actually rendered — a metric radarRows drops (null
  // percentile for this player) must drop here too, or benchmark[i] would
  // point at the wrong spoke.
  const radarRowKeys = useMemo(() => {
    if (!selectedPlayer || !cohort) return [];
    return breakdownFields.filter(c => cohort.pp.make(c.key, p => p[c.key], false)(selectedPlayer) != null).map(c => c.key);
  }, [selectedPlayer, cohort, breakdownFields]);
  // Raw per-metric values for cohort.activeItems — what a benchmark league's
  // average gets ranked against, same CSV-column keys breakdownFields/
  // radarRows already use.
  const cohortRaw = useMemo(() => {
    const raw = {};
    if (!cohort || !cohort.activeItems || !breakdownFields.length) return raw;
    for (const c of breakdownFields) raw[c.key] = cohort.activeItems.map(p => p[c.key]).filter(v => v != null);
    return raw;
  }, [cohort, breakdownFields]);
  // A benchmark league's own average for one metric, computed straight from
  // this upload (same Position group + Season as selectedPlayer) — Custom
  // Scatter is self-contained from whatever CSV was uploaded, no physicalData
  // dependency, unlike PlayerCard's/manual entry's physical.json-backed version.
  const customLeagueAvgFn = useCallback((league, key) => {
    if (!selectedPlayer || !parsed) return null;
    const vals = parsed.items.filter(p => p.__league === league &&
      (posScope === 'all' ? p.__posGroup !== 'GK' : (!filterCols.posGroup || p.__posGroup === selectedPlayer.__posGroup)) &&
      (!filterCols.season || p.__season === selectedPlayer.__season) && p[key] != null).map(p => p[key]);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }, [selectedPlayer, parsed, filterCols, posScope]);
  const cohortBenchmarks = useMemo(() => {
    if (!cohort) return [];
    return buildBenchmarkOverlays(benchmarkLeagues, radarRowKeys, cohortRaw, customLeagueAvgFn);
  }, [cohort, benchmarkLeagues, radarRowKeys, cohortRaw, customLeagueAvgFn]);
  // True when every shown metric is a per-90 figure except the two that aren't
  // (Top speed, High intensity %) — drives the small note under the radar.
  const hasPer90Note = useMemo(() => breakdownFields.some(c => !NO_PER90_NOTE.has(normHeader(c.key))), [breakdownFields]);

  // Comparison radar (item 7): candidates restricted to selectedPlayer's own
  // Position group + Season, so compareRadarRows below can reuse `cohort.pp`/
  // `athleticRankPool` as-is rather than building a second cohort.
  const compareSuggestions = useMemo(() => {
    if (!selectedPlayer || !parsed || !compareQuery.trim()) return [];
    const q = compareQuery.trim().toLowerCase();
    return parsed.items.filter(p =>
      p !== selectedPlayer &&
      (posScope === 'all' ? p.__posGroup !== 'GK' : p.__posGroup === selectedPlayer.__posGroup) &&
      p.__season === selectedPlayer.__season &&
      (String(p.__label || '').toLowerCase().includes(q) || String(p.__team || '').toLowerCase().includes(q))
    ).slice(0, 8);
  }, [selectedPlayer, parsed, compareQuery, posScope]);
  const compareRadarRows = useMemo(() => {
    if (!comparePlayer || !cohort) return [];
    return breakdownFields.map(c => {
      const pct = cohort.pp.make(c.key, p => p[c.key], false)(comparePlayer);
      if (pct == null) return null;
      return [PHYSICAL_METRIC_LABEL[normHeader(c.key)] || c.key, pct];
    }).filter(Boolean);
  }, [comparePlayer, cohort, breakdownFields]);
  const compareAthleticGrade = useMemo(() => (comparePlayer && cohort && athleticRankPool
    ? athleticGradeOf(comparePlayer, cohort.pp, athleticRankPool, athleticWeightCols) : null),
    [comparePlayer, cohort, athleticRankPool, athleticWeightCols]);
  const compareArchetype = useMemo(() => (comparePlayer && cohort
    ? archetypeOf(comparePlayer, cohort.pp, athleticWeightCols) : null),
    [comparePlayer, cohort, athleticWeightCols]);

  // Photo via the "Wyscout player"/"Wyscout team" columns (same safe_filename
  // convention photoUrl already ports from the pipeline) — falls back to the
  // Sofascore name/team if those columns are missing, same as the crest/logo below.
  const headerPhotoUrl = useMemo(() => (selectedPlayer
    ? photoUrl(selectedPlayer.__wyPlayer || selectedPlayer.__label, selectedPlayer.__wyTeam || selectedPlayer.__team) : null), [selectedPlayer]);
  const headerCrestUrl = useMemo(() => (selectedPlayer ? (teamCrest(selectedPlayer.__wyTeam || selectedPlayer.__team) || '') : ''), [selectedPlayer]);
  const headerLeagueLogoUrl = useMemo(() => (selectedPlayer && selectedPlayer.__wyLeague
    ? (leagueLogo(normWyLeague(selectedPlayer.__wyLeague)) || '') : ''), [selectedPlayer]);

  // Export radar geometry — shared by the full card and the standalone radar so
  // they match exactly. Fixed radius/gap/font per the card's exact spec, not the
  // auto-fit formula (this is an explicit design, not "whatever fits").
  const EXPORT_RADIUS = 330, EXPORT_LABEL_GAP = 18, EXPORT_FONT = 22;
  const CARD_W = 1080, CARD_H = 1350, CARD_PAD = 56;

  const [radarBusy, setRadarBusy] = useState(false);
  const exportRadarPng = useCallback(async () => {
    if (!selectedPlayer || !radarRows.length) return;
    setRadarBusy(true);
    try {
      await exportPhysicalCard({
        label: selectedPlayer.__label, team: selectedPlayer.__team, league: selectedPlayer.__league, season: selectedPlayer.__season,
        position: selectedPlayer.__position, age: selectedPlayer.__age, minutes: selectedPlayer.__minutes,
        athleticGrade, archetypeName: archetype?.name, radarRows, cohortLine, hasPer90Note, benchmarks: cohortBenchmarks,
        headerPhotoUrl, headerCrestUrl, headerLeagueLogoUrl,
      });
    } finally { setRadarBusy(false); }
  }, [selectedPlayer, radarRows, cohortLine, athleticGrade, archetype, hasPer90Note, cohortBenchmarks, headerPhotoUrl, headerCrestUrl, headerLeagueLogoUrl]);

  // Radar only: same radius/label sizing as the full card, on a square 1080x1080
  // canvas, centred, with no header/grade/cohort/footer.
  const [radarOnlyBusy, setRadarOnlyBusy] = useState(false);
  const exportRadarOnlyPng = useCallback(async () => {
    if (!selectedPlayer || !radarRows.length) return;
    setRadarOnlyBusy(true);
    try {
      await ensureMontserratEmbedded();
      const size = 1080;
      const radarSvg = radarRowsSvg(size, size, radarRows, { wrapLabels: true, radius: EXPORT_RADIUS, labelGap: EXPORT_LABEL_GAP, fontSize: EXPORT_FONT, benchmarks: cohortBenchmarks });
      const legendHtml = cohortBenchmarks.length ? `<div style="position:absolute;left:0;bottom:16px;width:100%;display:flex;gap:16px;justify-content:center;flex-wrap:wrap">
        ${cohortBenchmarks.map(bm => `<div style="display:flex;align-items:center;gap:6px;font-size:16px;color:#94a3b8;font-family:Montserrat,sans-serif"><div style="width:20px;height:3px;background:${bm.color}"></div>${esc(leagueLabel(bm.league))} avg</div>`).join('')}
      </div>` : '';
      const el = document.createElement('div');
      el.setAttribute('style', `width:${size}px;height:${size}px;box-sizing:border-box;background:#09111e;position:fixed;left:-10000px;top:0`);
      el.innerHTML = `<div style="position:relative;width:${size}px;height:${size}px">${radarSvg}${legendHtml}</div>`;
      document.body.appendChild(el);
      try {
        const { toPng } = await import('html-to-image');
        const opts = { width: size, height: size, pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, style: { position: 'static', left: '0', top: '0' } };
        await toPng(el, opts);
        const dataUrl = await toPng(el, opts);
        const slug = s => String(s).replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
        if (dataUrl) await deliverPng(dataUrl, `physical_radar_${slug(selectedPlayer.__label)}_${slug(selectedPlayer.__season || '')}.png`);
      } finally { el.remove(); }
    } finally { setRadarOnlyBusy(false); }
  }, [selectedPlayer, radarRows, cohortBenchmarks]);

  // Comparison radar PNG: two of the same dial, same labels/order (both read
  // breakdownFields), side by side on one canvas — "overlaid" reads as one
  // wedge hiding the other with this solid-fill wedge style, so side-by-side
  // is the one that's actually legible (the two-player ask explicitly allows it).
  const [compareBusy, setCompareBusy] = useState(false);
  const exportComparisonPng = useCallback(async () => {
    if (!selectedPlayer || !comparePlayer || !radarRows.length || !compareRadarRows.length) return;
    setCompareBusy(true);
    try {
      await ensureMontserratEmbedded();
      const legendH = cohortBenchmarks.length ? 50 : 0;
      const panelW = 560, panelH = 700, W = panelW * 2, H = panelH + legendH;
      const panel = (label, grade, archName, rows) => `
        <div style="position:relative;width:${panelW}px;height:${panelH}px;box-sizing:border-box;">
          <div style="text-align:center;padding-top:18px;font-family:Montserrat,sans-serif;">
            <div style="font-size:24px;font-weight:800;color:#f3f5f7;">${label}</div>
            <div style="font-size:15px;font-weight:600;color:${gradeColor(grade)};margin-top:4px;">Grade ${grade ?? '—'} · ${archName || ''}</div>
          </div>
          <div style="position:absolute;left:0;top:70px;width:${panelW}px;height:${panelH - 70}px;">
            ${radarRowsSvg(panelW, panelH - 70, rows, { wrapLabels: true, radius: 190, labelGap: 12, fontSize: 14, benchmarks: cohortBenchmarks })}
          </div>
        </div>`;
      const legend = legendH ? `<div style="position:absolute;left:0;bottom:0;width:${W}px;height:${legendH}px;display:flex;gap:18px;align-items:center;justify-content:center;flex-wrap:wrap;font-family:Montserrat,sans-serif;">
        ${cohortBenchmarks.map(bm => `<div style="display:flex;align-items:center;gap:6px;font-size:15px;color:#94a3b8;"><div style="width:20px;height:3px;background:${bm.color}"></div>${esc(leagueLabel(bm.league))} avg</div>`).join('')}
      </div>` : '';
      const el = document.createElement('div');
      el.setAttribute('style', `width:${W}px;height:${H}px;box-sizing:border-box;background:#09111e;position:fixed;left:-10000px;top:0;`);
      el.innerHTML = `<div style="display:flex;">` + panel(selectedPlayer.__label, athleticGrade, archetype?.name, radarRows)
        + `<div style="width:1px;background:#1e2d45;"></div>`
        + panel(comparePlayer.__label, compareAthleticGrade, compareArchetype?.name, compareRadarRows) + `</div>${legend}`;
      document.body.appendChild(el);
      try {
        const { toPng } = await import('html-to-image');
        const opts = { width: W, height: H, pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, style: { position: 'static', left: '0', top: '0' } };
        await toPng(el, opts);
        const dataUrl = await toPng(el, opts);
        const slug = s => String(s).replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
        if (dataUrl) await deliverPng(dataUrl, `physical_compare_${slug(selectedPlayer.__label)}_vs_${slug(comparePlayer.__label)}.png`);
      } finally { el.remove(); }
    } finally { setCompareBusy(false); }
  }, [selectedPlayer, comparePlayer, radarRows, compareRadarRows, athleticGrade, archetype, compareAthleticGrade, compareArchetype, cohortBenchmarks]);

  const buildFields = useCallback(() => {
    if (!parsed) return [];
    const fields = parsed.numericCols.map(c => {
      const label = labelOverrides[c.key]?.trim() || c.key;
      const inverted = invertCols.has(c.key);
      // Inverting mirrors the plotted value (so "better" sits up/right), but
      // fmt always converts back to the true value for ticks/tooltips/medians
      // — the axis never shows the mirrored number, only the real one.
      const toTrue = v => (inverted ? -v : v);
      const needsFmt = c.isPercent || inverted;
      return {
        key: c.key, group: 'CSV columns', label, short: label, neutral: true,
        get: p => { const v = p[c.key]; return v == null ? null : (inverted ? -v : v); },
        // Tells the engine's median/quadrant label wording that "up on this
        // axis" is the mirrored value, not the real one — otherwise an
        // inverted axis gets an auto-generated "High X" label sitting on top
        // of the lowest real values.
        ...(inverted ? { invertedDirection: true, lowerBetter: true } : {}),
        ...(needsFmt ? { fmt: v => { const real = toTrue(v); return c.isPercent ? `${real.toFixed(2)}%` : (Number.isInteger(real) ? String(real) : real.toFixed(2)); } } : {}),
      };
    });
    // Position-weighted Athletic grade — a plottable/colour-by field exactly like
    // any CSV column, scoped per point to its own (Position group, Season, League)
    // cohort via athleticGradePP/athleticRankPP. Only offered when every metric it
    // needs is present.
    if (athleticGradePP && athleticRankPP && athleticWeightCols) {
      fields.push({
        key: '__athleticGrade', group: 'CSV columns', label: 'Athletic grade', short: 'Athletic grade', neutral: true,
        get: p => athleticGradeOf(p, athleticGradePP, athleticRankPP, athleticWeightCols),
      });
    }
    return fields;
  }, [parsed, labelOverrides, invertCols, athleticGradePP, athleticRankPP, athleticWeightCols]);

  const sel = { background:'#0d1220', border:'1px solid #1e2d45', borderRadius:5, color:'#e2e8f4', padding:'5px 6px', fontSize:11, outline:'none' };
  const btn = { padding:'6px 12px', borderRadius:5, border:'1px solid #1e2d45', background:'#0d1624', color:'#94a3b8', fontSize:10.5, fontWeight:600, cursor:'pointer' };
  const pillBtn = active => ({ ...btn, ...(active ? { borderColor:'#3b7de8', color:'#93c5fd' } : {}) });

  // ── Manual entry (item 6): type one player's raw physical numbers, pick
  // position + league(s) + season, and get the same grade/archetype/radar
  // vs a cohort built live from physicalData (cross-referenced against the
  // full roster for each candidate's league that season — physical.json
  // itself carries no league field). Independent of any CSV upload — this
  // is the one Custom Scatter feature that works with none loaded. ──
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPos, setManualPos] = useState('CM');
  const [manualSeason, setManualSeason] = useState(ALL_SEASONS[0]);
  const [manualLeagues, setManualLeagues] = useState(() => new Set()); // empty = every league
  const [manualComparePreset, setManualComparePreset] = useState('all');
  const [manualAllOutfield, setManualAllOutfield] = useState(false); // item 2: Same position (default) vs All outfield
  const [manualBenchmarkLeagues, setManualBenchmarkLeagues] = useState(() => new Set());
  const [manualLabel, setManualLabel] = useState('');
  const [manualVals, setManualVals] = useState({});
  const [manualChartView, setManualChartView] = useState('radar');
  const MANUAL_POS = ['CB', 'FB', 'CM', 'ATT', 'CF'];

  // Bracket-matched (item 8) — a calendar-year league ('2026') counts for the
  // split-year season picked here ('2026-27') and vice versa, same rule as
  // PlayerCard.js's physCompareOptions/physPool (constants.js's
  // SEASON_RECENCY_ORDER bare-year pairing). Each candidate's OWN matching
  // sh row (h.s) is what gets looked up in physical.json, not manualSeason
  // itself, since that candidate may file under a different exact label
  // within the same bracket.
  const manualBracket = useMemo(() => seasonBracket(manualSeason), [manualSeason]);
  const manualAvailableLeagues = useMemo(() => {
    if (!physicalData) return [];
    const set = new Set();
    for (const q of players || []) {
      if (manualAllOutfield ? q.roleKey === 'GK' : q.roleKey !== manualPos) continue;
      const h = (q.sh || []).find(x => seasonBracket(x.s) === manualBracket);
      if (h && h.l && physicalFor(physicalData, q.id, h.s)) set.add(h.l);
    }
    return [...set].sort();
  }, [players, physicalData, manualPos, manualBracket, manualAllOutfield]);

  // Pool items keyed exactly like ATHLETIC_GRADE_METRIC_NAMES (space-separated) —
  // physical.json's own fields are the same name with spaces swapped for
  // underscores, so athleticGradeOf/archetypeOf (built for CSV-upload rows) work
  // unmodified on this pool, no second implementation.
  const manualPool = useMemo(() => {
    if (!physicalData) return [];
    const items = [];
    for (const q of players || []) {
      if (manualAllOutfield ? q.roleKey === 'GK' : q.roleKey !== manualPos) continue;
      const h = (q.sh || []).find(x => seasonBracket(x.s) === manualBracket);
      if (!h || !h.l) continue;
      if (manualLeagues.size && !manualLeagues.has(h.l)) continue;
      const rec = physicalFor(physicalData, q.id, h.s);
      if (!rec) continue;
      const item = { __posGroup: manualPos, __minutes: rec.minutes };
      for (const name of ATHLETIC_GRADE_METRIC_NAMES) item[name] = rec[name.replace(/ /g, '_')];
      items.push(item);
    }
    return items;
  }, [players, physicalData, manualPos, manualBracket, manualLeagues, manualAllOutfield]);

  const manualItem = useMemo(() => {
    const item = { __posGroup: manualPos, __minutes: MIN_PHYSICAL_MINUTES };
    for (const name of ATHLETIC_GRADE_METRIC_NAMES) {
      const raw = manualVals[name];
      const n = raw === '' || raw == null ? null : Number(raw);
      item[name] = Number.isFinite(n) ? n : null;
    }
    return item;
  }, [manualVals, manualPos]);

  const manualResult = useMemo(() => {
    if (!manualPool.length) return null;
    if (ATHLETIC_GRADE_METRIC_NAMES.some(name => manualItem[name] == null)) return null;
    const pp = percentilePool([...manualPool, manualItem], null);
    const grade = athleticGradeOf(manualItem, pp, pp, ATHLETIC_GRADE_METRIC_NAMES);
    const archetype = archetypeOf(manualItem, pp, ATHLETIC_GRADE_METRIC_NAMES);
    // Display order follows BREAKDOWN_METRICS (Custom Scatter's original radar
    // order), not ATHLETIC_GRADE_METRIC_NAMES's grade-weight order — manual
    // entry only ever collects the 7 grade metrics, so the one extra entry
    // BREAKDOWN_METRICS has (High intensity m p90) is skipped here.
    const rows = BREAKDOWN_METRICS.filter(name => name !== 'High intensity m p90').map(name => {
      const pct = pp.make(name, q => q[name], false)(manualItem);
      return pct == null ? null : [PHYSICAL_METRIC_LABEL[normHeader(name)] || name, pct];
    }).filter(Boolean);
    return { grade, archetype, rows, poolSize: manualPool.length };
  }, [manualPool, manualItem]);
  // Raw pool for the benchmark overlay — manualPool's own items are already
  // keyed by the spaced ATHLETIC_GRADE_METRIC_NAMES/BREAKDOWN_METRICS names
  // (not underscored), which physicalLeagueAvgFn's key.replace(/_/g,' ') is a
  // harmless no-op for, so the same shared helper works unmodified.
  const manualMetricKeys = useMemo(() => BREAKDOWN_METRICS.filter(name => name !== 'High intensity m p90'), []);
  const manualPoolRaw = useMemo(() => {
    const raw = {};
    for (const name of manualMetricKeys) raw[name] = manualPool.map(item => item[name]).filter(v => v != null);
    return raw;
  }, [manualPool, manualMetricKeys]);
  const manualBenchmarks = useMemo(() => {
    if (!manualResult) return [];
    return buildBenchmarkOverlays(manualBenchmarkLeagues, manualMetricKeys, manualPoolRaw, physicalLeagueAvgFn(physicalData, manualSeason, manualPos));
  }, [manualResult, manualBenchmarkLeagues, manualMetricKeys, manualPoolRaw, physicalData, manualSeason, manualPos]);

  const [manualBusy, setManualBusy] = useState(false);
  const exportManualPng = useCallback(async () => {
    if (!manualResult || !manualResult.rows.length) return;
    setManualBusy(true);
    try {
      await ensureMontserratEmbedded();
      const legendH = manualBenchmarks.length ? 50 : 0;
      const size = 1080, headerH = 140;
      const label = manualLabel.trim() || 'Manual entry';
      const leagueWord = manualComparePreset === 'top5' ? 'Top 5 Leagues' : manualComparePreset === 'top9' ? 'Top 9 Europe' : manualComparePreset === 'all' ? 'all leagues' : [...manualLeagues].sort().join(', ');
      const svg = radarRowsSvg(size, size - headerH - legendH, manualResult.rows, { wrapLabels: true, radius: 300, labelGap: 16, fontSize: 20, benchmarks: manualBenchmarks });
      const legend = legendH ? `<div style="display:flex;gap:16px;justify-content:center;flex-wrap:wrap;margin-top:6px;">
        ${manualBenchmarks.map(bm => `<div style="display:flex;align-items:center;gap:6px;font-size:16px;color:#94a3b8;"><div style="width:20px;height:3px;background:${bm.color}"></div>${esc(leagueLabel(bm.league))} avg</div>`).join('')}
      </div>` : '';
      const el = document.createElement('div');
      el.setAttribute('style', `width:${size}px;height:${size}px;box-sizing:border-box;background:#09111e;position:fixed;left:-10000px;top:0;font-family:Montserrat,sans-serif;`);
      el.innerHTML = `
        <div style="text-align:center;padding-top:20px;">
          <div style="font-size:26px;font-weight:800;color:#f3f5f7;">${label}</div>
          <div style="font-size:15px;font-weight:600;color:${gradeColor(manualResult.grade)};margin-top:4px;">Grade ${manualResult.grade ?? '—'} · ${manualResult.archetype?.name || ''}</div>
          <div style="font-size:12px;color:#64748b;margin-top:2px;">vs ${manualResult.poolSize} ${manualAllOutfield ? 'outfield players' : manualPos} · ${leagueWord} · ${manualSeason} (manual entry)</div>
        </div>
        <div style="position:relative;width:${size}px;height:${size - headerH - legendH}px;">${svg}</div>
        ${legend}`;
      document.body.appendChild(el);
      try {
        const { toPng } = await import('html-to-image');
        const opts = { width: size, height: size, pixelRatio: 2, fontEmbedCSS: MONTSERRAT_EMBED_CSS, style: { position: 'static', left: '0', top: '0' } };
        await toPng(el, opts);
        const dataUrl = await toPng(el, opts);
        const slug = s => String(s).replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
        if (dataUrl) await deliverPng(dataUrl, `physical_manual_${slug(label)}.png`);
      } finally { el.remove(); }
    } finally { setManualBusy(false); }
  }, [manualResult, manualLabel, manualLeagues, manualComparePreset, manualPos, manualSeason, manualBenchmarks, manualAllOutfield]);

  const manualToggleBtn = (
    <button style={{ ...btn, ...(manualOpen ? { borderColor:'#3b7de8', color:'#93c5fd' } : {}) }} onClick={() => setManualOpen(v => !v)}>
      ⌨ Manual entry{manualOpen ? ' ▴' : ' ▾'}
    </button>
  );
  const manualPanel = !manualOpen ? null : (
    <div style={{ border:'1px solid #1e2d45', borderRadius:8, padding:12, margin:'10px 16px', background:'#0d1624' }}>
      <div style={{ fontSize:11, color:'#94a3b8', marginBottom:8 }}>
        Type a player's physical numbers and pick a cohort — for the 1-2 players missing from physical.json. Grade/archetype/radar computed live, same formulas as the pipeline.
      </div>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginBottom:8 }}>
        <input value={manualLabel} onChange={e => setManualLabel(e.target.value)} placeholder="Player name (for the export)" style={{ ...sel, flex:'1 1 160px' }}/>
        <select value={manualPos} onChange={e => setManualPos(e.target.value)} style={{ ...sel, width:70 }}>
          {MANUAL_POS.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={manualSeason} onChange={e => setManualSeason(e.target.value)} style={{ ...sel, width:90 }}>
          {ALL_SEASONS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button style={pillBtn(manualComparePreset === 'all')} onClick={() => { setManualLeagues(new Set()); setManualComparePreset('all'); }}>All leagues</button>
        <button style={pillBtn(manualComparePreset === 'top5')} onClick={() => { setManualLeagues(new Set(TOP5_LEAGUES.filter(l => manualAvailableLeagues.includes(l)))); setManualComparePreset('top5'); }}>Top 5</button>
        <button style={pillBtn(manualComparePreset === 'top9')} onClick={() => { setManualLeagues(new Set(TOP9_EUROPE_LEAGUES.filter(l => manualAvailableLeagues.includes(l)))); setManualComparePreset('top9'); }}>Top 9 Europe</button>
        {manualAvailableLeagues.length > 0 && <FilterMultiSelect label="League(s)" options={manualAvailableLeagues} selected={manualLeagues} onChange={s => { setManualLeagues(s); setManualComparePreset('custom'); }} btn={btn}/>}
        <button style={pillBtn(!manualAllOutfield)} onClick={() => setManualAllOutfield(false)}>Same position</button>
        <button style={pillBtn(manualAllOutfield)} onClick={() => setManualAllOutfield(true)}>All outfield</button>
      </div>
      <div style={{ display:'flex', gap:6, alignItems:'center', marginBottom:10, flexWrap:'wrap' }}>
        <span style={{ fontSize:9.5, color:'#64748b' }}>Benchmark:</span>
        <button style={pillBtn(false)} onClick={() => setManualBenchmarkLeagues(new Set())}>None</button>
        <button style={pillBtn(false)} onClick={() => setManualBenchmarkLeagues(new Set(TOP5_LEAGUES.filter(l => manualAvailableLeagues.includes(l))))}>Top 5</button>
        <button style={pillBtn(false)} onClick={() => setManualBenchmarkLeagues(new Set(TOP9_EUROPE_LEAGUES.filter(l => manualAvailableLeagues.includes(l))))}>Top 9 Europe</button>
        <button style={pillBtn(false)} onClick={() => setManualBenchmarkLeagues(new Set(manualAvailableLeagues))}>All</button>
        {manualAvailableLeagues.length > 0 && <FilterMultiSelect label="league avg(s)" options={manualAvailableLeagues} selected={manualBenchmarkLeagues} onChange={setManualBenchmarkLeagues} btn={btn}/>}
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(130px, 1fr))', gap:8, marginBottom:10 }}>
        {ATHLETIC_GRADE_METRIC_NAMES.map(name => (
          <div key={name}>
            <div style={{ fontSize:9, color:'#64748b', marginBottom:2 }}>{PHYSICAL_METRIC_LABEL[normHeader(name)] || name}</div>
            <input type="number" value={manualVals[name] ?? ''} onChange={e => setManualVals(v => ({ ...v, [name]: e.target.value }))} style={{ ...sel, width:'100%', boxSizing:'border-box' }}/>
          </div>
        ))}
      </div>
      {!manualPool.length ? (
        <div style={{ fontSize:10.5, color:'#64748b' }}>No {manualPos} physical data for {manualSeason}{manualLeagues.size ? ` in ${[...manualLeagues].join(', ')}` : ''} yet — pick a different position/season/league.</div>
      ) : !manualResult ? (
        <div style={{ fontSize:10.5, color:'#64748b' }}>Fill in all 7 numbers to compute grade/archetype vs {manualPool.length} {manualPos}.</div>
      ) : (
        <>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:8 }}>
            <GradeBadge grade={manualResult.grade}/>
            <div>
              <div style={{ fontSize:13, fontWeight:700, color:'#e2e8f4' }}>{manualResult.archetype?.name || '—'}</div>
              <div style={{ fontSize:10, color:'#64748b' }}>vs {manualResult.poolSize} {manualAllOutfield ? 'outfield players' : manualPos} · {manualComparePreset === 'top5' ? 'Top 5 Leagues' : manualComparePreset === 'top9' ? 'Top 9 Europe' : manualComparePreset === 'all' ? 'all leagues' : [...manualLeagues].sort().join(', ')} · {manualSeason}</div>
            </div>
          </div>
          <div style={{ display:'flex', gap:6, justifyContent:'center', marginBottom:8 }}>
            <button style={pillBtn(manualChartView === 'radar')} onClick={() => setManualChartView('radar')}>Radar</button>
            <button style={pillBtn(manualChartView === 'bars')} onClick={() => setManualChartView('bars')}>Bars</button>
          </div>
          {manualChartView === 'radar'
            ? <div style={{ position:'relative', width:380, height:260, margin:'0 auto 10px' }}
                dangerouslySetInnerHTML={{ __html: radarRowsSvg(380, 260, manualResult.rows, { wrapLabels: true, radius: 95, labelGap: 10, fontSize: 12.5, benchmarks: manualBenchmarks }) }}/>
            : <div style={{ display:'flex', flexDirection:'column', gap:4, marginBottom:10 }}>
                {manualResult.rows.map(([label, pct], i) => <PctBar key={label} label={label} pct={pct} benchmarks={manualBenchmarks.map(bm => ({ color:bm.color, pct:bm.values[i] }))}/>)}
              </div>}
          {manualBenchmarks.length > 0 && (
            <div style={{ display:'flex', gap:10, flexWrap:'wrap', justifyContent:'center', marginBottom:8 }}>
              {manualBenchmarks.map(bm => (
                <div key={bm.league} style={{ display:'flex', alignItems:'center', gap:4, fontSize:9.5, color:'#94a3b8' }}>
                  <div style={{ width:14, height:2, background:bm.color }}/>{leagueLabel(bm.league)} avg
                </div>
              ))}
            </div>
          )}
          <button style={{ ...btn, width:'100%', opacity: manualBusy ? 0.6 : 1 }} disabled={manualBusy} onClick={exportManualPng}>
            {manualBusy ? 'Exporting…' : '⬇ Download PNG'}
          </button>
        </>
      )}
    </div>
  );

  if (scatterMode === 'board') {
    return <KeyTargetsBoard players={players} onBack={() => setScatterMode('scatter')} />;
  }
  if (scatterMode === 'summary') {
    return <ExecutiveSummary players={players} onBack={() => setScatterMode('scatter')} />;
  }
  if (scatterMode === 'review') {
    return <PositionReview players={players} onBack={() => setScatterMode('scatter')} />;
  }

  if (!parsed) {
    return (
      <div style={{ flex:1, overflow:'auto', padding:'24px 20px', display:'flex', flexDirection:'column', gap:16, maxWidth:620 }}>
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12 }}>
          <div>
            <div style={{ fontSize:16, fontWeight:700, color:'#f8fafc' }}>Custom Scatter</div>
            <div style={{ fontSize:11.5, color:'#94a3b8', marginTop:4 }}>
              Upload any CSV — a name/label column plus any number of numeric columns. Plotted as-is: no
              scoring, no tiers, nothing merged into real data. Your data isn't saved between visits (only badge fixes are, in this browser).
            </div>
          </div>
          <div style={{ display:'flex', gap:6, flexShrink:0 }}>
            <button style={btn} onClick={() => setScatterMode('board')}>📋 Key Targets Board</button>
            <button style={btn} onClick={() => setScatterMode('summary')}>📄 Executive Summary</button>
            <button style={btn} onClick={() => setScatterMode('review')}>📝 Position Review</button>
          </div>
        </div>
        {physicalData && <div>{manualToggleBtn}{manualPanel}</div>}
        <label style={{ ...btn, display:'inline-flex', alignItems:'center', gap:8, width:'fit-content', cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Reading…' : '⬆ Upload CSV file'}
          <input type="file" accept=".csv,text/csv" onChange={onFile} disabled={busy} style={{ display:'none' }}/>
        </label>
        <div style={{ fontSize:10, color:'#64748b' }}>— or paste CSV text —</div>
        <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} placeholder={'Team,Possession %,xG\nArsenal,61.4,2.1\n...'}
          rows={8} style={{ ...sel, fontFamily:'monospace', fontSize:11, resize:'vertical' }}/>
        <button style={{ ...btn, width:'fit-content', opacity: pasteText.trim() ? 1 : 0.5 }} disabled={!pasteText.trim() || busy} onClick={onPasteLoad}>Load pasted CSV</button>
        {error && <div style={{ fontSize:11.5, color:'#f87171', background:'#1a0e10', border:'1px solid #3a1a1e', borderRadius:6, padding:'8px 10px' }}>{error}</div>}
      </div>
    );
  }

  return (
    <div style={{ flex:1, overflow:'auto', display:'flex', flexDirection:'column' }}>
      <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 16px', borderBottom:'1px solid #1e2d45' }}>
        <span style={{ fontSize:11.5, color:'#e2e8f4', fontWeight:600 }}>Custom Scatter</span>
        <span style={{ fontSize:10.5, color:'#64748b' }}>{fileName} · {filteredItems.length} of {parsed.rowCount} rows · {parsed.numericCols.length} numeric columns</span>
        <button style={{ ...btn, ...(showColumnEditor ? { borderColor:'#3b7de8', color:'#93c5fd' } : {}) }} onClick={() => setShowColumnEditor(v => !v)}>✎ Edit columns</button>
        {physicalData && manualToggleBtn}
        <button style={{ ...btn, marginLeft:'auto' }} onClick={() => setScatterMode('board')}>📋 Key Targets Board</button>
        <button style={btn} onClick={() => setScatterMode('summary')}>📄 Executive Summary</button>
        <button style={btn} onClick={() => setScatterMode('review')}>📝 Position Review</button>
        <button style={btn} onClick={clear}>⬆ Upload a different file</button>
      </div>
      {manualPanel}
      {(filterCols.season || filterCols.league || filterCols.team || filterCols.posGroup || filterCols.age || filterCols.minutes || filterCols.wyLeague) && (
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:14, padding:'10px 16px', borderBottom:'1px solid #1e2d45' }}>
          {filterCols.season && availableSeasons.length > 0 && (
            <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Season</span>
              {availableSeasons.map(s => (
                <button key={s} style={pillBtn(selSeasons.has(s))}
                  onClick={() => setSelSeasons(prev => { const n = new Set(prev); n.has(s) ? n.delete(s) : n.add(s); return n; })}>{s}</button>
              ))}
            </div>
          )}
          {filterCols.wyLeague && LEAGUE_BANDS.some(b => bandsWithData.has(b)) && (
            <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Band</span>
              {LEAGUE_BANDS.filter(b => bandsWithData.has(b)).map(b => (
                <button key={b} style={pillBtn(activeBands.has(b))}
                  onClick={() => setActiveBands(prev => { const n = new Set(prev); n.has(b) ? n.delete(b) : n.add(b); return n; })}>Band {b}</button>
              ))}
            </div>
          )}
          {filterCols.wyLeague && LEAGUE_REGIONS.some(r => regionsWithData.has(r)) && (
            <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Region</span>
              {LEAGUE_REGIONS.filter(r => regionsWithData.has(r)).map(r => (
                <button key={r} style={pillBtn(activeRegions.has(r))}
                  onClick={() => setActiveRegions(prev => { const n = new Set(prev); n.has(r) ? n.delete(r) : n.add(r); return n; })}>{r}</button>
              ))}
            </div>
          )}
          {filterCols.wyLeague && presetsWithData.size > 0 && (
            <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Preset</span>
              {Object.keys(PRESET_LEAGUES).filter(name => presetsWithData.has(name)).map(name => (
                <button key={name} style={pillBtn(activePresets.has(name))}
                  onClick={() => setActivePresets(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n; })}>{name}</button>
              ))}
            </div>
          )}
          {filterCols.league && availableLeagues.length > 0 && <FilterMultiSelect label="League" options={availableLeagues} selected={selLeagues} onChange={setSelLeagues} btn={btn}/>}
          {filterCols.team && availableTeams.length > 0 && <FilterMultiSelect label="Team" options={availableTeams} selected={selTeams} onChange={setSelTeams} btn={btn}/>}
          {filterCols.posGroup && (
            <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Position group</span>
              {POSITION_GROUPS.map(g => (
                <button key={g} style={pillBtn(selPosGroups.has(g))}
                  onClick={() => setSelPosGroups(prev => { const n = new Set(prev); n.has(g) ? n.delete(g) : n.add(g); return n; })}>{g}</button>
              ))}
            </div>
          )}
          {filterCols.age && (
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Age</span>
              <input aria-label="Minimum age" type="number" value={ageMin} onChange={e => setAgeMin(e.target.value)} placeholder="min" style={{ ...sel, width:48, padding:'4px 6px' }}/>
              <span style={{ fontSize:10, color:'#64748b' }}>–</span>
              <input aria-label="Maximum age" type="number" value={ageMax} onChange={e => setAgeMax(e.target.value)} placeholder="max" style={{ ...sel, width:48, padding:'4px 6px' }}/>
            </div>
          )}
          {filterCols.minutes && (
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Min minutes</span>
              <input aria-label="Minimum minutes" type="number" value={minMinutes} onChange={e => setMinMinutes(e.target.value)} style={{ ...sel, width:60, padding:'4px 6px' }}/>
            </div>
          )}
        </div>
      )}
      {showColumnEditor && (
        <div style={{ display:'flex', flexDirection:'column', gap:6, padding:'10px 16px', borderBottom:'1px solid #1e2d45', background:'#0a0f1a' }}>
          <span style={{ fontSize:10, color:'#64748b' }}>Rename a column's axis/legend label, or invert it so a lower-is-better metric (e.g. goals conceded) plots with "better" up/right. The underlying data and column matching never change.</span>
          {parsed.numericCols.map(c => (
            <div key={c.key} style={{ display:'flex', alignItems:'center', gap:10 }}>
              <span style={{ fontSize:10.5, color:'#94a3b8', width:160, flexShrink:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={c.key}>{c.key}</span>
              <input aria-label={`Rename ${c.key}`} placeholder={`Rename: ${c.key}`} value={labelOverrides[c.key] || ''} onChange={e => renameCol(c.key, e.target.value)}
                style={{ ...sel, width:220, padding:'4px 7px' }}/>
              <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:10.5, color:'#94a3b8', cursor:'pointer' }}>
                <input type="checkbox" checked={invertCols.has(c.key)} onChange={() => toggleInvert(c.key)}/>
                Invert (lower = better)
              </label>
            </div>
          ))}
        </div>
      )}
      {badgeOf && badgePanel && (() => {
        const unmatched = badgeMatches.names.filter(n => !badgeMatches.byName.get(n).url);
        const matched = badgeMatches.names.filter(n => badgeMatches.byName.get(n).url);
        const row = (n, m) => (
          <div key={n} data-badge-row={n} style={{ display:'flex', alignItems:'center', gap:8, minHeight:26 }}>
            {m.url ? <img src={m.url} alt="" style={{ width:18, height:18, objectFit:'contain' }}/> : <span style={{ width:18, height:18, display:'inline-flex', alignItems:'center', justifyContent:'center', color:'#64748b' }}>●</span>}
            <span style={{ fontSize:11, color:'#e2e8f4', width:200, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={n}>{n}</span>
            <span style={{ fontSize:10, color:'#64748b', width:210, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
              {m.url ? `→ ${m.key}${m.how === 'manual' ? ' (your fix)' : m.how === 'exact' ? '' : ` (${m.how})`}` : m.manualNone ? 'dot (your choice)' : 'no confident match — dot'}
            </span>
            {fixing === n
              ? <ClubBadgePicker players={players} autoFocus onPick={t => { setFix(n, { team: t.team, url: t.url }); setFixing(null); }}/>
              : <button style={{ ...btn, padding:'3px 8px' }} onClick={() => setFixing(n)}>{m.url ? 'Change' : 'Fix'}</button>}
            {m.url && m.how !== 'manual' && <button style={{ ...btn, padding:'3px 8px' }} title="Wrong club — show a plain dot" onClick={() => setFix(n, { none: true })}>Use dot</button>}
            {m.how === 'manual' && <button style={{ ...btn, padding:'3px 8px', color:'#f87171' }} title="Remove your fix (back to automatic)" onClick={() => setFix(n, undefined)}>✕</button>}
          </div>
        );
        return (
          <div data-badge-panel style={{ display:'flex', flexDirection:'column', gap:4, padding:'10px 16px', borderBottom:'1px solid #1e2d45', background:'#0a0f1a', maxHeight:320, overflowY:'auto' }}>
            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
              <span style={{ fontSize:11, color:'#e2e8f4', fontWeight:600 }}>Badges: {badgeMatches.matched} of {badgeMatches.names.length} matched</span>
              <span style={{ fontSize:10, color:'#64748b' }}>Fixes are saved in this browser.</span>
              <button style={{ ...btn, marginLeft:'auto', padding:'3px 8px' }} onClick={() => { setBadgePanel(false); setFixing(null); }}>Close</button>
            </div>
            <div style={{ fontSize:10, color:'#94a3b8', marginTop:4 }}>Unmatched ({unmatched.length})</div>
            {unmatched.length ? unmatched.map(n => row(n, badgeMatches.byName.get(n))) : <div style={{ fontSize:10.5, color:'#64748b' }}>None.</div>}
            <div style={{ fontSize:10, color:'#94a3b8', marginTop:6 }}>Matched ({matched.length}) — check any that look wrong</div>
            {matched.map(n => row(n, badgeMatches.byName.get(n)))}
          </div>
        );
      })()}
      <div style={{ display:'flex', alignItems:'flex-start' }}>
        <div style={{ flex:1, minWidth:0 }}>
          <ScatterView
            items={filteredItems} idOf={customId} nameOf={customName} subOf={customSub} tooltipLines={customTip}
            leagueOf={customLeague} strengthOf={customStrength} labelStorageKey="customscatter"
            buildFields={buildFields} defaultX={defaultX} defaultY={defaultY} metricLabel="Value"
            colorModes={[]} colorOf={noColorOf} legendBase={noLegend}
            scoreQuad={null} targetTiers={null} groups={[]} noun={badgeMatches && badgeMatches.looksLikeTeams ? 'team' : 'player'}
            defaultMedianOn={false} defaultSample={filteredItems.length}
            contextLabel={`${fileName} · ${filteredItems.length} rows`} shortSubtitle
            badgeOf={badgeOf} badgeLabel="Show badges"
            onSelect={openBreakdown} selectOnClick openLabel="View breakdown"
            badgeNote={badgeMatches && (
              <button data-badge-note onClick={() => setBadgePanel(v => !v)} title="See unmatched names and fix them"
                style={{ ...btn, padding:'3px 8px', fontWeight:500, color: badgeMatches.matched < badgeMatches.names.length ? '#fbbf24' : '#94a3b8' }}>
                {badgeMatches.matched} of {badgeMatches.names.length} matched
              </button>
            )}
          />
        </div>
        {selectedPlayer && (
          <div style={{ width:460, flexShrink:0, borderLeft:'1px solid #1e2d45', padding:'14px 16px', background:'#0a0f1a', maxHeight:680, overflowY:'auto' }}>
            <div style={{ position:'relative', paddingTop:12 }}>
              <button aria-label="Close breakdown" style={{ ...btn, position:'absolute', top:-2, right:-6, padding:'3px 7px', zIndex:1 }} onClick={() => setSelectedPlayer(null)}>✕</button>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <Photo name={selectedPlayer.__wyPlayer || selectedPlayer.__label} team={selectedPlayer.__wyTeam || selectedPlayer.__team} size={78}/>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:14.5, fontWeight:800, color:'#f8fafc', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{selectedPlayer.__label}</div>
                  <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:4, fontSize:10.5, color:'#94a3b8' }}>
                    {headerCrestUrl && <img src={headerCrestUrl} alt="" style={{ width:14, height:14, objectFit:'contain', flexShrink:0 }} onError={e => { e.target.style.display = 'none'; }}/>}
                    <span style={{ whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{selectedPlayer.__team}</span>
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:2, fontSize:10.5, color:'#94a3b8' }}>
                    {headerLeagueLogoUrl && <img src={headerLeagueLogoUrl} alt="" style={{ width:14, height:14, objectFit:'contain', flexShrink:0 }} onError={e => { e.target.style.display = 'none'; }}/>}
                    <span style={{ whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{[selectedPlayer.__league, selectedPlayer.__season].filter(Boolean).join(' · ')}</span>
                  </div>
                  <div style={{ display:'flex', alignItems:'flex-start', gap:28, marginTop:9 }}>
                    {[['Position', selectedPlayer.__position], ['Age', selectedPlayer.__age], ['Minutes', selectedPlayer.__minutes], ['Archetype', archetype?.name]]
                      .filter(([, v]) => v != null).map(([label, value]) => (
                        <div key={label}>
                          <div style={{ fontSize:8.5, fontWeight:700, letterSpacing:'0.07em', textTransform:'uppercase', color:'#64748b' }}>{label}</div>
                          <div style={{ fontSize:13, fontWeight:800, color:'#e2e8f4', marginTop:1 }}>{value}</div>
                        </div>
                      ))}
                  </div>
                </div>
                <GradeBadge grade={athleticGrade}/>
              </div>
            </div>
            <div style={{ display:'flex', gap:6, margin:'12px 0 0', alignItems:'center' }}>
              <span style={{ fontSize:10, color:'#64748b' }}>Position scope</span>
              <button style={pillBtn(posScope === 'same')} onClick={() => setPosScope('same')}>Same position</button>
              <button style={pillBtn(posScope === 'all')} onClick={() => setPosScope('all')}>All outfield</button>
            </div>
            {filterCols.league && (
              <div style={{ display:'flex', gap:6, margin:'8px 0 0', alignItems:'center', flexWrap:'wrap' }}>
                <button style={{ ...pillBtn(cohortScope === 'league' && !compareLeagues.size), opacity: compareLeagues.size ? 0.5 : 1 }} onClick={() => { setCohortScope('league'); setCompareLeagues(new Set()); setComparePreset('own'); }}>League</button>
                <button style={{ ...pillBtn(cohortScope === 'all' && !compareLeagues.size), opacity: compareLeagues.size ? 0.5 : 1 }} onClick={() => { setCohortScope('all'); setCompareLeagues(new Set()); setComparePreset('own'); }}>All leagues</button>
                <button style={pillBtn(comparePreset === 'top5')} onClick={() => { setCompareLeagues(new Set(TOP5_LEAGUES.filter(l => availableLeagues.includes(l)))); setComparePreset('top5'); }}>Top 5 Leagues</button>
                <button style={pillBtn(comparePreset === 'top9')} onClick={() => { setCompareLeagues(new Set(TOP9_EUROPE_LEAGUES.filter(l => availableLeagues.includes(l)))); setComparePreset('top9'); }}>Top 9 Europe</button>
                {availableLeagues.length > 0 && <FilterMultiSelect label="vs league(s)" options={availableLeagues} selected={compareLeagues} onChange={s => { setCompareLeagues(s); setComparePreset('custom'); }} btn={btn}/>}
                {compareLeagues.size > 0 && <span style={{ fontSize:10.5, color:'#60a5fa' }}>{cohortLine}</span>}
              </div>
            )}
            {filterCols.league && availableLeagues.length > 0 && (
              <div style={{ display:'flex', gap:6, margin:'8px 0 0', alignItems:'center', flexWrap:'wrap' }}>
                <span style={{ fontSize:9.5, color:'#64748b' }}>Benchmark:</span>
                <button style={pillBtn(false)} onClick={() => setBenchmarkLeagues(new Set())} disabled={!benchmarkLeagues.size}>None</button>
                <button style={pillBtn(false)} onClick={() => setBenchmarkLeagues(new Set(TOP5_LEAGUES.filter(l => availableLeagues.includes(l))))}>Top 5</button>
                <button style={pillBtn(false)} onClick={() => setBenchmarkLeagues(new Set(TOP9_EUROPE_LEAGUES.filter(l => availableLeagues.includes(l))))}>Top 9 Europe</button>
                <button style={pillBtn(false)} onClick={() => setBenchmarkLeagues(new Set(availableLeagues))}>All</button>
                <FilterMultiSelect label="league avg(s)" options={availableLeagues} selected={benchmarkLeagues} onChange={setBenchmarkLeagues} btn={btn}/>
                {cohortBenchmarks.length > 0 && (
                  <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
                    {cohortBenchmarks.map(bm => (
                      <div key={bm.league} style={{ display:'flex', alignItems:'center', gap:4, fontSize:9.5, color:'#94a3b8' }}>
                        <div style={{ width:14, height:2, background:bm.color }}/>{leagueLabel(bm.league)} avg
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div style={{ margin:'8px 0 0', position:'relative' }}>
              {!comparePlayer ? (
                <>
                  <input value={compareQuery} onChange={e => setCompareQuery(e.target.value)} placeholder="Compare vs another player (same position + season)…"
                    style={{ ...btn, width:'100%', boxSizing:'border-box', textAlign:'left', cursor:'text' }}/>
                  {compareSuggestions.length > 0 && (
                    <div style={{ position:'absolute', left:0, right:0, top:'100%', background:'#0d1220', border:'1px solid #1e2d45', borderRadius:6, zIndex:20, maxHeight:180, overflowY:'auto' }}>
                      {compareSuggestions.map((p, i) => (
                        <div key={i} onClick={() => { setComparePlayer(p); setCompareQuery(''); }}
                          style={{ padding:'6px 10px', fontSize:11, color:'#94a3b8', cursor:'pointer', borderBottom: i < compareSuggestions.length - 1 ? '1px solid #1e2d45' : 'none' }}>
                          {p.__label} <span style={{ color:'#475569' }}>· {p.__team}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <span style={{ fontSize:11, color:'#60a5fa' }}>Comparing vs {comparePlayer.__label} ({comparePlayer.__team})</span>
                  <button onClick={() => setComparePlayer(null)} style={{ background:'none', border:'1px solid #1e2d45', borderRadius:5, color:'#f87171', fontSize:10, padding:'1px 7px', cursor:'pointer' }}>✕</button>
                </div>
              )}
            </div>
            <div style={{ borderTop:'1px solid #1e2d45', margin:'14px 0 0' }}/>
            {radarRows.length > 0 && (
              <div style={{ display:'flex', gap:6, justifyContent:'center', margin:'10px 0 0' }}>
                <button style={pillBtn(chartView === 'radar')} onClick={() => setChartView('radar')}>Radar</button>
                <button style={pillBtn(chartView === 'bars')} onClick={() => setChartView('bars')}>Bars</button>
              </div>
            )}
            {!comparePlayer && radarRows.length > 0 && chartView === 'radar' && (
              // radarRowsSvg's <svg> carries position:absolute;left:0;top:0 (fine inside
              // the fixed-size export card it was built for) — this wrapper gives it a
              // sized, position:relative box to anchor to instead of escaping to the page.
              <div style={{ position:'relative', width:420, height:290, margin:'14px auto 0' }}
                dangerouslySetInnerHTML={{ __html: radarRowsSvg(420, 290, radarRows, { wrapLabels: true, radius: 100, labelGap: 10, fontSize: 13.5, benchmarks: cohortBenchmarks }) }}/>
            )}
            {!comparePlayer && radarRows.length > 0 && chartView === 'bars' && (
              <div style={{ display:'flex', flexDirection:'column', gap:5, margin:'14px 0 0' }}>
                {radarRows.map(([label, pct], i) => <PctBar key={label} label={label} pct={pct} benchmarks={cohortBenchmarks.map(bm => ({ color:bm.color, pct:bm.values[i] }))}/>)}
              </div>
            )}
            {comparePlayer && compareRadarRows.length > 0 && (
              <div style={{ display:'flex', gap:10, margin:'14px 0 0', flexWrap:'wrap' }}>
                {[['selected', selectedPlayer, athleticGrade, archetype, radarRows], ['compare', comparePlayer, compareAthleticGrade, compareArchetype, compareRadarRows]].map(([k, p, grade, arch, rows]) => (
                  <div key={k} style={{ flex:'1 1 200px', minWidth:0 }}>
                    <div style={{ textAlign:'center', fontSize:11, fontWeight:700, color:'#c8d2e0', marginBottom:2, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{p.__label}</div>
                    <div style={{ textAlign:'center', fontSize:10, color: gradeColor(grade), marginBottom:4 }}>Grade {grade ?? '—'} · {arch?.name || '—'}</div>
                    {chartView === 'radar'
                      // Panel is 460px wide (428px usable); two columns at gap:10
                      // leave ~205px each — size the SVG itself to that, not just
                      // its wrapper, since radarRowsSvg's <svg> has fixed pixel
                      // width/height (no viewBox scaling) and would otherwise clip.
                      ? <div style={{ position:'relative', width:200, height:190, margin:'0 auto' }}
                          dangerouslySetInnerHTML={{ __html: radarRowsSvg(200, 190, rows, { wrapLabels: true, radius: 52, labelGap: 6, fontSize: 8.5, wrapChars: 8, benchmarks: cohortBenchmarks }) }}/>
                      : <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                          {rows.map(([label, pct], i) => <PctBar key={label} label={label} pct={pct} benchmarks={cohortBenchmarks.map(bm => ({ color:bm.color, pct:bm.values[i] }))}/>)}
                        </div>}
                  </div>
                ))}
              </div>
            )}
            {comparePlayer && cohortBenchmarks.length > 0 && (
              <div style={{ display:'flex', gap:10, flexWrap:'wrap', justifyContent:'center', marginTop:2 }}>
                {cohortBenchmarks.map(bm => (
                  <div key={bm.league} style={{ display:'flex', alignItems:'center', gap:4, fontSize:9.5, color:'#94a3b8' }}>
                    <div style={{ width:14, height:2, background:bm.color }}/>{leagueLabel(bm.league)} avg
                  </div>
                ))}
              </div>
            )}
            <div style={{ textAlign:'center', margin:'26px 0 10px' }}>
              {cohort && <div style={{ fontSize:10.5, color:'#94a3b8' }}>{cohortLine}</div>}
              {hasPer90Note && <div style={{ fontSize:9, color:'#475569', marginTop:1 }}>Per 90 minutes, except Top speed and High intensity %</div>}
            </div>
            {comparePlayer && compareRadarRows.length > 0 && (
              <div style={{ marginBottom:12 }}>
                <button style={{ ...btn, width:'100%', opacity: compareBusy ? 0.6 : 1 }} disabled={compareBusy} onClick={exportComparisonPng}>
                  {compareBusy ? 'Exporting…' : '⬇ Download comparison PNG'}
                </button>
              </div>
            )}
            {radarRows.length > 0 && (
              <div style={{ display:'flex', gap:6, marginBottom:12 }}>
                <button style={{ ...btn, flex:1, opacity: radarBusy ? 0.6 : 1 }} disabled={radarBusy} onClick={exportRadarPng}>
                  {radarBusy ? 'Exporting…' : '⬇ Download PNG'}
                </button>
                <button style={{ ...btn, flex:1, opacity: radarOnlyBusy ? 0.6 : 1 }} disabled={radarOnlyBusy} onClick={exportRadarOnlyPng}>
                  {radarOnlyBusy ? 'Exporting…' : '⬇ Radar only'}
                </button>
              </div>
            )}
            <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
              {breakdownFields.length === 0 && <div style={{ fontSize:10.5, color:'#64748b' }}>No recognised physical metrics in this file.</div>}
              {breakdownFields.map(c => {
                const val = selectedPlayer[c.key];
                const pct = cohort ? cohort.pp.make(c.key, p => p[c.key], false)(selectedPlayer) : null;
                const label = labelOverrides[c.key]?.trim() || PHYSICAL_METRIC_LABEL[normHeader(c.key)] || c.key;
                if (pct == null) return (
                  <div key={c.key} style={{ display:'flex', alignItems:'center', gap:8, minHeight:20 }}>
                    <div style={{ width:138, fontSize:11, color:'#64748b', textAlign:'right', flexShrink:0 }}>{label}</div>
                    <div style={{ fontSize:10, color:'#475569' }}>{val == null ? 'no data' : 'no cohort data'}</div>
                  </div>
                );
                const valText = c.isPercent ? `${val.toFixed(2)}%` : (Number.isInteger(val) ? String(val) : val.toFixed(2));
                return <PctBar key={c.key} label={label} pct={pct} val={valText}/>;
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
