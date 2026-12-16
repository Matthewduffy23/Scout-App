// PositionReview.js — "Position Review" plan page (Item 2): one page per
// position group (GK/CB/FB/CM/AM-W/ST). Same export convention as every
// other tool here (sidebar editor, PNG-only preview).
//
// Reachable from Team Index (a club already selected) and from Custom
// Scatter (a sibling full-screen mode) exactly like ExecutiveSummary.js —
// `initialTeam` set in the former, null in the latter where ClubPickerInput
// picks one.
//
// 2026-12-11 rebuild to match review.png exactly: flat divider-separated
// rows (no bordered card per player) with a left colour bar, fixed Minutes/
// League rank/Status columns under one shared column-header caption, a
// league rank that's the player's LATEST-SEASON rank against the real app's
// own League rank pools (leagueRank.js's buildLeagueRanks/leagueRankFor —
// the exact engine the Season tab/sidebar filter use), never a career-score
// rank. "Can also cover" is now its own compact line under the list (any
// player, any position) rather than a tag baked onto a list row. The right
// panel's "<next season> DEPTH" section is now a small mini-pitch slice —
// up to 3 slots across, shape options per group (recruitmentShared.js's
// DEPTH_SHAPES) — each slot carrying a starter (an existing squad player OR
// one of the group's own numbered target profiles, shown in that profile's
// importance colour) and one depth name underneath. Target profiles gained
// a third "attributes" line between the name/importance chip and the age/
// fee line. Shares its header with ExecutiveSummary.js and KeyTargetsBoard.js
// (recruitmentShared.js's pageHeaderHtml).
import React, { useState, useMemo, useEffect } from 'react';
import { leagueFlag, leagueLogo, MONTSERRAT_EMBED_CSS, teamCrest } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import {
  preloadImages, setSharedImageMap, UI, esc, playerKey, foldIncludes,
  bestRole, seasonEndYear, canon, posTok, usePhotoOverrides, PhotoUploadButton,
} from './TeamReport';
import { CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, faceImage, FACE_BG, SILHOUETTE } from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { currentSquadFor } from './SquadDepth';
import { buildLeagueRanks, leagueRankFor as seasonRankLookup } from './leagueRank';
import { YOUTH_LEAGUES, formatFoot } from './constants';
import {
  GROUP_ORDER, GROUP_LABELS, GROUP_TITLES, groupFor,
  STATUS_CHIPS, statusColor, resolveStatusLabel, autoStatus, positionReviewStore, mdBold,
  PRIORITY, priorityColor, DEPTH_SHAPES, quartileColor, ordinal,
  pageHeaderHtml, PAGE_HEADER_H, usePlayerOverrides, withPlayerOverrides,
} from './recruitmentShared';

// Height is stored in cm; shown/typed as feet'inches (same convention as the
// player card and App.js's own height filter).
function cmToFeet(cm) { const t = Math.round(Number(cm) / 2.54); const f = Math.floor(t / 12); const i = t % 12; return `${f}'${i}"`; }
function parseHeightInput(s) {
  const t = String(s || '').trim();
  if (!t) return null;
  const m = t.match(/^(\d+)\s*'\s*(\d{1,2})\s*"?$/);
  if (m) return Math.round((Number(m[1]) * 12 + Number(m[2])) * 2.54);
  const n = Number(t);
  return (isFinite(n) && n > 100 && n < 250) ? Math.round(n) : null;
}

const W = CANVA_W, H = CANVA_H;
const MARGIN_X = 48, MARGIN_TOP = 6, MARGIN_BOTTOM = 48;
const DISPLAY_CAP = 7;

// Depth-slice per-name colour override — preset swatches + a custom picker,
// used for every name in the slice (starter, each depth row, and the "NEW
// SIGNING" state, which is just the starter's own colour). null = default
// (the card's usual theme/importance colour), same as before this existed.
const NAME_COLOR_SWATCHES = [
  ['#ffffff', 'White'], ['#9ca3af', 'Grey'], ['#22c55e', 'Green'], ['#eab308', 'Yellow'],
  ['#f97316', 'Orange'], ['#ef4444', 'Red'], ['#3b82f6', 'Blue'], ['#ec4899', 'Pink'],
];
function ColorSwatchRow({ value, onChange }) {
  const isCustom = value && !NAME_COLOR_SWATCHES.some(([hex]) => hex === value);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginBottom: 6 }}>
      {NAME_COLOR_SWATCHES.map(([hex, name]) => (
        <button key={hex} type="button" title={name} onClick={() => onChange(value === hex ? null : hex)}
          style={{ width: 14, height: 14, borderRadius: '50%', cursor: 'pointer', padding: 0, flexShrink: 0,
                   border: value === hex ? '2px solid #60a5fa' : '1px solid #1e2d45', background: hex }} />
      ))}
      <input type="color" title="Custom colour" value={isCustom ? value : '#ffffff'}
        onChange={e => onChange(e.target.value)}
        style={{ width: 14, height: 14, borderRadius: '50%', border: isCustom ? '2px solid #60a5fa' : '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 }} />
      {value && <button type="button" title="Reset to default" onClick={() => onChange(null)}
        style={{ fontSize: 9, color: '#6f7c92', background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginLeft: 2 }}>reset</button>}
    </div>
  );
}

function emptyBullet() { return { name: '', attributes: '', ageRange: '', budget: '', importance: null }; }
const DEPTH_ROWS = 3; // starter + up to 3 depth rows per slot
function emptyDepthEntry() { return { kind: null, key: null, text: '', color: null }; }
function emptySlot() { return { starterKind: null, starterKey: null, starterTargetIdx: null, starterText: '', starterColor: null, depth: [emptyDepthEntry(), emptyDepthEntry(), emptyDepthEntry()] }; }
function shapeFor(group, key) {
  const shapes = DEPTH_SHAPES[group] || [];
  return shapes.find(s => s.key === key) || shapes[0] || null;
}
function emptyGroupState(group) {
  const shape = shapeFor(group, null);
  return {
    verdictHeadline: '', paragraph: '', eyebrow: '',
    strengthsNeeds: '',
    targetBullets: [emptyBullet(), emptyBullet(), emptyBullet()],
    viewHeading: 'Summer View',
    order: null, playerOverrides: {},
    alsoCover: [],
    depthShape: shape ? shape.key : null,
    depthSlots: shape ? shape.slots.map(emptySlot) : [],
    depthHeadingOverride: '',
  };
}
function emptyOverlay() {
  return {
    theme: 'dark', headerColor: null, activeGroup: 'GK',
    statusLabels: {},
    groups: Object.fromEntries(GROUP_ORDER.map(g => [g, emptyGroupState(g)])),
  };
}
// Migrates an older saved overlay onto the current shape without crashing —
// this tool's localStorage data predates the 2026-12-11 rebuild (plain
// plannedDepth list, per-player tags, score-mode toggle, all gone now).
function normalizeGroupState(saved, group) {
  const base = emptyGroupState(group);
  const sg = saved || {};
  const bullets = Array.isArray(sg.targetBullets) && sg.targetBullets.length
    ? sg.targetBullets.map(b => (typeof b === 'string' ? { ...emptyBullet(), name: b } : { ...emptyBullet(), ...b }))
    : base.targetBullets;
  const shape = shapeFor(group, sg.depthShape) || shapeFor(group, null);
  const savedSlots = Array.isArray(sg.depthSlots) ? sg.depthSlots : [];
  // Back-compat: slots saved before typed-name support only ever had a
  // player key for the starter/depth line, with no *Kind tag — infer
  // 'player' for those so old saved reviews still render their picks.
  const depthSlots = shape ? shape.slots.map((_, i) => {
    const raw = savedSlots[i] || {};
    const s = { ...emptySlot(), ...raw };
    if (!s.starterKind && s.starterKey) s.starterKind = 'player';
    // Back-compat: slots saved before up-to-3-depth support only ever had a
    // single depthKind/depthKey/depthText — fold that into depth[0].
    if (!Array.isArray(raw.depth)) {
      const legacyKind = raw.depthKind || (raw.depthKey ? 'player' : null);
      const legacy = legacyKind ? { kind: legacyKind, key: raw.depthKey || null, text: raw.depthText || '' } : emptyDepthEntry();
      s.depth = [legacy, emptyDepthEntry(), emptyDepthEntry()];
    } else {
      s.depth = Array.from({ length: DEPTH_ROWS }, (_, j) => s.depth[j] || emptyDepthEntry());
    }
    return s;
  }) : [];
  return {
    ...base, ...sg,
    targetBullets: bullets,
    alsoCover: Array.isArray(sg.alsoCover) ? sg.alsoCover : [],
    depthShape: shape ? shape.key : null,
    depthSlots,
  };
}

// See ExecutiveSummary.js's identical helper for why: a club picked via
// ClubPickerInput (the Custom Scatter entry point) carries no `season`,
// which the season-aware auto-fill/contract math here needs.
function resolveTeamRow(pick, allTeams) {
  if (!pick) return null;
  if (pick.season) return pick;
  if (!allTeams || !allTeams.length) return pick;
  const rows = allTeams.filter(t => String(t.team).toLowerCase() === String(pick.team).toLowerCase() && String(t.league) === String(pick.league));
  if (!rows.length) return pick;
  const latest = rows.slice().sort((a, b) => (a.season < b.season ? -1 : 1)).pop();
  return { ...latest, crest: pick.crest };
}

// "This season, for this club" minutes — matches the one domestic/standard
// row for this season AT this club, with a lite-tier fallback (mobile data
// without allSeasonsSummary). Also returns maxMins — the data's own
// precomputed "this club's top player's minutes this season" figure, so the
// share bar is scaled against the real squad-wide top.
function minutesForClub(p, team) {
  const rows = Array.isArray(p.allSeasonsSummary) ? p.allSeasonsSummary : null;
  if (!rows) {
    const mins = p._liteCurrMins != null ? Number(p._liteCurrMins) || 0 : 0;
    return { mins, maxMins: null };
  }
  if (!team || !team.season) return { mins: 0, maxMins: null };
  const want = String(team.season);
  const alt = want.includes('-') ? String(Number(want.slice(0, 4)) + 1) : want;
  const teamLc = String(team.team || '').trim().toLowerCase();
  const hit = rows.find(r => r && (String(r.s) === want || String(r.s) === alt)
    && (!r.type || r.type === 'standard')
    && String(r.team || '').trim().toLowerCase() === teamLc);
  return hit ? { mins: Number(hit.mins) || 0, maxMins: Number(hit.maxMins) || null } : { mins: 0, maxMins: null };
}

// A player who shows 0 mins at the club being reviewed this season (new
// arrival, injury, or — the common case — out on loan: allSeasonsSummary
// keeps one row per club actually played for, and a loaned player's parent
// club row can sit at 0 while their loan club's row carries the real
// minutes) falls back to whichever OTHER club's row has the most minutes
// this season, so the export shows where they actually played rather than
// a blank "0 mins". The league-rank number itself needs no equivalent
// fallback: seasonRankLookup already resolves through seasonRowFor, which
// prefers the row matching the player's own current league — i.e. the loan
// club's row — so it's already correct wherever minutesForClub reads 0.
function loanFallbackFor(p, team) {
  const rows = Array.isArray(p.allSeasonsSummary) ? p.allSeasonsSummary : null;
  if (!rows || !team || !team.season) return null;
  const want = String(team.season);
  const alt = want.includes('-') ? String(Number(want.slice(0, 4)) + 1) : want;
  const teamLc = String(team.team || '').trim().toLowerCase();
  const candidates = rows.filter(r => r && (String(r.s) === want || String(r.s) === alt)
    && (!r.type || r.type === 'standard')
    && String(r.team || '').trim().toLowerCase() !== teamLc
    && (Number(r.mins) || 0) > 0);
  if (!candidates.length) return null;
  const best = candidates.reduce((a, b) => ((Number(b.mins) || 0) > (Number(a.mins) || 0) ? b : a));
  return { mins: Number(best.mins) || 0, maxMins: Number(best.maxMins) || null, team: best.team };
}
// Resolved minutes to actually show for a row: the direct club figure, the
// loan-club fallback above (tagged with a note), or a bare "—" when neither
// has any minutes on record at all (never a bald, unexplained "0 mins").
function minutesDisplayFor(p, team) {
  const direct = minutesForClub(p, team);
  if (direct.mins > 0) return { mins: direct.mins, maxMins: direct.maxMins, note: null, none: false };
  const loan = loanFallbackFor(p, team);
  if (loan) return { mins: loan.mins, maxMins: loan.maxMins, note: `on loan at ${loan.team}`, none: false };
  return { mins: 0, maxMins: direct.maxMins, note: null, none: true };
}

function autoListFor(squad, team, group) {
  return squad.filter(p => groupFor(p) === group)
    .sort((a, b) => (minutesDisplayFor(b, team).mins || 0) - (minutesDisplayFor(a, team).mins || 0) || (b.careerScore || 0) - (a.careerScore || 0));
}
function listFor(squad, players, team, group, order) {
  if (!order) return autoListFor(squad, team, group);
  return order.map(k => players.find(p => playerKey(p) === k)).filter(Boolean);
}

