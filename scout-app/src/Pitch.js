// Pitch.js — reusable formation-pitch primitives, shared by the Squad Depth /
// Best XI sheet (TeamIndex.js -> SquadDepth.js) and the Key Targets board
// (CustomScatter.js "Board" mode). One FORMATIONS table and one field
// background for every pitch-shaped export in the app, so a new formation or
// a tweak to the pitch markings only has to happen once.
//
// FORMATIONS/buildXI/canon/posTok/etc. already live in TeamReport.js (the
// Team Report XI panel got there first) — re-exported here rather than
// duplicated, per the module's own convention of one engine, not a second copy.
import React from 'react';
import {
  FORMATIONS, PITCH_ORDER, NEIGHBOURS, canon, posTok, allToks, sideOf,
  buildXI, playerKey, faceImage, FACE_BG, SILHOUETTE, gradeColor,
  seasonMinutes, seasonEndYear, contractLeft, bestRole,
} from './TeamReport';
import { fadeHexToBG } from './CoachCard';
import { YOUTH_LEAGUES } from './constants';
import { isLightColor } from './utils';
export {
  FORMATIONS, PITCH_ORDER, NEIGHBOURS, canon, posTok, allToks, sideOf,
  buildXI, playerKey, faceImage, FACE_BG, SILHOUETTE, gradeColor,
  seasonMinutes, seasonEndYear, contractLeft, bestRole,
};

// ─── Colour cues ────────────────────────────────────────────────────────────
// Matches the Squad Depth Streamlit app's player_css_color priority order
// (loaned-out > youth > on-loan > contract-year bands > default white). ESC
// eligibility was dropped per spec — not a Streamlit-parity gap, a deliberate
// removal (see DEPTH_COLOR_LEGEND). "loaned out" is skipped outright — no
// boolean field exists for it in this app's player model.
//
// Youth (Item 4, redone 2026-12-09): a squad player's own top-level
// team/league already had to match the senior squad to appear here at all
// (squadFor's filter), so age alone was previously used as a stand-in for
// "still developing", flagging anyone <=20 even when their one and only
// recorded season was senior football. Genuine detection instead looks at
// WHERE this specific player actually played most: the allSeasonsSummary row
// with the most minutes (falls back to the most recent if none have minutes
// recorded) — grey only if that row's own league is a YOUTH_LEAGUES league,
// never from age.
function isGenuineYouth(p) {
  const rows = (p && p.allSeasonsSummary) || [];
  if (!rows.length) return false;
  const best = rows.reduce((a, b) => ((b.mins || 0) > (a.mins || 0) ? b : a), rows[0]);
  return YOUTH_LEAGUES.has(best.l);
}
// Item 4: a global "All white" switch (ignores every cue, including manual
// overrides below — it's a presentation toggle for a client-facing sheet,
// not a data edit) and per-player overrides a user sets by hand: an explicit
// colour (_colorOverride, wins over everything) or a status pick
// (_statusOverride, one of STATUS_COLOR's keys) for when the computed cue
// doesn't match what's actually true and there's no underlying field to fix
// (no "out on loan" checkbox in this app's player data, etc).
export const STATUS_COLOR = {
  normal: '#ffffff', final: '#f59e0b', out: '#ef4444', loan: '#22c55e', youth: '#9ca3af',
};
export const STATUS_LABELS = {
  normal: 'Normal', final: 'Final year', out: 'Out of contract', loan: 'On loan', youth: 'Youth',
};
export function depthPlayerColor(p, season, allWhite = false) {
  if (!p) return '#ffffff';
  if (allWhite) return '#ffffff';
  if (p._colorOverride) return p._colorOverride;
  if (p._statusOverride) return STATUS_COLOR[p._statusOverride] || '#ffffff';
  if (isGenuineYouth(p)) return '#9ca3af';              // grey — youth (genuine)
  if (p.onLoan) return '#22c55e';                       // green — on loan (incoming)
  const cy = Number(p.contractYear);
  if (!isNaN(cy)) {
    const end = seasonEndYear(season) || 0;
    const yrs = cy - end;
    if (yrs <= 0) return '#ef4444';   // red — out of contract
    if (yrs === 1) return '#f59e0b';  // amber — final year
  }
  return '#ffffff';
}
export const DEPTH_COLOR_LEGEND = [
  { color: '#ffffff', label: 'Under contract' },
  { color: '#ef4444', label: 'Out of contract' },
  { color: '#f59e0b', label: 'Final year' },
  { color: '#22c55e', label: 'On loan' },
  { color: '#9ca3af', label: 'Youth' },
];

