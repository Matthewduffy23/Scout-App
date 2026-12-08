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
export {
  FORMATIONS, PITCH_ORDER, NEIGHBOURS, canon, posTok, allToks, sideOf,
  buildXI, playerKey, faceImage, FACE_BG, SILHOUETTE, gradeColor,
  seasonMinutes, seasonEndYear, contractLeft, bestRole,
};

// ─── Colour cues ────────────────────────────────────────────────────────────
// Matches the Squad Depth Streamlit app's player_css_color priority order
// (ESC > loaned-out > youth > on-loan > contract-year bands > default white).
// Two of its inputs don't exist in this app's player model: "loaned out" (no
// boolean field) and "youth" (no flag) — loaned-out is skipped outright, and
// youth is approximated as age <= 20, both deliberate, documented gaps rather
// than silently-wrong guesses.
export function depthPlayerColor(p, season) {
  if (!p) return '#ffffff';
  if (p.escEligible) return '#60a5fa';                 // blue — ESC eligible
  if (p.age != null && p.age <= 20) return '#9ca3af';  // grey — youth (age proxy)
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
  { color: '#ef4444', label: 'Out of contract' },
  { color: '#f59e0b', label: 'Final year' },
  { color: '#22c55e', label: 'On loan' },
  { color: '#9ca3af', label: 'Youth (≤20)' },
  { color: '#60a5fa', label: 'ESC eligible' },
];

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