// Next season's label off the subject club's current season, e.g.
// "2026-27" -> "2027-28" — drives the "<season> DEPTH" section heading.
function nextSeasonLabel(team) {
  const season = team && team.season;
  if (!season) return 'NEXT SEASON';
  const s = String(season);
  const m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const startY = Number(m[1]) + 1;
    return `${startY}-${String((startY + 1) % 100).padStart(2, '0')}`;
  }
  const y = Number(s);
  return isNaN(y) ? s : String(y + 1);
}
// "2026-27" -> "26-27" (or the season as-is if it isn't split-year) for the
// "MINUTES 26-27" column caption.
function shortSeason(season) {
  if (!season) return '';
  const s = String(season);
  const m = s.match(/^(\d{4})-(\d{2})$/);
  return m ? `${m[1].slice(2)}-${m[2]}` : s;
}

// ─── League rank — the Season tab's own engine, never careerScore ─────────
// buildLeagueRanks pools every player (not just this squad) by league +
// position-group + season, using that SEASON ROW's score — identical rule
// the app's own League rank sidebar filter and player-profile "7/82" use
// (App.js's rankRowScore/seasonRankFor). Min-minutes threshold mirrors the
// app's own default (500, 100 for a youth league) since this export has no
// Min Minutes slider of its own to read.
function buildSeasonRanks(players, season) {
  if (!season) return null;
  const minMins = (lg) => (YOUTH_LEAGUES.has(lg) ? 100 : 500);
  return buildLeagueRanks(players, season, { rowScore: (p, h) => h.sc, careerScore: () => null, minMins });
}
// Career-rank pool — buildLeagueRanks' own "all seasons" mode (keyed by
// current league + position group + latest-season bucket), scored by
// careerScore rather than a single season row — the same engine the app's
// own League rank filter uses for "All seasons (career avg)".
function buildCareerRanks(players) {
  const minMins = (lg) => (YOUTH_LEAGUES.has(lg) ? 100 : 500);
  return buildLeagueRanks(players, 'all', { rowScore: () => null, careerScore: (p) => p.careerScore, minMins });
}