// ─── Landscape pitch (1:1 port of the Streamlit depth-chart app's "Canva"
// 1920×1080 mode — app.py's CANVA_W/H, CPX/CPY/CPW/CPH, canva_landscape_svg()
// and canva_slot_px()). GK sits on the LEFT, ST on the RIGHT: this app's own
// FORMATIONS table already uses the identical slot.x/slot.y convention
// (small y = attack/ST, large y = defence/GK; small x = left wing, large x =
// right wing) that the Streamlit app calls "portrait %", so the transform
// below is reused verbatim rather than re-derived.
export const CANVA_W = 1920, CANVA_H = 1080;
export const CPX = 40, CPY = 78, CPW = 1840, CPH = 924;
const CP_PAW = Math.round(CPW * 0.11), CP_PAH = Math.round(CPH * 0.40);
const CP_GAW = Math.round(CPW * 0.035), CP_GAH = Math.round(CPH * 0.22);
const CP_CR = Math.round(Math.min(CPW, CPH) * 0.08);

export function landscapePitchHtml() {
  const ox = CPX, oy = CPY, pw = CPW, ph = CPH;
  const paY = oy + Math.round((ph - CP_PAH) / 2), gaY = oy + Math.round((ph - CP_GAH) / 2);
  const cx = ox + Math.round(pw / 2), cy = oy + Math.round(ph / 2);
  return `<svg style="position:absolute;left:0;top:0;width:${CANVA_W}px;height:${CANVA_H}px;
              pointer-events:none;z-index:1;" viewBox="0 0 ${CANVA_W} ${CANVA_H}">
    <rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="#0d1820" opacity=".6"/>
    <rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="none" stroke="#374151" stroke-width="2"/>
    <line x1="${cx}" y1="${oy}" x2="${cx}" y2="${oy + ph}" stroke="#374151" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="${CP_CR}" fill="none" stroke="#374151" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="5" fill="#374151"/>
    <rect x="${ox}" y="${paY}" width="${CP_PAW}" height="${CP_PAH}" fill="none" stroke="#374151" stroke-width="1.5"/>
    <rect x="${ox}" y="${gaY}" width="${CP_GAW}" height="${CP_GAH}" fill="none" stroke="#374151" stroke-width="1"/>
    <circle cx="${ox + Math.round(CPW * 0.08)}" cy="${cy}" r="4" fill="#374151"/>
    <rect x="${ox + pw - CP_PAW}" y="${paY}" width="${CP_PAW}" height="${CP_PAH}" fill="none" stroke="#374151" stroke-width="1.5"/>
    <rect x="${ox + pw - CP_GAW}" y="${gaY}" width="${CP_GAW}" height="${CP_GAH}" fill="none" stroke="#374151" stroke-width="1"/>
    <circle cx="${ox + pw - Math.round(CPW * 0.08)}" cy="${cy}" r="4" fill="#374151"/>
  </svg>`;
}

export function canvaSlotPx(slotX, slotY, slotId) {
  const Y_MIN = 7.0, Y_MAX = 87.0, INNER_PAD_X = 20, INNER_PAD_Y = 12;
  let adjustedX = slotX;
  if (slotId === 'LWB' || slotId === 'RWB') adjustedX = slotX < 50 ? 1 : 99;
  // Clamped to [0,1]: GK sits at slot.y=89, just past Y_MAX(87), so the raw
  // formula went slightly negative and pushed the GK badge/name left of the
  // pitch's own border (CPX) — clamping keeps every slot's anchor inside it.
  const lxPct = Math.max(0, Math.min(1, 1.0 - (slotY - Y_MIN) / (Y_MAX - Y_MIN)));
  const lx = CPX + INNER_PAD_X + lxPct * (CPW - 2 * INNER_PAD_X);
  const lyPct = adjustedX / 100.0;
  const ly = CPY + INNER_PAD_Y + lyPct * (CPH - 2 * INNER_PAD_Y);
  let transform, align;
  if (lxPct < 0.12) { transform = 'translate(0,-50%)'; align = 'left'; }
  else if (lxPct > 0.88) { transform = 'translate(-100%,-50%)'; align = 'right'; }
  else { transform = 'translate(-50%,-50%)'; align = 'center'; }
  if (lyPct < 0.12) transform = transform.replace('-50%)', '0)');
  else if (lyPct > 0.88) transform = transform.replace('-50%)', '-100%)');
  return { x: Math.round(lx), y: Math.round(ly), transform, align };
}

