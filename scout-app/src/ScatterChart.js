import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { SCORE_TIERS, POS_COLORS, METRIC_OPTIONS, METRIC_OPTIONS_EXTRA, seasonDetailFor, metricFromDetail, ROLES_BY_KEY, ROLE_KEY_LABELS,
  SCORE_DOT_STEPS, SCORE_DOT_LOW, scoreDotColor, EXPORT_W, EXPORT_H, seasonClubFor, seasonRowFor, seasonPositionFor, ALL_SEASONS, EUR_TO_GBP, valueGapPct } from './constants';
import { useIsMobile, deliverPng } from './utils';
import { ensureMontserratEmbedded } from './CoachCard';
import { roleScoresFor, roleScoresForSeason, classifyArchetypeWithFallback, fallbackRoleScoreFor, fallbackRoleScoreForSeason, simpleFamilyOf, computeQuadrantScores, computeQuadrantScoresCareerBlend } from './archetypeEngine';
import { ARCHETYPE_CONFIG } from './archetypeConfig';
import { METRIC_PALETTES, METRIC_PALETTE_GROUPS, paletteColorAt, paletteGradientStops, valueToUnitT, percentileOf,
  SOLID_PRESETS, solidMonoFor, QUADRANT_THEMES, QUADRANT_THEME_ORDER } from './scatterPalettes';
import { PHYSICAL_METRICS, physicalFor } from './physicalConfig';

// Scatter view of the current Scout Index result list: plots the top N of the
// already filtered + sorted players (App passes `sorted`). Canvas, drawn by one
// pure function for the live view and for the 1920x1080 exports (dark + light).

const POS_ORDER = ['GK','CB','FB','CM','ATT','CF'];
const OTHER_COLOR = '#94a3b8';
const NODATA_COLOR = '#64748b';

// Colour sets. The live chart is always dark (the app is dark); exports render both.
// `zone` is the RGB used, at rising alpha (one step per zone), to shade level-band zones — neutral on
// purpose so it never competes with the dot colours.
const THEMES = {
  dark: {
    bg:'#060b14', plot:'#081222', zone:'148,176,230', zoneBase:0.02, zoneStep:0.035,
    grid:'rgba(148,163,184,0.09)', band:'rgba(148,163,184,0.30)', axis:'#2a3950', tick:'#7c8699',
    axisTitle:'#cbd5e1', title:'#f8fafc', sub:'#94a3b8', zoneText:'rgba(203,213,225,0.50)',
    label:'#e5e7eb', halo:'rgba(6,11,20,0.92)', ring:'#060b14', ringW:1.6, hl:'#ffffff',
    leader:'rgba(148,163,184,0.55)', legendText:'#cbd5e1', rule:'#1e293b', footer:'#64748b',
    quadText:'rgba(226,232,240,0.62)', split:'rgba(148,163,184,0.55)',
    muted:'rgba(203,213,225,0.34)', // group mode: everyone outside the group
    plain:'#F8FAFC', // Solid colour mode, no preset chosen: "White/Black depending on theme"
    // Font weights — unchanged from what drawScatter already used before per-theme
    // weights existed, so dark-mode rendering is byte-for-byte the same as before.
    wTitle:700, wSub:500, wAxisTitle:600, wTick:500, wLabel:500,
  },
  light: {
    // 2026-10-23 readability pass: pure white + slate-on-white was too low-contrast
    // for some combinations (quadrant tints, metric dots) — a slightly off-white
    // surface plus darker, heavier text throughout fixes it. Dark mode untouched.
    bg:'#EBEBEB', plot:'#F4F4F4', zone:'30,41,59', zoneBase:0.008, zoneStep:0.018,
    grid:'#D1D5DB', band:'rgba(71,85,105,0.22)', axis:'#94a3b8', tick:'#374151',
    axisTitle:'#1F2937', title:'#111111', sub:'#374151', zoneText:'rgba(51,65,85,0.60)',
    label:'#111111', halo:'rgba(235,235,235,0.94)', ring:'rgba(15,23,42,0.6)', ringW:1.1, hl:'#0f172a',
    leader:'rgba(71,85,105,0.6)', legendText:'#1e293b', rule:'#e2e8f0', footer:'#64748b',
    quadText:'rgba(30,41,59,0.62)', split:'#6B7280',
    muted:'rgba(148,163,184,0.42)',
    plain:'#111111',
    wTitle:800, wSub:500, wAxisTitle:700, wTick:600, wLabel:600,
  },
};

// v is euros (same marketValue/xValue fields PlayerCard shows) — convert with
// the same EUR_TO_GBP constant formatMV uses, rather than relabelling euros as £.
const money = v => { const g=v*EUR_TO_GBP; return g >= 1e6 ? `£${(g/1e6).toFixed(1)}m` : `£${Math.round(g/1e3)}k`; };
const posOrNull = v => (v != null && v > 0 ? v : null);
// '#16a34a' + 0.08 -> 'rgba(22,163,36,0.08)' — field.customBands colors are plain
// hex (same literals as League Styles' BAND_INFO), shading needs them at low alpha.
const hexA = (hex, a) => {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
};
// Used to be a display-only override splitting the old 61-67 gap into an extra
// "L1-CH"/63 line — Version R's table already has tiers at 64 and 68 (a 4-point
// gap, not 6), so the split this existed for no longer applies. Same array as
// SCORE_TIERS now; kept as its own name since this file's other code refers to it.
const CHART_TIERS = SCORE_TIERS;
const tierShort = min => SCORE_TIERS.find(t => t.min === min)?.short || String(min);
const tierAt = v => CHART_TIERS.find(t => v >= t.min);
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Score-colour legend buckets, one per SCORE_DOT_STEPS cutoff plus "below".
const SCORE_BUCKETS = [
  ...SCORE_DOT_STEPS.map((s, i) => ({ key:'s'+s.min, color:s.color,
    label:`${tierShort(s.min)} ${s.min}${i ? '–' + SCORE_DOT_STEPS[i-1].min : '+'}` })),
  { key:'slow', color:SCORE_DOT_LOW, label:`Below ${SCORE_DOT_STEPS[SCORE_DOT_STEPS.length-1].min}` },
];
// Quadrant mode: which score fields are "current level" and which are "potential".
const CURRENT_KEYS = new Set(['display', 'careerScore', 'peakScore']);
const POTENTIAL_KEYS = new Set(['potentialScore', 'potentialCeiling']);
const TARGET_TIERS = CHART_TIERS.filter(t => t.min >= 50);
const shortLabel = l => l.replace(/^Table score · /, '');
const quadOf = (q, d) => q.names[(d.y >= q.ySplit ? 't' : 'b') + (d.x >= q.xSplit ? 'r' : 'l')];

const scoreBucketKey = v => { const s = SCORE_DOT_STEPS.find(t => v >= t.min); return s ? 's'+s.min : 'slow'; };

// GK conceded/against metrics: lower is better. Goals Conceded and xG Against percentiles
// are already flipped in the data (high pct = fewer); Shots Against's are not (checked:
// corr(pct, value) = +0.81 vs -0.81), so it is lower-better on a normal percentile.
const PLAYER_LOWER_BETTER = new Set(['Goals Conceded', 'xG Against', 'Shots Against']);
const PLAYER_PCT_FLIPPED = new Set(['Goals Conceded', 'xG Against']);

// Is the table's score on the level-band scale? Not in raw/outlier mode, and not a
// role score (role mode with all seasons): role scores are 0-100 relative to the
// player's own league, so band lines and score quadrants don't apply to them.
const tableIsScore = ({ seasonFilter, scoreMode, rawMode, outlierMode }) =>
  !rawMode && !outlierMode && !(scoreMode !== 'complete' && seasonFilter === 'all');

// The season row a "Season" score reads: the selected season's row (filtered-league
// preference, same as the table), or with All seasons the newest season that has one.
function seasonRowForCtx(p, ctx) {
  if (ctx.seasonFilter !== 'all') return seasonRowFor(p, ctx.seasonFilter, ctx.leagues);
  for (const b of ALL_SEASONS) { const h = seasonRowFor(p, b, ctx.leagues); if (h) return h; }
  return null;
}
const seasonTagOf = ctx => (ctx.seasonFilter === 'all' ? 'latest season' : ctx.seasonFilter);

function tableScoreLabel({ seasonFilter, scoreMode, rawMode, outlierMode }) {
  const season = seasonFilter !== 'all' ? seasonFilter : null;
  if (outlierMode) return scoreMode !== 'complete' ? `Outlier z · ${scoreMode}` : `Outlier z · ${season || 'career'}`;
  if (rawMode) return season ? `Raw score · ${season}` : 'Raw career score';
  if (season) return `Score · ${season}`;
  return scoreMode !== 'complete' ? `${scoreMode} score` : 'Career score';
}

// Every field an axis can show. `get(p)` returns a number or null;
// `scoreScale` means the level bands (shading, dashed lines) apply.
function buildFields(ctx) {
  const f = [
    { key:'display', group:'Score', label:`Table score · ${tableScoreLabel(ctx)}`, get:p=>ctx.getDisplayScore(p), scoreScale:tableIsScore(ctx) },
    // career-wide numbers: labelled as such when a single season is selected
    { key:'careerScore', group:'Score', label:ctx.seasonFilter === 'all' ? 'Career score' : 'Career score (all seasons)', short:'Career score', get:p=>p.careerScore, scoreScale:true },
    { key:'peakScore', group:'Score', label:`Peak score${ctx.seasonFilter === 'all' ? '' : ' (career)'}`, short:'Peak score', get:p=>p.peakScore, scoreScale:true },
    { key:'potentialScore', group:'Score', label:`Potential${ctx.seasonFilter === 'all' ? '' : ' (career)'}`, short:'Potential', get:p=>p.potentialScore, scoreScale:true },
    { key:'potentialCeiling', group:'Score', label:`Potential ceiling${ctx.seasonFilter === 'all' ? '' : ' (career)'}`, short:'Potential ceiling', get:p=>p.potentialCeiling, scoreScale:true },
    // Raw score (unweighted league-relative) and Z-score (50 = league mean, 80 = +2 SD):
    // not on the level-band scale, so they get the median split. Season variants use
    // the same season row as the table / per-90s (latest season when All is selected);
    // career variants are career-wide. No value (e.g. a league pool too small for a z)
    // = without data.
    { key:'rawSeason', group:'Score', label:`Raw score · ${seasonTagOf(ctx)}`, short:'Raw score', get:p=>{ const h=seasonRowForCtx(p, ctx); return Number.isFinite(h?.r) ? h.r : null; } },
    { key:'rawCareer', group:'Score', label:'Raw score (career)', short:'Raw career', get:p=>(Number.isFinite(p.careerRaw) ? p.careerRaw : null) },
    { key:'zSeason', group:'Score', label:`Z-score · ${seasonTagOf(ctx)}`, short:'Z-score', get:p=>{ const h=seasonRowForCtx(p, ctx); return Number.isFinite(h?.z) ? h.z : null; } },
    { key:'zCareer', group:'Score', label:'Z-score (career)', short:'Z career', get:p=>(Number.isFinite(p.zScore) ? p.zScore : null) },
    { key:'xValue', group:'Value', neutral:true, label:'xValue', get:p=>posOrNull(p.xValue), fmt:money },
    { key:'marketValue', group:'Value', neutral:true, label:'Market value', get:p=>posOrNull(p.marketValue), fmt:money },
    { key:'xValueGapPct', group:'Value', neutral:true, label:'Value gap %', get:p=>valueGapPct(p) },
    { key:'age', group:'Profile', label:'Age', get:p=>p.age, words:['Older', 'Younger'], neutral:true },
    { key:'height', group:'Profile', neutral:true, label:'Height (cm)', get:p=>posOrNull(p.height) },
    { key:'minutes', group:'Profile', neutral:true, label:`Minutes (${ctx.seasonFilter==='all'?'latest season':ctx.seasonFilter})`, get:p=>seasonDetailFor(p,ctx.seasonFilter,ctx.leagues)?.minutes ?? null },
    { key:'seasons', group:'Profile', neutral:true, label:'Seasons', get:p=>p.seasons },
    { key:'gbeTotal', group:'Profile', label:'GBE points', get:p=>p.gbeTotal },
  ];
  // Archetype quadrant axes (Feature Q formulas per position, ranked within
  // the current filtered pool — see archetypeConfig.js/archetypeEngine.js).
  // Deliberately not scoreScale: these are 0-100 relative-to-pool
  // percentiles, not level-band scores, so they get the custom 50/50
  // quadrant in playerScoreQuad() below instead of band lines.
  if (ARCHETYPE_CONFIG[ctx.roleKey]) {
    const qcfg = ARCHETYPE_CONFIG[ctx.roleKey].quadrant;
    f.push({ key:'quadX', group:'Archetype', label:qcfg.x.label, short:qcfg.x.label, get:p=>ctx.archPoolScores?.get(p.id)?.x ?? null });
    f.push({ key:'quadY', group:'Archetype', label:qcfg.y.label, short:qcfg.y.label, get:p=>ctx.archPoolScores?.get(p.id)?.y ?? null });
  }
  // Role scores: only for a single position group (roles from different groups aren't
  // comparable). They follow the season filter: all seasons = career role score, a
  // chosen season = that season's role score. No value = without data, never 0.
  // A forced-in player (added despite failing filters) ignores the season filter
  // entirely and always reads their own latest season with that role scored —
  // so they show up without the user having to switch the season just for them,
  // and never read as a (possibly much lower) multi-season average.
  if (ctx.roleKey && ROLES_BY_KEY[ctx.roleKey]) {
    const grp = `Role scores · ${ROLE_KEY_LABELS[ctx.roleKey]} (relative to own league)`;
    for (const role of ROLES_BY_KEY[ctx.roleKey]) {
      f.push({ key:'r:'+role, group:grp, label:role, short:role, get:(p, forced) => {
        const v = forced ? seasonDetailFor(p, 'all', ctx.leagues)?.roles?.[role]
          : ctx.seasonFilter === 'all' ? p.roleCareerScores?.[role] : seasonDetailFor(p, ctx.seasonFilter, ctx.leagues)?.roles?.[role];
        return Number.isFinite(v) ? v : null;
      } });
    }
  } else {
    f.push({ key:'r:hint', group:'Role scores', label:'Pick a position group in the sidebar to plot role scores', hint:true, get:() => null });
  }
  const seasonTag = ctx.seasonFilter === 'all' ? 'latest' : ctx.seasonFilter;
  for (const m of [...METRIC_OPTIONS, ...METRIC_OPTIONS_EXTRA]) {
    f.push({
      key:'m:'+m.key, group:`Per-90 metrics (${seasonTag})`, metric:true, short:m.label.replace(/ per 90$/, ''),
      // GK Goals Conceded / xG Against / Shots Against: lower is better (see PLAYER_LOWER_BETTER)
      ...(PLAYER_LOWER_BETTER.has(m.key) ? { lowerBetter:true, pctInverted: PLAYER_PCT_FLIPPED.has(m.key) } : {}),
      label: ctx.metricMode === 'pct' ? `${m.label} (percentile)` : m.label,
      get: p => { const r = metricFromDetail(seasonDetailFor(p, ctx.seasonFilter, ctx.leagues), m.key); return r ? (ctx.metricMode === 'pct' ? r.pct : r.val) : null; },
      pctDomain: ctx.metricMode === 'pct',
    });
  }
  // Physical (Sofascore via physical.json, see Pipeline\build_physical.py).
  // Absent entirely when physical.json didn't load (ctx.physicalData null) or
  // for a player-season under its 350-minute floor / too-small a league pool
  // — get() just returns null then, same "no data" behaviour as any other
  // optional field above, never a crash or a missing-file error.
  for (const m of PHYSICAL_METRICS) {
    f.push({
      key:'phys:'+m.key, group:`Physical (${seasonTag})`, metric:true, neutral:true,
      label: ctx.metricMode === 'pct' ? `${m.label} (percentile)` : m.label,
      get: p => {
        const rec = physicalFor(ctx.physicalData, p.id, physicalSeasonFor(p, ctx));
        if (!rec) return null;
        return ctx.metricMode === 'pct' ? rec[m.key + '_pct'] : rec[m.key];
      },
      pctDomain: ctx.metricMode === 'pct',
    });
  }
  f.push({ key:'phys:grade', group:'Physical', neutral:true, label:'Athletic Grade',
    get: p => physicalFor(ctx.physicalData, p.id, physicalSeasonFor(p, ctx))?.athleticGrade ?? null });
  for (const comp of ['volume', 'intensity', 'repeatability', 'speed']) {
    f.push({ key:'phys:'+comp, group:'Physical', neutral:true,
      label: `Running archetype: ${comp[0].toUpperCase()}${comp.slice(1)}`,
      get: p => physicalFor(ctx.physicalData, p.id, physicalSeasonFor(p, ctx))?.archetypeScores?.[comp] ?? null });
  }
  return f;
}
// Same season a player's other per-90/season-detail fields resolve to for the
// current season filter (seasonRowForCtx), just read as a plain string so it
// can index physical.json's players[id][season] shape directly.
function physicalSeasonFor(p, ctx) {
  const h = seasonRowForCtx(p, ctx);
  return h ? h.s : null;
}

function niceStep(raw) {
  const e = 10 ** Math.floor(Math.log10(raw));
  const f = raw / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}