// ─── Current Options rows (left column) ────────────────────────────────────
// Largest font size (down to minFsz) that keeps `text` on one line within
// maxW — used anywhere a label must never wrap (status chip, depth slots).
function fitLineFontSize(text, maxW, maxFsz, minFsz, charW = 0.56) {
  const len = String(text || '').length || 1;
  for (let fsz = maxFsz; fsz >= minFsz; fsz--) {
    if (len * fsz * charW <= maxW) return fsz;
  }
  return minFsz;
}
function minutesBlockHtml(info, w, th) {
  if (info.none) return `<div style="width:${w}px;font-size:22px;font-weight:700;color:${th.textFaint};">—</div>`;
  const pct = info.maxMins > 0 ? Math.max(0, Math.min(100, Math.round((info.mins / info.maxMins) * 100))) : 0;
  const barW = Math.round(w * 0.78);
  return `<div style="width:${w}px;">
      <div style="display:flex;align-items:center;gap:12px;">
        <div style="width:${barW}px;height:9px;border-radius:5px;background:${th.panelBorder};overflow:hidden;flex-shrink:0;">
          <div style="width:${pct}%;height:100%;background:#38bdf8;"></div>
        </div>
      </div>
      <div style="margin-top:6px;font-size:22px;font-weight:700;color:${th.textDim};white-space:nowrap;">${info.mins.toLocaleString()} mins</div>
      ${info.maxMins > 0 ? `<div style="margin-top:2px;font-size:15px;font-weight:700;color:${th.textFaint};white-space:nowrap;">${pct}%</div>` : ''}
      ${info.note ? `<div style="margin-top:4px;font-size:15px;font-style:italic;color:${th.textFaint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(info.note)}</div>` : ''}
    </div>`;
}
// Rank, white by default — "Colour ranks by tier" switches it to
// quartileColor's own top-quarter-green/bottom-red scale ({rank,size} shape,
// adapted here from {rank,n}) — plus a small "of N CBs" sub-label so a bare
// number always reads against its pool.
const RANK_GROUP_PLURAL = { GK: 'GKs', CB: 'CBs', FB: 'FBs', CM: 'CMs', 'AM/W': 'AM/Ws', ST: 'STs' };
function rankBlockHtml(th, rankInfo, w, group, colourByTier) {
  if (!rankInfo) return `<div style="width:${w}px;text-align:center;font-size:30px;font-weight:800;color:${th.textFaint};">—</div>`;
  const color = colourByTier ? quartileColor({ rank: rankInfo.rank, size: rankInfo.n }) : '#fff';
  const plural = RANK_GROUP_PLURAL[group] || `${group}s`;
  const subLabel = `of ${rankInfo.n} ${plural}`;
  const subFsz = fitLineFontSize(subLabel, w - 4, 15, 10, 0.58);
  return `<div style="width:${w}px;text-align:center;">
      <div style="font-size:34px;font-weight:900;color:${color};line-height:1;">${esc(ordinal(rankInfo.rank))}</div>
      <div style="font-size:${subFsz}px;font-weight:700;color:${th.textFaint};margin-top:4px;white-space:nowrap;overflow:hidden;">${esc(subLabel)}</div>
    </div>`;
}
// Every row's status label shares ONE font size across the whole page —
// sized once from the built-in STATUS_CHIPS defaults (never from whatever a
// club has retyped them to), so the size stays predictable rather than
// drifting with edits. A custom label longer than that still fits (wraps to
// 2 lines, right-aligned, same size) rather than shrinking — shrinking per
// row was the old behavior and made "NEW CONTRACT" vs "KEEP" read at
// different sizes on the same page.
function statusFontSize(w) {
  const maxW = w - 6;
  const defaults = STATUS_CHIPS.map(s => s.label.toUpperCase());
  for (let fsz = 24; fsz >= 22; fsz--) {
    if (defaults.every(l => measureTextPx(l, fsz, 800) <= maxW)) return fsz;
  }
  return 22;
}
function statusTextHtml(th, statusKey, statusLabels, w, fsz) {
  const label = resolveStatusLabel(statusKey, statusLabels);
  const lines = wrapLinesMeasured(label, fsz, 800, w - 6, 2);
  return `<div style="width:${w}px;text-align:right;font-size:${fsz}px;font-weight:800;line-height:1.15;text-transform:uppercase;color:${statusColor(statusKey)};">
      ${lines.map(l => `<div style="white-space:nowrap;overflow:hidden;">${esc(l)}</div>`).join('')}
    </div>`;
}
// Age · contract year (red if it expires this coming summer, amber if the
// summer after) · height · foot · role (the app's own bestRole by default,
// overridable per player in the editor). The actual text/sizing decisions
// (full vs short foot, font size, role on its own line) are made once per
// page by fitMetaLines/metaLineData below, measuring the real rendered width
// — never a CSS-level ellipsis crop, which previously (Spec D item 2) could
// cut the role name off mid-word with nothing to show for it.
function metaLineData(p, team, showHeightFoot) {
  const age = p.age != null ? String(p.age) : null;
  let contract = null, contractColor = null;
  const cy = Number(p.contractYear);
  if (cy) {
    const yrs = team.season ? cy - seasonEndYear(team.season) : null;
    contract = String(cy);
    contractColor = yrs === 0 ? '#f87171' : yrs === 1 ? '#fbbf24' : null;
  }
  const height = (showHeightFoot && p.height) ? cmToFeet(p.height) : null;
  const footFull = (showHeightFoot && p.foot && p.foot !== 'unknown' && p.foot !== 'nan') ? formatFoot(p.foot) : null;
  const footShort = footFull ? footFull.charAt(0) : null;
  return { age, contract, contractColor, height, footFull, footShort };
}
// Plain-text width of one candidate rendering of the meta line (role appended
// inline or not) — used only to decide the fit cascade; the real render
// (metaLineHtml) builds the identical segment list into HTML separately so
// the two can never disagree about what fits.
function metaLineWidth(d, foot, role, includeRole, fsz) {
  const segs = [d.age, d.contract, d.height, foot, includeRole ? role : null].filter(Boolean);
  if (!segs.length) return 0;
  const sepW = measureTextPx(' · ', fsz, 400);
  return segs.reduce((sum, s, i) => sum + measureTextPx(s, fsz, 400) + (i > 0 ? sepW : 0), 0);
}
const META_FONT_MAX = 21, META_FONT_MIN = 18, ROLE_LINE_H = 26;
// Page-wide fit cascade (every row shares one nameW, so this runs once for
// the whole page, not per row): (a) try the full foot label, then the short
// single-letter form, at the page's current font size — "Foot display:
// Short" (editor option) skips straight to the short form; (b) if no foot
// form fits every row at this font, shrink the font one step (floor 18px,
// same size for every row on the page) and retry both foot forms; (c) once
// the floor font is reached, any row STILL too long drops its role onto its
// own second line instead of truncating it — never an ellipsis on the role.
function fitMetaLines(shown, team, groupState, nameW, showHeightFoot, footDisplay) {
  const roles = shown.map(p => (groupState.playerOverrides[playerKey(p)] || {}).role || bestRole(p) || '—');
  const datas = shown.map(p => metaLineData(p, team, showHeightFoot));
  const forceShort = footDisplay === 'short';
  const footModesToTry = forceShort ? ['short'] : ['full', 'short'];
  for (let fsz = META_FONT_MAX; fsz >= META_FONT_MIN; fsz--) {
    for (const footMode of footModesToTry) {
      const footTexts = datas.map(d => d.footFull ? (footMode === 'short' ? d.footShort : d.footFull) : null);
      if (datas.every((d, i) => metaLineWidth(d, footTexts[i], roles[i], true, fsz) <= nameW)) {
        return { fsz, rows: datas.map((d, i) => ({ d, foot: footTexts[i], role: roles[i], roleOwnLine: false })) };
      }
    }
  }
  const fsz = META_FONT_MIN;
  const footTexts = datas.map(d => d.footFull ? d.footShort : null);
  const rows = datas.map((d, i) => ({
    d, foot: footTexts[i], role: roles[i],
    roleOwnLine: metaLineWidth(d, footTexts[i], roles[i], true, fsz) > nameW,
  }));
  return { fsz, rows };
}
function metaLineHtml(th, metaRow, fsz) {
  const { d, foot, role, roleOwnLine } = metaRow;
  const parts = [];
  if (d.age) parts.push(`<span>${esc(d.age)}</span>`);
  if (d.contract) parts.push(`<span style="color:${d.contractColor || th.textDim};">${esc(d.contract)}</span>`);
  if (d.height) parts.push(`<span>${esc(d.height)}</span>`);
  if (foot) parts.push(`<span>${esc(foot)}</span>`);
  if (!roleOwnLine && role) parts.push(`<span>${esc(role)}</span>`);
  const line1 = parts.join(` <span style="color:${th.textFaint};">·</span> `);
  const line1Html = `<div style="font-size:${fsz}px;color:${th.textDim};white-space:nowrap;overflow:hidden;">${line1}</div>`;
  const line2Html = (roleOwnLine && role)
    ? `<div style="margin-top:3px;font-size:${fsz}px;color:${th.textDim};white-space:nowrap;overflow:hidden;">${esc(role)}</div>` : '';
  return line1Html + line2Html;
}
function optionRowHtml(dims, th, p, team, override, photoOverrides, statusLabels, rankInfo, group, rowH, noteLines, noteFsz, colourByTier, metaRow, metaFsz, statusFsz) {
  const { barW, barGap, photoD, photoGap, nameW, minutesW, rankW, statusW, topBandH } = dims;
  const { minutesX, rankX, statusX } = colOffsets(dims);
  const noteW = statusX + statusW - (barW + barGap + photoD + photoGap); // full row width, under the name to the row's right edge
  const img = faceImage(p, photoOverrides);
  const minsInfo = minutesDisplayFor(p, team);
  const cy = Number(p.contractYear);
  const yrs = cy && team.season ? cy - seasonEndYear(team.season) : null;
  const statusKey = (override && override.status) || autoStatus(p, yrs);
  const isOut = statusKey === 'out';
  const starHtml = (override && override.star) ? ` <span style="color:#fbbf24;font-size:28px;vertical-align:1px;">★</span>` : '';
  // Each line was already wrapped to fit noteW (wrapNoteLines, word-boundary
  // ellipsis baked in where needed) — nowrap/overflow:hidden here are only a
  // defensive backstop, never the mechanism that decides what shows.
  const noteHtml = (noteLines && noteLines.length)
    ? `<div style="position:absolute;left:${barW + barGap + photoD + photoGap}px;top:${topBandH + 10}px;width:${noteW}px;
          font-size:${noteFsz}px;font-style:italic;color:${th.textFaint};line-height:${NOTE_LINE_H};">
          ${noteLines.map(l => `<div style="white-space:nowrap;overflow:hidden;">${esc(l)}</div>`).join('')}
        </div>` : '';
  return `<div style="position:relative;height:${rowH}px;">
      <div style="position:absolute;left:0;top:0;width:${barW}px;height:100%;background:${statusColor(statusKey)};border-radius:3px;"></div>
      <div style="position:absolute;left:${barW + barGap}px;top:${topBandH / 2}px;transform:translateY(-50%);width:${photoD}px;height:${photoD}px;border-radius:50%;
                  background-color:${FACE_BG};background-image:url('${img || SILHOUETTE}');background-size:cover;background-position:center top;${isOut ? 'opacity:0.55;' : ''}"></div>
      <div style="position:absolute;left:${barW + barGap + photoD + photoGap}px;top:${topBandH / 2}px;transform:translateY(-50%);width:${nameW}px;min-width:0;">
        <div style="font-size:34px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${isOut ? 'opacity:0.6;' : ''}">${esc(p.name)}${starHtml}</div>
        <div style="margin-top:3px;">${metaLineHtml(th, metaRow, metaFsz)}</div>
      </div>
      <div style="position:absolute;left:${minutesX}px;top:${topBandH / 2}px;transform:translateY(-50%);">${minutesBlockHtml(minsInfo, minutesW, th)}</div>
      ${rankX != null ? `<div style="position:absolute;left:${rankX}px;top:${topBandH / 2}px;transform:translateY(-50%);">${rankBlockHtml(th, rankInfo, rankW, group, colourByTier)}</div>` : ''}
      <div style="position:absolute;left:${statusX}px;top:${topBandH / 2}px;transform:translateY(-50%);">${statusTextHtml(th, statusKey, statusLabels, statusW, statusFsz)}</div>
      ${noteHtml}
    </div>`;
}
// Minutes/Rank/View were widened further than they need to be for their own
// content (all three already auto-shrink their text to fit, see
// minutesBlockHtml/rankBlockHtml/statusTextHtml) — tightened here so the
// name/meta column (whatever's left, see nameWFor) has more room for a long
// meta line before the fit cascade below ever has to kick in.
// rankW must stay wide enough for the "SEASON RANK"/"CAREER RANK" header
// label at its fixed 16px — that header has no shrink-to-fit fallback the
// way rankBlockHtml's own row content does (auto-shrinks its "of N CBs"
// sub-label to fit).
// statusW fits "NEW CONTRACT" (the longest STATUS_CHIPS default) on one
// line at 24px bold with room to spare (measured via measureTextPx, see
// statusFontSize) — rankGap trimmed so Rank sits a little closer to Minutes,
// freeing the room View actually needed instead of stealing it from nameW.
const ROW_DIMS = { barW: 6, barGap: 22, photoD: 70, photoGap: 22, colGap: 18, rankGap: 14, minutesW: 175, rankW: 145, statusW: 230, topBandH: 84 };
// Shared left-edge x for each of the three right-hand columns (minutes/
// rank/view) — used by both the data rows and the column header labels so
// the two can never drift out of alignment, and by the sidebar's own
// "will the notes fit" estimate, which needs the same nameW math.
function colOffsets(dims) {
  const minutesX = dims.barW + dims.barGap + dims.photoD + dims.photoGap + dims.nameW + dims.colGap;
  if (!dims.rankW) return { minutesX, rankX: null, statusX: minutesX + dims.minutesW + dims.colGap };
  const rankX = minutesX + dims.minutesW + dims.colGap + dims.rankGap;
  const statusX = rankX + dims.rankW + dims.colGap;
  return { minutesX, rankX, statusX };
}
function nameWFor(w, dims) {
  if (!dims.rankW) return w - dims.barW - dims.barGap - dims.photoD - dims.photoGap - dims.minutesW - dims.statusW - 2 * dims.colGap;
  return w - dims.barW - dims.barGap - dims.photoD - dims.photoGap - dims.minutesW - dims.rankW - dims.statusW - 3 * dims.colGap - dims.rankGap;
}
// Rank column widths/gaps collapse to 0 in "Off" mode, and nameW/noteW widen
// to absorb the freed space — the one place both currentOptionsHtml and
// computeSWPlacement build the row's column dims, so they can never disagree
// about how wide the name/note column is for a given rank mode.
function rowDimsFor(w, rankMode) {
  const base = rankMode === 'off' ? { ...ROW_DIMS, rankW: 0, rankGap: 0 } : ROW_DIMS;
  return { ...base, nameW: nameWFor(w, base) };
}
const NOTE_FONT_MAX = 19, NOTE_FONT_MIN = 17, NOTE_LINE_H = 1.3, NOTE_MAX_LINES = 3, NOTE_GAP = 10;
const ROW_GAP_MIN = 16, ROW_GAP_MAX = 44;
// Word-boundary-safe wrap for a player note: builds up to `maxLines` real
// lines via measured glyph widths (measureTextPx/_depthMeasureCanvas,
// further down this file — reused here since a note is laid out exactly
// like any other measured text block). If the full note needs more lines
// than allowed, the last line is trimmed word-by-word until it plus a
// trailing "…" actually fits — never a CSS-level crop mid-word, which is
// what silently truncated notes like J. Flint's before this (the
// character-count estimate under-counted the real width, so the 3rd line
// overflowed its box and got visually cropped with no ellipsis at all).
function wrapNoteLines(text, fontPx, maxW, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length || maxLines <= 0) return [];
  const spaceW = measureTextPx(' ', fontPx, 400);
  const lines = [];
  let idx = 0;
  while (idx < words.length && lines.length < maxLines) {
    let cur = words[idx], curW = measureTextPx(words[idx], fontPx, 400);
    idx++;
    while (idx < words.length) {
      const ww = measureTextPx(words[idx], fontPx, 400);
      if (curW + spaceW + ww > maxW) break;
      cur += ` ${words[idx]}`; curW += spaceW + ww; idx++;
    }
    lines.push(cur);
  }
  if (idx < words.length) {
    const ellipsis = '…';
    const parts = lines[lines.length - 1].split(' ');
    let last = '';
    while (parts.length > 0) {
      const candidate = parts.join(' ') + ellipsis;
      if (measureTextPx(candidate, fontPx, 400) <= maxW) { last = candidate; break; }
      parts.pop();
    }
    if (!last) {
      // A single word wider than the whole column even alone — the one
      // case a word-boundary ellipsis genuinely can't apply to.
      let w = lines[lines.length - 1];
      while (w.length > 1 && measureTextPx(w + ellipsis, fontPx, 400) > maxW) w = w.slice(0, -1);
      last = w + ellipsis;
    }
    lines[lines.length - 1] = last;
  }
  return lines;
}
// Row rhythm: each row gets its OWN height — a note's full text (up to 3
// lines) is given in full whenever there's room, so a short note doesn't
// force a tall neighbour's row onto every other row. Only once the page
// actually overflows does anything shrink, in this order: (1) lines, one
// row at a time — whichever row currently needs the MOST lines loses one —
// down to a floor of 1 line each; (2) if every row is already down to 1
// line and it still doesn't fit, font size, uniformly, down to 17px; (3) in
// the (rare) case even that doesn't fit, whole notes get hidden, longest
// first — never a row itself, and never a box shrunk under its own text
// (that's the old "cut mid-word" bug). Whatever vertical space is left over
// once row heights are settled becomes extra GAP between rows, split evenly.
function computeRowRhythm(shown, groupState, noteW, availH, topBandH = ROW_DIMS.topBandH) {
  const n = Math.max(shown.length, 1);
  const notes = shown.map(p => ((groupState.playerOverrides[playerKey(p)] || {}).note || '').trim());
  const hasNotes = notes.some(Boolean);
  const baseMin = topBandH * shown.length + ROW_GAP_MIN * (n - 1);
  const fits = baseMin <= availH;

  if (!hasNotes) {
    let gap = ROW_GAP_MIN;
    if (fits && n > 1) {
      const extra = availH - topBandH * shown.length - ROW_GAP_MIN * (n - 1);
      gap = Math.min(ROW_GAP_MAX, ROW_GAP_MIN + Math.max(0, extra) / (n - 1));
    }
    return { fsz: NOTE_FONT_MAX, rowHeights: shown.map(() => topBandH), noteLines: shown.map(() => []), gap, fits };
  }

  const heightFor = (fsz, lineCount) => lineCount > 0 ? NOTE_GAP + Math.ceil(lineCount * fsz * NOTE_LINE_H) : 0;
  const totalOf = (fsz, lines) => lines.reduce((sum, l) => sum + topBandH + heightFor(fsz, l), 0) + ROW_GAP_MIN * (n - 1);
  // Raw character length is the stable "longest first" ranking used by both
  // reduction phases below. Current line count alone can't serve once every
  // row is already down to 1 line (phase A's floor) — at that point every
  // note ties at 1 and a count-only comparison would silently fall back to
  // array order, hiding whichever note happens to come last rather than the
  // one that's actually longest.
  const rawLen = notes.map(note => note.length);

  const solveAt = (fsz) => {
    const capPerRow = notes.map(note => (note ? NOTE_MAX_LINES : 0));
    let lines = notes.map((note, i) => note ? wrapNoteLines(note, fsz, noteW, capPerRow[i]).length : 0);
    let total = totalOf(fsz, lines);
    while (total > availH) {
      let idx = -1;
      for (let i = 0; i < capPerRow.length; i++) {
        if (capPerRow[i] <= 1) continue;
        if (idx === -1 || lines[i] > lines[idx] || (lines[i] === lines[idx] && rawLen[i] > rawLen[idx])) idx = i;
      }
      if (idx === -1) break;
      capPerRow[idx] -= 1;
      lines = notes.map((note, i) => note ? wrapNoteLines(note, fsz, noteW, capPerRow[i]).length : 0);
      total = totalOf(fsz, lines);
    }
    return { capPerRow, lines, total };
  };

  let fsz = NOTE_FONT_MAX;
  let { capPerRow, lines, total } = solveAt(fsz);
  if (total > availH && NOTE_FONT_MIN < fsz) {
    fsz = NOTE_FONT_MIN;
    ({ capPerRow, lines, total } = solveAt(fsz));
  }

  // Extreme fallback — even one line per row at the floor font doesn't fit:
  // hide whole notes, longest first (by raw length, every row's already
  // tied at 1 line here), rather than ever shrinking a box under its own
  // (already word-boundary-safe) text.
  while (total > availH) {
    let idx = -1;
    for (let i = 0; i < capPerRow.length; i++) {
      if (capPerRow[i] <= 0) continue;
      if (idx === -1 || rawLen[i] > rawLen[idx]) idx = i;
    }
    if (idx === -1) break;
    capPerRow[idx] = 0;
    lines = notes.map((note, i) => note ? wrapNoteLines(note, fsz, noteW, capPerRow[i]).length : 0);
    total = totalOf(fsz, lines);
  }

  const noteLines = notes.map((note, i) => note ? wrapNoteLines(note, fsz, noteW, capPerRow[i]) : []);
  const rowHeights = lines.map(l => topBandH + heightFor(fsz, l));
  const fitsNotes = total <= availH;

  let gap = ROW_GAP_MIN;
  if (fitsNotes && n > 1) {
    const sumRows = rowHeights.reduce((s, h) => s + h, 0);
    const extra = availH - sumRows - ROW_GAP_MIN * (n - 1);
    gap = Math.min(ROW_GAP_MAX, ROW_GAP_MIN + Math.max(0, extra) / (n - 1));
  }

  return { fsz, rowHeights, noteLines, gap, fits: fits && fitsNotes };
}
function currentOptionsHtml(w, h, th, team, list, groupState, photoOverrides, statusLabels, players, ranks, rankMode, group, colourByTier, showHeightFoot, footDisplay) {
  const shown = list.slice(0, DISPLAY_CAP);
  const extra = list.length - shown.length;
  const dims = rowDimsFor(w, rankMode);
  const { minutesX, rankX, statusX } = colOffsets(dims);
  const noteW = statusX + dims.statusW - (dims.barW + dims.barGap + dims.photoD + dims.photoGap);
  const headingH = 54, headerRowH = 36;
  const availH = Math.max(0, h - headingH - headerRowH);
  const metaFit = fitMetaLines(shown, team, groupState, dims.nameW, showHeightFoot, footDisplay);
  const topBandH = ROW_DIMS.topBandH + (metaFit.rows.some(r => r.roleOwnLine) ? ROLE_LINE_H : 0);
  const rowDims = { ...dims, topBandH };
  const rhythm = computeRowRhythm(shown, groupState, noteW, availH, topBandH);
  const rankSeasonArg = rankMode === 'career' ? 'all' : team.season;
  const statusFsz = statusFontSize(dims.statusW);

  // Three small captions, each sitting directly above its own column — not
  // one clustered "MINUTES · LEAGUE RANK · STATUS" string — aligned the same
  // way as that column's own content (minutes left, rank centred, view right).
  // Rank's own caption (and the whole column) is skipped entirely in "Off" mode.
  const headerLabelStyle = `position:absolute;top:${headingH + 4}px;font-size:16px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:${th.textFaint};white-space:nowrap;overflow:hidden;`;
  const headerRowHtml = `
      <div style="${headerLabelStyle}left:${minutesX}px;width:${dims.minutesW}px;text-align:left;">${esc(`MINUTES ${shortSeason(team.season)}`)}</div>
      ${rankX != null ? `<div style="${headerLabelStyle}left:${rankX}px;width:${dims.rankW}px;text-align:center;">${rankMode === 'career' ? 'CAREER RANK' : 'SEASON RANK'}</div>` : ''}
      <div style="${headerLabelStyle}left:${statusX}px;width:${dims.statusW}px;text-align:right;">VIEW</div>`;

  let y = headingH + headerRowH;
  const rowsHtml = shown.map((p, i) => {
    const override = groupState.playerOverrides[playerKey(p)] || {};
    const rankInfo = ranks ? seasonRankLookup(ranks, p, rankSeasonArg, null) : null;
    const rowH = rhythm.rowHeights[i];
    const rowHtml = optionRowHtml(rowDims, th, p, team, override, photoOverrides, statusLabels, rankInfo, group, rowH, rhythm.noteLines[i], rhythm.fsz, colourByTier, metaFit.rows[i], metaFit.fsz, statusFsz);
    const html = `<div style="position:absolute;left:0;top:${y}px;width:${w}px;">${rowHtml}</div>`;
    y += rowH + rhythm.gap;
    return html;
  }).join('');
  const extraHtml = extra > 0 ? `<div style="position:absolute;left:4px;top:${y}px;font-size:21px;font-weight:700;color:${th.textFaint};">+${extra} others in the squad</div>` : '';
  const empty = !shown.length ? `<div style="position:absolute;left:4px;top:${headingH + headerRowH}px;width:${w}px;color:${th.textFaint};font-size:24px;">No players in this group.</div>` : '';
  const html = `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;">
      <div style="font-size:38px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;color:${th.accent};">Current options</div>
      ${headerRowHtml}${rowsHtml}${empty}${extraHtml}
    </div>`;
  return { html, bottomY: shown.length ? y - rhythm.gap : headingH + headerRowH, notesFit: rhythm.fits };
}

// "Can also cover" — any player from any position, each with its own
// editable note (e.g. "J. Felix (RWB): can play RCB in a back 3"), stacked
// as a small labeled block under the list (and, if it fits, under the
// Strengths/Weaknesses block too). `entries` is {key, note}[]; a bare string
// is also accepted (pre-note saved data) and treated as note: ''.
function alsoCoverBlockHtml(th, entries, players) {
  const rows = (entries || []).map(entry => {
    const key = typeof entry === 'string' ? entry : entry.key;
    const note = typeof entry === 'string' ? '' : (entry.note || '').trim();
    const p = players.find(x => playerKey(x) === key);
    if (!p) return null;
    const abbr = canon(posTok(p));
    const noteHtml = note ? `: <span style="color:${th.textDim};">${esc(note)}</span>` : '';
    return `<div style="margin-top:7px;font-size:20px;color:${th.textDim};line-height:1.3;">
        <b style="color:${th.text};font-weight:700;">${esc(p.name)}</b> <span style="color:${th.textFaint};">(${esc(abbr)})</span>${noteHtml}
      </div>`;
  }).filter(Boolean);
  if (!rows.length) return '';
  return `<div>${fieldLabelHtml(th, 'Can also cover')}${rows.join('')}</div>`;
}
// Height estimate for alsoCoverBlockHtml, same character-count convention as
// the rest of this page's layout budgets.
function alsoCoverHeight(entries, players, w) {
  const valid = (entries || []).map(entry => {
    const key = typeof entry === 'string' ? entry : entry.key;
    return players.find(x => playerKey(x) === key) ? entry : null;
  }).filter(Boolean);
  if (!valid.length) return 0;
  let h = 26; // field label
  valid.forEach(entry => {
    const note = typeof entry === 'string' ? '' : (entry.note || '').trim();
    h += note ? 7 + estimateWrapHeight(note, 20, w - 140, 1.3) : 31;
  });
  return h;
}

// ─── Right panel ────────────────────────────────────────────────────────────
function fieldLabelHtml(th, label) {
  return `<div style="font-size:20px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${th.textFaint};">${esc(label)}</div>`;
}
// `descFsz` is the right panel's shared body font size (paragraphFitFont's
// result) — target-profile descriptions (attributes/age-budget) render at
// the SAME size as the paragraph and shrink together with it; only the
// profile title (name/#/chip) stays its own fixed, larger size.
function targetBulletHtml(th, b, idx, hideTags, descFsz) {
  if (!b || !(b.name || '').trim()) return '';
  const pr = hideTags ? null : PRIORITY.find(x => x.key === b.importance);
  const chip = pr ? `<span style="margin-left:10px;padding:3px 12px;border-radius:7px;background:${pr.color};
      color:#1f2937;font-size:19px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;">${esc(pr.label)}</span>` : '';
  const details = [b.ageRange, b.budget].filter(Boolean).join(' · ');
  return `<div style="margin-top:16px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;">
        <span style="font-size:19px;font-weight:900;color:${th.accent};margin-right:8px;">#${idx + 1}</span>
        <span style="font-size:27px;font-weight:800;color:${th.text};">${esc(b.name)}</span>${chip}
      </div>
      ${b.attributes ? `<div style="margin-top:6px;font-size:${descFsz}px;color:${th.textDim};">${esc(b.attributes)}</div>` : ''}
      ${details ? `<div style="margin-top:3px;font-size:${descFsz}px;color:${th.textFaint};">${esc(details)}</div>` : ''}
    </div>`;
}
function targetProfileHtml(th, bullets, hideTags, descFsz) {
  const rows = (bullets || []).map((b, i) => targetBulletHtml(th, b, i, hideTags, descFsz)).filter(Boolean).join('');
  return `<div>${fieldLabelHtml(th, 'Target profiles')}${rows || `<div style="font-size:${descFsz}px;color:${th.textFaint};margin-top:10px;">None added.</div>`}</div>`;
}