// Slot-label badge — a 1:1 port of the Streamlit "Canva" badge (light grey
// pill, dark text) that sits directly above each node's name block.
// Item 4: 1.5x all round (was 20px/3px 12px/8px/5px) — this function has only
// ever had the one caller (Squad Depth's position-label chip above each
// name), so the bump is safe to make the default rather than a per-call
// override.
// Item 6 (header colour option) — shared by Squad Depth/Best XI's header
// band and the Key Targets board's header band, so a custom/extracted hex
// reads the same readable-ink rule everywhere. isLightColor is real
// luminance, not a hand-curated per-preset flag, since a custom or crest-
// extracted colour can be anything — unlike each sheet's own dark/light
// THEME, which already has hand-matched text colours for its two fixed
// options. Returns null (not a fallback) when no hex is set, so a caller
// knows to keep using its own theme's colours untouched.
// Item 4/6: shared header-colour preset swatches for Squad Depth, Best XI
// and the Key Targets board — one list so all three pickers stay in sync.
// Club primary/secondary are appended by each caller once extractClubColors()
// resolves them (crest-derived, so unknown until that async load finishes).
// 'none' is a distinct sentinel from the default null (= each sheet's own
// theme-matched header) — it means "no header at all", not "no colour
// chosen yet"; callers that can actually remove their header bar (Squad
// Depth/Best XI) check for it before laying out the canvas, and headerInkFor
// below treats it as no colour for callers (the Key Targets board) that only
// ever show a colour band, never a removable bar.
export const HEADER_COLOR_PRESETS = [
  ['White', '#ffffff'],
  ['Black', '#000000'],
  ['Navy', '#0b1b3a'],
  ['Charcoal', '#1f2937'],
  ['Grey', '#6b7280'],
  ['Silver', '#cbd5e1'],
  ['Red', '#dc2626'],
  ['Dark red', '#7f1d1d'],
  ['Maroon', '#7a1f2b'],
  ['Orange', '#c2410c'],
  ['Amber', '#d97706'],
  ['Yellow', '#eab308'],
  ['Forest green', '#14532d'],
  ['Green', '#16a34a'],
  ['Teal', '#115e59'],
  ['Sky', '#0284c7'],
  ['Royal blue', '#1d4ed8'],
  ['Purple', '#581c87'],
  ['Pink', '#db2777'],
  ['Gold', '#92400e'],
];
export function headerInkFor(hex) {
  if (!hex || hex === 'none') return null;
  const light = isLightColor(hex);
  return {
    bg: `linear-gradient(to right, ${fadeHexToBG(hex, 0.30)} 0%, ${fadeHexToBG(hex, 0.78)} 100%)`,
    border: fadeHexToBG(hex, 0.12),
    text: light ? '#0b1220' : '#ffffff',
    textFaint: light ? '#55627a' : 'rgba(255,255,255,0.65)',
    accent: light ? '#0b1220' : '#ff66c4',
  };
}

// Shared title-colour resolver for the plan pages' optional header colour
// band: 'auto' (default) stays pink unless the band's own readable-ink
// check (ink.accent, from headerInkFor above) says plain pink wouldn't read
// on this background, then switches to white; a manual pick
// ('pink'/'white'/'black') always applies instead, band on or off — a
// deliberate choice is never auto-contrasted away.
export function titleColorFor(ink, choice, pink = '#ff66c4') {
  const c = choice || 'auto';
  if (c === 'auto') return (ink && ink.accent !== pink) ? '#ffffff' : pink;
  return ({ pink, white: '#ffffff', black: '#000000' })[c] || pink;
}