// Tight range: the data plus 4% each side (not rounded out to a whole step, which
// used to leave ~40% of the plot empty). Ticks sit on round steps inside it.
function axisDomain(vals, field, edgePad = 0) {
  // edgePad (badge mode): room past 0 and 100 so a crest at the extreme isn't cut off.
  if (field.pctDomain) return { lo:-edgePad, hi:100 + edgePad, step:20 };
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.04;
  lo -= pad; hi += pad;
  let step = niceStep((hi - lo) / 6);
  if (field.scoreScale && step === 2.5) step = 2; // 67.5 / 72.5 ticks crowd the band lines
  if (vals.every(Number.isInteger) && !Number.isInteger(step)) step = Math.max(1, Math.round(step) === 3 ? 2 : Math.round(step));
  return { lo, hi, step };
}
function ticksOf(d) {
  const out = [];
  for (let i = Math.ceil(d.lo / d.step - 1e-9); i * d.step <= d.hi + 1e-9; i++) out.push(+(i * d.step).toFixed(6));
  return out;
}
// field.neg: a lower-is-better axis drawn inverted in Raw mode — the plotted value is
// -v so "better" is up/right, but every number shown is the real one.
function tickText(v, field, step) {
  if (field.neg) v = -v + 0; // + 0 turns -0 into 0
  if (field.fmt) return field.fmt(v);
  // as many decimals as the step itself has (0.25 -> 2), so 1.25 never shows as "1.3"
  const dp = Math.min(3, (String(+step.toFixed(6)).split('.')[1] || '').length);
  return v.toFixed(dp);
}
function valueText(v, field) {
  if (field.neg) v = -v + 0;
  if (field.fmt) return field.fmt(v);
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

// Pure layout: scales + padding for a W x H canvas. Shared by drawing and hit-testing.
const EXPORT_PAD = { r:70, b:140, l:140 };
const GRAD_W = 260; // width of the gradient bar in the export legend
function computeLayout(W, H, forExport, pts, xf, yf, exportTop, stripX = xf.scoreScale ? 2 : 0, edgePad = 0) {
  const fs = forExport ? W / 800 : 1;
  // Live: a strip above the plot carries the X-axis band names (two rows) when X is a score.
  const pad = forExport ? { ...EXPORT_PAD, t: exportTop } : { t: 12 + [0, 20, 32][stripX ? Number(stripX) : 0], r:16, b:46, l:60 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const xd = axisDomain(pts.map(d => d.x), xf, edgePad), yd = axisDomain(pts.map(d => d.y), yf, edgePad);
  const xS = v => pad.l + ((v - xd.lo) / (xd.hi - xd.lo)) * pw;
  const yS = v => pad.t + ph - ((v - yd.lo) / (yd.hi - yd.lo)) * ph;
  // Both axes scores -> quadrants. One score axis -> band shading along it. Neither -> plain.
  const quad = !!(xf.scoreScale && yf.scoreScale);
  // field.customBands (e.g. League Styles' Next Move chart): a Y field can carry its
  // own band edges/colors/labels instead of the fixed CHART_TIERS — same shading/
  // labelling pipeline as a score axis, just reading a different edge list.
  const shade = quad ? null : yf.scoreScale ? 'y' : xf.scoreScale ? 'x' : yf.customBands ? 'yCustom' : null;
  return { fs, pad, pw, ph, xd, yd, xS, yS, quad, shade };
}

const pid = d => d.id ?? d.p?.id;
const pname = d => d.name ?? d.p?.name;
const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// Greedy label placement: each label tries 8 positions round its dot, first
// touching it and then one short step out with a leader line. A spot must be
// clear of the plot edge, every dot and every label already placed, and a leader
// may not cross another dot or label. Labels are fed in priority order; a
// `force` label (the highlighted player) always gets placed.
// leaders=false ("Label lines" Off): no leader lines at all — a name is shown only
// when it can sit right beside its own dot/badge (dense: with no other badge as close).
function placeLabels(ctx, items, dots, bounds, taken, fs, budget = Infinity, extras = [0, 10*fs], dense = false, leaders = true) {
  const placed = [...taken];
  if (!leaders) extras = [0];
  const DIRS = [[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]];
  // dense (badges): names keep a gap from each other, so two never read as one.
  const gap = dense ? 5*fs : 0;
  const clear = b => b.x0 >= bounds.x0 && b.x1 <= bounds.x1 && b.y0 >= bounds.y0 && b.y1 <= bounds.y1
    && !placed.some(q => overlaps(gap ? { x0: b.x0 - gap, y0: b.y0 - gap/3, x1: b.x1 + gap, y1: b.y1 + gap/3 } : b, q))
    && !dots.some(o => o.x + o.r > b.x0 && o.x - o.r < b.x1 && o.y + o.r > b.y0 && o.y - o.r < b.y1);
  const leaderClear = (it, b) => {
    const tx = Math.max(b.x0, Math.min(it.x, b.x1)), ty = Math.max(b.y0, Math.min(it.y, b.y1));
    for (let k = 1; k < 8; k++) {
      const px = it.x + (tx - it.x) * k / 8, py = it.y + (ty - it.y) * k / 8;
      if (dots.some(o => (o.x !== it.x || o.y !== it.y) && (o.x - px) ** 2 + (o.y - py) ** 2 < (o.r + 1) ** 2)) return false;
      if (placed.some(q => px > q.x0 && px < q.x1 && py > q.y0 && py < q.y1)) return false;
    }
    return true;
  };
  // Badge mode ("dense"): every name gets placed and must clearly belong to its badge.
  //  A) 16 directions x distances in small steps. Touching its badge (no leader) only if
  //     no other badge is nearly as close to the name; anything further out gets a leader,
  //     whose path may not cross another badge or name.
  //  B) same spots, but the leader may pass over other badges.
  //  C) last resort: the nearest free spot anywhere in the plot, with a leader.
  const rectDist = (o, b) => Math.hypot(Math.max(b.x0 - o.x, 0, o.x - b.x1), Math.max(b.y0 - o.y, 0, o.y - b.y1));
  const unambiguous = (it, b) => {
    const own = rectDist(it, b) - it.r;
    return !dots.some(o => (o.x !== it.x || o.y !== it.y) && rectDist(o, b) - o.r < own + 6*fs);
  };
  const leaderClearOfNames = (it, b) => {
    const tx = Math.max(b.x0, Math.min(it.x, b.x1)), ty = Math.max(b.y0, Math.min(it.y, b.y1));
    for (let k = 1; k < 12; k++) {
      const px = it.x + (tx - it.x) * k / 12, py = it.y + (ty - it.y) * k / 12;
      if (placed.some(q => px > q.x0 && px < q.x1 && py > q.y0 && py < q.y1)) return false;
    }
    return true;
  };
  const DIRS16 = Array.from({ length: 16 }, (_, a) => [Math.cos(a * Math.PI / 8), Math.sin(a * Math.PI / 8)]);
  const boxAt = (it, dx, dy, extra, w, h) => {
    const dist = it.r + 3*fs + extra, cx = it.x + dx*dist, cy = it.y + dy*dist;
    const x0 = dx > 0.35 ? cx : dx < -0.35 ? cx - w : cx - w/2;
    const y0 = dy > 0.35 ? cy : dy < -0.35 ? cy - h : cy - h/2;
    return { x0, y0, x1: x0 + w, y1: y0 + h };
  };
  const placeDense = (it, w, h, adjOnly) => {
    // near spots first (clean leader, then a leader over other crests), then far ones
    for (const [strict, maxE] of leaders && !adjOnly ? [[true, 40*fs], [false, 40*fs], [true, 150*fs], [false, 150*fs]] : [[true, 0]]) {
      for (let extra = 0; extra <= maxE; extra += 5*fs) {
        for (const [dx, dy] of DIRS16) {
          const b = boxAt(it, dx, dy, extra, w, h);
          if (!clear(b)) continue;
          if (extra === 0) { if (unambiguous(it, b)) return { b, leader: false }; continue; }
          if (strict ? leaderClear(it, b) : leaderClearOfNames(it, b)) return { b, leader: true };
        }
      }
    }
    if (!leaders || adjOnly) return null;
    const g = 6*fs, cand = [];
    for (let y0 = bounds.y0; y0 + h <= bounds.y1; y0 += g) for (let x0 = bounds.x0; x0 + w <= bounds.x1; x0 += g) {
      const b = { x0, y0, x1: x0 + w, y1: y0 + h };
      cand.push([rectDist(it, b), b]);
    }
    cand.sort((a, c) => a[0] - c[0]);
    for (const [, b] of cand) if (clear(b)) return { b, leader: true };
    return null;
  };
  const out = [];
  let named = 0;
  // dense: most crowded badges choose first (fewest free spots), highlighted ones still lead.
  const crowd = it => dots.filter(o => (o.x - it.x) ** 2 + (o.y - it.y) ** 2 < (60*fs) ** 2).length;
  const order = dense ? [...items].sort((a, b) => (b.hl ? 1 : 0) - (a.hl ? 1 : 0) || crowd(b) - crowd(a)) : items;
  // dense + leaders: two rounds — first every badge that can have its name right beside it
  // takes that spot, then the rest get leaders into what's left (so a leader name never
  // takes the only spot beside an isolated badge).
  const done = new Set();
  for (const round of dense && leaders ? [1, 2] : [0]) for (const it of order) {
    if (done.has(it)) continue;
    if (!it.force && named >= budget) continue;
    ctx.font = it.font;
    const w = ctx.measureText(it.text).width + 4, h = it.px * 1.3;
    let choice = dense ? placeDense(it, w, h, round === 1) : null;
    if (round === 1 && !choice) continue;
    if (!dense) for (const extra of extras) {
      for (const [dx, dy] of DIRS) {
        const k = dx && dy ? 0.75 : 1, dist = (it.r + 3*fs + extra) * k;
        const cx = it.x + dx*dist, cy = it.y + dy*dist;
        const x0 = dx > 0 ? cx : dx < 0 ? cx - w : cx - w/2;
        const y0 = dy > 0 ? cy : dy < 0 ? cy - h : cy - h/2;
        const b = { x0, y0, x1: x0 + w, y1: y0 + h };
        if (clear(b) && (extra ? leaderClear(it, b) : (leaders || unambiguous(it, b)))) { choice = { b, leader: extra > 0 }; break; }
      }
      if (choice) break;
    }
    if (!choice && it.force) {
      const x0 = Math.min(it.x + it.r + 3*fs, bounds.x1 - w), y0 = Math.max(bounds.y0, it.y - h - it.r);
      choice = { b: { x0, y0, x1: x0 + w, y1: y0 + h }, leader: leaders };
    }
    if (!choice) continue;
    done.add(it);
    if (!it.force) named++;
    placed.push(choice.b);
    if (choice.leader) { // reserve the leader's path so later names can't sit on it
      const b = choice.b, tx = Math.max(b.x0, Math.min(it.x, b.x1)), ty = Math.max(b.y0, Math.min(it.y, b.y1));
      for (let k = 2; k < 8; k++) { const px = it.x + (tx - it.x) * k / 8, py = it.y + (ty - it.y) * k / 8; placed.push({ x0: px - 1, y0: py - 1, x1: px + 1, y1: py + 1 }); }
    }
    out.push({ ...it, box: choice.b, leader: choice.leader });
  }
  return out;
}

// Export header: title + subtitle on the left, legend right-aligned beside the
// title (wrapping onto extra rows). If a long title OR subtitle leaves no
// room, the legend drops to its own rows under the subtitle. Returns where
// the plot can start.
function exportHeader(ctx, W, FONT, title, subtitle, legend, xIsScore, showCounts = true, T) {
  const right = W - EXPORT_PAD.r, L0 = EXPORT_PAD.l;
  ctx.font = `${T.wTitle} 46px ${FONT}`;
  const titleW = ctx.measureText(title).width;
  ctx.font = `${T.wSub} 24px ${FONT}`;
  const subtitleW = ctx.measureText(subtitle || '').width;
  ctx.font = `600 21px ${FONT}`;
  const items = (legend || []).map(it => {
    if (it.gradient) {
      const g = it.gradient, a = `${g.label}  low ${g.min}`, b = g.kind === 'diverging' ? `high ${g.max}  ·  median ${g.med}` : `high ${g.max}`;
      return { it, txt: '', a, b, w: ctx.measureText(a).width + 16 + GRAD_W + 16 + ctx.measureText(b).width };
    }
    const txt = showCounts ? `${it.label}  ${it.count}` : it.label; return { it, txt, w: ctx.measureText(txt).width + 26 };
  });
  const GAP = 36;
  const rowsFor = maxW => {
    const rows = []; let row = [], rw = 0;
    for (const x of items) {
      if (row.length && rw + GAP + x.w > maxW) { rows.push(row); row = []; rw = 0; }
      rw += (row.length ? GAP : 0) + x.w; row.push(x);
    }
    if (row.length) rows.push(row);
    return rows;
  };
  const avail = right - (L0 + Math.max(titleW, subtitleW) + 80);
  let rows = avail > 0 ? rowsFor(avail) : [];
  const beside = avail > 260 && items.every(x => x.w <= avail) && rows.length <= 3;
  if (!beside) rows = rowsFor(right - L0);
  const legendTop = beside ? 58 : 146;
  const legendBottom = rows.length ? legendTop + (rows.length - 1) * 32 + 12 : 0;
  const ruleY = Math.max(122, legendBottom + 8);
  return { rows, beside, legendTop, ruleY, right, GAP, plotTop: ruleY + 26 + [0, 34, 62][xIsScore ? Number(xIsScore) : 0] };
}

// Most items that can be highlighted at once (every highlighted name is drawn).
export const HL_MAX = 10;

// Editable labels (item 5) — per-chart title/subtitle/axis-titles/legend-text/
// point-name overrides, persisted to localStorage per caller-supplied
// `labelStorageKey` (a caller omitting it still gets the feature in-session,
// just not remembered across reloads). Wrapped in try/catch throughout —
// private browsing / a full quota must never break the chart.
const LABEL_STORE_PREFIX = 'scatterLabels:';
function loadLabelStore(key) {
  if (!key) return {};
  try { const raw = localStorage.getItem(LABEL_STORE_PREFIX + key); return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}
function saveLabelStore(key, store) {
  if (!key) return;
  try { localStorage.setItem(LABEL_STORE_PREFIX + key, JSON.stringify(store)); } catch (e) { /* private mode / quota */ }
}

// ── Club badges (Team chart "Badges") ────────────────────────────────────────
// Same source as TeamCard/TeamReport (cardAssets.teamCrest). Fetched as a blob — the
// same CORS fetch TeamReport uses to inline crests for its export — and drawn from a
// same-origin object URL, so the canvas is never tainted and the PNG export keeps them.
// No crest on file, or one that won't load: that item falls back to its normal dot.
const BADGE_CACHE = new Map(); // url -> { img, done, p }
export function loadBadge(url) {
  if (!url) return Promise.resolve(null);
  const hit = BADGE_CACHE.get(url);
  if (hit) return hit.p;
  const rec = { img: null, done: false };
  rec.p = Promise.resolve()
    .then(() => fetch(url, { mode: 'cors', cache: 'force-cache' }))
    .then(r => (r && r.ok ? r.blob() : null))
    .then(b => (b && typeof URL !== 'undefined' && URL.createObjectURL ? new Promise(res => {
      const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = URL.createObjectURL(b);
    }) : null))
    .catch(() => null)
    .then(img => { rec.img = img || null; rec.done = true; return rec.img; });
  BADGE_CACHE.set(url, rec);
  return rec.p;
}
const badgeImg = url => (url && BADGE_CACHE.get(url)?.img) || null;
export const BADGE_SIZES = { s: 18, m: 26, l: 36 }; // badge box in live px; the export scales it with the canvas

// Mid-rank percentile of v within a sorted pool (0-100, the pool median = 50).
function pctIn(sorted, v) {
  const n = sorted.length;
  let lo = 0, hi = n;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
  let up = lo;
  while (up < n && sorted[up] === v) up++;
  return 100 * (lo + (up - lo) / 2) / n;
}

export function drawScatter(canvas, W, H, dpr, forExport, o) {
  const { pts, xf, yf, hidden, hoverId, highlightIds = [], showNames, soloLabel, title, subtitle, footer, legend, quad: Q, median, group, groupFullLabels, highlightStyle = 'full', theme: themeName = 'dark', quadThemeKey = 'tealLilac', labelledKeys, fadeOthers, showCounts = true, badges = null, leaders = true, xTitleText, yTitleText } = o;
  const T = THEMES[themeName];
  const FONT = forExport ? 'Montserrat, Inter, sans-serif' : 'Inter, sans-serif';
  canvas.width = W*dpr; canvas.height = H*dpr;
  if (!forExport) { canvas.style.width = W+'px'; canvas.style.height = H+'px'; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);
  if (!pts.length) return null;

  const stripX = xf.scoreScale ? 2 : median && median.x != null ? 1 : 0; // rows of labels above the plot
  const head = forExport ? exportHeader(ctx, W, FONT, title, subtitle, legend, stripX, showCounts, T) : null;
  const L = computeLayout(W, H, forExport, pts, xf, yf, head && head.plotTop, stripX, badges ? { s: 4, m: 5, l: 7 }[badges.key] || 5 : 0);
  const { fs, pad, pw, ph, xd, yd, xS, yS, shade } = L;
  const quad = Q || null; // score quadrants (both axes scores) or median quadrants (neither is)
  const f = (px, weight = 400) => `${weight} ${px*fs}px ${FONT}`;
  const inX = m => m > xd.lo && m < xd.hi, inY = m => m > yd.lo && m < yd.hi;
  ctx.fillStyle = T.plot; ctx.fillRect(pad.l, pad.t, pw, ph);
  const taken = []; // boxes name labels must avoid (zone, band and quadrant labels)
  const textBox = (x, y, w, h) => ({ x0: x - 2*fs, y0: y - h, x1: x + w + 2*fs, y1: y + 3*fs });

  ctx.save(); ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip();
  // ── Quadrants (both axes scores): tints strengthen towards the right ─────
  let qs = null;
  if (quad) {
    const sx = Math.max(pad.l, Math.min(pad.l + pw, xS(quad.xSplit))), sy = Math.max(pad.t, Math.min(pad.t + ph, yS(quad.ySplit)));
    qs = { sx, sy };
    // Tint is keyed by PHYSICAL screen corner (the "Quadrant colours" theme, see
    // scatterPalettes.js) — e.g. Traffic light always shades top-right green,
    // regardless of which axis direction happens to be "good" for this data.
    const qBg = (QUADRANT_THEMES[quadThemeKey] || QUADRANT_THEMES.tealLilac).bg[themeName] || QUADRANT_THEMES.tealLilac.bg.dark;
    const rects = { tr: [sx, pad.t, pad.l + pw - sx, sy - pad.t], br: [sx, sy, pad.l + pw - sx, pad.t + ph - sy],
      tl: [pad.l, pad.t, sx - pad.l, sy - pad.t], bl: [pad.l, sy, sx - pad.l, pad.t + ph - sy] };
    for (const k of ['tr', 'br', 'tl', 'bl']) if (qBg[k] && qBg[k] !== 'rgba(0,0,0,0)') { ctx.fillStyle = qBg[k]; ctx.fillRect(...rects[k]); }
  }
  // ── Single score axis: neutral band zones along it ──────────────────────
  if (shade === 'y' || shade === 'x') {
    const d = shade === 'y' ? yd : xd, S = shade === 'y' ? yS : xS;
    const cuts = CHART_TIERS.map(t => t.min).filter(m => m > d.lo && m < d.hi).sort((a, b) => a - b);
    const edges = [d.lo, ...cuts, d.hi];
    for (let k = 0; k < edges.length - 1; k++) {
      ctx.fillStyle = `rgba(${T.zone},${(T.zoneBase + k*T.zoneStep).toFixed(3)})`;
      const a = S(edges[k]), b = S(edges[k+1]);
      if (shade === 'y') ctx.fillRect(pad.l, b, pw, a - b); else ctx.fillRect(a, pad.t, b - a, ph);
    }
  } else if (shade === 'yCustom') {
    const { edges, colors } = yf.customBands;
    for (let k = 0; k < edges.length - 1; k++) {
      const lo = Math.max(edges[k], yd.lo), hi = Math.min(edges[k + 1], yd.hi);
      if (hi <= lo) continue;
      ctx.fillStyle = hexA(colors[k], 0.08);
      const a = yS(hi), b = yS(lo);
      ctx.fillRect(pad.l, a, pw, b - a);
    }
  }
  // ── Plain grid only on axes that are not scores (scores get band lines) ──
  ctx.setLineDash([]); ctx.strokeStyle = T.grid; ctx.lineWidth = 1;
  if (!yf.scoreScale) for (const v of ticksOf(yd)) { ctx.beginPath(); ctx.moveTo(pad.l, yS(v)); ctx.lineTo(pad.l + pw, yS(v)); ctx.stroke(); }
  if (!xf.scoreScale) for (const v of ticksOf(xd)) { ctx.beginPath(); ctx.moveTo(xS(v), pad.t); ctx.lineTo(xS(v), pad.t + ph); ctx.stroke(); }
  // ── Dashed band lines on every score axis ────────────────────────────────
  ctx.setLineDash([5*fs, 4*fs]); ctx.strokeStyle = T.band; ctx.lineWidth = forExport ? 2 : 1;
  for (const t of CHART_TIERS) {
    if (yf.scoreScale && inY(t.min) && !(quad && t.min === quad.ySplit)) { ctx.beginPath(); ctx.moveTo(pad.l, yS(t.min)); ctx.lineTo(pad.l + pw, yS(t.min)); ctx.stroke(); }
    if (xf.scoreScale && inX(t.min) && !(quad && t.min === quad.xSplit)) { ctx.beginPath(); ctx.moveTo(xS(t.min), pad.t); ctx.lineTo(xS(t.min), pad.t + ph); ctx.stroke(); }
  }
  ctx.setLineDash([]);
  // ── Quadrant split lines (median quadrants use the dashed median lines below) ──
  if (quad && !quad.median) {
    ctx.strokeStyle = T.split; ctx.lineWidth = (forExport ? 2 : 1.2);
    if (inX(quad.xSplit)) { ctx.beginPath(); ctx.moveTo(qs.sx, pad.t); ctx.lineTo(qs.sx, pad.t + ph); ctx.stroke(); }
    if (inY(quad.ySplit)) { ctx.beginPath(); ctx.moveTo(pad.l, qs.sy); ctx.lineTo(pad.l + pw, qs.sy); ctx.stroke(); }
  }
  // ── Median lines on non-score axes (dashed, like the band lines) ─────────
  if (median) {
    ctx.setLineDash([5*fs, 4*fs]); ctx.strokeStyle = T.split; ctx.lineWidth = forExport ? 2 : 1.2;
    if (median.x != null && inX(median.x)) { ctx.beginPath(); ctx.moveTo(xS(median.x), pad.t); ctx.lineTo(xS(median.x), pad.t + ph); ctx.stroke(); }
    if (median.y != null && inY(median.y)) { ctx.beginPath(); ctx.moveTo(pad.l, yS(median.y)); ctx.lineTo(pad.l + pw, yS(median.y)); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  ctx.restore();

  const r = (pts.length > 200 ? 4 : 5.5) * fs;
  // Badge mode: a point with a loaded crest is drawn as the crest (radius bR, 1.3x when
  // highlighted) and every size-dependent thing — label distance, leader start, rings —
  // reads rOf(); a point without one keeps its dot.
  const bR = badges ? badges.size * fs / 2 : 0;
  const imgOf = d => (badges ? badgeImg(d.badge) : null);
  const rOf = (d, big) => (imgOf(d) ? bR * (big ? 1.3 : 1) : big ? r*1.6 : r);
  // Highlighted items (several can be picked), in the order they were picked.
  const hlSet = new Set(highlightIds);
  const hls = highlightIds.map(id => pts.find(d => pid(d) === id)).filter(Boolean);
  const isHl = d => hlSet.has(pid(d));
  const hl = hls.length > 0;
  const visible = pts.filter(d => isHl(d) || !hidden.has(d.g));
  const dots = visible.map(d => ({ x: xS(d.x), y: yS(d.y), r: rOf(d, isHl(d)) }));
  const hitsDot = b => dots.some(o => o.x + o.r > b.x0 && o.x - o.r < b.x1 && o.y + o.r > b.y0 && o.y - o.r < b.y1);

  // Quadrant and band names are collected here and drawn AFTER the dots with a
  // halo, so in the rare case no clear spot exists a dot can't hide the text.
  const overlays = [];
  const dotHits = b => dots.filter(o => o.x + o.r > b.x0 && o.x - o.r < b.x1 && o.y + o.r > b.y0 && o.y - o.r < b.y1).length;

  // ── Quadrant names in the corners (slid along the edge, then inwards, to clear dots) ──
  if (quad) {
    ctx.font = f(9.5, 700); ctx.fillStyle = T.quadText;
    const inset = 8*fs, hgt = 11*fs;
    const corners = [
      [quad.names.tr, 'right', pad.l + pw - inset, pad.t + 14*fs, pad.l + pw - qs.sx, qs.sy - pad.t],
      [quad.names.tl, 'left',  pad.l + inset,      pad.t + 14*fs, qs.sx - pad.l,      qs.sy - pad.t],
      [quad.names.br, 'right', pad.l + pw - inset, pad.t + ph - inset, pad.l + pw - qs.sx, pad.t + ph - qs.sy],
      [quad.names.bl, 'left',  pad.l + inset,      pad.t + ph - inset, qs.sx - pad.l,      pad.t + ph - qs.sy],
    ];
    const alt = quad.alt || {};
    for (const [txt0, align, x, y, qw, qh, key] of corners.map((c, i) => [...c, ['tr', 'tl', 'br', 'bl'][i]])) {
      if (!txt0) continue;
      let label = txt0.toUpperCase(), tw = ctx.measureText(label).width;
      if (qw < tw + 2*inset && alt[key]) { label = alt[key].toUpperCase(); tw = ctx.measureText(label).width; } // long axis names
      if (qw < tw + 2*inset || qh < hgt + 2*inset) continue; // quadrant too small on screen
      const down = y < pad.t + ph/2 ? 1 : -1; // top corners move down, bottom corners up
      let best = null, fewest = null;
      for (let lift = 0; lift <= Math.min(qh - hgt - 2*inset, 60*fs) && !best; lift += 12*fs) {
        const ly = y + down*lift;
        for (let shift = 0; shift <= qw - tw - 2*inset; shift += 12*fs) {
          const lx = align === 'right' ? x - shift - tw : x + shift;
          const b = textBox(lx, ly, tw, hgt), hits = dotHits(b);
          if (!hits && !taken.some(q => overlaps(b, q))) { best = { lx, ly, b }; break; }
          if (!fewest || hits < fewest.hits) fewest = { lx, ly, b, hits };
        }
      }
      best = best || fewest;
      overlays.push({ text: label, x: best.lx, y: best.ly, font: f(9.5, 700), color: T.quadText });
      // extra clearance so a band name can't sit flush against it and read as one phrase
      taken.push({ ...best.b, x0: best.b.x0 - 10*fs, x1: best.b.x1 + 10*fs });
    }
  }
  // ── Band names: every band line in range is named. A name slides along its
  //    line to clear dots and other labels; if nowhere is clear it still goes in.
  ctx.font = f(8, 600); ctx.fillStyle = T.zoneText;
  const slideLabel = (name, y, color) => {
    const tw = ctx.measureText(name).width;
    let pick = null;
    for (let x = pad.l + 8*fs; x + tw <= pad.l + pw - 8*fs; x += 12*fs) {
      const b = textBox(x, y, tw, 10*fs);
      if (!taken.some(q => overlaps(b, q)) && !hitsDot(b)) { pick = { x, b }; break; }
    }
    if (!pick) pick = { x: pad.l + 8*fs, b: textBox(pad.l + 8*fs, y, tw, 10*fs) };
    overlays.push({ text: name, x: pick.x, y, font: f(8, 600), color }); taken.push(pick.b);
  };
  if (shade === 'y') {
    // zone names inside the plot, at the top of each zone
    const cuts = CHART_TIERS.map(t => t.min).filter(inY).sort((a, b) => a - b);
    const edges = [yd.lo, ...cuts, yd.hi];
    for (let k = 0; k < edges.length - 1; k++) {
      const top = yS(edges[k+1]), bot = yS(edges[k]);
      if (bot - top < 11*fs) continue; // a zone thinner than the text itself
      slideLabel((tierAt(edges[k])?.short || 'Development').toUpperCase(), top + 10*fs, T.zoneText);
    }
  } else if (quad && yf.scoreScale) {
    // Y band names just above their line (below it if the line is at the very top)
    for (const t of CHART_TIERS) {
      if (!inY(t.min)) continue;
      const above = yS(t.min) - 4*fs, y = above - 10*fs < pad.t ? yS(t.min) + 12*fs : above;
      slideLabel(t.short.toUpperCase(), y, t.min === quad.ySplit ? T.quadText : T.zoneText);
    }
  } else if (shade === 'yCustom') {
    const { edges, colors, labels } = yf.customBands;
    for (let k = 0; k < edges.length - 1; k++) {
      const lo = Math.max(edges[k], yd.lo), hi = Math.min(edges[k + 1], yd.hi);
      if (hi <= lo) continue;
      const top = yS(hi), bot = yS(lo);
      if (bot - top < 11 * fs) continue;
      slideLabel(labels[k].toUpperCase(), top + 10 * fs, colors[k]);
    }
  }
  const aboveLine = v => { const a = yS(v) - 4*fs; return a - 10*fs < pad.t ? yS(v) + 12*fs : a; };
  if (median && median.y != null && inY(median.y)) slideLabel(`MEDIAN ${median.yText}`, aboveLine(median.y), T.quadText);
  if (median && median.x != null && inX(median.x)) {
    ctx.font = f(8, 600);
    const name = `MEDIAN ${median.xText}`, tw = ctx.measureText(name).width;
    const x0 = Math.max(pad.l, Math.min(xS(median.x) - tw/2, pad.l + pw - tw));
    ctx.textAlign = 'left'; ctx.fillStyle = T.quadText; ctx.fillText(name, x0, pad.t - 7*fs);
  }
  if (xf.scoreScale) {
    // X band names horizontally above the plot, centred on each line; two rows so
    // any two tiers whose lines land close together both keep their names legible
    // (used to matter most for the old display-only 61/63 split, which no longer
    // exists now that SCORE_TIERS itself has real tiers at 64 and 68 — kept
    // generic since any adjacent pair can still end up close for a given player).
    ctx.font = f(8, 600);
    const rowY = [pad.t - 7*fs, pad.t - 19*fs], lastRight = [-Infinity, -Infinity];
    const marks = CHART_TIERS.filter(t => inX(t.min)).sort((a, b) => a.min - b.min);
    for (const t of marks) {
      const name = t.short.toUpperCase(), tw = ctx.measureText(name).width, cx = xS(t.min);
      const x0 = Math.max(pad.l, Math.min(cx - tw/2, pad.l + pw - tw));
      const row = x0 >= lastRight[0] + 10*fs ? 0 : x0 >= lastRight[1] + 10*fs ? 1 : -1;
      if (row < 0) continue;
      ctx.textAlign = 'left'; ctx.fillStyle = t.min === quad?.xSplit ? T.quadText : T.zoneText;
      ctx.fillText(name, x0, rowY[row]); lastRight[row] = x0 + tw;
    }
    ctx.fillStyle = T.zoneText;
  }

  // ── Axes, ticks, titles ──────────────────────────────────────────────────
  ctx.strokeStyle = T.axis; ctx.lineWidth = forExport ? 2 : 1;
  ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, pad.t + ph); ctx.lineTo(pad.l + pw, pad.t + ph); ctx.stroke();
  ctx.font = f(10, T.wTick); ctx.fillStyle = T.tick;
  ctx.textAlign = 'right';
  for (const v of ticksOf(yd)) {
    ctx.fillText(tickText(v, yf, yd.step), pad.l - 8*fs, yS(v) + 3.5*fs);
    ctx.beginPath(); ctx.moveTo(pad.l - 4*fs, yS(v)); ctx.lineTo(pad.l, yS(v)); ctx.stroke();
  }
  ctx.textAlign = 'center';
  for (const v of ticksOf(xd)) {
    ctx.fillText(tickText(v, xf, xd.step), xS(v), pad.t + ph + 17*fs);
    ctx.beginPath(); ctx.moveTo(xS(v), pad.t + ph); ctx.lineTo(xS(v), pad.t + ph + 4*fs); ctx.stroke();
  }
  ctx.font = f(10.5, T.wAxisTitle); ctx.fillStyle = T.axisTitle; ctx.textAlign = 'center';
  // Inverted axis: note + arrow towards "better". The Y title is drawn rotated -90deg, so
  // its arrow is written as → and shows as ↑ on the chart.
  // xTitleText/yTitleText (item 5): an edited axis title fully replaces the
  // default (including the inverted-axis arrow note) — a renamed axis shows
  // exactly what was typed.
  const axisTitle = af => (af.neg ? `${af.label} (lower = ${af.lowerNote || 'better'}) →` : af.label);
  ctx.fillText(xTitleText || axisTitle(xf), pad.l + pw/2, pad.t + ph + 36*fs);
  ctx.save(); ctx.translate(pad.l - 44*fs, pad.t + ph/2); ctx.rotate(-Math.PI/2);
  ctx.fillText(yTitleText || axisTitle(yf), 0, 0); ctx.restore();

  // ── Dots ─────────────────────────────────────────────────────────────────
  // d.kind (Archetype colour mode only — undefined everywhere else, so this
  // is a no-op for every other point). No size or outline/ring distinction
  // for any archetype any more — "No clear profile" and Generalist draw at
  // the same size as everything else (2026-10-20: grey is a muted colour
  // only, never a smaller dot); every archetype gets its own flat colour
  // instead (see archetypeConfig.js).
  // d.muted (a group/age filter, any player not a member): normally forces
  // the flat "out of group" grey — EXCEPT when the Label-only style is
  // selected, where nothing about a non-member's colour changes at all
  // (colorOf() above still sets `muted` for labelling bookkeeping, but the
  // fill itself keeps d.color). `labelStyle` is the toggle's raw state —
  // deliberately not scoped to `hl`/`group` like `labelOnly` below, since
  // it must suppress the grey override for group members too, not just the
  // simple highlightIds case.
  const labelStyle = highlightStyle === 'label';
  const ringDot = (d, rad, alpha) => {
    const img = imgOf(d);
    if (img) {
      const s = bR * 2 * (rad > r ? 1.3 : 1), k = Math.min(s / img.width, s / img.height), w = img.width * k, h = img.height * k;
      ctx.globalAlpha = d.muted && !labelStyle ? Math.min(alpha, 0.35) : alpha;
      ctx.drawImage(img, xS(d.x) - w/2, yS(d.y) - h/2, w, h);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(xS(d.x), yS(d.y), rad, 0, Math.PI*2);
    ctx.fillStyle = (d.muted && !labelStyle) ? T.muted : d.plain ? T.plain : d.color; ctx.fill();
    ctx.strokeStyle = T.ring;
    ctx.lineWidth = T.ringW * fs;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  // Highlight fades everyone else; single-highlight mode instead keeps them solid but
  // unnamed. A group highlight already mutes non-members, so no extra fading then.
  // Red-dot highlight: the chosen dots just turn red — no ring, name or fading.
  // Label-only (explicit-highlight case only — group members are handled by
  // `labelStyle` above and their own always-on forced labels): the chosen
  // dots keep their normal colour/size and just get a force-placed name,
  // drawn on top — no fading of everyone else either, since nothing about
  // them changed. A group already behaves this way for its own members, so
  // with a group on, the full style is used instead for this flag specifically
  // (same precedent as red-dot below) — `labelStyle` is what actually drops
  // the red/grey override when a group is active, not this one.
  const redDot = !!(hl && highlightStyle === 'dot' && !group);
  const labelOnly = !!(hl && highlightStyle === 'label' && !group);
  const solo = !!(hl && soloLabel && !redDot);
  const fade = hl && !solo && !group && !redDot && !labelOnly ? 0.25 : 0.95;
  const dotColor = d => ((d.muted && !labelStyle) ? T.muted : d.color);
  // Archetype-legend label selection (independent of group/highlight/Label
  // only — composes with all of them): a non-empty labelledKeys means the
  // user clicked one or more legend entries to force-label every matching
  // player. "Fade others" drops everyone NOT in that set to ~25% opacity,
  // whatever their group/highlight state would otherwise have given them.
  const hasArchSel = !!(labelledKeys && labelledKeys.size);
  const isArchLabelled = d => hasArchSel && labelledKeys.has(d.g);
  // "Leaning" dots (no real archetype, but their best role cleared the
  // lower leaning bar — see archetypeConfig.js/LEANING_THRESHOLD): same
  // colour and size as a real dot of that role, just faded to ~45%. Any
  // other reason to fade (Fade others, a dimmed highlight) only fades it
  // further, never brightens it back up.
  const LEANING_ALPHA = 0.45;
  for (const pass of group ? [true, false] : [null]) {
    for (let i = visible.length - 1; i >= 0; i--) {
      const d = visible[i];
      if (isHl(d) || (pass !== null && !!d.muted !== pass)) continue;
      let baseAlpha = d.muted ? 1 : fade;
      if (d.kind === 'leaning') baseAlpha = Math.min(baseAlpha, LEANING_ALPHA);
      const alpha = (hasArchSel && fadeOthers && !isArchLabelled(d)) ? Math.min(baseAlpha, 0.25) : baseAlpha;
      ringDot({ ...d, color: dotColor(d) }, r, alpha);
    }
  }
  ctx.lineJoin = 'round'; ctx.textAlign = 'left';
  for (const ov of overlays) {
    ctx.font = ov.font;
    ctx.strokeStyle = T.halo; ctx.lineWidth = 3*fs; ctx.strokeText(ov.text, ov.x, ov.y);
    ctx.fillStyle = ov.color; ctx.fillText(ov.text, ov.x, ov.y);
  }

  // ── Name labels ──────────────────────────────────────────────────────────
  const bounds = { x0: pad.l + 2, y0: pad.t + 2, x1: pad.l + pw - 2, y1: pad.t + ph - 2 };
  const items = [];
  if (labelOnly) for (const h of hls) items.push({ x: xS(h.x), y: yS(h.y), r: rOf(h), force: true, px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(h) });
  else if (!redDot) for (const h of hls) items.push({ x: xS(h.x), y: yS(h.y), r: rOf(h, true), force: true, px: 11*fs, font: f(11, 700),
    text: pname(h) + (h.extra && h.rank != null ? `  #${h.rank}` : ''), hl: true });
  // Red dot keeps the normal name style, but a highlighted name is placed first, so
  // nearby names make way for it rather than it being the one dropped.
  else if (showNames) for (const h of hls) items.push({ x: xS(h.x), y: yS(h.y), r: rOf(h), force: true, px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(h) });
  // Names: walk the list in rank order and keep placing until the budget of
  // *placed* names is used, so names that can't fit in a cluster don't use up
  // the allowance and sparse areas still get labelled.
  const budget = group || badges ? Infinity : Math.max(12, Math.min(90, Math.round(pw*ph / (4500*fs*fs))));
  if (showNames && !solo) {
    if (group) {
      // Group members first — they get first claim on clear spots (pushed
      // before everyone else) and a guaranteed placement even when none is
      // clear, same as the hls force items below (small, known set: one squad).
      for (const d of visible) {
        if (isHl(d) || d.muted) continue;
        items.push({ x: xS(d.x), y: yS(d.y), r: rOf(d), px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(d), force: true });
      }
      // Optional full-sample labeling: everyone else too, pushed AFTER the
      // group so group labels never get bumped for them — not forced UNLESS
      // an archetype-legend selection also claims this dot (that selection
      // is independent of the group and always guarantees its own label).
      if (groupFullLabels) {
        for (const d of visible) {
          if (isHl(d) || !d.muted) continue;
          items.push({ x: xS(d.x), y: yS(d.y), r: rOf(d), px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(d), force: isArchLabelled(d) });
        }
      } else if (hasArchSel) {
        // groupFullLabels off: non-members normally get no label at all, but
        // an archetype-legend selection still forces its matching dots.
        for (const d of visible) {
          if (isHl(d) || !d.muted || !isArchLabelled(d)) continue;
          items.push({ x: xS(d.x), y: yS(d.y), r: rOf(d), px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(d), force: true, archSel: true });
        }
      }
    } else {
      // Archetype-legend-selected dots are forced (guaranteed, unbounded by
      // the 400-dot/budget cap below) and pushed first so they win any
      // placement contest; everyone else keeps the existing budgeted pass.
      if (hasArchSel) for (const d of visible) {
        if (isHl(d) || !isArchLabelled(d)) continue;
        items.push({ x: xS(d.x), y: yS(d.y), r: rOf(d), px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(d), force: true, archSel: true });
      }
      for (const d of visible.slice(0, 400)) {
        if (isHl(d) || isArchLabelled(d)) continue;
        items.push({ x: xS(d.x), y: yS(d.y), r: rOf(d), px: 9.5*fs, font: f(9.5, T.wLabel), text: pname(d) });
      }
    }
  }
  // Badges: dense placement — every crest named, unambiguously (see placeLabels).
  const labels = placeLabels(ctx, items, dots, bounds, taken, fs, budget, undefined, !!badges, leaders);
  L.labels = labels; L.dots = dots; L.bounds = bounds; L.taken = taken;
  ctx.lineJoin = 'round'; ctx.textAlign = 'left';
  for (const lb of labels) {
    ctx.globalAlpha = lb.hl || lb.archSel || !hl || solo || group || redDot || labelOnly ? 1 : 0.35;
    if (lb.leader) {
      const bx = Math.max(lb.box.x0, Math.min(lb.x, lb.box.x1)), by = Math.max(lb.box.y0, Math.min(lb.y, lb.box.y1));
      const ang = Math.atan2(by - lb.y, bx - lb.x);
      ctx.strokeStyle = T.leader; ctx.lineWidth = fs;
      ctx.beginPath(); ctx.moveTo(lb.x + Math.cos(ang)*lb.r, lb.y + Math.sin(ang)*lb.r); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.font = lb.font;
    const bx = lb.box.x0 + 2, by = lb.box.y0 + lb.px * 1.02;
    ctx.strokeStyle = T.halo; ctx.lineWidth = 3*fs; ctx.strokeText(lb.text, bx, by);
    ctx.fillStyle = T.label; ctx.fillText(lb.text, bx, by);
    ctx.globalAlpha = 1;
  }

  // ── Archetype-legend selection on top ────────────────────────────────────
  // Same colour and size as always — just redrawn after every other dot and
  // label so a selected player's dot/label isn't buried under a later one.
  if (hasArchSel) {
    for (const d of visible) {
      if (isHl(d) || !isArchLabelled(d)) continue;
      let a = d.muted ? 1 : fade;
      if (d.kind === 'leaning') a = Math.min(a, LEANING_ALPHA);
      ringDot({ ...d, color: dotColor(d) }, r, a);
    }
  }

  // ── Highlighted players on top ───────────────────────────────────────────
  // A forced-in player (added despite failing the app's filters) draws exactly
  // like any other highlighted/group point — no visual marker on the dot itself;
  // "added despite filters" only shows in the tooltip and the highlight chip.
  for (const h of hls) {
    if (redDot) { ringDot({ ...h, muted: false, plain: false, color: GROUP_RED }, r, 1); continue; } // same size, just red
    if (group || labelOnly) { ringDot({ ...h, muted: false, plain: false, color: dotColor(h) }, r, 1); continue; } // same size, normal colour, no selection ring
    ringDot(h, r*1.6, 1);
    ctx.beginPath(); ctx.arc(xS(h.x), yS(h.y), rOf(h, true) + 3*fs, 0, Math.PI*2);
    ctx.strokeStyle = T.hl; ctx.lineWidth = 2*fs; ctx.stroke();
  }
  const hv = hoverId != null && !hlSet.has(hoverId) && visible.find(d => pid(d) === hoverId);
  if (hv) {
    ctx.beginPath(); ctx.arc(xS(hv.x), yS(hv.y), rOf(hv) + 2.5*fs, 0, Math.PI*2);
    ctx.strokeStyle = T.hl; ctx.lineWidth = 1.5*fs; ctx.stroke();
  }

  // ── Export frame: title block, right-aligned legend, footer ──────────────
  if (forExport) {
    ctx.textAlign = 'left';
    ctx.fillStyle = T.title; ctx.font = `${T.wTitle} 46px ${FONT}`; ctx.fillText(title, pad.l, 72);
    ctx.fillStyle = T.sub; ctx.font = `${T.wSub} 24px ${FONT}`; ctx.fillText(subtitle, pad.l, 108);
    ctx.font = `600 21px ${FONT}`;
    head.rows.forEach((row, i) => {
      const rowW = row.reduce((a, x) => a + x.w, 0) + head.GAP * (row.length - 1);
      let x = head.beside ? head.right - rowW : pad.l;
      const cy = head.legendTop + i*32;
      for (const { it, txt, a, b, w } of row) {
        if (it.gradient) {
          ctx.fillStyle = T.legendText; ctx.fillText(a, x, cy + 7);
          const bx = x + ctx.measureText(a).width + 16;
          const grd = ctx.createLinearGradient(bx, 0, bx + GRAD_W, 0);
          it.gradient.stops.forEach((c, i, arr) => grd.addColorStop(i / (arr.length - 1), c));
          ctx.fillStyle = grd; ctx.fillRect(bx, cy - 8, GRAD_W, 16);
          ctx.strokeStyle = T.ring; ctx.lineWidth = 1.5; ctx.strokeRect(bx, cy - 8, GRAD_W, 16);
          ctx.fillStyle = T.legendText; ctx.fillText(b, bx + GRAD_W + 16, cy + 7);
          x += w + head.GAP;
          continue;
        }
        ctx.beginPath(); ctx.arc(x + 9, cy, 9, 0, Math.PI*2); ctx.fillStyle = it.color; ctx.fill();
        ctx.strokeStyle = T.ring; ctx.lineWidth = T.ringW*1.5; ctx.stroke();
        ctx.fillStyle = T.legendText; ctx.fillText(txt, x + 26, cy + 7);
        x += w + head.GAP;
      }
    });
    ctx.strokeStyle = T.rule; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pad.l, head.ruleY); ctx.lineTo(pad.l + pw, head.ruleY); ctx.stroke();
    ctx.fillStyle = T.footer; ctx.font = `500 19px ${FONT}`; ctx.fillText(footer, pad.l, H - 28);
  }
  return L;
}

// ── Median helpers (non-score axes) ──────────────────────────────────────────
const medianOf = arr => {
  const v = [...arr].sort((a, b) => a - b), n = v.length;
  return n ? (n % 2 ? v[(n - 1) / 2] : (v[n/2 - 1] + v[n/2]) / 2) : null;
};
const baseName = f => f.short || shortLabel(f.label).replace(/ \(percentile\)$/, '');
// Does "up" on this axis mean MORE of the real quantity? Not for a lower-is-better
// metric shown as a percentile: the pipeline already flipped those (high pct = fewer
// goals against), so up = less. Also not for a field whose own get() plots a mirrored
// value (Custom Scatter's per-axis invert) — same idea, general-purpose flag.
const upIsMore = f => !(f.pctDomain && f.pctInverted) && !f.invertedDirection;
// Is "up" the better side of this axis?
const upIsGood = f => (upIsMore(f) ? !f.lowerBetter : !!f.lowerBetter);
// Plain-English phrase for one side of an axis, describing the real quantity.
const sidePhrase = (f, up) => {
  const more = up === upIsMore(f);
  return f.words ? f.words[more ? 0 : 1] : `${more ? 'High' : 'Low'} ${baseName(f)}`;
};
// Percentile ("Index") axes, Team chart: every axis becomes a 0-100 percentile within
// the pool, lower-is-better metrics flipped so higher always reads better / more
// intense. hi/lo = how the top/bottom half of the axis is named in quadrant labels.
const INDEX_SPECIAL = { 'mg:Defence:PPDA': { label: 'Pressing Index (PPDA)', short: 'Pressing', hi: 'High press', lo: 'Low press' } };
// THE lower-is-better test — Raw invert, Percentile flip and custom-metric parts all use it.
export const isLowerBetter = f => !!f.lowerBetter && !f.neutral;
// [top/right phrase, bottom/left phrase] for an axis as drawn (inverted or not).
export function axisSides(f) {
  if (f.hiLo) return f.hiLo; // Percentile / custom: up = high index
  const m = indexMeta(f), lb = isLowerBetter(f);
  const more = lb ? m.lo : m.hi, less = lb ? m.hi : m.lo;
  return upIsMore(f) ? [more, less] : [less, more];
}
// Team chart quadrant names: always both axes, Y first, e.g. "HIGH PRESS + LOW XG AGAINST".
export function bothAxesNames(xf, yf) {
  const [yu, yd] = axisSides(yf), [xr, xl] = axisSides(xf);
  return { tr: `${yu} + ${xr}`, tl: `${yu} + ${xl}`, br: `${yd} + ${xr}`, bl: `${yd} + ${xl}` };
}
export function indexMeta(f) {
  if (INDEX_SPECIAL[f.key]) return INDEX_SPECIAL[f.key];
  const base = baseName(f);
  if (f.words) return { label: `${base} Index`, short: base, hi: f.words[0], lo: f.words[1] };
  return isLowerBetter(f)
    ? { label: `${base} Index (lower = higher)`, short: base, hi: `Low ${base}`, lo: `High ${base}` }
    : { label: `${base} Index`, short: base, hi: `High ${base}`, lo: `Low ${base}` };
}
const roundFmt = v => String(Math.round(v));

// Percentile pool over `pool` items, optionally split by scopeOf(item) (own league).
// field(f) -> (item, forced) => 0-100, lower-is-better (non-neutral) fields flipped.
// make(key, valOf, flip) does the same for any value function. An item outside the
// pool is placed against it rather than joining it.
export function percentilePool(pool, scopeOf) {
  const cache = new Map();
  const make = (key, valOf, flip) => {
    if (cache.has(key)) return cache.get(key);
    const groups = new Map();
    for (const p of pool) {
      const v = valOf(p); if (!Number.isFinite(v)) continue;
      const g = scopeOf ? scopeOf(p) : ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(v);
    }
    for (const a of groups.values()) a.sort((x, y) => x - y);
    const fn = (p, forced) => {
      const v = valOf(p, forced); if (!Number.isFinite(v)) return null;
      const arr = groups.get(scopeOf ? scopeOf(p) : ''); if (!arr || !arr.length) return null;
      const q = pctIn(arr, v); return flip ? 100 - q : q;
    };
    cache.set(key, fn); return fn;
  };
  return { field: f => make('f:' + f.key, (p, forced) => f.get(p, forced), isLowerBetter(f)), make };
}

// A saved custom metric {id, name, parts:[{key, w}]} as an axis field: each part ->
// percentile in the pool (flipped if lower is better), weighted average, then that
// average -> a final 0-100 percentile in the same pool. Null if < 2 usable parts.
export function customMetricField(cm, baseFields, pp) {
  const parts = cm.parts.map(pt => ({ f: baseFields.find(f => f.key === pt.key && !f.hint), w: Number(pt.w) > 0 ? Number(pt.w) : 1 })).filter(x => x.f);
  if (parts.length < 2) return null;
  const avg = (p, forced) => {
    let sum = 0, ws = 0;
    for (const { f, w } of parts) { const v = pp.field(f)(p, forced); if (v == null) return null; sum += v * w; ws += w; }
    return sum / ws;
  };
  const word = cm.name.replace(/\s+index$/i, '').trim() || cm.name;
  return { key: 'cm:' + cm.id, group: 'Custom metrics', label: cm.name, short: cm.name, custom: true, pctDomain: true, fmt: roundFmt,
    hiLo: [`High ${word}`, `Low ${word}`], get: pp.make('cm:' + cm.id + ':' + cm.parts.map(p => p.key + '*' + p.w).join(','), avg, false) };
}
const CUSTOM_DEFAULT_KEY = 'scoutIndex.teamChart.customMetrics.v1';
function readCustomMetrics(key) {
  try { const v = JSON.parse(window.localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter(m => m && m.id && m.name && Array.isArray(m.parts)) : []; } catch (e) { return []; }
}

// Median quadrant names. Each corner names the axes it is better on (or, for the
// corner that is worse on both, describes both), so a low-xG-Against corner reads
// "Low xG Against", never a technically-true-but-backwards "High xG Against".
export function medianQuadrant(xf, yf, mx, my) {
  const names = {}, alt = {}, tint = {};
  for (const [key, top, right] of [['tr', true, true], ['tl', true, false], ['br', false, true], ['bl', false, false]]) {
    const yGood = top === upIsGood(yf), xGood = right === upIsGood(xf);
    const wy = sidePhrase(yf, top), wx = sidePhrase(xf, right);
    const join = () => {
      const [a, b] = [wy.split(' '), wx.split(' ')];
      return !yf.words && !xf.words && a[0] === b[0] ? `${a[0]} ${baseName(yf)} & ${baseName(xf)}` : `${wy} & ${wx}`;
    };
    names[key] = yGood && !xGood ? wy : xGood && !yGood ? wx : join();
    alt[key] = yGood && xGood ? 'Above both' : !yGood && !xGood ? 'Below both' : `Above ${yGood ? baseName(yf) : baseName(xf)}`;
    tint[key] = yGood && xGood ? 'best' : xGood ? 'x' : yGood ? 'y' : null;
  }
  return { xSplit: mx, ySplit: my, names, alt, tint, median: true };
}

// Colour by metric: rank-based (a dot's position within the plotted values, so one
// extreme value can't wash everyone else out and the median dot is the middle
// colour). Red -> gold -> green (the app's percentile-bar gradient) with green at
// the better end; neutral fields (age, height, value...) get a plain blue ramp.
// Colour-by-metric: value-based (not rank-based), scale ends clamped to the
// plotted sample's 5th/95th percentile so one outlier can't wash everything
// out. Diverging palettes centre on the sample's MEDIAN (not the midpoint of
// the 5-95 span); sequential palettes just sweep low->high. `reverseToggle`
// is the user's explicit "Reverse" control; it starts pre-seeded from the
// field's own known better-direction (upIsGood) so the smart default already
// points green/high-end at "good" values, and the toggle flips it from there.
function metricPaletteScale(values, f, paletteKey, reverseToggle) {
  const vals = values.filter(Number.isFinite).sort((a, b) => a - b), n = vals.length;
  if (!n) return null;
  const palette = METRIC_PALETTES[paletteKey] || METRIC_PALETTES.rgg;
  const lo = percentileOf(vals, 5), hi = percentileOf(vals, 95), med = percentileOf(vals, 50);
  const autoFlip = !upIsGood(f);
  const reverse = reverseToggle !== autoFlip;
  const color = v => paletteColorAt(paletteKey, valueToUnitT(v, { lo, hi, median: med, kind: palette.kind, reverse }));
  return { kind: palette.kind, reverse, color, min: lo, max: hi, med, stops: paletteGradientStops(paletteKey, reverse) };
}
const PLAIN_SWATCH = '#cbd5e1';
// Colour by League: the dataviz reference categorical palette (dark steps), with its
// red slot swapped for brown, its orange for lime and its magenta for purple, because
// red means "highlighted" here (OKLab dE from the highlight red: orange 6.2 -> lime
// 39.7; magenta 8.9 -> purple 36.3, >= 20 from every other slot and the Other grey,
// 6.2:1 on white). In a scatter only the first three stay clearly apart in every
// pair, so they go to the three most common leagues; 9+ fold into "Other leagues".
const LEAGUE_COLORS = ['#3987e5', '#bef264', '#199e70', '#c98500', '#8800f8', '#008300', '#9085e9', '#a0703c'];
const LEAGUE_OTHER = '#94a3b8';

// "Colour by League strength (5 groups)" (item 4) — the same level buckets
// used everywhere else a league/team/player's strength gets bucketed (League
// Styles' levelBucket, Team Index's score bands): Elite 85+, Strong 70-84,
// Mid 55-69, Weak 40-54, Below 40. Two fixed low->high palettes to switch
// between; a caller opts in by passing `strengthOf(p)` (a 0-100 number).
const STRENGTH_BUCKETS = [
  { key: 'elite', label: 'Elite (85+)', min: 85 },
  { key: 'strong', label: 'Strong (70-84)', min: 70 },
  { key: 'mid', label: 'Mid (55-69)', min: 55 },
  { key: 'weak', label: 'Weak (40-54)', min: 40 },
  { key: 'verylow', label: 'Below 40', min: -Infinity },
];
const strengthBucketOf = v => (v == null ? null : STRENGTH_BUCKETS.find(b => v >= b.min));
const STRENGTH_PALETTES = {
  A: { label: 'Red–Yellow–Green–Blue', colors: { verylow: '#ef4444', weak: '#eab308', mid: '#22c55e', strong: '#38bdf8', elite: '#1d4ed8' } },
  B: { label: 'Red–Orange–Yellow–Green', colors: { verylow: '#ef4444', weak: '#f97316', mid: '#eab308', strong: '#86efac', elite: '#15803d' } },
};

const GROUP_RED = '#ef4444';
const GROUP_OUT = '#94a3b8';
const OPS = { le: ['≤', (a, b) => a <= b], eq: ['=', (a, b) => a === b], ge: ['≥', (a, b) => a >= b] };

// ── Player score quadrants (both axes scores) ────────────────────────────────
// The current-level axis splits at the target band; the potential axis one band
// higher (potential >= current for every player, so an equal split would leave one
// quadrant permanently empty). Auto target = the band cutoff closest to the median
// current score on the plot.
function playerScoreQuad(xf, yf, topPts, targetMin, roleKey) {
  // Archetype quadrant (any position): fixed 50/50 split, Feature Q's own
  // four names for that position — independent of scoreScale/CHART_TIERS
  // banding, which don't apply to a pool-relative percentile pair.
  const quadXIsX = xf.key === 'quadX' && yf.key === 'quadY';
  const quadXIsY = xf.key === 'quadY' && yf.key === 'quadX';
  if ((quadXIsX || quadXIsY) && ARCHETYPE_CONFIG[roleKey]) {
    if (!topPts.length) return null;
    const qn = ARCHETYPE_CONFIG[roleKey].quadrant.names;
    // config's "x" axis (quadX) on the chart's x vs on the chart's y flips which corner is which.
    const names = quadXIsX
      ? { tr: qn.both, tl: qn.yOnly, br: qn.xOnly, bl: qn.neither }
      : { tr: qn.both, tl: qn.xOnly, br: qn.yOnly, bl: qn.neither };
    return { xSplit:50, ySplit:50, names, alt:names, tint:{ tr:'best', br:'x', tl:'y', bl:null } };
  }
  if (!xf.scoreScale || !yf.scoreScale || !topPts.length) return null;
  const xPot = POTENTIAL_KEYS.has(xf.key) && CURRENT_KEYS.has(yf.key);
  const yPot = POTENTIAL_KEYS.has(yf.key) && CURRENT_KEYS.has(xf.key);
  const cur = yPot ? 'x' : 'y';
  const vals = topPts.map(d => d[cur]).sort((a, b) => a - b), med = vals[Math.floor(vals.length / 2)];
  const autoTier = TARGET_TIERS.reduce((best, t) => Math.abs(t.min - med) < Math.abs(best.min - med) ? t : best, TARGET_TIERS[0]);
  const target = TARGET_TIERS.find(t => t.min === targetMin) || autoTier;
  const i = CHART_TIERS.indexOf(target), next = i > 0 ? CHART_TIERS[i - 1] : target;
  const pair = xPot || yPot, potSplit = pair ? next.min : target.min;
  const names = xPot ? { tr:'The Best', tl:'Peaked', br:'High Ceiling', bl:'Mid' }
    : yPot ? { tr:'The Best', tl:'High Ceiling', br:'Peaked', bl:'Mid' }
    : { tr:'High on both', tl:`High ${shortLabel(yf.label)}`, br:`High ${shortLabel(xf.label)}`, bl:'Below target' };
  return { xSplit: xPot ? potSplit : target.min, ySplit: yPot ? potSplit : target.min, names, target, autoTier, next, pair };
}

// Plural form of the position-group part of contextLabel, for the players
// scatter's short default subtitle ("86 Attackers", "81 Central Mids").
// Falls back to a bare "+s" for any caller whose contextLabel doesn't match
// (e.g. Team Index/Custom Scatter, which use contextLabel for something
// else entirely and never hit the default-subtitle code path that needs this).
const POSITION_PLURAL = {
  'All positions': 'Players',
  'Goalkeeper': 'Goalkeepers',
  'Centre Back': 'Centre Backs',
  'Fullback': 'Fullbacks',
  'Central Mid': 'Central Mids',
  'Attacker': 'Attackers',
  'Striker': 'Strikers',
};

// ── Shared chart view ────────────────────────────────────────────────────────
// Everything interactive about the scatter chart, for any kind of item (players,
// teams). The page-specific parts come in as props: the axis fields, colour modes,
// tooltip lines, group-highlight conditions, and what a double-click opens.
export function ScatterView({ items, searchPool, idOf, nameOf, subOf, tooltipLines, buildFields: buildFieldsFor, defaultX, defaultY,
  metricLabel = 'Per-90 value', colorModes, colorOf: colorOfMode, legendBase, scoreQuad, targetTiers, groups = [], leagueOf,
  noun = 'player', openLabel = 'Open profile', onSelect, onClose, contextLabel, defaultMedianOn = true, defaultSample = 50, archetypeSeasonLabel,
  axesSeasonLabel, showAxesModeToggle, axesMode, setAxesMode, showArchetypeDetailToggle, archetypeDetail, setArchetypeDetail, genericSeasonLabel,
  showLeaning, setShowLeaning, shortSubtitle = false, badgeOf = null, indexMode = false, customMetricsKey = CUSTOM_DEFAULT_KEY, badgeLabel = 'Badges', badgeNote = null,
  selectOnClick = false, autoHighlightIds = null, strengthOf = null, labelStorageKey = null }) {
  // searchPool: an unfiltered roster to search for the "ignores filters" add — falls
  // back to items (no override) when the caller doesn't have one (e.g. Team Index).
  const pool = searchPool && searchPool.length ? searchPool : items;
  const hasOverridePool = pool !== items;
  const isMobile = useIsMobile();
  const [n, setN] = useState(defaultSample);
  const [xKey, setXKey] = useState(defaultX);
  const [yKey, setYKey] = useState(defaultY);
  // If the page's default Y changes (e.g. a season gets selected) and Y is still on the
  // old default, move with it; a Y the user picked stays.
  const lastDefaultY = useRef(defaultY);
  useEffect(() => { if (lastDefaultY.current !== defaultY) { setYKey(k => (k === lastDefaultY.current ? defaultY : k)); lastDefaultY.current = defaultY; } }, [defaultY]);
  const [metricMode, setMetricMode] = useState('val'); // 'val' (raw / per-90 value) | 'pct' (percentile)
  const [colorBy, setColorBy] = useState(colorModes[0]?.[0] ?? 'plain');
  const [colorKey, setColorKey] = useState(defaultY); // colour-by-metric field
  const [paletteKey, setPaletteKey] = useState('rgg'); // colour-by-metric palette (section 1)
  const [reverseMetric, setReverseMetric] = useState(false); // explicit "Reverse" toggle
  const [plainColor, setPlainColor] = useState(null); // Solid mode: null = theme default (white/black)
  const [strengthPalette, setStrengthPalette] = useState('A'); // "Colour by League strength" palette switch (item 4)
  const [quadThemeKey, setQuadThemeKey] = useState('tealLilac'); // "Quadrant colours" theme (section 3)
  const [showDate, setShowDate] = useState(true); // export footer date (section 5)
  const [highlightStyle, setHighlightStyle] = useState('full'); // 'full' | 'dot' | 'label'
  const [quadNames, setQuadNames] = useState({}); // user overrides for the four quadrant labels
  const [showNames, setShowNames] = useState(true);
  // Group mode only: also label every non-group player, not just the group.
  // Off by default — group labels always keep placement priority over these.
  const [groupFullLabels, setGroupFullLabels] = useState(false);
  const [hidden, setHidden] = useState(() => new Set());
  // Archetype colour mode only: legend entries the user has clicked to force-
  // label every matching player (Simple mode labels the whole family). A
  // separate mechanism from `hidden` — clicking a legend swatch means
  // something different in this colour mode (see the legend render below).
  const [labelledKeys, setLabelledKeys] = useState(() => new Set());
  const [fadeOthers, setFadeOthers] = useState(false); // off by default
  const toggleLabelledKey = k => setLabelledKeys(prev => { const s = new Set(prev); s.has(k) ? s.delete(k) : s.add(k); return s; });
  const [showCounts, setShowCounts] = useState(true); // legend numbers — every colour mode, on by default
  const [hover, setHover] = useState(null); // {d, left, top}
  // hover.d is only refreshed by a real mousemove over a NEW point id (see
  // onMove's dedup check below) — if the mouse sits still while the season
  // filter (or the axis selection) changes underneath it, the tooltip would
  // otherwise keep showing the pre-change player/values until the next real
  // mouse movement, which can read as "nothing changed" even though the
  // whole plot did. Clear it on every change that can alter what a given
  // point means, so a frozen tooltip can never show stale data.
  useEffect(() => { setHover(null); }, [xKey, yKey, contextLabel]);
  // Highlighted items, in pick order (up to HL_MAX). Plain click / search: see below.
  // autoHighlightIds (League Styles' Next Move chart): a caller-computed "recommended"
  // set (pivot + similar leagues) that re-applies whenever its array identity changes
  // (the caller memoizes it on whatever actually drives it, e.g. pivot/mode) — a manual
  // highlight the user picks in between stays until the next real change. Every other
  // caller omits the prop, so this is a no-op for them.
  const [highlightIds, setHighlightIds] = useState(() => autoHighlightIds || []);
  const lastAutoHL = useRef(autoHighlightIds);
  useEffect(() => {
    if (autoHighlightIds && autoHighlightIds !== lastAutoHL.current) { setHighlightIds(autoHighlightIds); lastAutoHL.current = autoHighlightIds; }
  }, [autoHighlightIds]);
  // Ids added via the "ignores filters" search — exempt from the rankById-pruning
  // effect below, and drawn with a dashed ring since they're not part of the real
  // filtered cohort.
  const [forcedIds, setForcedIds] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const [forceQuery, setForceQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportTheme, setExportTheme] = useState('dark'); // 'dark' | 'light'
  // Editable labels (item 5): title/subtitle/axis-titles/legend-text/point-
  // name overrides all live in one small store, persisted per labelStorageKey.
  const [labelStore, setLabelStore] = useState(() => loadLabelStore(labelStorageKey));
  useEffect(() => { saveLabelStore(labelStorageKey, labelStore); }, [labelStorageKey, labelStore]);
  const resetLabelStore = () => setLabelStore({});
  const hasLabelEdits = Object.keys(labelStore).length > 0;
  const customTitle = labelStore.title || '';
  const setCustomTitle = v => setLabelStore(s => ({ ...s, title: v }));
  const customSubtitle = labelStore.subtitle || ''; // blank = auto subtitle
  const setCustomSubtitle = v => setLabelStore(s => ({ ...s, subtitle: v }));
  const axisTitleOverride = fieldKey => labelStore.axisTitles?.[fieldKey] || '';
  const setAxisTitleOverride = (fieldKey, v) => setLabelStore(s => ({ ...s, axisTitles: { ...(s.axisTitles || {}), [fieldKey]: v } }));
  const legendOverride = key => labelStore.legend?.[key];
  const renameLegend = (key, current) => {
    const v = window.prompt('Rename this legend entry (blank resets it):', current);
    if (v == null) return;
    setLabelStore(s => { const legend = { ...(s.legend || {}) }; v.trim() ? legend[key] = v.trim() : delete legend[key]; return { ...s, legend }; });
  };
  const pointNameOverride = id => labelStore.points?.[id];
  const renamePoint = (id, current) => {
    const v = window.prompt('Rename this point\'s label (blank resets it):', current);
    if (v == null) return;
    setLabelStore(s => { const points = { ...(s.points || {}) }; v.trim() ? points[id] = v.trim() : delete points[id]; return { ...s, points }; });
  };
  const [trimLow, setTrimLow] = useState(false);
  const [targetMin, setTargetMin] = useState(null); // score-quadrant target level; null = auto
  const [exportLegend, setExportLegend] = useState(false); // band/position counts in the export header
  const [soloLabel, setSoloLabel] = useState(false); // single-highlight mode: only the highlighted item is named
  const [excluded, setExcluded] = useState(() => new Set()); // items removed from the plot by hand
  const [medianOn, setMedianOn] = useState(defaultMedianOn); // median lines + median quadrants on non-score axes
  const [groupKey, setGroupKey] = useState('off'); // group highlight: 'off' | a groups[].key
  const [groupOp, setGroupOp] = useState('le');
  const [groupNum, setGroupNum] = useState(null);
  const [groupChoice, setGroupChoice] = useState('');
  const [width, setWidth] = useState(900);
  const wrapRef = useRef(null), canvasRef = useRef(null), layoutRef = useRef(null);
  const H = isMobile ? 400 : 580;
  const Noun = noun[0].toUpperCase() + noun.slice(1);

  // Badges (needs badgeOf), Raw/Percentile values, pool scope and custom combined metrics
  // (indexMode) — Team chart only; the player chart passes none of these props.
  const [badgeOn, setBadgeOn] = useState(false);
  const [labelLines, setLabelLines] = useState(true); // leader lines from names to dots/badges
  const [badgeSize, setBadgeSize] = useState('s');
  const [badgeTick, setBadgeTick] = useState(0);
  const [valueMode, setValueMode] = useState('raw'); // 'raw' | 'pct'
  const [invertLB, setInvertLB] = useState(true); // Raw mode: lower-is-better axes drawn inverted (better = up/right)
  const [pctScope, setPctScope] = useState('chart'); // 'chart' = every item plotted | 'league' = within own league
  const [customMetrics, setCustomMetrics] = useState(() => (indexMode ? readCustomMetrics(customMetricsKey) : []));
  useEffect(() => { if (indexMode) { try { window.localStorage.setItem(customMetricsKey, JSON.stringify(customMetrics)); } catch (e) { /* private mode etc. */ } } }, [indexMode, customMetricsKey, customMetrics]);
  const [cmOpen, setCmOpen] = useState(false);
  const blankDraft = () => ({ name: '', parts: [{ key: '', w: 1 }, { key: '', w: 1 }] });
  const [cmDraft, setCmDraft] = useState(blankDraft);
  const isIndex = !!indexMode && valueMode === 'pct';

  // The plotted set (Sample minus removed items) — also the percentile pool.
  const sample = useMemo(() => items.slice(0, Math.max(1, n)), [items, n]);
  const top = useMemo(() => (excluded.size ? sample.filter(p => !excluded.has(idOf(p))) : sample), [sample, excluded, idOf]);
  const removedHere = sample.length - top.length;

  const baseFields = useMemo(() => buildFieldsFor(metricMode), [buildFieldsFor, metricMode]);
  // Percentile of a field's value within the pool: the teams on the chart, or only those
  // in the same league. Lower-is-better fields are flipped (100 - pct), neutral ones
  // (age, value) never are. An item outside the pool (highlighted beyond the Sample) is
  // placed against the pool rather than joining it.
  const scopeOf = indexMode && pctScope === 'league' && leagueOf ? leagueOf : null;
  const pctFor = useMemo(() => percentilePool(top, scopeOf), [top, scopeOf]);
  // Custom combined metrics (customMetricField above).
  const customFields = useMemo(() => (indexMode ? customMetrics.map(cm => customMetricField(cm, baseFields, pctFor)).filter(Boolean) : []),
    [indexMode, customMetrics, baseFields, pctFor]);
  const fields = useMemo(() => (customFields.length ? [...baseFields, ...customFields] : baseFields), [baseFields, customFields]);
  const real = fields.filter(f => !f.hint);
  const pickField = (k, dflt) => real.find(f => f.key === k) || real.find(f => f.key === dflt) || real[0];
  const toIndex = useCallback(f => {
    if (!isIndex || f.custom) return f;
    const m = indexMeta(f);
    return { ...f, label: m.label, short: m.short, hiLo: [m.hi, m.lo], pctDomain: true, scoreScale: false, fmt: roundFmt,
      lowerBetter: false, pctInverted: false, invertedDirection: false, words: undefined, index: true, get: pctFor.field(f) };
  }, [isIndex, pctFor]);
  // Raw mode, "Invert lower-is-better": plot -value (so better = up/right) and show the
  // real numbers (field.neg). Same isLowerBetter list as Percentile and custom metrics.
  const toAxis = useCallback(f => {
    if (isIndex) return toIndex(f);
    if (!indexMode || !invertLB || f.pctDomain || !isLowerBetter(f)) return f;
    return { ...f, neg: true, invertedDirection: true, lowerNote: f.key === 'mg:Defence:PPDA' ? 'more intense' : 'better',
      get: (p, forced) => { const v = f.get(p, forced); return Number.isFinite(v) ? -v : v; } };
  }, [isIndex, toIndex, indexMode, invertLB]);
  const xf = useMemo(() => toAxis(pickField(xKey, defaultX)), [toAxis, fields, xKey, defaultX]);
  const yf = useMemo(() => toAxis(pickField(yKey, defaultY)), [toAxis, fields, yKey, defaultY]);
  const cf = pickField(colorKey, defaultY);
  // Percentile mode: four coloured quadrants, so switch to the four-colour theme on entry.
  useEffect(() => { if (isIndex) setQuadThemeKey('four'); }, [isIndex]);
  // A field can disappear (e.g. role scores when the position group changes, or the
  // improvement axes in weighted mode): go back to the defaults rather than silently
  // showing whatever field happens to be first.
  useEffect(() => {
    if (!real.some(f => f.key === xKey)) setXKey(defaultX);
    if (!real.some(f => f.key === yKey)) setYKey(defaultY);
    if (!real.some(f => f.key === colorKey)) setColorKey(defaultY);
  }, [fields]); // only when the field list changes
  // De-duplicated by key: 'metric' and 'plain' are always offered, so a caller
  // whose own colorModes already includes one of those keys (or passes none at
  // all) can't produce a repeated <option> / duplicate React key.
  const allColorModes = useMemo(() => {
    const combined = [...colorModes, ...(leagueOf ? [['league', 'League']] : []), ...(strengthOf ? [['strength', 'League strength (5 groups)']] : []), ['metric', 'Metric…'], ['quadrant', 'Quadrant'], ['plain', 'Solid']];
    const seen = new Set();
    return combined.filter(([k]) => (seen.has(k) ? false : (seen.add(k), true)));
  }, [colorModes, leagueOf, strengthOf]);
  useEffect(() => { if (!allColorModes.some(m => m[0] === colorBy)) setColorBy(colorModes[0]?.[0] ?? 'plain'); }, [allColorModes, colorModes, colorBy]);

  const groupDef = groups.find(g => g.key === groupKey) || null;
  useEffect(() => { setHidden(new Set()); }, [colorBy, colorKey, groupKey]);
  // archetypeDetail (Simple/Detailed) changes what a legend key even means
  // (an archetype name vs. a family token) — stale selections would silently
  // mislabel the wrong players, so clear on every relevant mode change.
  useEffect(() => { setLabelledKeys(new Set()); setFadeOthers(false); }, [colorBy, archetypeDetail]);
  useEffect(() => { if (groupDef?.kind === 'number' && groupNum == null) setGroupNum(groupDef.def); }, [groupDef, groupNum]);

  const rankById = useMemo(() => new Map(items.map((p, i) => [idOf(p), i + 1])), [items, idOf]);
  // A forced-in id (added despite filters) is exempt from this prune — it was never
  // going to be in rankById, that's the point.
  useEffect(() => { if (highlightIds.some(id => !rankById.has(id) && !forcedIds.has(id))) setHighlightIds(ids => ids.filter(id => rankById.has(id) || forcedIds.has(id))); }, [rankById, highlightIds, forcedIds]);
  // Keep forcedIds trimmed to whatever's still highlighted, so unhighlighting,
  // Clear all, Escape and HL_MAX eviction all clean it up without each needing
  // its own forcedIds update.
  useEffect(() => { setForcedIds(prev => { const next = new Set([...prev].filter(id => highlightIds.includes(id))); return next.size === prev.size ? prev : next; }); }, [highlightIds]);
  const addHighlight = id => setHighlightIds(ids => (ids.includes(id) || ids.length >= HL_MAX ? ids : [...ids, id]));
  const toggleHighlight = id => setHighlightIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : ids.length >= HL_MAX ? ids : [...ids, id]));
  const unhighlight = id => setHighlightIds(ids => ids.filter(x => x !== id));
  // Add despite filters: searched from `pool` (the unfiltered roster), not `items`.
  const pickForce = p => {
    const id = idOf(p);
    setForcedIds(prev => (prev.has(id) ? prev : new Set(prev).add(id)));
    setExcluded(prev => { if (!prev.has(id)) return prev; const s = new Set(prev); s.delete(id); return s; });
    addHighlight(id);
    setForceQuery('');
  };

  // Group highlight: Sample-only membership test.
  const inGroup = useMemo(() => {
    if (!groupDef) return null;
    if (groupDef.kind === 'number') {
      const [, cmp] = OPS[groupOp];
      return p => { const v = groupDef.get(p); return Number.isFinite(v) && groupNum != null && cmp(v, groupNum); };
    }
    return p => !!groupChoice && groupDef.valueOf(p) === groupChoice;
  }, [groupDef, groupOp, groupNum, groupChoice]);
  const groupChoices = useMemo(() => {
    if (groupDef?.kind !== 'choice') return [];
    const c = new Map();
    for (const p of top) { const v = groupDef.valueOf(p); if (v) c.set(v, (c.get(v) || 0) + 1); }
    return [...c.entries()].map(([value, count]) => ({ value, count, label: groupDef.labelOf(value) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [groupDef, top]);
  const groupLabel = !groupDef ? '' : groupDef.kind === 'number' ? `${groupDef.label} ${OPS[groupOp][0]} ${groupNum ?? ''}` : (groupChoice ? groupDef.labelOf(groupChoice) : groupDef.label);

  // Colour by League: the 8 most common leagues in the Sample get colours (most common
  // first, ties by name); the rest are "Other leagues".
  const leagueColor = useMemo(() => {
    if (colorBy !== 'league' || !leagueOf) return null;
    const c = new Map();
    for (const p of top) { const l = leagueOf(p); if (l) c.set(l, (c.get(l) || 0) + 1); }
    const order = [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(e => e[0]);
    return new Map(order.slice(0, LEAGUE_COLORS.length).map((l, i) => [l, LEAGUE_COLORS[i]]));
  }, [colorBy, leagueOf, top]);
  // Colour-by-metric: value-based, clamped to the Sample's (minus removed items) 5th-95th percentile.
  const mScale = useMemo(() => (colorBy === 'metric' ? metricPaletteScale(top.map(p => cf.get(p)), cf, paletteKey, reverseMetric) : null), [colorBy, top, cf, paletteKey, reverseMetric]);

  // x/y only, no colour — built BEFORE the median/quadrant split below, so
  // "Colour by Quadrant" can read the split without a circular dependency
  // (colour needs the quadrant; the quadrant needs these points' x/y; x/y used
  // to be computed in the SAME pass as colour, which would have made colour
  // depend on itself through the quadrant).
  // Editable point labels (item 5): overrides the DRAWN name only — search
  // (norm(nameOf(p))) and the "ignores filters" add still match on the real
  // name, so a renamed point is never impossible to find again.
  const displayNameOf = p => pointNameOverride(idOf(p)) || nameOf(p);
  const toPointXY = useCallback((p, extra) => {
    const forced = forcedIds.has(idOf(p));
    return { p, id: idOf(p), name: displayNameOf(p), x: xf.get(p, forced), y: yf.get(p, forced), rank: rankById.get(idOf(p)), extra };
  }, [xf, yf, rankById, idOf, nameOf, forcedIds, labelStore]);
  const allTopPts = useMemo(() => top.map(p => toPointXY(p, false)).filter(d => Number.isFinite(d.x) && Number.isFinite(d.y)), [top, toPointXY]);
  // "Hide low outliers": same rule as PlayerCard's squad chart — drop points more
  // than 2 SD below the mean, checked on each axis (only with 5+ points).
  const topPtsXY = useMemo(() => {
    if (!trimLow || allTopPts.length <= 4) return allTopPts;
    const floor = k => { const v = allTopPts.map(d => d[k]), m = v.reduce((a, b) => a + b, 0) / v.length;
      return m - 2 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
    const fx = floor('x'), fy = floor('y');
    return allTopPts.filter(d => d.x >= fx && d.y >= fy);
  }, [allTopPts, trimLow]);
  const trimmed = allTopPts.length - topPtsXY.length;

  // Computed before median so a custom scoreQuad (e.g. CM Possession vs
  // Defensive — fixed 50/50 split, not scoreScale) can suppress the median
  // lines too, the same way the built-in current/potential quadrant already
  // does via the scoreScale check below.
  // Percentile mode: fixed 50/50 split, each corner named from both axes (Y first),
  // e.g. "HIGH PRESS + HIGH PACE".
  const indexQuad = useMemo(() => {
    if (!isIndex) return null;
    const names = bothAxesNames(xf, yf);
    return { xSplit: 50, ySplit: 50, names, alt: { tr: 'High both', tl: axisSides(yf)[0], br: axisSides(xf)[0], bl: 'Low both' }, tint: { tr: 'best', br: 'x', tl: 'y', bl: null } };
  }, [isIndex, xf, yf]);
  const sQuad = useMemo(() => indexQuad || (scoreQuad ? scoreQuad(xf, yf, topPtsXY, targetMin) : null), [indexQuad, scoreQuad, xf, yf, topPtsXY, targetMin]);
  // Medians of the PLOTTED items, on each non-score axis — of whatever the axis
  // shows (raw value or percentile). "Colour by Quadrant" needs this split to
  // mean anything, so it's still computed with the Median split DISPLAY toggle
  // off — that toggle only hides the lines/shading, the colour mode still needs
  // the quadrant itself to exist.
  const median = useMemo(() => {
    if ((!medianOn && colorBy !== 'quadrant') || !topPtsXY.length || (xf.scoreScale && yf.scoreScale) || sQuad) return null;
    const mx = xf.scoreScale ? null : medianOf(topPtsXY.map(d => d.x)), my = yf.scoreScale ? null : medianOf(topPtsXY.map(d => d.y));
    return { x: mx, y: my, xText: mx == null ? '' : valueText(mx, xf), yText: my == null ? '' : valueText(my, yf) };
  }, [medianOn, colorBy, topPtsXY, xf, yf, sQuad]);
  // Team chart (indexMode): median quadrants name both axes too, same wording as Percentile.
  const autoQuad = useMemo(() => {
    if (sQuad) return sQuad;
    if (!median || median.x == null || median.y == null) return null;
    const mq = medianQuadrant(xf, yf, median.x, median.y);
    return indexMode ? { ...mq, names: bothAxesNames(xf, yf) } : mq;
  }, [sQuad, median, xf, yf, indexMode]);
  useEffect(() => { setQuadNames({}); }, [xKey, yKey]);
  const quad = useMemo(() => {
    if (!autoQuad) return null;
    const set = Object.fromEntries(Object.entries(quadNames).filter(([, v]) => v && v.trim()).map(([k, v]) => [k, v.trim()]));
    if (!Object.keys(set).length) return autoQuad;
    const alt = { ...(autoQuad.alt || {}) };
    for (const k of Object.keys(set)) alt[k] = set[k]; // a custom label never swaps to the short fallback
    return { ...autoQuad, names: { ...autoQuad.names, ...set }, alt };
  }, [autoQuad, quadNames]);
  const quadNote = sQuad ? `quadrants: ${shortLabel(yf.label)} ≥ ${sQuad.ySplit} · ${shortLabel(xf.label)} ≥ ${sQuad.xSplit}`
    : median ? `median${median.x != null && median.y != null ? 's' : ''}: ${[median.y != null && `${baseName(yf)} ${median.yText}`, median.x != null && `${baseName(xf)} ${median.xText}`].filter(Boolean).join(' · ')}` : '';

  // The colour a point gets when no group is overriding it — used as-is when
  // there's no group, and reused (instead of the forced red/grey) by every
  // group-like mechanism (Team group, an age filter, any future groups[]
  // entry) when Label-only is selected, so "keeps its normal colour" holds
  // for every grouping option, not just the plain highlightIds case. Defined
  // AFTER `quad` so "Colour by Quadrant" can read it directly, with no cycle.
  const underlyingColorOf = useCallback(p => {
    if (colorBy === 'plain') return plainColor ? { g: 'all', color: plainColor } : { g: 'all', color: PLAIN_SWATCH, plain: true };
    if (colorBy === 'league' && leagueColor) { const l = leagueOf(p); return leagueColor.has(l) ? { g: 'L:' + l, color: leagueColor.get(l) } : { g: 'L:other', color: LEAGUE_OTHER }; }
    if (colorBy === 'strength' && strengthOf) {
      const b = strengthBucketOf(strengthOf(p));
      return b ? { g: 's:' + b.key, color: STRENGTH_PALETTES[strengthPalette].colors[b.key] } : { g: 'none', color: NODATA_COLOR };
    }
    if (colorBy === 'metric') { const v = cf.get(p); return mScale && Number.isFinite(v) ? { g: 'val', color: mScale.color(v) } : { g: 'none', color: NODATA_COLOR }; }
    if (colorBy === 'quadrant') {
      if (!quad) return { g: 'none', color: NODATA_COLOR };
      const forced = forcedIds.has(idOf(p));
      const xv = xf.get(p, forced), yv = yf.get(p, forced);
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) return { g: 'none', color: NODATA_COLOR };
      const corner = (yv >= quad.ySplit ? 't' : 'b') + (xv >= quad.xSplit ? 'r' : 'l');
      const qDot = (QUADRANT_THEMES[quadThemeKey] || QUADRANT_THEMES.tealLilac).dot;
      return { g: 'q:' + corner, color: qDot[corner] };
    }
    return colorOfMode(p, colorBy);
  }, [colorOfMode, colorBy, cf, mScale, plainColor, leagueColor, leagueOf, quad, quadThemeKey, xf, yf, forcedIds, idOf, strengthOf, strengthPalette]);

  const colorOf = useCallback(p => {
    // A forced-in player (added despite filters) always reads as a group member —
    // the point of that search is to compare them against the group, not to test
    // whether they actually belong to it.
    if (inGroup) {
      const isIn = inGroup(p) || forcedIds.has(idOf(p));
      if (highlightStyle === 'label') {
        // Label-only: no red/grey override at all, for anyone, group member
        // or not — keep the real underlying colour AND its real `g` (so the
        // legend counts by that, e.g. by archetype, not by in/out). `muted`
        // still flags non-members, but only for the labelling bookkeeping
        // below (who gets a forced name) — the draw code no longer lets
        // `muted` force a flat grey fill when this style is active.
        const under = underlyingColorOf(p);
        return isIn ? { ...under, inGrp: true } : { ...under, muted: true, inGrp: false };
      }
      return isIn ? { g: 'in', color: GROUP_RED, inGrp: true } : { g: 'out', color: GROUP_OUT, muted: true, inGrp: false };
    }
    return underlyingColorOf(p);
  }, [inGroup, underlyingColorOf, forcedIds, idOf, highlightStyle]);

  // Colour attached once the quadrant split (if any) is known.
  const topPts = useMemo(() => topPtsXY.map(d => ({ ...d, ...colorOf(d.p) })), [topPtsXY, colorOf]);

  const toPoint = useCallback((p, extra) => {
    const forced = forcedIds.has(idOf(p));
    return { p, id: idOf(p), name: displayNameOf(p), x: xf.get(p, forced), y: yf.get(p, forced), rank: rankById.get(idOf(p)), extra, ...colorOf(p) };
  }, [xf, yf, rankById, colorOf, idOf, nameOf, forcedIds, labelStore]);

  // Resolve each highlighted id against `items` first; a forced-in id that `items`
  // doesn't have (it failed the app's filters) falls back to the search pool.
  const hlItems = useMemo(() => highlightIds.map(id => items.find(p => idOf(p) === id) || (forcedIds.has(id) ? pool.find(p => idOf(p) === id) : null)).filter(Boolean),
    [items, highlightIds, idOf, forcedIds, pool]);
  // A highlighted item outside the plotted set (outside the Sample, a trimmed low
  // outlier, or forced in despite failing the app's filters) is added as an extra
  // point so it still shows.
  const pts = useMemo(() => {
    const extra = [];
    for (const it of hlItems) {
      if (excluded.has(idOf(it)) || topPts.some(d => d.id === idOf(it))) continue;
      const d = toPoint(it, true);
      if (Number.isFinite(d.x) && Number.isFinite(d.y)) extra.push(d);
    }
    const all = extra.length ? [...topPts, ...extra] : topPts;
    // Tag `forced` on every point regardless of whether it came from the Sample
    // or had to be added as an extra — a forced-in player who happens to also
    // pass the app's filters still gets the "added despite filters" note.
    return forcedIds.size ? all.map(d => forcedIds.has(d.id) ? { ...d, forced: true } : d) : all;
  }, [topPts, hlItems, toPoint, excluded, idOf, forcedIds]);
  const hlPointOf = it => pts.find(d => d.id === idOf(it)) || null;
  const hlNames = hlItems.filter(it => hlPointOf(it)).map(nameOf);

  const legend = useMemo(() => {
    const c = {}; topPts.forEach(d => { c[d.g] = (c[d.g] || 0) + 1; });
    // Label-only: no in/out legend either — colours (and so the legend) are
    // exactly as if no group were selected at all; only the dots/labels
    // change. Covers the live view AND the PNG export, since both read
    // this same `legend` array.
    const base = (inGroup && highlightStyle !== 'label') ? [{ key: 'in', label: groupLabel, color: GROUP_RED }, { key: 'out', label: 'Others', color: GROUP_OUT }]
      : colorBy === 'plain' ? [{ key: 'all', label: 'All', color: plainColor || PLAIN_SWATCH }]
      : colorBy === 'league' && leagueColor ? [...[...leagueColor.entries()].map(([l, col]) => ({ key: 'L:' + l, label: l, color: col })), { key: 'L:other', label: 'Other leagues', color: LEAGUE_OTHER }]
      : colorBy === 'strength' ? STRENGTH_BUCKETS.map(b => ({ key: 's:' + b.key, label: b.label, color: STRENGTH_PALETTES[strengthPalette].colors[b.key] }))
      : colorBy === 'metric' ? [
          ...(mScale ? [{ key: 'val', label: baseName(cf), color: mScale.stops[4],
            gradient: { label: baseName(cf), stops: mScale.stops, kind: mScale.kind, min: valueText(mScale.min, cf), med: valueText(mScale.med, cf), max: valueText(mScale.max, cf) } }] : []),
          { key: 'none', label: 'No data', color: NODATA_COLOR }]
      : colorBy === 'quadrant' ? (quad
          ? ['tr', 'br', 'tl', 'bl'].map(k => ({ key: 'q:' + k, label: quad.names[k] || k.toUpperCase(), color: (QUADRANT_THEMES[quadThemeKey] || QUADRANT_THEMES.tealLilac).dot[k] }))
          : [{ key: 'none', label: 'No quadrant split for these axes', color: NODATA_COLOR }])
      : legendBase(colorBy);
    // Editable legend text (item 5) — a renamed entry's own `it.label` is
    // overridden here, upstream of both the live sidebar render and the PNG
    // export header, so both read the same edited text.
    return base.filter(it => c[it.key]).map(it => ({ ...it, count: c[it.key], label: legendOverride(it.key) || it.label }));
  }, [topPts, colorBy, inGroup, groupLabel, legendBase, mScale, cf, plainColor, leagueColor, highlightStyle, quad, quadThemeKey, strengthPalette, labelStore]);
  const groupCount = inGroup ? topPts.filter(d => d.inGrp).length : 0;

  const colorLabel = colorBy === 'metric' ? `Colour: ${baseName(cf)}` : allColorModes.find(o => o[0] === colorBy)?.[1] || colorModes[0]?.[1] || '';
  const autoTitle = `${yf.label} vs ${xf.label}`;
  const title = customTitle.trim() || autoTitle;
  const usesArchetypeAxis = xKey === 'quadX' || xKey === 'quadY' || yKey === 'quadX' || yKey === 'quadY';

  // Short default subtitle (players scatter only — the only caller that
  // passes genericSeasonLabel): "{sample} {Position plural} · {season}"
  // (e.g. "86 Attackers · Career blend", "81 Central Mids · 2026-27"). When
  // both the Feature Q axes and Archetype colour are in play and their
  // season choice differs, the season part becomes "Axes: latest ·
  // Archetypes: career" instead of a single word. Anything beyond sample/
  // position/season (highlighted groups, labelled archetypes, etc.) is
  // left out of the auto text — the editable subtitle field overrides it
  // entirely. Other ScatterView callers (Team Index, Custom Scatter) don't
  // pass genericSeasonLabel and keep the original, fuller default.
  const capitalize1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const seasonTag = label => label.replace(/ (blend|season)$/, ''); // "career blend" -> "career", "latest season" -> "latest"
  const archActive = colorBy === 'archetype' && archetypeSeasonLabel;
  const axesActive = usesArchetypeAxis && axesSeasonLabel;
  let autoSubtitle;
  if (shortSubtitle) {
    // Custom Scatter: no CSV file name, no row count, no "Sample" wording.
    autoSubtitle = `Custom Scatter "${sample.length} ${noun}s"`;
  } else if (genericSeasonLabel != null) {
    const seasonPart = (archActive && axesActive)
      ? (archetypeSeasonLabel === axesSeasonLabel ? capitalize1(archetypeSeasonLabel) : `Axes: ${seasonTag(axesSeasonLabel)} · Archetypes: ${seasonTag(archetypeSeasonLabel)}`)
      : archActive ? capitalize1(archetypeSeasonLabel)
      : axesActive ? capitalize1(axesSeasonLabel)
      : capitalize1(genericSeasonLabel);
    const positionKey = (contextLabel || '').split(' · ')[0];
    const positionPlural = POSITION_PLURAL[positionKey] || (positionKey.endsWith('s') ? positionKey : positionKey + 's');
    autoSubtitle = `${sample.length} ${positionPlural} · ${seasonPart}`;
  } else {
    const labelledNames = colorBy === 'archetype' && labelledKeys.size
      ? legend.filter(it => labelledKeys.has(it.key)).map(it => it.label)
      : [];
    autoSubtitle = `${sample.length} Sample · ${contextLabel}${isIndex ? ` · Percentiles ${pctScope === 'league' ? 'within own league' : 'within chart'}` : ''}${archActive ? ` · Archetypes: ${archetypeSeasonLabel}` : ''}${axesActive ? ` · Axes: ${axesSeasonLabel}` : ''}${inGroup ? ` · highlighted: ${groupLabel} (${groupCount})` : ''}${hlNames.length ? ` · highlighted: ${hlNames.length > 4 ? `${hlNames.slice(0, 4).join(', ')} +${hlNames.length - 4} more` : hlNames.join(', ')}` : ''}${labelledNames.length ? ` · labelled: ${labelledNames.join(', ')}` : ''}`;
  }
  const subtitle = customSubtitle.trim() || autoSubtitle;

  useEffect(() => {
    const measure = () => { const w = wrapRef.current?.offsetWidth; if (w) setWidth(w); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const archLabelledKeys = colorBy === 'archetype' ? labelledKeys : null;
  const useBadges = !!(badgeOn && badgeOf);
  const drawPts = useMemo(() => (useBadges ? pts.map(d => ({ ...d, badge: badgeOf(d.p) })) : pts), [pts, useBadges, badgeOf]);
  // Load crests for whatever is plotted; redraw (batched) as they arrive.
  useEffect(() => {
    if (!useBadges) return undefined;
    let live = true, timer = null;
    const bump = () => { if (!timer) timer = setTimeout(() => { timer = null; if (live) setBadgeTick(t => t + 1); }, 120); };
    for (const u of new Set(drawPts.map(d => d.badge).filter(Boolean))) if (!BADGE_CACHE.get(u)?.done) loadBadge(u).then(bump);
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [useBadges, drawPts]);
  const drawOpts = { pts: drawPts, xf, yf, hidden, highlightIds, showNames, soloLabel, quad, median, group: !!inGroup, groupFullLabels, highlightStyle, labelledKeys: archLabelledKeys, fadeOthers, showCounts, quadThemeKey,
    badges: useBadges ? { size: BADGE_SIZES[badgeSize], key: badgeSize } : null, leaders: labelLines,
    xTitleText: axisTitleOverride(xf.key) || undefined, yTitleText: axisTitleOverride(yf.key) || undefined };
  useEffect(() => {
    if (!canvasRef.current) return;
    layoutRef.current = drawScatter(canvasRef.current, width, H, window.devicePixelRatio || 1, false, { ...drawOpts, hoverId: hover?.d.id });
  }, [drawPts, xf, yf, hidden, hover, highlightIds, showNames, soloLabel, quad, median, inGroup, groupFullLabels, highlightStyle, archLabelledKeys, fadeOthers, width, H, quadThemeKey, useBadges, badgeSize, badgeTick, labelLines, labelStore]);

  useEffect(() => {
    if (!highlightIds.length) return;
    const onKey = e => { if (e.key === 'Escape') setHighlightIds([]); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [highlightIds]);

  const hitTest = useCallback(e => {
    const L = layoutRef.current, c = canvasRef.current;
    if (!L || !c) return null;
    const rect = c.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best = null, bestD = 12 * 12; // hit target larger than the dot
    for (const d of pts) {
      if (hidden.has(d.g) && !highlightIds.includes(d.id)) continue;
      const dx = L.xS(d.x) - mx, dy = L.yS(d.y) - my, dd = dx*dx + dy*dy;
      if (dd <= bestD) { bestD = dd; best = d; }
    }
    return best ? { d: best, left: L.xS(best.x), top: L.yS(best.y) } : null;
  }, [pts, hidden, highlightIds]);

  const onMove = e => {
    const h = hitTest(e);
    if ((h?.d.id ?? null) !== (hover?.d.id ?? null)) setHover(h);
    e.currentTarget.style.cursor = h ? 'pointer' : 'default';
  };
  // Click highlights just that item; Shift/Ctrl/Cmd-click adds or removes it from the
  // set; a background click clears. Double click opens the card.
  const onClick = e => {
    const h = hitTest(e);
    if (h && (e.shiftKey || e.ctrlKey || e.metaKey)) toggleHighlight(h.d.id);
    else { setHighlightIds(h ? [h.d.id] : []); if (h && selectOnClick && onSelect) onSelect(h.d.p); }
  };
  const onDoubleClick = e => { const h = hitTest(e); if (h && onSelect) onSelect(h.d.p); };

  const download = async () => {
    setBusy(true);
    try {
      await ensureMontserratEmbedded();
      const slug = t => t.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
      const base = customTitle.trim() ? slug(customTitle) : `scatter_${slug(yf.label)}_vs_${slug(xf.label)}`;
      // Footer is ONLY the date, gated by its own toggle — medians/bands/"Scout
      // Index" used to be crammed in here too, but the median lines already
      // show their own values on the chart, so this is just the date now.
      const date = new Date().toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
      const footer = showDate ? date : '';
      // Every crest must be loaded before the PNG is drawn (10 s cap; a crest that never
      // arrives is a dot, same as on screen).
      if (useBadges) await Promise.race([Promise.all(drawPts.map(d => loadBadge(d.badge))), new Promise(res => setTimeout(res, 10000))]);
      const off = document.createElement('canvas');
      drawScatter(off, EXPORT_W, EXPORT_H, 1, true, { ...drawOpts, hoverId: null, title, subtitle, footer, legend: exportLegend ? legend : [], theme: exportTheme });
      await deliverPng(off.toDataURL('image/png'), `${base}_${exportTheme}.png`);
    } finally { setBusy(false); }
  };

  const toggleGroup = g => setHidden(prev => { const s = new Set(prev); s.has(g) ? s.delete(g) : s.add(g); return s; });
  const swap = () => { setXKey(yKey); setYKey(xKey); };

  const matches = useMemo(() => {
    const q = norm(query.trim());
    if (q.length < 2) return [];
    const out = [];
    for (let i = 0; i < items.length && out.length < 8; i++) {
      const p = items[i];
      if (norm(nameOf(p)).includes(q)) out.push({ p, rank: i + 1 });
    }
    return out;
  }, [items, query, nameOf]);
  const pick = p => { setExcluded(prev => { if (!prev.has(idOf(p))) return prev; const s = new Set(prev); s.delete(idOf(p)); return s; }); addHighlight(idOf(p)); setQuery(''); if (selectOnClick && onSelect) onSelect(p); };
  // Same search, but against the unfiltered pool — finds a player the app's own
  // filters (minutes, age, position, ...) would otherwise hide entirely.
  const matchesForce = useMemo(() => {
    if (!hasOverridePool) return [];
    const q = norm(forceQuery.trim());
    if (q.length < 2) return [];
    const out = [];
    for (let i = 0; i < pool.length && out.length < 8; i++) {
      const p = pool[i];
      if (norm(nameOf(p)).includes(q)) out.push({ p, inFilters: rankById.has(idOf(p)) });
    }
    return out;
  }, [pool, forceQuery, nameOf, hasOverridePool, rankById, idOf]);
  const removedItems = useMemo(() => items.filter(p => excluded.has(idOf(p))), [items, excluded, idOf]);

  const fieldGroups = [...new Set(fields.map(f => f.group))];
  const sel = { background:'#0d1220', border:'1px solid #1e2d45', borderRadius:5, color:'#e2e8f4', padding:'5px 6px', fontSize:11, outline:'none', minWidth:0, maxWidth:isMobile?'100%':230 };
  const btn = on => ({ padding:'5px 10px', borderRadius:5, border:`1px solid ${on?'#3b7de8':'#1e2d45'}`, background:on?'#0e2040':'#0d1624', color:on?'#93c5fd':'#94a3b8', fontSize:10.5, fontWeight:600, cursor:'pointer', whiteSpace:'nowrap' });
  const lbl = { fontSize:9, color:'#64748b', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.08em' };
  const col = { display:'flex', flexDirection:'column', gap:3 };
  const fieldSelect = (value, onChange, aria) => (
    <select aria-label={aria} style={sel} value={value} onChange={e => onChange(e.target.value)}>
      {fieldGroups.map(g => <optgroup key={g} label={g}>{fields.filter(f => f.group === g).map(f => <option key={f.key} value={f.key} disabled={!!f.hint}>{f.label}</option>)}</optgroup>)}
    </select>
  );
  const missing = top.length - allTopPts.length;
  const usesMetric = xf.metric || yf.metric || (colorBy === 'metric' && cf.metric);
  const hasNonScore = !xf.scoreScale || !yf.scoreScale;
  const [tip1, tip2, tip3, tip4] = hover ? tooltipLines(hover.d.p) : [];

  return (
    <div style={{ flex:1, overflow:'auto', padding:isMobile?'10px 12px 80px':'12px 16px', display:'flex', flexDirection:'column', gap:10 }}>
      <div style={{ display:'flex', flexWrap:'wrap', alignItems:'flex-end', gap:10 }}>
        <label style={col}><span style={lbl}>Y axis</span>{fieldSelect(yKey, setYKey, 'Y axis')}</label>
        <button title="Swap axes" onClick={swap} style={btn(false)}>⇄</button>
        <label style={col}><span style={lbl}>X axis</span>{fieldSelect(xKey, setXKey, 'X axis')}</label>
        {showAxesModeToggle && (
          <label style={col}><span style={lbl}>Axes</span>
            <div style={{ display:'flex', gap:3 }}>
              <button style={btn(axesMode === 'latest')} onClick={() => setAxesMode('latest')} title="Feature Q axes use each player's own latest qualifying season">Latest season</button>
              <button style={btn(axesMode === 'career')} onClick={() => setAxesMode('career')} title="Feature Q axes blend a player's whole season history, weighted by recency and minutes">Career blend</button>
            </div>
          </label>
        )}
        <label style={col}><span style={lbl}>Sample</span>
          <input aria-label="Sample size" type="number" min={1} max={1000} value={n} onChange={e => setN(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
            style={{ ...sel, width:70 }}/>
        </label>
        <label style={col}><span style={lbl}>Colour by</span>
          <select aria-label="Colour by" style={{ ...sel, opacity: inGroup ? 0.5 : 1 }} value={colorBy} onChange={e => setColorBy(e.target.value)} title={inGroup ? 'Group highlight is overriding colours' : ''}>
            {allColorModes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {colorBy === 'archetype' && showArchetypeDetailToggle && (
          <label style={col}><span style={lbl}>Archetype</span>
            <div style={{ display:'flex', gap:3 }}>
              <button style={btn(archetypeDetail === 'simple')} onClick={() => setArchetypeDetail('simple')} title="Colour by family (same 5 hues across every position)">Simple</button>
              <button style={btn(archetypeDetail === 'detailed')} onClick={() => setArchetypeDetail('detailed')} title="Colour by the specific archetype">Detailed</button>
            </div>
          </label>
        )}
        {colorBy === 'metric' && <label style={col}><span style={lbl}>Colour metric</span>{fieldSelect(colorKey, setColorKey, 'Colour metric')}</label>}
        {colorBy === 'metric' && (
          <label style={col}><span style={lbl}>Palette</span>
            <select aria-label="Colour palette" style={sel} value={paletteKey} onChange={e => setPaletteKey(e.target.value)}>
              {METRIC_PALETTE_GROUPS.map(g => <optgroup key={g.label} label={g.label}>{g.keys.map(k => <option key={k} value={k}>{METRIC_PALETTES[k].label}</option>)}</optgroup>)}
            </select>
          </label>
        )}
        {colorBy === 'metric' && (
          <button style={btn(reverseMetric)} aria-pressed={reverseMetric} title="Flip which end of the palette is 'good' — for metrics where lower is better (e.g. xG against, goals conceded)" onClick={() => setReverseMetric(v => !v)}>Reverse</button>
        )}
        {colorBy === 'plain' && (
          <label style={col}><span style={lbl}>Solid colour</span>
            <div style={{ display:'flex', gap:4, alignItems:'center', flexWrap:'wrap' }}>
              {SOLID_PRESETS.map(p => (
                <button key={p.key} title={p.label} onClick={() => setPlainColor(p.hex)}
                  style={{ width:20, height:20, borderRadius:4, border: plainColor === p.hex ? '2px solid #3b7de8' : '1px solid #1e2d45', background:p.hex, cursor:'pointer', padding:0 }}/>
              ))}
              <button title="White/Black depending on theme" onClick={() => setPlainColor(solidMonoFor(exportTheme))}
                style={{ width:20, height:20, borderRadius:4, border: plainColor === solidMonoFor(exportTheme) ? '2px solid #3b7de8' : '1px solid #1e2d45', background:`linear-gradient(135deg, #fff 50%, #111 50%)`, cursor:'pointer', padding:0 }}/>
              <input aria-label="Solid colour hex" type="color" value={plainColor || PLAIN_SWATCH} onChange={e => setPlainColor(e.target.value)}
                style={{ width:28, height:22, padding:0, border:'1px solid #1e2d45', borderRadius:5, background:'#0d1220', cursor:'pointer' }}/>
              {plainColor && <button style={{ ...btn(false), padding:'3px 7px' }} onClick={() => setPlainColor(null)} title="Back to the default (white in dark, black in light)">Default</button>}
            </div>
          </label>
        )}
        {autoQuad && (
          <label style={col}><span style={lbl}>Quadrant colours</span>
            <select aria-label="Quadrant colours" style={sel} value={quadThemeKey} onChange={e => setQuadThemeKey(e.target.value)}>
              {QUADRANT_THEME_ORDER.map(k => <option key={k} value={k}>{QUADRANT_THEMES[k].label}</option>)}
            </select>
          </label>
        )}
        {colorBy === 'strength' && (
          <label style={col}><span style={lbl}>Strength palette</span>
            <div style={{ display:'flex', gap:3 }}>
              {Object.entries(STRENGTH_PALETTES).map(([k, p]) => (
                <button key={k} style={btn(strengthPalette === k)} title={p.label} onClick={() => setStrengthPalette(k)}>{k}</button>
              ))}
            </div>
          </label>
        )}
        {groups.length > 0 && (
          <label style={col}><span style={lbl}>Group</span>
            <div style={{ display:'flex', gap:4 }}>
              <select aria-label="Group" style={sel} value={groupKey} onChange={e => { setGroupKey(e.target.value); setGroupChoice(''); setGroupNum(null); }}>
                <option value="off">Off</option>
                {groups.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
              </select>
              {groupDef?.kind === 'number' && (<>
                <select aria-label="Group condition" style={{ ...sel, width:48 }} value={groupOp} onChange={e => setGroupOp(e.target.value)}>
                  {Object.entries(OPS).map(([k, [sym]]) => <option key={k} value={k}>{sym}</option>)}
                </select>
                <input aria-label="Group value" type="number" step={groupDef.step || 1} value={groupNum ?? ''} onChange={e => setGroupNum(e.target.value === '' ? null : Number(e.target.value))} style={{ ...sel, width:60 }}/>
              </>)}
              {groupDef?.kind === 'choice' && (
                <select aria-label="Group value" style={sel} value={groupChoice} onChange={e => setGroupChoice(e.target.value)}>
                  <option value="">Pick {groupDef.label.toLowerCase()}…</option>
                  {groupChoices.map(o => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
                </select>
              )}
            </div>
          </label>
        )}
        {sQuad && sQuad.autoTier && targetTiers && (
          <label style={col}><span style={lbl}>Target level</span>
            <select aria-label="Target level" style={sel} value={targetMin ?? ''} onChange={e => setTargetMin(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Auto ({sQuad.autoTier.short} {sQuad.autoTier.min})</option>
              {targetTiers.map(t => <option key={t.min} value={t.min}>{t.short} ({t.min})</option>)}
            </select>
          </label>
        )}
        {usesMetric && !indexMode && (
          <div style={{ display:'flex', gap:3 }}>
            <button style={btn(metricMode==='val')} onClick={() => setMetricMode('val')}>{metricLabel}</button>
            <button style={btn(metricMode==='pct')} onClick={() => setMetricMode('pct')}>Percentile</button>
          </div>
        )}
        {indexMode && (
          <label style={col}><span style={lbl}>Values</span>
            <div style={{ display:'flex', gap:0 }}>
              {[['raw', 'Raw'], ['pct', 'Percentile']].map(([k, l], i) => (
                <button key={k} aria-pressed={valueMode === k} onClick={() => setValueMode(k)} title={k === 'pct' ? 'Each axis as a 0-100 percentile (Index); lower-is-better metrics flipped so higher is always better / more intense; 50 = quadrant split' : 'Raw values'}
                  style={{ ...btn(valueMode === k), borderRadius: i ? '0 5px 5px 0' : '5px 0 0 5px' }}>{l}</button>
              ))}
            </div>
          </label>
        )}
        {indexMode && !isIndex && (
          <button style={btn(invertLB)} aria-pressed={invertLB} onClick={() => setInvertLB(v => !v)}
            title="Draw lower-is-better axes (PPDA, xG Against, goals against, shots against, loss %) reversed, so better is always up / right. Numbers stay real.">Invert lower-is-better</button>
        )}
        {indexMode && (isIndex || xf.custom || yf.custom) && (
          <label style={col}><span style={lbl}>Percentile pool</span>
            <div style={{ display:'flex', gap:0 }}>
              {[['chart', 'Teams on chart'], ['league', 'Within own league']].map(([k, l], i) => (
                <button key={k} aria-pressed={pctScope === k} onClick={() => setPctScope(k)}
                  style={{ ...btn(pctScope === k), borderRadius: i ? '0 5px 5px 0' : '5px 0 0 5px' }}>{l}</button>
              ))}
            </div>
          </label>
        )}
        {badgeOf && (
          <label style={col}><span style={lbl}>Badges</span>
            <div style={{ display:'flex', gap:3 }}>
              <button style={btn(badgeOn)} aria-pressed={badgeOn} onClick={() => setBadgeOn(v => !v)} title="Show club badges instead of dots (no badge on file = dot)">{badgeLabel}</button>
              {badgeOn && (
                <select aria-label="Badge size" style={{ ...sel, width:84 }} value={badgeSize} onChange={e => setBadgeSize(e.target.value)}>
                  <option value="s">Small</option><option value="m">Medium</option><option value="l">Large</option>
                </select>
              )}
              {badgeOn && badgeNote}
            </div>
          </label>
        )}
        {indexMode && <button style={btn(cmOpen)} aria-pressed={cmOpen} onClick={() => setCmOpen(v => !v)} title="Build a combined metric from 2+ metrics">Custom metric{customMetrics.length ? ` (${customMetrics.length})` : ''}</button>}
        <button style={btn(showNames)} onClick={() => setShowNames(s => !s)}>Names</button>
        <button style={btn(labelLines)} aria-pressed={labelLines} aria-label="Label lines" onClick={() => setLabelLines(v => !v)}
          title="On: a name that can't sit beside its dot/badge gets a line to it. Off: no lines — such names are left off, so nothing floats away from its own dot.">Label lines: {labelLines ? 'On' : 'Off'}</button>
        {inGroup && <button style={{ ...btn(groupFullLabels), opacity: showNames ? 1 : 0.5 }} aria-pressed={groupFullLabels} disabled={!showNames}
          title={`Label every ${noun} on the plot, not just ${groupLabel || 'the group'} — group names always keep their spot over these`}
          onClick={() => setGroupFullLabels(v => !v)}>Label everyone</button>}
        {hasNonScore && <button style={btn(medianOn)} aria-pressed={medianOn} title="Median line on each non-score axis; median quadrants when neither axis is a score" onClick={() => setMedianOn(v => !v)}>Median split</button>}
        <div style={{ display:'flex', gap:0 }} title={inGroup ? 'A group is using its own style — highlights show in the full style' : 'How a highlighted ' + noun + ' is shown'}>
          {[['full', 'Full'], ['dot', 'Red dot'], ['label', 'Label only']].map(([k, l], i, arr) => (
            <button key={k} aria-pressed={highlightStyle === k} onClick={() => setHighlightStyle(k)}
              style={{ ...btn(highlightStyle === k), borderRadius: i === 0 ? '5px 0 0 5px' : i === arr.length - 1 ? '0 5px 5px 0' : 0, opacity: inGroup && k !== 'full' ? 0.5 : 1 }}>{l}</button>
          ))}
        </div>
        <button style={{ ...btn(soloLabel && highlightStyle !== 'dot'), opacity: highlightStyle === 'dot' && !inGroup ? 0.4 : 1 }} aria-pressed={soloLabel}
          disabled={highlightStyle === 'dot' && !inGroup}
          title={highlightStyle === 'dot' && !inGroup ? 'Red dot highlights have no name, so there is nothing to show alone' : `When a ${noun} is highlighted, name only them`}
          onClick={() => setSoloLabel(v => !v)}>Single highlight</button>
        <button style={btn(exportLegend)} aria-pressed={exportLegend} title="Show the colour legend with counts in the downloaded image" onClick={() => setExportLegend(v => !v)}>Legend in export</button>
        <button style={btn(showDate)} aria-pressed={showDate} title="Show the date in the downloaded image's footer" onClick={() => setShowDate(v => !v)}>Show date</button>
        <button style={btn(trimLow)} aria-pressed={trimLow} title="Hide points more than 2 SD below the mean on either axis" onClick={() => setTrimLow(v => !v)}>Hide low outliers</button>
        <div style={{ marginLeft:'auto', display:'flex', gap:6 }}>
          {onClose && <button style={btn(false)} onClick={onClose}>☰ Table</button>}
          <div style={{ display:'flex', gap:0 }}>
            {['dark', 'light'].map((t, i) => (
              <button key={t} aria-pressed={exportTheme === t} onClick={() => setExportTheme(t)}
                style={{ ...btn(exportTheme === t), borderRadius: i ? '0 5px 5px 0' : '5px 0 0 5px' }}>{t === 'dark' ? 'Dark' : 'Light'}</button>
            ))}
          </div>
          <button style={btn(false)} onClick={download} disabled={!pts.length || busy}>{busy ? 'Exporting…' : '⬇ Download PNG'}</button>
        </div>
      </div>

      <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:8 }}>
        <div style={{ position:'relative' }}>
          <input aria-label={`Highlight ${noun}`} placeholder={`Highlight a ${noun}…`} value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && matches[0]) pick(matches[0].p); }}
            style={{ ...sel, width:isMobile?200:240, padding:'6px 8px' }}/>
          {matches.length > 0 && (
            <div role="listbox" style={{ position:'absolute', top:'100%', left:0, marginTop:3, width:320, background:'#0d1220', border:'1px solid #26456f', borderRadius:6, zIndex:20, boxShadow:'0 6px 20px rgba(0,0,0,.5)' }}>
              {matches.map(({ p, rank }) => (
                <button key={idOf(p)} role="option" aria-selected={false} onClick={() => pick(p)}
                  style={{ display:'flex', width:'100%', gap:8, alignItems:'baseline', padding:'6px 10px', background:'none', border:'none', borderBottom:'1px solid #111c2e', cursor:'pointer', textAlign:'left' }}>
                  <span style={{ fontSize:11.5, color:'#e2e8f4', fontWeight:600 }}>{nameOf(p)}</span>
                  <span style={{ fontSize:10, color:'#64748b', flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{subOf(p)}</span>
                  <span style={{ fontSize:10, color: rank <= n ? '#93c5fd' : '#94a3b8' }}>#{rank}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {hasOverridePool && (
          <div style={{ position:'relative' }} title="Search the full roster, ignoring every current filter (minutes, age, position, ...)">
            <input aria-label={`Add ${noun} despite filters`} placeholder={`Add a ${noun} despite filters…`} value={forceQuery} onChange={e => setForceQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && matchesForce[0]) pickForce(matchesForce[0].p); }}
              style={{ ...sel, width:isMobile?200:240, padding:'6px 8px', borderStyle:'dashed', borderColor:'#f0a637' }}/>
            {matchesForce.length > 0 && (
              <div role="listbox" style={{ position:'absolute', top:'100%', left:0, marginTop:3, width:320, background:'#0d1220', border:'1px solid #f0a637', borderRadius:6, zIndex:20, boxShadow:'0 6px 20px rgba(0,0,0,.5)' }}>
                {matchesForce.map(({ p, inFilters }) => (
                  <button key={idOf(p)} role="option" aria-selected={false} onClick={() => pickForce(p)}
                    style={{ display:'flex', width:'100%', gap:8, alignItems:'baseline', padding:'6px 10px', background:'none', border:'none', borderBottom:'1px solid #111c2e', cursor:'pointer', textAlign:'left' }}>
                    <span style={{ fontSize:11.5, color:'#e2e8f4', fontWeight:600 }}>{nameOf(p)}</span>
                    <span style={{ fontSize:10, color:'#64748b', flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{subOf(p)}</span>
                    {!inFilters && <span style={{ fontSize:9.5, color:'#f0a637' }}>outside filters</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <input aria-label="Chart title" placeholder={`Title: ${autoTitle}`} value={customTitle} onChange={e => setCustomTitle(e.target.value)}
          style={{ ...sel, width:isMobile?200:280, padding:'6px 8px', maxWidth:'100%' }}/>
        <input aria-label="Chart subtitle" placeholder={`Subtitle: ${autoSubtitle}`} value={customSubtitle} onChange={e => setCustomSubtitle(e.target.value)}
          style={{ ...sel, width:isMobile?200:280, padding:'6px 8px', maxWidth:'100%' }}/>
        <input aria-label="X axis title" placeholder={`X title: ${xf.label}`} value={axisTitleOverride(xf.key)} onChange={e => setAxisTitleOverride(xf.key, e.target.value)}
          style={{ ...sel, width:isMobile?140:160, padding:'6px 8px', maxWidth:'100%' }}/>
        <input aria-label="Y axis title" placeholder={`Y title: ${yf.label}`} value={axisTitleOverride(yf.key)} onChange={e => setAxisTitleOverride(yf.key, e.target.value)}
          style={{ ...sel, width:isMobile?140:160, padding:'6px 8px', maxWidth:'100%' }}/>
        {hasLabelEdits && <button style={{ ...btn(false), padding:'4px 10px' }} onClick={resetLabelStore} title="Reset every edited title, axis title, legend entry and point label on this chart">Reset labels</button>}
        {hlItems.map(it => { const hp = hlPointOf(it); const forced = forcedIds.has(idOf(it)); return (
          <div key={idOf(it)} data-hl-chip={idOf(it)} style={{ display:'flex', alignItems:'center', gap:8, padding:'4px 6px 4px 10px', borderRadius:14, border:`1px ${forced ? 'dashed #f0a637' : 'solid #26456f'}`, background:'#0e2040' }}>
            <span style={{ fontSize:11, color:'#dbeafe' }}>
              <b>{displayNameOf(it)}</b> · {subOf(it)} · #{rankById.get(idOf(it)) ?? '—'}
              {forced ? ' · added despite filters' : !hp ? ' · no data for these axes' : !hp.extra ? '' : hp.rank != null && hp.rank <= sample.length ? ' · low outlier, shown because highlighted' : ` · outside the ${sample.length} Sample`}
            </span>
            <button aria-label="Rename this point's label" title="Rename this point's label on the chart" onClick={() => renamePoint(idOf(it), displayNameOf(it))} style={{ ...btn(false), padding:'3px 8px' }}>✎</button>
            {onSelect && <button onClick={() => onSelect(it)} style={{ ...btn(false), padding:'3px 8px' }}>{openLabel}</button>}
            <button onClick={() => { setExcluded(prev => new Set(prev).add(idOf(it))); unhighlight(idOf(it)); }} style={{ ...btn(false), padding:'3px 8px' }}>Remove from plot</button>
            <button aria-label="Clear highlight" onClick={() => unhighlight(idOf(it))} style={{ ...btn(false), padding:'3px 8px' }}>✕</button>
          </div>
        ); })}
        {hlItems.length >= 2 && (
          <button aria-label="Clear all highlights" onClick={() => setHighlightIds([])} style={{ ...btn(false), padding:'4px 10px' }}>Clear all ({hlItems.length})</button>
        )}
        {hlItems.length > 0 && <span style={{ fontSize:10, color:'#64748b' }}>{hlItems.length >= HL_MAX ? `max ${HL_MAX} — remove one to add another` : `Shift-click to add more (max ${HL_MAX})`}</span>}
      </div>

      {indexMode && cmOpen && (() => {
        const partOpts = baseFields.filter(f => !f.hint);
        const groupsOf = [...new Set(partOpts.map(f => f.group))];
        const valid = cmDraft.name.trim() && cmDraft.parts.filter(p => p.key).length >= 2;
        const setPart = (i, patch) => setCmDraft(d => ({ ...d, parts: d.parts.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
        const save = () => {
          const parts = cmDraft.parts.filter(p => p.key).map(p => ({ key: p.key, w: Number(p.w) > 0 ? Number(p.w) : 1 }));
          const cm = { id: Date.now().toString(36), name: cmDraft.name.trim(), parts };
          setCustomMetrics(list => [...list, cm]); setCmDraft(blankDraft()); setYKey('cm:' + cm.id);
        };
        return (
          <div data-custom-metric-panel style={{ display:'flex', flexDirection:'column', gap:6, padding:'8px 10px', border:'1px solid #1e2d45', borderRadius:6, background:'#0a1020' }}>
            <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:6 }}>
              <span style={lbl}>New metric</span>
              <input aria-label="Custom metric name" placeholder="Name, e.g. Pace Index" value={cmDraft.name} onChange={e => setCmDraft(d => ({ ...d, name: e.target.value }))} style={{ ...sel, width:170, padding:'5px 7px' }}/>
              {cmDraft.parts.map((p, i) => (
                <span key={i} style={{ display:'flex', gap:3, alignItems:'center' }}>
                  <select aria-label={`Custom metric part ${i + 1}`} style={sel} value={p.key} onChange={e => setPart(i, { key: e.target.value })}>
                    <option value="">Pick metric…</option>
                    {groupsOf.map(g => <optgroup key={g} label={g}>{partOpts.filter(f => f.group === g).map(f => <option key={f.key} value={f.key}>{f.label}{isLowerBetter(f) ? ' (flipped)' : ''}</option>)}</optgroup>)}
                  </select>
                  <input aria-label={`Custom metric weight ${i + 1}`} type="number" min={0.1} step={0.5} value={p.w} title="Weight (default equal)" onChange={e => setPart(i, { w: e.target.value })} style={{ ...sel, width:52 }}/>
                  {cmDraft.parts.length > 2 && <button aria-label={`Remove part ${i + 1}`} onClick={() => setCmDraft(d => ({ ...d, parts: d.parts.filter((_, j) => j !== i) }))} style={{ ...btn(false), padding:'3px 7px' }}>✕</button>}
                </span>
              ))}
              <button onClick={() => setCmDraft(d => ({ ...d, parts: [...d.parts, { key: '', w: 1 }] }))} style={{ ...btn(false), padding:'4px 8px' }}>+ Metric</button>
              <button disabled={!valid} onClick={save} style={{ ...btn(!!valid), padding:'4px 10px', opacity: valid ? 1 : 0.5 }}>Save &amp; plot on Y</button>
            </div>
            {customMetrics.length > 0 && (
              <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:6 }}>
                <span style={lbl}>Saved</span>
                {customMetrics.map(cm => (
                  <span key={cm.id} data-custom-metric={cm.name} style={{ display:'flex', alignItems:'center', gap:4, padding:'2px 4px 2px 8px', border:'1px solid #26456f', borderRadius:12, fontSize:10.5, color:'#dbeafe' }}
                    title={cm.parts.map(p => `${(baseFields.find(f => f.key === p.key) || { label: p.key }).label} ×${p.w}`).join(' · ')}>
                    {cm.name}
                    <button onClick={() => setYKey('cm:' + cm.id)} style={{ ...btn(yKey === 'cm:' + cm.id), padding:'1px 6px' }}>Y</button>
                    <button onClick={() => setXKey('cm:' + cm.id)} style={{ ...btn(xKey === 'cm:' + cm.id), padding:'1px 6px' }}>X</button>
                    <button aria-label={`Delete ${cm.name}`} onClick={() => setCustomMetrics(list => list.filter(m => m.id !== cm.id))} style={{ ...btn(false), padding:'1px 6px' }}>✕</button>
                  </span>
                ))}
              </div>
            )}
            <span style={{ fontSize:9.5, color:'#64748b' }}>Each metric becomes a percentile in the pool above (lower-is-better ones flipped), then the weighted average becomes a final 0–100 percentile. Saved in this browser.</span>
          </div>
        );
      })()}

      {autoQuad && (
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:6 }}>
          <span style={lbl}>Quadrant labels</span>
          {[['tl', 'Top-left'], ['tr', 'Top-right'], ['bl', 'Bottom-left'], ['br', 'Bottom-right']].map(([k, l]) => (
            <input key={k} aria-label={`Quadrant label ${l.toLowerCase()}`} placeholder={`${l}: ${autoQuad.names[k]}`} value={quadNames[k] || ''}
              onChange={e => setQuadNames(prev => ({ ...prev, [k]: e.target.value }))} style={{ ...sel, width:isMobile?150:190, padding:'4px 7px' }}/>
          ))}
          {Object.values(quadNames).some(v => v && v.trim()) && <button style={{ ...btn(false), padding:'3px 8px' }} onClick={() => setQuadNames({})}>Reset labels</button>}
        </div>
      )}

      {removedItems.length > 0 && (
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:6, fontSize:10.5, color:'#94a3b8' }}>
          <span style={lbl}>Removed</span>
          {removedItems.map(p => (
            <button key={idOf(p)} title="Put back on the plot" onClick={() => setExcluded(prev => { const s = new Set(prev); s.delete(idOf(p)); return s; })}
              style={{ ...btn(false), padding:'2px 8px' }}>{nameOf(p)} ↺</button>
          ))}
          <button onClick={() => setExcluded(new Set())} style={{ ...btn(false), padding:'2px 8px' }}>Restore all</button>
        </div>
      )}

      <div ref={wrapRef} style={{ position:'relative', width:'100%' }} onMouseLeave={() => setHover(null)}>
        <canvas ref={canvasRef} onMouseMove={onMove} onClick={onClick} onDoubleClick={onDoubleClick} style={{ display:'block', borderRadius:6 }}/>
        {!pts.length && (
          <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', color:'#94a3b8', fontSize:12, textAlign:'center', padding:20 }}>
            {top.length ? `None of the ${sample.length} Sample have data for ${yf.label} and ${xf.label}.` : sample.length ? `Every ${noun} in the Sample has been removed.` : `No ${noun}s match the current filters.`}
          </div>
        )}
        {hover && (
          <div role="tooltip" style={{ position:'absolute', left:Math.min(hover.left + 12, width - 230), top:Math.max(0, hover.top - 70), width:215, pointerEvents:'none',
            background:'#0d1220', border:'1px solid #26456f', borderRadius:6, padding:'8px 10px', boxShadow:'0 6px 20px rgba(0,0,0,.5)', zIndex:5 }}>
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <span style={{ width:8, height:8, borderRadius:'50%', background:hover.d.color, flexShrink:0 }}/>
              <span style={{ fontSize:12, fontWeight:700, color:'#f8fafc' }}>{hover.d.name}</span>
            </div>
            <div style={{ fontSize:10.5, color:'#94a3b8', marginTop:2 }}>{tip1}</div>
            <div style={{ fontSize:10.5, color:'#94a3b8' }}>{tip2}{hover.d.rank != null ? ` · #${hover.d.rank}` : hover.d.forced ? ' · added despite filters' : ''}</div>
            <div style={{ fontSize:10.5, color:'#e2e8f4', marginTop:4 }}>{yf.label}: <b>{valueText(hover.d.y, yf)}</b></div>
            <div style={{ fontSize:10.5, color:'#e2e8f4' }}>{xf.label}: <b>{valueText(hover.d.x, xf)}</b></div>
            {colorBy === 'metric' && !inGroup && cf !== xf && cf !== yf && <div style={{ fontSize:10.5, color:'#e2e8f4' }}>{cf.label}: <b>{Number.isFinite(cf.get(hover.d.p)) ? valueText(cf.get(hover.d.p), cf) : 'no data'}</b></div>}
            {quad && <div style={{ fontSize:10.5, color:'#5eead4', marginTop:3, fontWeight:600 }}>{quadOf(quad, hover.d)}</div>}
            {tip3 && <div style={{ fontSize:10.5, color:'#fbbf24', marginTop:3 }}>{tip3}</div>}
            {tip4 && <div style={{ fontSize:9.5, color:'#64748b', marginTop:2 }}>{tip4}</div>}
            <div style={{ fontSize:9.5, color:'#64748b', marginTop:4 }}>Click to highlight · Shift-click to add{onSelect ? ` · double-click for ${noun === 'team' ? 'team card' : 'profile'}` : ''}</div>
          </div>
        )}
      </div>

      <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:'6px 12px' }}>
        {(inGroup || colorBy !== colorModes[0]?.[0]) && <span style={{ ...lbl, marginRight:2 }}>{inGroup ? 'Group' : colorLabel}</span>}
        {legend.map(it => it.gradient ? (
          <div key={it.key} aria-label="Colour scale" style={{ display:'flex', flexDirection:'column', gap:2 }}>
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <span style={{ fontSize:11, color:'#cbd5e1' }}>{it.gradient.label}</span>
              <span style={{ width:180, height:9, borderRadius:3, background:`linear-gradient(to right, ${it.gradient.stops.join(', ')})` }}/>
              {showCounts && <span style={{ fontSize:11, color:'#64748b' }}>{it.count}</span>}
            </div>
            <div style={{ display:'flex', justifyContent:'space-between', width:180, marginLeft:'auto', fontSize:9.5, color:'#94a3b8' }}>
              <span>low {it.gradient.min}</span>
              {it.gradient.kind === 'diverging' && <span>median {it.gradient.med}</span>}
              <span>high {it.gradient.max}</span>
            </div>
          </div>
        ) : colorBy === 'archetype' ? (
          <button key={it.key} onClick={() => toggleLabelledKey(it.key)} title={labelledKeys.has(it.key) ? 'Stop labelling' : 'Label every player in this entry'}
            style={{ display:'flex', alignItems:'center', gap:5, background:'none', border:'none', cursor:'pointer', padding:0 }}>
            <span style={{ width:9, height:9, borderRadius:'50%', background:it.color }}/>
            <span onDoubleClick={e => { e.stopPropagation(); renameLegend(it.key, it.label); }} title="Double-click to rename"
              style={{ fontSize:11, color: labelledKeys.has(it.key) ? '#f1f5f9' : '#cbd5e1', fontWeight: labelledKeys.has(it.key) ? 800 : 400, textDecoration: labelledKeys.has(it.key) ? 'underline' : 'none' }}>{it.label}{showCounts && <span style={{ color:'#64748b', fontWeight:400, textDecoration:'none' }}> {it.count}</span>}</span>
          </button>
        ) : (
          <button key={it.key} onClick={() => toggleGroup(it.key)} title={hidden.has(it.key) ? 'Show' : 'Hide'}
            style={{ display:'flex', alignItems:'center', gap:5, background:'none', border:'none', cursor:'pointer', padding:0, opacity:hidden.has(it.key) ? 0.4 : 1 }}>
            <span style={{ width:9, height:9, borderRadius:'50%', background:it.color }}/>
            <span onDoubleClick={e => { e.stopPropagation(); renameLegend(it.key, it.label); }} title="Double-click to rename"
              style={{ fontSize:11, color:'#cbd5e1', textDecoration:hidden.has(it.key) ? 'line-through' : 'none' }}>{it.label}{showCounts && <span style={{ color:'#64748b' }}> {it.count}</span>}</span>
          </button>
        ))}
        {colorBy === 'archetype' && (
          <button onClick={() => setFadeOthers(v => !v)} title="Drop non-labelled dots to ~25% opacity"
            style={{ ...btn(fadeOthers), padding:'3px 8px' }}>Fade others</button>
        )}
        {colorBy === 'archetype' && setShowLeaning && (
          <button onClick={() => setShowLeaning(v => !v)} title="Players with no real archetype, but a best role >=55, show faded at that role's colour instead of plain grey"
            style={{ ...btn(showLeaning), padding:'3px 8px' }}>Show leaning</button>
        )}
        {legend.length > 0 && (
          <button onClick={() => setShowCounts(v => !v)} title="Show player counts next to each legend entry"
            style={{ ...btn(showCounts), padding:'3px 8px' }}>Show counts</button>
        )}
        {colorBy === 'archetype' && setShowLeaning && showLeaning && (
          <span style={{ fontSize:9.5, color:'#64748b', fontStyle:'italic' }}>faded = leaning</span>
        )}
        <span style={{ fontSize:10, color:'#64748b', marginLeft:'auto' }}>
          {sample.length} Sample · {topPts.length} plotted{removedHere > 0 ? ` · ${removedHere} removed` : ''}{missing > 0 ? ` · ${missing} without data for these axes` : ''}{trimmed > 0 ? ` · ${trimmed} low outlier${trimmed > 1 ? 's' : ''} hidden` : ''}
          {quadNote ? ` · ${quadNote}` : ''}{!sQuad && (xf.scoreScale || yf.scoreScale) ? ' · shaded zones = level bands' : ''}
        </span>
      </div>
    </div>
  );
}

// ── Player chart (Scout Index) ───────────────────────────────────────────────
// Team = the club the chart shows for the selected season (seasonClubFor), not the
// player's current club — they differ for a quarter to half of players in a season view.
export const playerGroups = clubOf => [
  { key:'age', label:'Age', kind:'number', get:p => p.age, def:21 },
  { key:'team', label:'Team', kind:'choice', valueOf:p => { const c = clubOf(p) || {}; return c.team ? `${c.team}|${c.league}` : ''; },
    labelOf:v => { const [t, l] = v.split('|'); return `${t} (${l})`; } },
];
const playerId = p => p.id, playerName = p => p.name;
const fmtType = v => Number.isFinite(v) ? Math.round(v) : '—';
// CM-only (2026-10-20): "Anchor" and "Destroyer" are the exact same hexagon
// role — the pipeline just relabels the qc key once a player's Touches-in-box
// percentile clears 30 (a player only ever has one of the two keys, never
// both). The scatter's CM "Anchor" role already reads max(qc.Anchor,
// qc.Destroyer) so the SCORE is right either way; this only decides which of
// the two names to display for THIS player, so the tooltip/legend can never
// contradict the QuickCard. Prefers the selected season's own qcRoles key
// (seasonsDetail[season].qcRoles) when one is selected and that season
// actually has either key; otherwise (including 'all seasons') falls back to
// the career qcRoleCareerScores key. Returns null if the player has neither
// (no Anchor score at all).
export function anchorVariantFor(p, seasonFilter, leagues) {
  if (seasonFilter && seasonFilter !== 'all') {
    const qcRoles = seasonDetailFor(p, seasonFilter, leagues)?.qcRoles;
    if (qcRoles) {
      if (qcRoles.Destroyer != null) return 'Destroyer';
      if (qcRoles.Anchor != null) return 'Anchor';
    }
  }
  const qc = p.qcRoleCareerScores || {};
  if (qc.Destroyer != null) return 'Destroyer';
  if (qc.Anchor != null) return 'Anchor';
  return null;
}
const archetypeLegendDetailed = pos => {
  const cfg = ARCHETYPE_CONFIG[pos];
  if (!cfg) return [];
  return [
    { key: cfg.completeLabel, label: cfg.completeLabel, color: cfg.colors[cfg.completeLabel] },
    ...cfg.mainTypes.map(k => ({ key: k, label: cfg.legendLabels?.[k] || k, color: cfg.colors[k] })),
    ...cfg.hybridNames.map(label => ({ key: label, label, color: cfg.colors[label] })),
    ...(cfg.fallbackRole ? [{ key: cfg.fallbackRole.name, label: cfg.fallbackRole.name, color: cfg.colors[cfg.fallbackRole.name] }] : []),
    { key: 'Generalist', label: 'Generalist', color: cfg.colors.Generalist },
    { key: 'No clear profile', label: 'No clear profile', color: cfg.colors['No clear profile'] },
  ];
};
// Simple mode: one entry per family token actually used by this position,
// plus the three universal entries (Complete/Generalist/No clear profile),
// each with that position's own word for the family (cfg.simpleFamilies).
const archetypeLegendSimple = pos => {
  const cfg = ARCHETYPE_CONFIG[pos];
  if (!cfg) return [];
  return [
    { key: 'complete', label: 'Complete', color: cfg.simpleColors[cfg.completeLabel] },
    ...cfg.simpleFamilies.map(f => ({ key: f.key, label: f.label, color: f.color })),
    { key: 'generalist', label: 'Generalist', color: cfg.simpleColors.Generalist },
    { key: 'none', label: 'No clear profile', color: cfg.simpleColors['No clear profile'] },
  ];
};

export default function ScatterChart({ players, allPlayers, getDisplayScore, seasonFilter, scoreMode, rawMode, outlierMode, roleKey, leagues, onSelect, onClose, contextLabel, physicalData }) {
  const hasArchetype = !!ARCHETYPE_CONFIG[roleKey];
  // Both the quadrant axes and the archetype colour follow the sidebar's
  // season filter, same convention as every other season-aware field in
  // this file: 'all' -> each player's own latest qualifying season (axes)
  // / career blend (colour, matches the hexagon); a specific season ->
  // that season's row only, via the same seasonDetailFor the rest of the
  // app uses (handles the league-filter/multi-club disambiguation).
  // Archetype data for the current filtered pool — recomputed only when that
  // pool, the position-group filter, or the season/league filter changes.
  // The quadrant axes are pool-relative (Feature Q's own convention), so
  // they live here; role scores are pool-independent (a pure function of
  // each player's own data) but are still computed per-pool for
  // simplicity/locality.
  // Axes-only option, offered only with 'all' seasons selected: rank each
  // player's latest season (default, unchanged) or a recency+minutes
  // weighted blend of their whole season history. Has no effect once a
  // specific season is picked — axes use that season either way, same as
  // archetype colour.
  const [axesMode, setAxesMode] = useState('latest'); // 'latest' | 'career'
  const showAxesModeToggle = hasArchetype && seasonFilter === 'all';
  // Archetype colour sub-mode: Simple (default, 5 shared family hues) or
  // Detailed (every archetype its own colour) — see archetypeConfig.js.
  const [archetypeDetail, setArchetypeDetail] = useState('detailed'); // 'simple' | 'detailed' — 2026-10-20: default is Detailed
  // "Leaning" (2026-10-20, every position): a player with no archetype gets
  // labelled with their best role, faded, instead of grey — on by default.
  // Off reverts those players to the plain "No clear profile" grey, both in
  // the data (the classification used for colour/legend/counts below) and
  // the drawing (no faded dots at all).
  const [showLeaning, setShowLeaning] = useState(true);
  const archPoolScores = useMemo(() => {
    if (!hasArchetype) return null;
    if (seasonFilter === 'all' && axesMode === 'career') return computeQuadrantScoresCareerBlend(roleKey, players);
    return computeQuadrantScores(roleKey, players, p => seasonDetailFor(p, seasonFilter, leagues));
  }, [hasArchetype, roleKey, players, seasonFilter, leagues, axesMode]);
  const noneResult = useMemo(() => {
    const cfg = ARCHETYPE_CONFIG[roleKey];
    return cfg ? { kind: 'none', key: 'No clear profile', label: 'No clear profile', color: cfg.colors['No clear profile'] } : null;
  }, [roleKey]);
  const archetypeMap = useMemo(() => {
    if (!hasArchetype) return null;
    const m = new Map();
    for (const p of players) {
      const sd = seasonFilter === 'all' ? null : seasonDetailFor(p, seasonFilter, leagues);
      const types = seasonFilter === 'all' ? roleScoresFor(roleKey, p) : roleScoresForSeason(roleKey, sd);
      const fallbackScore = seasonFilter === 'all' ? fallbackRoleScoreFor(roleKey, p) : fallbackRoleScoreForSeason(roleKey, sd);
      // Complete also requires the SAME pool-relative axis scores being
      // plotted (archPoolScores, this axes mode) to both sit >=50 — see
      // classifyArchetype's axisScore param (2026-10-20).
      const axisScore = archPoolScores ? archPoolScores.get(p.id) : null;
      let arch = classifyArchetypeWithFallback(roleKey, types, fallbackScore, axisScore);
      if (arch && arch.kind === 'leaning' && !showLeaning) arch = noneResult;
      m.set(p.id, { types, arch, fallbackScore });
    }
    return m;
  }, [hasArchetype, roleKey, players, seasonFilter, leagues, showLeaning, noneResult, archPoolScores]);
  const archetypeSeasonLabel = hasArchetype ? (seasonFilter === 'all' ? 'career blend' : seasonFilter) : null;
  const axesSeasonLabel = hasArchetype ? (seasonFilter === 'all' ? (axesMode === 'career' ? 'career blend' : 'latest season') : seasonFilter) : null;
  // Fallback season label for the default subtitle when neither the
  // Feature Q axes nor Archetype colour are actually in use (e.g. Position
  // colour mode, or a non-archetype position group) — same wording as the
  // rest of the app's "All seasons" convention (e.g. the Minutes field).
  const genericSeasonLabel = seasonFilter === 'all' ? 'latest season' : seasonFilter;
  const buildFieldsFor = useCallback(metricMode => buildFields({ getDisplayScore, seasonFilter, scoreMode, rawMode, outlierMode, metricMode, roleKey, leagues, archPoolScores, physicalData }),
    [getDisplayScore, seasonFilter, scoreMode, rawMode, outlierMode, roleKey, leagues, archPoolScores, physicalData]);
  const displayIsScore = tableIsScore({ seasonFilter, scoreMode, rawMode, outlierMode });
  const colorModes = useMemo(() => [
    ['position', 'Position'], ['careerScore', 'Career score'], ['potentialScore', 'Potential'],
    ...(displayIsScore ? [['display', `Table score · ${tableScoreLabel({ seasonFilter, scoreMode, rawMode, outlierMode })}`]] : []),
    ...(hasArchetype ? [['archetype', 'Archetype']] : []),
  ], [displayIsScore, seasonFilter, scoreMode, rawMode, outlierMode, hasArchetype]);
  const legendBase = useCallback(mode => (mode === 'position'
    ? [...POS_ORDER, 'Other'].map(g => ({ key: g, label: g, color: POS_COLORS[g] || OTHER_COLOR }))
    : mode === 'archetype' ? (archetypeDetail === 'detailed' ? archetypeLegendDetailed(roleKey) : archetypeLegendSimple(roleKey))
    : [...SCORE_BUCKETS, { key: 'none', label: 'No data', color: NODATA_COLOR }]), [roleKey, archetypeDetail]);
  const scoreQuadFn = useCallback((xf, yf, topPts, targetMin) => playerScoreQuad(xf, yf, topPts, targetMin, roleKey), [roleKey]);
  // club + league for the selected season (same helper as the table)
  const playerSub = useCallback(p => seasonClubFor(p, seasonFilter, leagues).team, [seasonFilter, leagues]);
  const playerLeague = useCallback(p => seasonClubFor(p, seasonFilter, leagues).league, [seasonFilter, leagues]);
  const groups = useMemo(() => playerGroups(p => seasonClubFor(p, seasonFilter, leagues)), [seasonFilter, leagues]);
  const playerTip = useCallback(p => {
    const c = seasonClubFor(p, seasonFilter, leagues);
    const pos = seasonPositionFor(p, seasonFilter, leagues);
    const lines = [`${c.team} · ${c.league}${seasonFilter !== 'all' ? ` (${seasonFilter})` : ''}`, `${pos} · age ${p.age}`];
    const rec = archetypeMap?.get(p.id);
    if (rec && rec.arch) {
      const cfg = ARCHETYPE_CONFIG[roleKey];
      const allScores = { ...rec.types, ...(cfg?.fallbackRole && rec.fallbackScore != null ? { [cfg.fallbackRole.name]: rec.fallbackScore } : {}) };
      const top3 = Object.entries(allScores).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]).slice(0, 3);
      // CM's "Anchor" role is max(hexagon Anchor, hexagon Destroyer) — the
      // same role, just relabeled by the pipeline per player (Touches-in-box
      // %>=30 -> Destroyer). Shown everywhere here under whichever of the
      // two names is THIS player's actual hexagon key, so the tooltip can
      // never contradict the QuickCard (2026-10-20).
      const anchorName = roleKey === 'CM' ? anchorVariantFor(p, seasonFilter, leagues) : null;
      const renameRole = k => (k === 'Anchor' && anchorName) ? anchorName : k;
      const top3Txt = top3.map(([k, v]) => `${renameRole(k)} ${fmtType(v)}`).join(', ');
      // Family + specific archetype, in both Simple and Detailed mode (the
      // dot colour only shows one or the other, but the tooltip always
      // gives both, per the family a colour-coded dot belongs to).
      const simple = simpleFamilyOf(roleKey, rec.arch);
      const familyTxt = simple && simple.label !== rec.arch.label ? `${simple.label} — ` : '';
      const archLabel = renameRole(rec.arch.label);
      const archLabelSuffixed = rec.arch.kind === 'leaning' ? `${archLabel} (leaning)` : archLabel;
      lines.push(`Archetype: ${familyTxt}${archLabelSuffixed}${top3Txt ? ` (${top3Txt})` : ''}`);
      // Added 2026-10-20: a player who cleared the role-count+sides bar for
      // Complete but was blocked purely by the top-right axis gate — shown
      // regardless of which kind they ultimately landed on instead.
      if (rec.arch.blockedByAxis && rec.arch.blockedByAxis.length) {
        const failTxt = rec.arch.blockedByAxis.map(f => `${f.label} ${f.value != null ? fmtType(f.value) : '—'} < 50`).join(', ');
        lines.push(`(not Complete: ${failTxt})`);
      }
    }
    return lines;
  }, [seasonFilter, leagues, archetypeMap, roleKey]);
  const colorOf = useCallback((p, mode) => {
    if (mode === 'position') return POS_COLORS[p.roleKey] ? { g: p.roleKey, color: POS_COLORS[p.roleKey] } : { g: 'Other', color: OTHER_COLOR };
    if (mode === 'archetype') {
      const rec = archetypeMap?.get(p.id);
      if (!rec || !rec.arch) return { g: 'none', color: NODATA_COLOR };
      if (archetypeDetail === 'detailed') return { g: rec.arch.key, color: rec.arch.color, kind: rec.arch.kind };
      const simple = simpleFamilyOf(roleKey, rec.arch);
      return { g: simple.key, color: simple.color, kind: simple.kind };
    }
    const v = mode === 'display' ? getDisplayScore(p) : p[mode];
    return Number.isFinite(v) ? { g: scoreBucketKey(v), color: scoreDotColor(v) } : { g: 'none', color: NODATA_COLOR };
  }, [getDisplayScore, archetypeMap, archetypeDetail, roleKey]);
  return (
    <ScatterView items={players} searchPool={allPlayers} idOf={playerId} nameOf={playerName} subOf={playerSub} tooltipLines={playerTip} leagueOf={playerLeague}
      buildFields={buildFieldsFor} defaultX="potentialScore" defaultY={seasonFilter !== 'all' ? 'display' : 'careerScore'} metricLabel="Per-90 value" defaultSample={500}
      colorModes={colorModes} colorOf={colorOf} legendBase={legendBase} scoreQuad={scoreQuadFn} targetTiers={TARGET_TIERS}
      groups={groups} noun="player" openLabel="Open profile" onSelect={onSelect} onClose={onClose} contextLabel={contextLabel} archetypeSeasonLabel={archetypeSeasonLabel}
      axesSeasonLabel={axesSeasonLabel} showAxesModeToggle={showAxesModeToggle} axesMode={axesMode} setAxesMode={setAxesMode} genericSeasonLabel={genericSeasonLabel}
      showArchetypeDetailToggle={hasArchetype} archetypeDetail={archetypeDetail} setArchetypeDetail={setArchetypeDetail}
      showLeaning={showLeaning} setShowLeaning={setShowLeaning}/>
  );
}