// Optional "STRENGTHS / WEAKNESSES" block — manual bullets, one per line,
// each typed with a leading "+" (strength, green) or "-"/"−" (weakness, red)
// sign that's stripped from the displayed text and used to both pick the
// bullet's colour and sort it into its own list. Lines with no sign are
// dropped (the editor's own placeholder always shows signed examples).
// Normally sits at the bottom of the LEFT column, under the player list and
// above "Can also cover", as two side-by-side mini lists — see
// computeSWPlacement for the "does it actually fit there" decision. When it
// doesn't (a packed page, e.g. 6+ players), buildPositionReviewElement falls
// back to strengthsWeaknessesChipsHtml instead, a compact single row of
// chips under the right panel's headline. Hidden entirely when there's
// nothing typed, same "hide if empty" convention as every other optional
// field on this page.
function parseStrengthsNeeds(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const sign = l[0] === '+' ? '+' : (l[0] === '-' || l[0] === '−') ? '-' : null;
    const body = sign ? l.slice(1).trim() : l;
    return { sign, body };
  }).filter(it => it.body && it.sign);
}
function swColumnHtml(th, items, label, color, bullet) {
  if (!items.length) return '';
  const rows = items.map(it => `<div style="display:flex;gap:9px;margin-top:7px;">
      <span style="flex-shrink:0;font-weight:900;color:${color};font-size:20px;line-height:1.3;">${bullet}</span>
      <span style="font-size:19px;color:${th.textDim};line-height:1.3;">${esc(it.body)}</span>
    </div>`).join('');
  return `<div>${fieldLabelHtml(th, label)}${rows}</div>`;
}
function strengthsWeaknessesBlockHtml(th, text, w) {
  const items = parseStrengthsNeeds(text);
  const strengths = items.filter(it => it.sign === '+');
  const weaknesses = items.filter(it => it.sign === '-');
  if (!strengths.length && !weaknesses.length) return '';
  const colGap = 32, colW = Math.floor((w - colGap) / 2);
  return `<div style="display:flex;gap:${colGap}px;width:${w}px;">
      <div style="width:${colW}px;">${swColumnHtml(th, strengths, 'Strengths', '#4ade80', '+')}</div>
      <div style="width:${colW}px;">${swColumnHtml(th, weaknesses, 'Weaknesses', '#f87171', '−')}</div>
    </div>`;
}
function strengthsWeaknessesHeight(w, text) {
  const items = parseStrengthsNeeds(text);
  const strengths = items.filter(it => it.sign === '+');
  const weaknesses = items.filter(it => it.sign === '-');
  if (!strengths.length && !weaknesses.length) return 0;
  const colGap = 32, colW = Math.floor((w - colGap) / 2);
  const colHeight = (arr) => {
    if (!arr.length) return 0;
    let h = 26; // field label
    arr.forEach(it => { h += 7 + estimateWrapHeight(it.body, 19, colW - 29, 1.3); });
    return h;
  };
  return Math.max(colHeight(strengths), colHeight(weaknesses));
}
// Compact fallback for a packed page: one row of small +/− chips under the
// right panel's headline instead of the full two-column left-column block.
function strengthsWeaknessesChipsHtml(th, text, w) {
  const items = parseStrengthsNeeds(text);
  if (!items.length) return '';
  const chips = items.map(it => {
    const isNeg = it.sign === '-';
    const color = isNeg ? '#f87171' : '#4ade80';
    return `<span style="display:inline-flex;align-items:center;gap:7px;padding:7px 15px;border-radius:8px;background:${color}22;margin:0 8px 8px 0;">
        <span style="font-weight:900;color:${color};font-size:19px;">${isNeg ? '−' : '+'}</span>
        <span style="font-size:18px;color:${th.textDim};">${esc(it.body)}</span>
      </span>`;
  }).join('');
  return `<div style="margin-top:16px;width:${w}px;">${chips}</div>`;
}
// Rough estimate (chips wrap unpredictably character-by-character; assumes
// ~2 per line now the chips are bigger, generous enough that the budget
// never under-reserves).
function strengthsWeaknessesChipsHeight(text) {
  const items = parseStrengthsNeeds(text);
  if (!items.length) return 0;
  const rows = Math.ceil(items.length / 2);
  return 16 + rows * 44;
}