export function canvaBadgeHtml(label, fontSize = '30px') {
  return `<div style="display:inline-block;padding:5px 18px;border-radius:12px;background:#b8bfc9;
              color:#1f2937;font-size:${fontSize};font-weight:900;letter-spacing:.07em;
              margin-bottom:8px;white-space:nowrap;">${label}</div>`;
}

// ─── Portrait pitch (Item 4) — 1:1 port of the Streamlit depth-chart app's
// non-Canva PNG export (app.py's render_pitch_png, the "PORTRAIT" branch):
// a true vertical pitch, GK at the bottom, ST at the top, viewBox "0 0 100
// 142" (its own PORTRAIT_SVG markings, opacity .18, stroke #9ca3af). That
// 142 height against a 100 width is exactly fw*1.42 — the app's own portrait
// canvas aspect ratio — so a plain viewBox stretch reproduces its proportions
// with no manual per-axis scale math needed (app.py had to do that itself
// only because its canvas is pixel-measured, not SVG).
export function portraitPitchHtml() {
  return `<svg style="position:absolute;left:0;top:0;width:100%;height:100%;
              pointer-events:none;z-index:1;" viewBox="0 0 100 142" preserveAspectRatio="none">
    <rect x="2" y="2" width="96" height="138" fill="none" stroke="#9ca3af" stroke-width="1.2" opacity=".18"/>
    <line x1="2" y1="71" x2="98" y2="71" stroke="#9ca3af" stroke-width=".8" opacity=".18"/>
    <circle cx="50" cy="71" r="10" fill="none" stroke="#9ca3af" stroke-width=".8" opacity=".18"/>
    <circle cx="50" cy="71" r="1.2" fill="#9ca3af" opacity=".18"/>
    <rect x="22" y="2" width="56" height="18" fill="none" stroke="#9ca3af" stroke-width=".8" opacity=".18"/>
    <rect x="36" y="2" width="28" height="7" fill="none" stroke="#9ca3af" stroke-width=".6" opacity=".18"/>
    <circle cx="50" cy="14" r=".9" fill="none" stroke="#9ca3af" stroke-width=".6" opacity=".18"/>
    <rect x="22" y="122" width="56" height="18" fill="none" stroke="#9ca3af" stroke-width=".8" opacity=".18"/>
    <rect x="36" y="133" width="28" height="7" fill="none" stroke="#9ca3af" stroke-width=".6" opacity=".18"/>
    <circle cx="50" cy="126" r=".9" fill="none" stroke="#9ca3af" stroke-width=".6" opacity=".18"/>
  </svg>`;
}

// Portrait slot badge — app.py's portrait-mode style is a transparent,
// red-outlined rectangle (not the Canva pill): deliberately different in the
// source app, so kept different here rather than reusing canvaBadgeHtml.
export function portraitBadgeHtml(label, fontSize = '21px') {
  return `<div style="display:inline-block;padding:5px 15px;border:3px solid #ef4444;background:rgba(10,15,28,.97);
              color:#ef4444;font-size:${fontSize};font-weight:700;letter-spacing:.04em;
              margin-bottom:6px;white-space:nowrap;">${label}</div>`;
}

// Slot x/y (0-100, same FORMATIONS convention as canvaSlotPx: small y =
// attack/ST, large y = defence/GK) direct onto the portrait box as
// left/top %, clamped away from the 0/100 edges so text centred on a node
// never runs past the pitch border — app.py's portrait renderer has no such
// clamp (its node_block measures real text width and only wraps, never
// clamps position), but this app positions by CSS % + translate(-50%,-50%)
// rather than by measured pixels, so a small clamp is the equivalent safety
// margin.
export function portraitSlotPct(slotX, slotY) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return { leftPct: clamp(slotX, 4, 96), topPct: clamp(slotY, 5, 95) };
}
export const PORTRAIT_EDGE_MAXW = 160; // px — app.py's EDGE_NODE_MAX_W (115) scaled ~1.4x