// "<next season> DEPTH" section label — editable (default auto-computed
// from the subject club's next season), see resolveDepthHeading.
function depthHeaderHtml(th, label) {
  return fieldLabelHtml(th, label);
}
export function resolveDepthHeading(groupState, team) {
  return (groupState.depthHeadingOverride || '').trim() || `${nextSeasonLabel(team)} DEPTH`;
}
// A slot's starter line: an existing squad player, one of the group's own
// numbered target profiles (in that profile's importance colour), OR any
// typed name — the three are mutually exclusive (starterKind). When
// `showNewSigning` is on, a target-profile starter (i.e. a recruitment
// target, not yet an actual squad player) renders as the literal text "NEW
// SIGNING" instead of "#n Profile Name" — same importance colour, just the
// name hidden — rather than the profile's own name.
function slotTopInfo(th, entry, groupState, players, showNewSigning) {
  if (!entry) return null;
  const override = entry.starterColor;
  if (entry.starterKind === 'target' && entry.starterTargetIdx != null) {
    const b = groupState.targetBullets[entry.starterTargetIdx];
    if (b && b.name) return { text: showNewSigning ? 'NEW SIGNING' : `#${entry.starterTargetIdx + 1} ${b.name}`, color: override || priorityColor(b.importance) };
  } else if (entry.starterKind === 'player' && entry.starterKey) {
    const p = players.find(x => playerKey(x) === entry.starterKey);
    if (p) return { text: p.name, color: override || th.text };
  } else if (entry.starterKind === 'text' && (entry.starterText || '').trim()) {
    return { text: entry.starterText.trim(), color: override || th.text };
  }
  return null;
}
// A slot's depth names — up to DEPTH_ROWS, existing squad player OR any
// typed name per row — in order, skipping any empty rows. Each carries its
// own optional colour override (default: unset, falls back to the card's
// usual faint grey at render time).
function slotDepthInfos(entry, players) {
  if (!entry || !Array.isArray(entry.depth)) return [];
  return entry.depth.map(d => {
    if (!d) return null;
    if (d.kind === 'text' && (d.text || '').trim()) return { text: d.text.trim(), color: d.color || null };
    if (d.key) {
      const p = players.find(x => playerKey(x) === d.key);
      if (p) return { text: p.name, color: d.color || null };
    }
    return null;
  }).filter(Boolean);
}
const DEPTH_TOP_FONT_MAX = 22, DEPTH_TOP_FONT_MIN = 13, DEPTH_TOP_LINE_H = 1.2, DEPTH_TOP_MAX_LINES = 2;
const DEPTH_BOTTOM_FONT_MAX = 16, DEPTH_BOTTOM_FONT_MIN = 11, DEPTH_BOTTOM_LINE_H = 1.18, DEPTH_BOTTOM_ROW_GAP = 3, DEPTH_BOTTOM_MAX_LINES = 2;
const DEPTH_TOP_PAD = 22, DEPTH_BADGE_H = 22, DEPTH_TOP_MARGIN = 12, DEPTH_BOTTOM_MARGIN = 4, DEPTH_BOTTOM_RESERVE = 26, DEPTH_CARD_MIN_H = 150;
// Real rendered text width, not a char-count estimate — a one-line "never
// clip" guarantee has to measure the actual bold Montserrat glyphs (a
// character-count average is what the PREVIOUS version of this used, and it
// could still be wrong enough on a wide name like "#2 Ball Playing RCB" to
// let it overflow a narrow 4-slot column). One shared offscreen canvas,
// reused across every measurement — creating a new one per call is the only
// thing that would actually be expensive here.
let _depthMeasureCanvas = null;
function measureTextPx(text, fontPx, weight = 800) {
  if (!_depthMeasureCanvas) _depthMeasureCanvas = document.createElement('canvas');
  const ctx = _depthMeasureCanvas.getContext('2d');
  ctx.font = `${weight} ${fontPx}px Montserrat, sans-serif`;
  return ctx.measureText(String(text || '')).width;
}
// Greedy word-wrap at a given font/width, using real measured widths — the
// same algorithm a browser's own text wrapping follows (an exact count, not
// a width-budget guess), capped at maxLines: a name long enough that even
// the floor font's single line overflows (e.g. "#2 Ball Playing RCB" in a
// narrow 4-slot column) still must never clip, so once no single-line size
// fits, this lets it wrap onto a 2nd line instead of falling onto the
// text-overflow:ellipsis backstop.
function wrapLinesMeasured(text, fontPx, weight, maxW, maxLines) {
  const words = String(text || '').split(' ').filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let cur = '', curW = 0;
  for (const word of words) {
    const ww = measureTextPx(word, fontPx, weight);
    const spaceW = curW ? measureTextPx(' ', fontPx, weight) : 0;
    const wouldOverflow = curW > 0 && curW + spaceW + ww > maxW;
    // Once the last allowed line is reached, every remaining word merges
    // onto it (accepting overflow there) rather than starting a line past
    // maxLines — a slice(0, maxLines) here would silently drop whatever
    // didn't fit, which is worse than the clip this function exists to
    // avoid in the first place.
    if (wouldOverflow && lines.length < maxLines - 1) { lines.push(cur); cur = word; curW = ww; }
    else { cur = curW ? `${cur} ${word}` : word; curW += spaceW + ww; }
  }
  lines.push(cur);
  return lines;
}
// public/index.html registers Montserrat with font-display:block, so the
// FIRST paint (and the measureText calls above that decide font sizes during
// it) can run before the browser has actually finished loading it — the
// canvas silently falls back to a narrower system font for that measurement,
// which is exactly the "never clip" guarantee breaking: a size gets chosen
// against the narrow fallback's metrics, then the real (wider) Montserrat
// glyphs render over budget once the font swaps in, overflowing into the
// text-overflow:ellipsis backstop. Same root cause and same fix NextMoveSheet
// already needed for its own measureText-based layouts — load every weight
// once and force a re-render when ready (see PositionReview's own effect).
let _depthFontsPromise = null;
function ensureDepthFontsReady() {
  if (_depthFontsPromise) return _depthFontsPromise;
  _depthFontsPromise = (async () => {
    try {
      await Promise.all([400, 500, 600, 700, 900].map(w => document.fonts.load(`${w} 16px Montserrat`)));
      await document.fonts.ready;
    } catch { /* best effort — falls back to whatever's loaded */ }
  })();
  return _depthFontsPromise;
}
// All top-row names share one font size — the largest (up to 22px) that
// still keeps EVERY slot's text on a single line at its own column's real
// width, shrunk uniformly until the longest one fits, floor 13px — never
// wrapping and never one slot shrinking independently of its neighbours.
// Depth names (every row, every slot) share one size smaller still (also
// single-line, its own floor). Measuring against the real font means a
// short shape (2-3 slots, wide columns) naturally keeps a bigger size than a
// cramped one (4 slots) — "use the available space" falls out of the same
// per-column-width fit rather than needing separate enlarge logic. Also
// returns the card's own content height so the outline can grow to fit
// instead of ever clipping or overlapping the decorative penalty-box line.
function depthLayoutFor(innerW, shape, groupState, players, th, showNewSigning) {
  const usableW = innerW - 20; // card's own 10px/side padding
  const slots = shape.slots.map((label, i) => groupState.depthSlots[i]);
  const tops = slots.map(entry => slotTopInfo(th, entry, groupState, players, showNewSigning));
  const depthLists = slots.map(entry => slotDepthInfos(entry, players));
  // Largest shared size (down to minFsz) that keeps every given text within
  // maxLines lines at its real measured width — tried as single-line first
  // (the common case), falling back to the wrap helper only once no size
  // fits on one line, so a normal-length name never wraps just because a
  // neighbour in the same row is long (wrapLinesMeasured below still shares
  // one fsz across the whole row either way).
  const fitUniformMeasured = (texts, maxFsz, minFsz, weight, maxLines) => {
    for (let fsz = maxFsz; fsz >= minFsz; fsz--) {
      if (texts.every(t => !t || wrapLinesMeasured(t, fsz, weight, usableW, maxLines).length <= 1)) return fsz;
    }
    for (let fsz = maxFsz; fsz >= minFsz; fsz--) {
      if (texts.every(t => !t || wrapLinesMeasured(t, fsz, weight, usableW, maxLines).every(l => measureTextPx(l, fsz, weight) <= usableW))) return fsz;
    }
    return minFsz;
  };
  const topFsz = fitUniformMeasured(tops.map(t => t && t.text), DEPTH_TOP_FONT_MAX, DEPTH_TOP_FONT_MIN, 800, DEPTH_TOP_MAX_LINES);
  const bottomCap = Math.min(DEPTH_BOTTOM_FONT_MAX, topFsz - 1);
  const allDepthTexts = depthLists.flat().map(d => d && d.text);
  const bottomFsz = fitUniformMeasured(allDepthTexts, bottomCap, DEPTH_BOTTOM_FONT_MIN, 600, DEPTH_BOTTOM_MAX_LINES);
  const topWrapped = tops.map(t => t ? wrapLinesMeasured(t.text, topFsz, 800, usableW, DEPTH_TOP_MAX_LINES) : null);
  const depthWrapped = depthLists.map(list => list.map(d => d ? wrapLinesMeasured(d.text, bottomFsz, 600, usableW, DEPTH_BOTTOM_MAX_LINES) : []));
  const depthColors = depthLists.map(list => list.map(d => (d && d.color) || null));
  const hasTop = tops.some(Boolean);
  const topLines = Math.max(1, ...topWrapped.filter(Boolean).map(l => l.length));
  const topBlockH = hasTop ? DEPTH_TOP_MARGIN + topLines * Math.ceil(topFsz * DEPTH_TOP_LINE_H) : 0;
  const bottomRowH = Math.ceil(bottomFsz * DEPTH_BOTTOM_LINE_H);
  const bottomBlockHForSlot = (rows) => rows.length
    ? DEPTH_BOTTOM_MARGIN + rows.reduce((sum, lines, i) => sum + (i > 0 ? DEPTH_BOTTOM_ROW_GAP : 0) + Math.max(1, lines.length) * bottomRowH, 0)
    : 0;
  const bottomBlockH = Math.max(0, ...depthWrapped.map(bottomBlockHForSlot));
  const cardH = Math.max(DEPTH_CARD_MIN_H, DEPTH_TOP_PAD + DEPTH_BADGE_H + topBlockH + bottomBlockH + DEPTH_BOTTOM_RESERVE);
  return { tops, topWrapped, depthWrapped, depthColors, topFsz, bottomFsz, cardH };
}
// Slot content only — no card border (the mockup's "no boxes around slots"):
// a small grey position badge, a bold starter name/typed name/target profile
// line, and up to DEPTH_ROWS smaller grey depth names stacked underneath —
// sized uniformly across every slot in the shape (depthLayoutFor). Each line
// here is a pre-wrapped (by depthLayoutFor's real measureText fit) string
// that's already guaranteed to fit at this font size — nowrap is a
// defensive backstop only, for the rare name so long it still overflows
// after the 2-line wrap allowance.
function depthSlotCardHtml(w, th, slotLabel, top, topLines, depthLinesRows, depthColors, topFsz, bottomFsz) {
  const wrapStyle = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
  const badge = `<span style="display:inline-block;padding:3px 11px;border-radius:6px;background:${th.panelBorder};
      color:${th.textDim};font-size:15px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;">${esc(slotLabel)}</span>`;
  const topHtml = top
    ? `<div style="margin-top:${DEPTH_TOP_MARGIN}px;font-size:${topFsz}px;font-weight:800;color:${top.color};line-height:${DEPTH_TOP_LINE_H};">
        ${(topLines || [top.text]).map(l => `<div style="${wrapStyle}">${esc(l)}</div>`).join('')}
      </div>` : '';
  const bottomHtml = depthLinesRows.map((lines, i) => `<div style="margin-top:${i === 0 ? DEPTH_BOTTOM_MARGIN : DEPTH_BOTTOM_ROW_GAP}px;font-size:${bottomFsz}px;font-weight:600;color:${(depthColors && depthColors[i]) || th.textFaint};line-height:${DEPTH_BOTTOM_LINE_H};">
      ${lines.map(l => `<div style="${wrapStyle}">${esc(l)}</div>`).join('')}
    </div>`).join('');
  return `<div style="width:${w}px;box-sizing:border-box;text-align:center;padding:0 10px;overflow:hidden;">
      ${badge}${topHtml}${bottomHtml}
    </div>`;
}
// The "clean and light" mockup restyle: a thin pitch outline rather than a
// boxed card per slot — one slim rounded-rect border standing for the
// touchline around the whole slice, plus a small open-topped rectangle
// centred on the bottom edge standing for the penalty-box line. No border
// on the individual slot columns themselves. The outline's own height is
// whatever depthLayoutFor says the content needs (DEPTH_BOTTOM_RESERVE keeps
// a clear gap below the depth name, so the decorative box line never sits on
// top of text) — it is never the fixed 172px it used to be.
function depthSlotsRowHtml(w, th, shape, groupState, players, showNewSigning) {
  const slots = shape.slots;
  const gap = 16;
  const outerPadX = 16; // the pitch-outline container's own left+right padding, below
  const rowW = w - outerPadX * 2;
  const slotW = Math.floor((rowW - gap * (slots.length - 1)) / slots.length);
  const layout = depthLayoutFor(slotW, shape, groupState, players, th, showNewSigning);
  const cards = slots.map((label, i) => `<div style="width:${slotW}px;">${depthSlotCardHtml(slotW, th, label, layout.tops[i], layout.topWrapped[i], layout.depthWrapped[i], layout.depthColors[i], layout.topFsz, layout.bottomFsz)}</div>`).join(`<div style="width:${gap}px;flex-shrink:0;"></div>`);
  const boxW = Math.round(w * 0.32);
  return `<div style="position:relative;width:${w}px;height:${layout.cardH}px;box-sizing:border-box;
              border:1px solid ${th.panelBorder};border-radius:14px;padding:${DEPTH_TOP_PAD}px ${outerPadX}px 0;overflow:hidden;">
      <div style="display:flex;">${cards}</div>
      <div style="position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:${boxW}px;height:20px;
                  border:1px solid ${th.panelBorder};border-bottom:none;border-radius:6px 6px 0 0;"></div>
    </div>`;
}
// Height estimate for the right-panel layout budget (paragraphFitFont) —
// must use the exact same depthLayoutFor the renderer does, so the budget
// can never disagree with what actually draws.
function depthBlockHeightFor(w, shape, groupState, players, showNewSigning) {
  if (!shape) return 0;
  const gap = 16, outerPadX = 16;
  const rowW = w - outerPadX * 2;
  const slotW = Math.floor((rowW - gap * (shape.slots.length - 1)) / shape.slots.length);
  const cardH = depthLayoutFor(slotW, shape, groupState, players, THEMES.dark, showNewSigning).cardH;
  return 26 + 26 + 14 + cardH; // margin-top + header label + margin + card
}

// ─── Right panel fit budget ─────────────────────────────────────────────────
// This page must always fit the fixed 1920×1080 canvas, and the depth slice
// at the bottom must never be the thing that gives: everything ABOVE it
// (heading/headline/target profiles) is treated as a fixed, reserved cost,
// the depth slice itself is a fixed, reserved cost, and the one genuinely
// variable-length field — the typed paragraph — gets whatever's left, with
// its own font shrinking (24px down to a floor of 17px) to make that work.
// Heights below are estimates (character-count word-wrap, the same approach
// the rest of this codebase already uses for pagination — e.g.
// recruitmentShared.js's targetListRowHeight — rather than a live DOM
// measurement mid-export), deliberately generous for every block EXCEPT the
// paragraph, so the one thing the estimate might get wrong errs toward
// shrinking the paragraph sooner, never toward letting it overflow into the
// depth slice. The paragraph's own container also gets a hard CSS
// max-height+overflow:hidden as a second, unconditional guarantee.
const PARA_FONT_MAX = 20, PARA_FONT_MIN = 17;
function estimateWrapHeight(text, fontSize, widthPx, lineHeight = 1.4) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const avgCharW = fontSize * 0.56;
  const charsPerLine = Math.max(1, Math.floor(widthPx / avgCharW));
  let lines = 1, lineLen = 0;
  for (const word of words) {
    const wl = word.length + 1;
    if (lineLen + wl > charsPerLine && lineLen > 0) { lines++; lineLen = wl; }
    else lineLen += wl;
  }
  return Math.ceil(lines * fontSize * lineHeight);
}
function targetProfilesHeight(w, bullets, descFsz) {
  const active = (bullets || []).filter(b => b && (b.name || '').trim());
  if (!active.length) return 26 + 10 + 29; // field label + "None added" line
  let h = 26; // field label line
  active.forEach(b => {
    h += 16 + 35; // margin-top + #n/name/chip header line
    if (b.attributes) h += 6 + estimateWrapHeight(b.attributes, descFsz, w, 1.3);
    const details = [b.ageRange, b.budget].filter(Boolean).join(' · ');
    if (details) h += 3 + Math.ceil(descFsz * 1.3);
  });
  return h;
}
// Returns the font size (24..17) the paragraph should render at, how tall
// its reserved box is, and whether it still doesn't fit even at the floor
// (the signal the editor uses to show its "trim it" warning). `shape`/
// `players` let the depth slice's own (now dynamic, not fixed-height) size
// feed into the same budget the paragraph shrinks around. `swChipsText` is
// non-empty only when computeSWPlacement decided Strengths/Weaknesses
// doesn't fit the left column this time and must reserve room here instead.
function paragraphFitFont(w, availH, groupState, shape, players, swChipsText, showNewSigning) {
  const headingH = 46;
  const headlineH = (groupState.verdictHeadline || '').trim()
    ? 18 + estimateWrapHeight(groupState.verdictHeadline, 34, w, 1.25) : 0;
  const chipsH = swChipsText ? strengthsWeaknessesChipsHeight(swChipsText) : 0;
  const depthH = shape ? depthBlockHeightFor(w, shape, groupState, players || [], showNewSigning) : 0;
  const reservedFixed = headingH + headlineH + chipsH + depthH;
  const text = (groupState.paragraph || '').trim();
  // Target-profile descriptions share the paragraph's own font size (and so
  // shrink together with it), so the height they need to be reserved at
  // isn't fixed either — it has to be recomputed per candidate fs, same as
  // the paragraph's own estimateWrapHeight call below.
  const snap = (budget, fs) => Math.floor(budget / (fs * 1.4)) * (fs * 1.4);
  const budgetAt = (fs) => {
    const tpH = 24 + targetProfilesHeight(w, groupState.targetBullets, fs);
    const reserved = reservedFixed + tpH;
    return Math.max(0, availH - reserved - (text ? 14 : 0));
  };
  if (!text) return { fontSize: PARA_FONT_MAX, fits: true, budget: budgetAt(PARA_FONT_MAX) };
  // Snap the box to a whole number of lines at whichever font size is used,
  // so a clip (when even the floor size doesn't fit) lands on a line break
  // rather than slicing through the middle of a line of text.
  for (let fs = PARA_FONT_MAX; fs >= PARA_FONT_MIN; fs--) {
    const budget = budgetAt(fs);
    if (estimateWrapHeight(text, fs, w) <= budget) return { fontSize: fs, fits: true, budget: snap(budget, fs) };
  }
  const floorBudget = budgetAt(PARA_FONT_MIN);
  return { fontSize: PARA_FONT_MIN, fits: false, budget: snap(floorBudget, PARA_FONT_MIN) };
}

function monthViewHtml(w, availH, th, groupState, team, players, group, swChipsText, hidePriorityTags, showNewSigning) {
  const heading = groupState.viewHeading || 'Summer View';
  const activeShape = shapeFor(group, groupState.depthShape);
  const { fontSize: paraFsz, budget: paraBudget } = paragraphFitFont(w, availH, groupState, activeShape, players, swChipsText, showNewSigning);
  return `<div style="width:${w}px;box-sizing:border-box;">
      <div style="font-size:38px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;color:${th.accent};">${esc(heading)}</div>
      ${groupState.verdictHeadline ? `<div style="margin-top:18px;font-size:34px;font-weight:800;color:${th.text};line-height:1.25;">${mdBold(groupState.verdictHeadline)}</div>` : ''}
      ${swChipsText ? strengthsWeaknessesChipsHtml(th, swChipsText, w) : ''}
      ${groupState.paragraph ? `<div style="margin-top:14px;max-height:${paraBudget}px;overflow:hidden;font-size:${paraFsz}px;color:${th.textDim};line-height:1.4;">${mdBold(groupState.paragraph)}</div>` : ''}
      <div style="margin-top:24px;">${targetProfileHtml(th, groupState.targetBullets, hidePriorityTags, paraFsz)}</div>
      ${activeShape ? `<div style="margin-top:26px;">
        ${depthHeaderHtml(th, resolveDepthHeading(groupState, team))}
        <div style="margin-top:14px;">${depthSlotsRowHtml(w, th, activeShape, groupState, players, showNewSigning)}</div>
      </div>` : ''}
    </div>`;
}

// Page geometry shared by the export and the editor's own "will this fit"
// warning, so the two can never silently disagree about how much room the
// right panel's paragraph actually has.
const PANEL_PAD_X = 30, PANEL_PAD_Y = 26;
export function computeLayout(headerColor) {
  const noHeader = headerColor === 'none';
  const bodyTop = (noHeader ? MARGIN_TOP : PAGE_HEADER_H) + 28;
  const bodyBottom = H - MARGIN_BOTTOM;
  const bodyH = bodyBottom - bodyTop;
  const innerW = W - 2 * MARGIN_X, colGap = 36;
  const leftW = 1140, rightW = innerW - leftW - colGap;
  return {
    noHeader, bodyTop, bodyH, innerW, colGap, leftW, rightW,
    rightInnerW: rightW - 2 * PANEL_PAD_X, rightInnerH: bodyH - 2 * PANEL_PAD_Y,
  };
}

// Decides whether the Strengths/Weaknesses block fits in the leftover space
// under the player list (and above "Can also cover") in the left column, or
// needs to fall back to compact chips under the right panel's headline.
// Pure numbers only (no HTML/theme/images needed) — shared by the export
// and the sidebar's own paragraph-fit budget, which must agree on this
// before either can say how much room the right panel's paragraph has.
function computeSWPlacement(L, groupState, list, players, rankMode, team, showHeightFoot, footDisplay) {
  const alsoCoverEntries = groupState.alsoCover || [];
  const alsoCoverH = alsoCoverEntries.length ? alsoCoverHeight(alsoCoverEntries, players, L.leftW) + 20 : 0;
  const optsH = (L.bodyH - PANEL_PAD_Y) - alsoCoverH;
  const shown = list.slice(0, DISPLAY_CAP);
  const dims = rowDimsFor(L.leftW, rankMode);
  const { statusX } = colOffsets(dims);
  const noteW = statusX + dims.statusW - (dims.barW + dims.barGap + dims.photoD + dims.photoGap);
  const headingH = 54, headerRowH = 36;
  const availH = Math.max(0, optsH - headingH - headerRowH);
  const metaFit = fitMetaLines(shown, team, groupState, dims.nameW, showHeightFoot, footDisplay);
  const topBandH = ROW_DIMS.topBandH + (metaFit.rows.some(r => r.roleOwnLine) ? ROLE_LINE_H : 0);
  const rhythm = computeRowRhythm(shown, groupState, noteW, availH, topBandH);
  const sumRowHeights = rhythm.rowHeights.reduce((s, h) => s + h, 0);
  const bottomY = headingH + headerRowH + (shown.length ? sumRowHeights + Math.max(0, shown.length - 1) * rhythm.gap : 0);
  const swText = groupState.strengthsNeeds || '';
  const swH = strengthsWeaknessesHeight(L.leftW, swText);
  const leftover = optsH - bottomY;
  const useLeftColumn = swH > 0 && leftover >= swH + 20;
  return { optsH, alsoCoverH, bottomY, swH, swText, useLeftColumn, rhythm };
}