// Full-width legend strip — a 1:1 port of the Streamlit "Canva" header bar
// (left = how to read a node, right = colour words + league/formation).
// Reused by Squad Depth, Best XI and the Key Targets board so one legend
// style serves every pitch-shaped export.
export function canvaLegendBarHtml({ left, words, right, textColor = '#6b7280' }) {
  const wordsHtml = (words || []).map(w =>
    `<span style="color:${w.color};font-weight:700;">${w.label}</span>`).join('&ensp;');
  return `<div style="position:absolute;top:16px;left:${CPX}px;right:${CANVA_W - CPX - CPW}px;
              display:flex;justify-content:space-between;align-items:center;z-index:20;
              font-size:21px;color:${textColor};letter-spacing:.03em;width:${CPW}px;">
      <span>${left}</span>
      <span>${wordsHtml}${wordsHtml ? '&ensp;' : ''}<span style="color:${textColor};">${right}</span></span>
    </div>`;
}

// ─── Field background ───────────────────────────────────────────────────────
// Same markings xiPanelHtml already draws for the Team Report XI panel
// (halfway line, centre circle, two penalty boxes) — pulled out so Squad
// Depth / Best XI / the Key Targets board can draw the exact same pitch at
// whatever size they need.
export function pitchFieldHtml(lineColor = 'rgba(255,255,255,0.10)') {
  return `
    <div style="position:absolute;inset:0;border-radius:10px;overflow:hidden;
                background:linear-gradient(180deg,rgba(34,197,94,0.05),rgba(34,197,94,0.02));
                border:1px solid ${lineColor};">
      <div style="position:absolute;left:0;top:50%;width:100%;height:1px;background:${lineColor};"></div>
      <div style="position:absolute;left:50%;top:50%;width:130px;height:130px;
                  margin:-65px 0 0 -65px;border:1px solid ${lineColor};border-radius:50%;"></div>
      <div style="position:absolute;left:50%;top:0;width:300px;height:92px;
                  margin-left:-150px;border:1px solid ${lineColor};border-top:none;"></div>
      <div style="position:absolute;left:50%;bottom:0;width:300px;height:92px;
                  margin-left:-150px;border:1px solid ${lineColor};border-bottom:none;"></div>
    </div>`;
}

export function PitchFieldSvg({ lineColor = 'rgba(255,255,255,0.14)' }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      <line x1="0" y1="50" x2="100" y2="50" stroke={lineColor} strokeWidth="0.25" />
      <circle cx="50" cy="50" r="9.5" stroke={lineColor} strokeWidth="0.25" fill="none" />
      <path d="M 25 0 L 25 14 L 75 14 L 75 0" stroke={lineColor} strokeWidth="0.25" fill="none" />
      <path d="M 25 100 L 25 86 L 75 86 L 75 100" stroke={lineColor} strokeWidth="0.25" fill="none" />
    </svg>
  );
}

// Slot centre as a % position, clamped so a labelled node never clips the
// pitch edge — mirrors xiPanelHtml's own left/top clamp, expressed as percent
// (px-based there because it only ever draws at one fixed panel size).
export function slotPct(slot) {
  const x = Math.max(6, Math.min(94, slot.x));
  const y = Math.max(4, Math.min(96, slot.y));
  return { x, y };
}

// Best role score for a given slot label — the pipeline's roleCareerScores
// keyed by full role name ("Ball Playing CB", "Target Man CF", ...); this
// picks whichever of a slot's plausible roles the player scores highest on
// and falls back to overall careerScore when there's no role-score data at
// all, so a slot is never left with a blank number just because the role
// buckets below don't happen to cover it (e.g. GK and ST have none here —
// goalkeepers have no role split in this data, and ST reuses CF's).
const SLOT_ROLE_WORDS = {
  GK: [], CB: ['CB'], LB: ['FB'], RB: ['FB'], LWB: ['FB'], RWB: ['FB'],
  DM: ['CM'], CM: ['CM'], AM: ['ATT'], LW: ['ATT'], RW: ['ATT'], ST: ['CF'],
};
export function slotRoleScore(p, slotLabel) {
  if (!p) return null;
  const rs = p.roleCareerScores;
  const words = SLOT_ROLE_WORDS[slotLabel] || [];
  if (rs && typeof rs === 'object' && words.length) {
    let best = null;
    for (const key of Object.keys(rs)) {
      if (!words.some(w => key.endsWith(' ' + w) || key.endsWith(w))) continue;
      const v = Number(rs[key]);
      if (!isNaN(v) && (best == null || v > best)) best = v;
    }
    if (best != null) return best;
  }
  const cs = Number(p.careerScore);
  return isNaN(cs) ? null : cs;
}