export function buildPositionReviewElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, list, photoOverrides, players } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const group = overlay.activeGroup;
  const groupState = overlay.groups[group];
  const colourByTier = !!overlay.colourRanksByTier;
  const showHeightFoot = overlay.showHeightFoot !== false;
  const footDisplay = overlay.footDisplay || 'full';
  const rankMode = overlay.rankMode || 'season';
  const headerHtml = overlay.headerColor === 'none' ? '' : pageHeaderHtml(team, th, overlay.headerColor, GROUP_TITLES[group]);
  const L = computeLayout(overlay.headerColor);

  const ranks = rankMode === 'off' ? null : rankMode === 'career' ? buildCareerRanks(players) : buildSeasonRanks(players, team.season);
  const sw = computeSWPlacement(L, groupState, list, players, rankMode, team, showHeightFoot, footDisplay);
  // Shifted down by PANEL_PAD_Y so "Current options" sits on the exact same
  // top line as the right panel's own heading (which starts PANEL_PAD_Y
  // below the panel's border, its own CSS padding-top).
  const optsTop = L.bodyTop + PANEL_PAD_Y;
  const opts1 = currentOptionsHtml(L.leftW, sw.optsH, th, team, list, groupState, photoOverrides, overlay.statusLabels, players, ranks, rankMode, group, colourByTier, showHeightFoot, footDisplay);
  const swLeftHtml = sw.useLeftColumn ? strengthsWeaknessesBlockHtml(th, sw.swText, L.leftW) : '';
  const alsoCoverEntries = groupState.alsoCover || [];
  const alsoCoverHtml = alsoCoverBlockHtml(th, alsoCoverEntries, players);
  const alsoCoverTop = sw.bottomY + (sw.useLeftColumn ? sw.swH + 20 : 0) + 20;
  const swChipsText = sw.useLeftColumn ? '' : sw.swText;

  // Optional small eyebrow line above the pink page title — only meaningful
  // when there's a title to sit above (a header is actually showing).
  const eyebrow = (groupState.eyebrow || '').trim();
  const eyebrowHtml = (eyebrow && !L.noHeader)
    ? `<div style="position:absolute;left:${MARGIN_X}px;top:12px;font-size:14px;font-weight:800;letter-spacing:.08em;
          text-transform:uppercase;color:${th.textFaint};z-index:31;">${esc(eyebrow)}</div>` : '';

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="pr-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${eyebrowHtml}
      <div style="position:absolute;left:${MARGIN_X}px;top:${optsTop}px;width:${L.leftW}px;height:${sw.optsH}px;">
        ${opts1.html}
        ${swLeftHtml ? `<div style="position:absolute;left:4px;top:${sw.bottomY + 20}px;width:${L.leftW}px;">${swLeftHtml}</div>` : ''}
        ${alsoCoverHtml ? `<div style="position:absolute;left:4px;top:${alsoCoverTop}px;width:${L.leftW}px;">${alsoCoverHtml}</div>` : ''}
      </div>
      <div style="position:absolute;left:${MARGIN_X + L.leftW + L.colGap}px;top:${L.bodyTop}px;width:${L.rightW}px;height:${L.bodyH}px;
                  border:1px solid ${th.panelBorder};border-radius:12px;background:${th.panelBg};box-sizing:border-box;padding:${PANEL_PAD_Y}px ${PANEL_PAD_X}px;overflow:hidden;">
        ${monthViewHtml(L.rightInnerW, L.rightInnerH, th, groupState, team, players, group, swChipsText, !!overlay.hidePriorityTags, !!overlay.showNewSigning)}
      </div>
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function PositionReview({ players: playersProp, allTeams: allTeamsProp, initialTeam = null, onClose, onBack }) {
  const isMobile = useIsMobile();
  const [playerOverrides, patchPlayerOverride] = usePlayerOverrides();
  const players = useMemo(() => withPlayerOverrides(playersProp, playerOverrides), [playersProp, playerOverrides]);
  const [team, setTeam] = useState(initialTeam);
  const [allTeamsFetched, setAllTeamsFetched] = useState([]);
  useEffect(() => {
    if (allTeamsProp) return;
    let live = true;
    fetch('/teams_final.json').then(r => r.ok ? r.json() : []).catch(() => []).then(d => { if (live) setAllTeamsFetched(d || []); });
    return () => { live = false; };
  }, [allTeamsProp]);
  const allTeams = allTeamsProp || allTeamsFetched;
  const [overlay, setOverlay] = useState(() => emptyOverlay());
  const [photoOverrides, setPhotoOverrides] = usePhotoOverrides();
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);
  // Forces one re-render once Montserrat is actually loaded, so the depth
  // slice's measureText-based sizing (computed during render) re-measures
  // against the real glyphs instead of whatever the first paint had on hand.
  const [, setDepthFontsReady] = useState(false);
  useEffect(() => { ensureDepthFontsReady().then(() => setDepthFontsReady(true)); }, []);

  useEffect(() => {
    if (!team) return;
    const saved = positionReviewStore.load(team);
    if (!saved) { setOverlay(emptyOverlay()); return; }
    const groups = {};
    for (const g of GROUP_ORDER) groups[g] = normalizeGroupState(saved.groups && saved.groups[g], g);
    setOverlay({ ...emptyOverlay(), ...saved, groups });
  }, [team && team.team, team && team.league, team && team.season]);

  useEffect(() => {
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    if (team) extractClubColors(teamCrest(team.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [team && team.team]);

  const squad = useMemo(() => (team ? currentSquadFor(players, team) : []), [players, team]);
  const activeGroup = overlay.activeGroup;
  const groupState = overlay.groups[activeGroup] || emptyGroupState(activeGroup);
  const list = useMemo(() => (team ? listFor(squad, players, team, activeGroup, groupState.order) : []),
    [squad, players, team, activeGroup, groupState.order]);
  const activeShape = shapeFor(activeGroup, groupState.depthShape);
  const shapesForGroup = DEPTH_SHAPES[activeGroup] || [];
  // Same "does Strengths/Weaknesses fit the left column" decision the
  // export makes (computeSWPlacement), so the paragraph budget below agrees
  // with what will actually render.
  const swPlacement = useMemo(() => {
    const L = computeLayout(overlay.headerColor);
    return computeSWPlacement(L, groupState, list, players, overlay.rankMode || 'season', team,
      overlay.showHeightFoot !== false, overlay.footDisplay || 'full');
  }, [overlay.headerColor, groupState, list, players, overlay.rankMode, team, overlay.showHeightFoot, overlay.footDisplay]);
  const paragraphFit = useMemo(() => {
    const L = computeLayout(overlay.headerColor);
    const swChipsText = swPlacement.useLeftColumn ? '' : swPlacement.swText;
    return paragraphFitFont(L.rightInnerW, L.rightInnerH, groupState, activeShape, players, swChipsText);
  }, [overlay.headerColor, groupState, activeShape, players, swPlacement]);
  // Same "will it fit" question for the left column's full-row-width notes,
  // mirroring what currentOptionsHtml itself will compute at export time —
  // the editor's warning must never disagree with what actually renders.
  const rowFit = swPlacement.rhythm.fits;

  const patchGroup = (g, patch) => setOverlay(o => ({ ...o, groups: { ...o.groups, [g]: { ...o.groups[g], ...patch } } }));
  const setActiveGroup = (g) => setOverlay(o => ({ ...o, activeGroup: g }));
  const save = () => { if (team) positionReviewStore.save(team, overlay); };

  const setPlayerOverride = (p, patch) => {
    const key = playerKey(p);
    patchGroup(activeGroup, { playerOverrides: { ...groupState.playerOverrides, [key]: { ...groupState.playerOverrides[key], ...patch } } });
  };
  const reorder = (fromIdx, toIdx) => {
    const order = (groupState.order || list.map(playerKey)).slice();
    if (toIdx < 0 || toIdx >= order.length) return;
    const [m] = order.splice(fromIdx, 1);
    order.splice(toIdx, 0, m);
    patchGroup(activeGroup, { order });
  };
  const removeFromList = (p) => {
    const order = (groupState.order || list.map(playerKey)).filter(k => k !== playerKey(p));
    patchGroup(activeGroup, { order });
  };
  const addToList = (p) => {
    const order = (groupState.order || list.map(playerKey));
    if (order.includes(playerKey(p))) return;
    patchGroup(activeGroup, { order: [...order, playerKey(p)] });
  };

  const setDepthShape = (key) => {
    const shape = shapeFor(activeGroup, key);
    if (!shape) return;
    const oldSlots = groupState.depthSlots;
    patchGroup(activeGroup, { depthShape: shape.key, depthSlots: shape.slots.map((_, i) => oldSlots[i] || emptySlot()) });
  };
  const patchSlot = (idx, patch) => {
    const slots = groupState.depthSlots.map((s, i) => i === idx ? { ...s, ...patch } : s);
    patchGroup(activeGroup, { depthSlots: slots });
  };
  const addAlsoCover = (p) => {
    const entries = groupState.alsoCover || [];
    const key = playerKey(p);
    if (entries.some(e => (typeof e === 'string' ? e : e.key) === key)) return;
    patchGroup(activeGroup, { alsoCover: [...entries, { key, note: '' }] });
  };
  const removeAlsoCover = (key) => patchGroup(activeGroup, {
    alsoCover: (groupState.alsoCover || []).filter(e => (typeof e === 'string' ? e : e.key) !== key),
  });
  const setAlsoCoverNote = (key, note) => patchGroup(activeGroup, {
    alsoCover: (groupState.alsoCover || []).map(e => {
      const k = typeof e === 'string' ? e : e.key;
      return k === key ? { key: k, note } : (typeof e === 'string' ? { key: e, note: '' } : e);
    }),
  });

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      await ensureDepthFontsReady();
      const shown = list.slice(0, DISPLAY_CAP);
      const alsoCoverPlayers = (groupState.alsoCover || []).map(e => players.find(p => playerKey(p) === (typeof e === 'string' ? e : e.key))).filter(Boolean);
      const depthPlayers = groupState.depthSlots.flatMap(s => [s.starterKey, ...(s.depth || []).map(d => d.key)]).filter(Boolean)
        .map(k => players.find(p => playerKey(p) === k)).filter(Boolean);
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league),
        ...shown.map(p => photoUrl(p.name, p.team))];
      const images = await preloadImages(urls.filter(Boolean), (d, t) => setProgress(`Images ${d}/${t}`));
      void alsoCoverPlayers; void depthPlayers; // names only on export, no photos needed for them
      setProgress('Rendering…');
      el = buildPositionReviewElement({ team, overlay, list, photoOverrides, players }, { images });
      const cardNode = el.querySelector('#pr-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[overlay.theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_position_review_${activeGroup.replace('/', '-')}.png`);
    } catch (e) {
      console.error('[PositionReview] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false); setProgress('');
    }
  };

  const back = onBack || onClose;
  const effectiveOrder = groupState.order || list.map(playerKey);

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 420, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Position Review</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Club</label>
          <ClubPickerInput players={players} value={team} onChange={c => setTeam(resolveTeamRow(c, allTeams))} />
        </div>

        {!team && <div style={UI.note}>Pick a club to auto-fill the review.</div>}

        {team && (
          <>
            <div style={UI.block}>
              <label style={UI.label}>Position group</label>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {GROUP_ORDER.map(g => (
                  <button key={g} onClick={() => setActiveGroup(g)}
                    style={{ padding: '6px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${activeGroup === g ? '#3b7de8' : '#1e2d45'}`,
                             background: activeGroup === g ? '#0e2040' : 'transparent',
                             color: activeGroup === g ? '#93c5fd' : '#8b98ad' }}>{g}</button>
                ))}
              </div>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Theme</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {['dark', 'light'].map(t => (
                  <button key={t} onClick={() => setOverlay(o => ({ ...o, theme: t }))}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${overlay.theme === t ? '#3b7de8' : '#1e2d45'}`,
                             background: overlay.theme === t ? '#0e2040' : 'transparent',
                             color: overlay.theme === t ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{t}</button>
                ))}
              </div>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Header colour (slim accent bar only)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                {[['Theme default', null], ...HEADER_COLOR_PRESETS,
                  ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
                  ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
                ].map(([name, hex]) => {
                  const on = (overlay.headerColor || null) === hex;
                  return (
                    <button key={name} title={name} onClick={() => setOverlay(o => ({ ...o, headerColor: hex }))}
                      style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                               border: on ? '2px solid #60a5fa' : '1px solid #1e2d45',
                               background: hex || 'linear-gradient(135deg,rgb(23,26,77),rgb(17,22,42))' }} />
                  );
                })}
                <input type="color" title="Custom colour" value={(overlay.headerColor && overlay.headerColor !== 'none') ? overlay.headerColor : '#1e3a8a'}
                  onChange={e => setOverlay(o => ({ ...o, headerColor: e.target.value }))}
                  style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                <button title="No header" onClick={() => setOverlay(o => ({ ...o, headerColor: 'none' }))}
                  style={{ padding: '0 9px', height: 26, borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                           border: overlay.headerColor === 'none' ? '2px solid #60a5fa' : '1px solid #1e2d45',
                           background: 'transparent', color: overlay.headerColor === 'none' ? '#93c5fd' : '#8b98ad' }}>None</button>
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Page extras</label>
              <input style={{ ...UI.input, marginBottom: 6 }} value={groupState.eyebrow || ''}
                onChange={e => patchGroup(activeGroup, { eyebrow: e.target.value })}
                placeholder="Eyebrow above the title, e.g. RECRUITMENT PLAN · JANUARY 2027" />
              <label style={{ ...UI.label, marginTop: 6 }}>Rank column</label>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {[['season', 'Season rank'], ['career', 'Career rank'], ['off', 'Off']].map(([v, label]) => (
                  <button key={v} onClick={() => setOverlay(o => ({ ...o, rankMode: v }))}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${(overlay.rankMode || 'season') === v ? '#3b7de8' : '#1e2d45'}`,
                             background: (overlay.rankMode || 'season') === v ? '#0e2040' : 'transparent',
                             color: (overlay.rankMode || 'season') === v ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#8b98ad', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!overlay.colourRanksByTier}
                  onChange={e => setOverlay(o => ({ ...o, colourRanksByTier: e.target.checked }))} />
                Colour ranks by tier (default: white)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#8b98ad', cursor: 'pointer', marginTop: 4 }}>
                <input type="checkbox" checked={overlay.showHeightFoot !== false}
                  onChange={e => setOverlay(o => ({ ...o, showHeightFoot: e.target.checked }))} />
                Show height &amp; foot (default: on)
              </label>
              {overlay.showHeightFoot !== false && (
                <div style={{ marginTop: 6 }}>
                  <label style={UI.label}>Foot display</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[['full', 'Full'], ['short', 'Short (L, R, B)']].map(([v, label]) => (
                      <button key={v} onClick={() => setOverlay(o => ({ ...o, footDisplay: v }))}
                        style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                                 border: `1px solid ${(overlay.footDisplay || 'full') === v ? '#3b7de8' : '#1e2d45'}`,
                                 background: (overlay.footDisplay || 'full') === v ? '#0e2040' : 'transparent',
                                 color: (overlay.footDisplay || 'full') === v ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Status labels (editable)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {STATUS_CHIPS.map(s => (
                  <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 13, height: 13, borderRadius: '50%', flexShrink: 0, background: s.color }} />
                    <input style={{ ...UI.input, flex: 1, padding: '4px 7px', fontSize: 11 }}
                      value={(overlay.statusLabels && overlay.statusLabels[s.key]) ?? ''} placeholder={s.label}
                      onChange={e => setOverlay(o => ({ ...o, statusLabels: { ...o.statusLabels, [s.key]: e.target.value } }))} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Current options — {GROUP_LABELS[activeGroup]} (auto-filled, editable; shown capped at {DISPLAY_CAP} on the export)</label>
              {!rowFit && <div style={{ ...UI.note, color: '#f87171' }}>Too many players for the space — notes will be hidden to keep every row visible. Remove a player or two if that's not acceptable.</div>}
              {effectiveOrder.map((key, i) => {
                const p = players.find(x => playerKey(x) === key);
                if (!p) return null;
                const override = groupState.playerOverrides[key] || {};
                const cy = Number(p.contractYear);
                const yrs = cy && team.season ? cy - seasonEndYear(team.season) : null;
                const autoKey = autoStatus(p, yrs);
                const curStatus = override.status || autoKey;
                return (
                  <div key={key} style={{ padding: '6px 0', borderBottom: '1px solid #101a2c' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <button onClick={() => setPlayerOverride(p, { star: !override.star })} title="Mark as crucial"
                        style={{ background: 'transparent', border: 'none', padding: 0, fontSize: 13, cursor: 'pointer', color: override.star ? '#fbbf24' : '#334155' }}>★</button>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                      <PhotoUploadButton playerKeyVal={key} photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides} />
                      <button onClick={() => reorder(i, i - 1)} disabled={i === 0} style={{ background: 'transparent', border: 'none', color: i === 0 ? '#334155' : '#8b98ad', cursor: i === 0 ? 'default' : 'pointer', fontSize: 11 }}>↑</button>
                      <button onClick={() => reorder(i, i + 1)} disabled={i === effectiveOrder.length - 1} style={{ background: 'transparent', border: 'none', color: i === effectiveOrder.length - 1 ? '#334155' : '#8b98ad', cursor: i === effectiveOrder.length - 1 ? 'default' : 'pointer', fontSize: 11 }}>↓</button>
                      <button onClick={() => removeFromList(p)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 13, cursor: 'pointer' }}>×</button>
                    </div>
                    <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                      {STATUS_CHIPS.map(s => (
                        <button key={s.key} onClick={() => setPlayerOverride(p, { status: s.key })}
                          style={{ padding: '2px 7px', borderRadius: 5, fontSize: 9, fontWeight: 700, cursor: 'pointer',
                                   border: `1px solid ${s.color}`, background: curStatus === s.key ? s.color + '33' : 'transparent', color: s.color }}>{resolveStatusLabel(s.key, overlay.statusLabels)}</button>
                      ))}
                    </div>
                    <input value={override.role || ''} onChange={e => setPlayerOverride(p, { role: e.target.value })}
                      placeholder={`Role, default: ${bestRole(p) || '—'}`}
                      style={{ ...UI.input, marginTop: 4, padding: '3px 6px', fontSize: 10.5 }} />
                    <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                      <input type="number" value={p.contractYear || ''} placeholder="Contract"
                        onChange={e => patchPlayerOverride(key, { contractYear: Number(e.target.value) || null })}
                        style={{ ...UI.input, flex: 1, minWidth: 0, padding: '3px 6px', fontSize: 10.5, border: !p.contractYear ? '1px solid #f59e0b' : undefined }} />
                      <input key={`h-${key}-${p.height || ''}`} defaultValue={p.height ? cmToFeet(p.height) : ''} placeholder={`Height e.g. 6'4"`}
                        onBlur={e => patchPlayerOverride(key, { height: parseHeightInput(e.target.value) })}
                        style={{ ...UI.input, flex: 1, minWidth: 0, padding: '3px 6px', fontSize: 10.5, border: !p.height ? '1px solid #f59e0b' : undefined }} />
                      <select value={(p.foot === 'left' || p.foot === 'right' || p.foot === 'both') ? p.foot : ''}
                        onChange={e => patchPlayerOverride(key, { foot: e.target.value || null })}
                        style={{ ...UI.input, flex: 1, minWidth: 0, padding: '3px 6px', fontSize: 10.5, border: !(p.foot === 'left' || p.foot === 'right' || p.foot === 'both') ? '1px solid #f59e0b' : undefined }}>
                        <option value="">Foot</option>
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                        <option value="both">Both</option>
                      </select>
                    </div>
                    <textarea value={override.note || ''} onChange={e => setPlayerOverride(p, { note: e.target.value })} rows={2}
                      placeholder="Note (spans the full row, wraps up to 3 lines)…" style={{ ...UI.input, marginTop: 4, padding: '3px 6px', fontSize: 10.5, resize: 'vertical', fontFamily: 'inherit' }} />
                  </div>
                );
              })}
              <PlayerAdder players={players} excludeKeys={effectiveOrder} onAdd={addToList} placeholder="+ add any player…" />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Can also cover (any position — each gets its own editable note)</label>
              {(groupState.alsoCover || []).map(entry => {
                const key = typeof entry === 'string' ? entry : entry.key;
                const note = typeof entry === 'string' ? '' : (entry.note || '');
                const p = players.find(x => playerKey(x) === key);
                if (!p) return null;
                return (
                  <div key={key} style={{ padding: '4px 0', borderBottom: '1px solid #101a2c' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.name} <span style={{ color: '#55617a' }}>({canon(posTok(p))})</span>
                      </span>
                      <button onClick={() => removeAlsoCover(key)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 13, cursor: 'pointer' }}>×</button>
                    </div>
                    <input value={note} onChange={e => setAlsoCoverNote(key, e.target.value)}
                      placeholder={`Note, e.g. can play RCB in a back 3`}
                      style={{ ...UI.input, marginTop: 3, padding: '3px 6px', fontSize: 10.5 }} />
                  </div>
                );
              })}
              <PlayerAdder players={players} excludeKeys={(groupState.alsoCover || []).map(e => typeof e === 'string' ? e : e.key)} onAdd={addAlsoCover} placeholder="+ add a player who can cover here…" />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Right panel heading</label>
              <div style={{ display: 'flex', gap: 4, marginBottom: 5, flexWrap: 'wrap' }}>
                {['Summer View', 'January View', '6–12 Month View'].map(hd => (
                  <button key={hd} onClick={() => patchGroup(activeGroup, { viewHeading: hd })}
                    style={{ padding: '3px 8px', borderRadius: 5, fontSize: 9.5, cursor: 'pointer',
                             border: `1px solid ${groupState.viewHeading === hd ? '#3b7de8' : '#1e2d45'}`,
                             background: groupState.viewHeading === hd ? '#0e2040' : 'transparent',
                             color: groupState.viewHeading === hd ? '#93c5fd' : '#8b98ad' }}>{hd}</button>
                ))}
              </div>
              <input style={UI.input} value={groupState.viewHeading} onChange={e => patchGroup(activeGroup, { viewHeading: e.target.value })} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Verdict</label>
              <input style={{ ...UI.input, marginBottom: 6 }} value={groupState.verdictHeadline}
                onChange={e => patchGroup(activeGroup, { verdictHeadline: e.target.value })}
                placeholder="Verdict headline, e.g. Require a starter & cover" />
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit' }}
                value={groupState.paragraph} onChange={e => patchGroup(activeGroup, { paragraph: e.target.value })}
                placeholder="Paragraph — **bold** or *bold* supported, e.g. Keep **Johnson** as the core CB." />
              {!paragraphFit.fits && <div style={{ ...UI.note, color: '#f87171' }}>Paragraph too long, trim it — it won't all fit even at the smallest export font.</div>}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Strengths / Weaknesses (optional — one per line; + strength, − weakness; hidden if empty)</label>
              <textarea style={{ ...UI.input, minHeight: 72, resize: 'vertical', fontFamily: 'inherit' }}
                value={groupState.strengthsNeeds} onChange={e => patchGroup(activeGroup, { strengthsNeeds: e.target.value })}
                placeholder={'+ Ball progression\n− Recovery pace\n− Aerial dominance'} />
              <div style={{ ...UI.note, marginTop: 4 }}>
                {swPlacement.useLeftColumn ? 'Fits under the player list.' : (swPlacement.swH > 0 ? 'Shown as compact chips in the right panel (not enough room under the list).' : '')}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label style={{ ...UI.label, marginBottom: 0 }}>Target profiles — up to 3 (#1, #2, #3)</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#8b98ad', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!overlay.hidePriorityTags}
                    onChange={e => setOverlay(o => ({ ...o, hidePriorityTags: e.target.checked }))} />
                  Hide tags
                </label>
              </div>
              {[0, 1, 2].map(i => {
                const b = groupState.targetBullets[i] || emptyBullet();
                const setBullet = (patch) => { const arr = groupState.targetBullets.map(x => ({ ...x })); arr[i] = { ...arr[i], ...patch }; patchGroup(activeGroup, { targetBullets: arr }); };
                return (
                  <div key={i} style={{ marginBottom: 8, paddingBottom: 8, borderBottom: i < 2 ? '1px solid #101a2c' : 'none' }}>
                    <input style={{ ...UI.input, marginBottom: 4 }} value={b.name} onChange={e => setBullet({ name: e.target.value })} placeholder={`#${i + 1} name, e.g. Athletic LCB`} />
                    <input style={{ ...UI.input, marginBottom: 4 }} value={b.attributes} onChange={e => setBullet({ attributes: e.target.value })} placeholder="Attributes, e.g. Recovery pace · aerial duels · left-footed progression" />
                    <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                      <input style={{ ...UI.input, flex: 1 }} value={b.ageRange} onChange={e => setBullet({ ageRange: e.target.value })} placeholder="Age range, e.g. 19-24" />
                      <input style={{ ...UI.input, flex: 1 }} value={b.budget} onChange={e => setBullet({ budget: e.target.value })} placeholder="Fee / budget, e.g. up to £300k" />
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {PRIORITY.map(pr => (
                        <button key={pr.key} onClick={() => setBullet({ importance: b.importance === pr.key ? null : pr.key })}
                          style={{ flex: 1, padding: '4px 0', borderRadius: 5, fontSize: 9.5, fontWeight: 700, cursor: 'pointer',
                                   border: `1px solid ${pr.color}`, background: b.importance === pr.key ? pr.color : 'transparent',
                                   color: b.importance === pr.key ? '#1f2937' : pr.color }}>{pr.label}</button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label style={{ ...UI.label, marginBottom: 0 }}>Depth section — up to 4 slots, starter + 3 depth</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#8b98ad', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!overlay.showNewSigning}
                    onChange={e => setOverlay(o => ({ ...o, showNewSigning: e.target.checked }))} />
                  Show new signings as NEW SIGNING
                </label>
              </div>
              <input style={{ ...UI.input, marginBottom: 8 }} value={groupState.depthHeadingOverride || ''}
                onChange={e => patchGroup(activeGroup, { depthHeadingOverride: e.target.value })}
                placeholder={`Heading, default: ${nextSeasonLabel(team)} DEPTH`} />
              {shapesForGroup.length > 1 && (
                <div style={{ display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap' }}>
                  {shapesForGroup.map(s => (
                    <button key={s.key} onClick={() => setDepthShape(s.key)}
                      style={{ flex: '1 0 45%', padding: '5px 0', borderRadius: 5, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                               border: `1px solid ${groupState.depthShape === s.key ? '#3b7de8' : '#1e2d45'}`,
                               background: groupState.depthShape === s.key ? '#0e2040' : 'transparent',
                               color: groupState.depthShape === s.key ? '#93c5fd' : '#8b98ad' }}>{s.label}</button>
                  ))}
                </div>
              )}
              {activeShape && activeShape.slots.map((slotLabel, i) => {
                const entry = groupState.depthSlots[i] || emptySlot();
                const starterValue = entry.starterKind === 'target' ? `t:${entry.starterTargetIdx}` : entry.starterKind === 'player' ? `p:${entry.starterKey}` : '';
                const patchDepthRow = (row, patch) => {
                  const depth = (entry.depth || [emptyDepthEntry(), emptyDepthEntry(), emptyDepthEntry()]).map((d, j) => j === row ? { ...d, ...patch } : d);
                  patchSlot(i, { depth });
                };
                return (
                  <div key={i} style={{ marginBottom: 8, paddingBottom: 8, borderBottom: i < activeShape.slots.length - 1 ? '1px solid #101a2c' : 'none' }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: '#6f7c92', marginBottom: 3 }}>{slotLabel}</div>
                    <select style={{ ...UI.select, fontSize: 10.5, marginBottom: 4 }} value={starterValue}
                      onChange={e => {
                        const v = e.target.value;
                        if (!v) patchSlot(i, { starterKind: null, starterKey: null, starterTargetIdx: null, starterText: '' });
                        else if (v.startsWith('t:')) patchSlot(i, { starterKind: 'target', starterTargetIdx: Number(v.slice(2)), starterKey: null, starterText: '' });
                        else patchSlot(i, { starterKind: 'player', starterKey: v.slice(2), starterTargetIdx: null, starterText: '' });
                      }}>
                      <option value="">Starter — none</option>
                      {groupState.targetBullets.map((b, bi) => (b.name ? <option key={`t${bi}`} value={`t:${bi}`}>#{bi + 1} {b.name} (target)</option> : null))}
                      {list.map(p => <option key={`p${playerKey(p)}`} value={`p:${playerKey(p)}`}>{p.name}</option>)}
                    </select>
                    <input style={{ ...UI.input, fontSize: 10.5, marginBottom: 6 }}
                      value={entry.starterKind === 'text' ? (entry.starterText || '') : ''}
                      onChange={e => {
                        const v = e.target.value;
                        if (v) patchSlot(i, { starterKind: 'text', starterText: v, starterKey: null, starterTargetIdx: null });
                        else patchSlot(i, { starterKind: null, starterText: '' });
                      }}
                      placeholder="…or type any name" />
                    <ColorSwatchRow value={entry.starterColor} onChange={c => patchSlot(i, { starterColor: c })} />
                    {[0, 1, 2].map(row => {
                      const d = (entry.depth && entry.depth[row]) || emptyDepthEntry();
                      return (
                        <div key={row} style={{ marginBottom: row < 2 ? 4 : 0 }}>
                          <select style={{ ...UI.select, fontSize: 10.5, marginBottom: 4 }}
                            value={d.kind === 'player' ? (d.key || '') : ''}
                            onChange={e => {
                              const v = e.target.value;
                              if (v) patchDepthRow(row, { kind: 'player', key: v, text: '' });
                              else patchDepthRow(row, { kind: null, key: null });
                            }}>
                            <option value="">Depth {row + 1} — none</option>
                            {list.map(p => <option key={playerKey(p)} value={playerKey(p)}>{p.name}</option>)}
                          </select>
                          <input style={{ ...UI.input, fontSize: 10.5, marginBottom: 4 }}
                            value={d.kind === 'text' ? (d.text || '') : ''}
                            onChange={e => {
                              const v = e.target.value;
                              if (v) patchDepthRow(row, { kind: 'text', text: v, key: null });
                              else patchDepthRow(row, { kind: null, text: '' });
                            }}
                            placeholder="…or type any name" />
                          <ColorSwatchRow value={d.color} onChange={c => patchDepthRow(row, { color: c })} />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? (progress || 'Working…') : `Download PNG (${activeGroup} — 1920×1080)`}
            </button>
          </>
        )}
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure one position group at a time on the left, then download — a separate PNG per group, same as the rest of this app's export tools.
      </div>
    </div>
  );
}

// Search-to-add control shared by "Current options" and "Can also cover".
function PlayerAdder({ players, excludeKeys, onAdd, placeholder }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const t = q.trim();
    if (t.length < 2) return [];
    const used = new Set(excludeKeys);
    return (players || []).filter(p => p && foldIncludes(p.name, t) && !used.has(playerKey(p)))
      .sort((a, b) => (b.careerScore || 0) - (a.careerScore || 0)).slice(0, 8);
  }, [q, players, excludeKeys]);
  return (
    <div style={{ marginTop: 6 }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} style={{ ...UI.input, fontSize: 11 }} />
      {results.map(p => (
        <div key={playerKey(p)} onClick={() => { onAdd(p); setQ(''); }} style={{ padding: '4px 2px', cursor: 'pointer', fontSize: 11, color: '#c8d2e0', borderBottom: '1px solid #101a2c' }}>
          {p.name} <span style={{ color: '#55617a' }}>· {p.team}</span>
        </div>
      ))}
    </div>
  );
}
