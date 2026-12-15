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
  bestRole, seasonEndYear, canon, posTok,
} from './TeamReport';
import { CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, faceImage, FACE_BG, SILHOUETTE } from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { currentSquadFor } from './SquadDepth';
import { buildLeagueRanks, leagueRankFor as seasonRankLookup } from './leagueRank';
import { YOUTH_LEAGUES } from './constants';
import {
  GROUP_ORDER, GROUP_LABELS, GROUP_TITLES, groupFor,
  STATUS_CHIPS, statusColor, resolveStatusLabel, autoStatus, positionReviewStore, mdBold,
  PRIORITY, priorityColor, DEPTH_SHAPES, quartileColor, ordinal,
  pageHeaderHtml, PAGE_HEADER_H,
} from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const MARGIN_X = 48, MARGIN_TOP = 6, MARGIN_BOTTOM = 48;
const DISPLAY_CAP = 7;

function emptyBullet() { return { name: '', attributes: '', ageRange: '', budget: '', importance: null }; }
function emptySlot() { return { starterKind: null, starterKey: null, starterTargetIdx: null, starterText: '', depthKind: null, depthKey: null, depthText: '' }; }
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
    statusLabels: {}, showFooter: true,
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
    const s = { ...emptySlot(), ...(savedSlots[i] || {}) };
    if (!s.starterKind && s.starterKey) s.starterKind = 'player';
    if (!s.depthKind && s.depthKey) s.depthKind = 'player';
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

// ─── Current Options rows (left column) ────────────────────────────────────
// Character-count line-wrap estimate (same convention as the right panel's
// estimateWrapHeight) — used to size the full-row-width note and to decide
// when it needs to shrink/clip, not a live DOM measurement.
function estimateLines(text, fontSize, widthPx, charW = 0.56) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const avgCharW = fontSize * charW;
  const charsPerLine = Math.max(1, Math.floor(widthPx / avgCharW));
  let lines = 1, lineLen = 0;
  for (const word of words) {
    const wl = word.length + 1;
    if (lineLen + wl > charsPerLine && lineLen > 0) { lines++; lineLen = wl; }
    else lineLen += wl;
  }
  return lines;
}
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
// Rank coloured by tier (quartileColor's own top-quarter-green/bottom-red
// scale, {rank,size} shape — adapted here from {rank,n}) plus a small "of N
// CBs" sub-label so a bare number always reads against its pool.
const RANK_GROUP_PLURAL = { GK: 'GKs', CB: 'CBs', FB: 'FBs', CM: 'CMs', 'AM/W': 'AM/Ws', ST: 'STs' };
function rankBlockHtml(th, rankInfo, w, group) {
  if (!rankInfo) return `<div style="width:${w}px;text-align:center;font-size:30px;font-weight:800;color:${th.textFaint};">—</div>`;
  const color = quartileColor({ rank: rankInfo.rank, size: rankInfo.n });
  const plural = RANK_GROUP_PLURAL[group] || `${group}s`;
  const subLabel = `of ${rankInfo.n} ${plural}`;
  const subFsz = fitLineFontSize(subLabel, w - 4, 15, 10, 0.58);
  return `<div style="width:${w}px;text-align:center;">
      <div style="font-size:34px;font-weight:900;color:${color};line-height:1;">${esc(ordinal(rankInfo.rank))}</div>
      <div style="font-size:${subFsz}px;font-weight:700;color:${th.textFaint};margin-top:4px;white-space:nowrap;overflow:hidden;">${esc(subLabel)}</div>
    </div>`;
}
// Status text must never wrap ("NEW" / "CONTRACT" on two lines) — shrink the
// font to whatever keeps the (possibly user-retyped, possibly long) label on
// one line within the reserved column instead.
function statusTextHtml(th, statusKey, statusLabels, w) {
  const label = resolveStatusLabel(statusKey, statusLabels);
  // Bold ALL-CAPS text runs noticeably wider per character than the 0.56
  // estimate calibrated for mixed-case body copy — a label like "New
  // Contract" rendered uppercase at 26px previously came out ~250px wide
  // against a 200px column (not just clipped at the edge but visually
  // painted over by the right panel, since it's drawn after this column).
  // 0.72 plus a few px of safety margin keeps the shrink genuinely
  // conservative enough that one line always actually fits.
  const fsz = fitLineFontSize(label, w - 6, 26, 12, 0.72);
  return `<div style="width:${w}px;text-align:right;font-size:${fsz}px;font-weight:800;line-height:1.1;
      white-space:nowrap;overflow:hidden;text-transform:uppercase;color:${statusColor(statusKey)};">${esc(label)}</div>`;
}
// Age · contract year (red if it expires this coming summer, amber if the
// summer after) · role (the app's own bestRole by default, overridable per
// player in the editor) — built as HTML directly (not a plain joined
// string) so only the contract-year segment can carry its own colour.
function metaLineHtml(th, p, team, role) {
  const parts = [];
  if (p.age != null) parts.push(`<span>${esc(String(p.age))}</span>`);
  const cy = Number(p.contractYear);
  if (cy) {
    const yrs = team.season ? cy - seasonEndYear(team.season) : null;
    const color = yrs === 0 ? '#f87171' : yrs === 1 ? '#fbbf24' : th.textDim;
    parts.push(`<span style="color:${color};">${esc(String(cy))}</span>`);
  }
  if (role) parts.push(`<span>${esc(role)}</span>`);
  return parts.join(` <span style="color:${th.textFaint};">·</span> `);
}
function optionRowHtml(dims, th, p, team, override, photoOverrides, statusLabels, rankInfo, group, rowH, noteMaxH, noteFsz) {
  const { barW, barGap, photoD, photoGap, nameW, minutesW, rankW, statusW, topBandH } = dims;
  const { minutesX, rankX, statusX } = colOffsets(dims);
  const noteW = statusX + statusW - (barW + barGap + photoD + photoGap); // full row width, under the name to the row's right edge
  const img = faceImage(p, photoOverrides);
  const minsInfo = minutesDisplayFor(p, team);
  const role = (override && override.role) || bestRole(p) || '—';
  const cy = Number(p.contractYear);
  const yrs = cy && team.season ? cy - seasonEndYear(team.season) : null;
  const statusKey = (override && override.status) || autoStatus(p, yrs);
  const isOut = statusKey === 'out';
  const note = (override && override.note) || '';
  const starHtml = (override && override.star) ? ` <span style="color:#fbbf24;font-size:28px;vertical-align:1px;">★</span>` : '';
  const noteHtml = (note && noteMaxH > 0)
    ? `<div style="position:absolute;left:${barW + barGap + photoD + photoGap}px;top:${topBandH + 10}px;width:${noteW}px;max-height:${noteMaxH}px;
          font-size:${noteFsz}px;font-style:italic;color:${th.textFaint};line-height:1.3;overflow:hidden;">${esc(note)}</div>` : '';
  return `<div style="position:relative;height:${rowH}px;">
      <div style="position:absolute;left:0;top:0;width:${barW}px;height:100%;background:${statusColor(statusKey)};border-radius:3px;"></div>
      <div style="position:absolute;left:${barW + barGap}px;top:${topBandH / 2}px;transform:translateY(-50%);width:${photoD}px;height:${photoD}px;border-radius:50%;
                  background-color:${FACE_BG};background-image:url('${img || SILHOUETTE}');background-size:cover;background-position:center top;${isOut ? 'opacity:0.55;' : ''}"></div>
      <div style="position:absolute;left:${barW + barGap + photoD + photoGap}px;top:${topBandH / 2}px;transform:translateY(-50%);width:${nameW}px;min-width:0;">
        <div style="font-size:34px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${isOut ? 'opacity:0.6;' : ''}">${esc(p.name)}${starHtml}</div>
        <div style="margin-top:3px;font-size:21px;color:${th.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${metaLineHtml(th, p, team, role)}</div>
      </div>
      <div style="position:absolute;left:${minutesX}px;top:${topBandH / 2}px;transform:translateY(-50%);">${minutesBlockHtml(minsInfo, minutesW, th)}</div>
      <div style="position:absolute;left:${rankX}px;top:${topBandH / 2}px;transform:translateY(-50%);">${rankBlockHtml(th, rankInfo, rankW, group)}</div>
      <div style="position:absolute;left:${statusX}px;top:${topBandH / 2}px;transform:translateY(-50%);">${statusTextHtml(th, statusKey, statusLabels, statusW)}</div>
      ${noteHtml}
    </div>`;
}
const ROW_DIMS = { barW: 6, barGap: 22, photoD: 70, photoGap: 22, colGap: 26, rankGap: 26, minutesW: 240, rankW: 130, statusW: 200, topBandH: 84 };
// Shared left-edge x for each of the three right-hand columns (minutes/
// rank/view) — used by both the data rows and the column header labels so
// the two can never drift out of alignment, and by the sidebar's own
// "will the notes fit" estimate, which needs the same nameW math.
function colOffsets(dims) {
  const minutesX = dims.barW + dims.barGap + dims.photoD + dims.photoGap + dims.nameW + dims.colGap;
  const rankX = minutesX + dims.minutesW + dims.colGap + dims.rankGap;
  const statusX = rankX + dims.rankW + dims.colGap;
  return { minutesX, rankX, statusX };
}
function nameWFor(w, dims) {
  return w - dims.barW - dims.barGap - dims.photoD - dims.photoGap - dims.minutesW - dims.rankW - dims.statusW - 3 * dims.colGap - dims.rankGap;
}
const NOTE_FONT_MAX = 19, NOTE_FONT_MIN = 17, NOTE_LINE_H = 1.3, NOTE_MAX_LINES = 3, NOTE_GAP = 10;
// Per-row plan: the note font size (19 down to a floor of 17) and each
// row's own note "budget" height, computed so the WHOLE list — fixed-height
// top bands plus however tall each note wants to be — always fits availH.
// Natural note height wins whenever it fits; only once even the 17px floor
// doesn't, every note's budget is scaled down proportionally (never any one
// row stretching past its fair share) and `fits` goes false, the signal the
// editor uses for its "notes won't all fit" warning.
function computeRowPlan(shown, groupState, noteW, availH) {
  const { topBandH } = ROW_DIMS;
  const gap = 16;
  const n = Math.max(shown.length, 1);
  const notes = shown.map(p => ((groupState.playerOverrides[playerKey(p)] || {}).note || '').trim());
  const natural = (fsz) => notes.map(note => {
    if (!note) return 0;
    const lines = Math.min(NOTE_MAX_LINES, Math.max(1, estimateLines(note, fsz, noteW)));
    return Math.ceil(lines * fsz * NOTE_LINE_H);
  });
  let fsz = NOTE_FONT_MAX, noteHeights = natural(fsz);
  const totalFor = (heights) => topBandH * shown.length + gap * (n - 1)
    + heights.reduce((a, h) => a + (h > 0 ? NOTE_GAP + h : 0), 0);
  if (totalFor(noteHeights) > availH) { fsz = NOTE_FONT_MIN; noteHeights = natural(fsz); }
  let fits = totalFor(noteHeights) <= availH;
  if (!fits) {
    const fixedH = topBandH * shown.length + gap * (n - 1) + noteHeights.reduce((a, h) => a + (h > 0 ? NOTE_GAP : 0), 0);
    const noteBudget = Math.max(0, availH - fixedH);
    // Snap every allocation to a whole number of lines at the floor font, so
    // a clip (unavoidable once even 17px doesn't fit) always lands on a
    // clean line break rather than slicing through mid-line. A plain
    // proportional split can round every row down to zero at once when the
    // budget is this tight (one line each costing more than its fair
    // share) — instead guarantee one line to as many rows as the budget
    // actually covers (in list order) before anything grows past that, so
    // an overloaded page degrades to "some rows keep a one-line note" never
    // "every note vanishes" while the ones that still fit stay readable.
    const lineH = NOTE_FONT_MIN * NOTE_LINE_H;
    const noteRows = noteHeights.map((h, i) => (h > 0 ? i : -1)).filter(i => i >= 0);
    const guaranteed = noteRows.length * lineH;
    const newHeights = noteHeights.map(() => 0);
    if (guaranteed <= noteBudget) {
      const leftover = noteBudget - guaranteed;
      const extraWeights = noteRows.map(i => Math.max(0, noteHeights[i] - lineH));
      const sumExtra = extraWeights.reduce((a, b) => a + b, 0);
      noteRows.forEach((i, k) => {
        const extra = sumExtra > 0 ? leftover * (extraWeights[k] / sumExtra) : 0;
        newHeights[i] = Math.floor((lineH + extra) / lineH) * lineH;
      });
    } else {
      let remaining = noteBudget;
      for (const i of noteRows) {
        if (remaining >= lineH) { newHeights[i] = lineH; remaining -= lineH; }
      }
    }
    noteHeights = newHeights;
  }
  const rowHeights = noteHeights.map(h => topBandH + (h > 0 ? NOTE_GAP + h : 0));
  return { fsz, noteHeights, rowHeights, fits, gap };
}
function currentOptionsHtml(w, h, th, team, list, groupState, photoOverrides, statusLabels, players, seasonRanks, group) {
  const shown = list.slice(0, DISPLAY_CAP);
  const extra = list.length - shown.length;
  const dims = { ...ROW_DIMS, nameW: nameWFor(w, ROW_DIMS) };
  const { minutesX, rankX, statusX } = colOffsets(dims);
  const noteW = statusX + dims.statusW - (dims.barW + dims.barGap + dims.photoD + dims.photoGap);
  const headingH = 54, headerRowH = 36;
  const availH = Math.max(0, h - headingH - headerRowH);
  const plan = computeRowPlan(shown, groupState, noteW, availH);

  // Three small captions, each sitting directly above its own column — not
  // one clustered "MINUTES · LEAGUE RANK · STATUS" string — aligned the same
  // way as that column's own content (minutes left, rank centred, view right).
  const headerLabelStyle = `position:absolute;top:${headingH + 4}px;font-size:16px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:${th.textFaint};white-space:nowrap;overflow:hidden;`;
  const headerRowHtml = `
      <div style="${headerLabelStyle}left:${minutesX}px;width:${dims.minutesW}px;text-align:left;">${esc(`MINUTES ${shortSeason(team.season)}`)}</div>
      <div style="${headerLabelStyle}left:${rankX}px;width:${dims.rankW}px;text-align:center;">LEAGUE RANK</div>
      <div style="${headerLabelStyle}left:${statusX}px;width:${dims.statusW}px;text-align:right;">VIEW</div>`;

  let y = headingH + headerRowH;
  const rowsHtml = shown.map((p, i) => {
    const override = groupState.playerOverrides[playerKey(p)] || {};
    const rankInfo = seasonRanks ? seasonRankLookup(seasonRanks, p, team.season, null) : null;
    const rowH = plan.rowHeights[i];
    const rowHtml = optionRowHtml(dims, th, p, team, override, photoOverrides, statusLabels, rankInfo, group, rowH, plan.noteHeights[i], plan.fsz);
    const html = `<div style="position:absolute;left:0;top:${y}px;width:${w}px;">${rowHtml}</div>`;
    y += rowH + plan.gap;
    return html;
  }).join('');
  const extraHtml = extra > 0 ? `<div style="position:absolute;left:4px;top:${y}px;font-size:21px;font-weight:700;color:${th.textFaint};">+${extra} others in the squad</div>` : '';
  const empty = !shown.length ? `<div style="position:absolute;left:4px;top:${headingH + headerRowH}px;width:${w}px;color:${th.textFaint};font-size:24px;">No players in this group.</div>` : '';
  const html = `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;">
      <div style="font-size:38px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;color:${th.accent};">Current options</div>
      ${headerRowHtml}${rowsHtml}${empty}${extraHtml}
    </div>`;
  return { html, bottomY: shown.length ? y - plan.gap : headingH + headerRowH, notesFit: plan.fits };
}

// "Can also cover" — a compact subtle line under the list, any player from
// any position (not the Covers-tag-on-a-full-row mechanic this replaces).
function alsoCoverLineHtml(th, keys, players) {
  const names = (keys || []).map(key => {
    const p = players.find(x => playerKey(x) === key);
    if (!p) return null;
    const abbr = canon(posTok(p));
    return `<b style="color:${th.text};font-weight:700;">${esc(p.name)}</b> <span style="color:${th.textFaint};">(${esc(abbr)})</span>`;
  }).filter(Boolean);
  if (!names.length) return '';
  return `<div style="font-size:22px;color:${th.textDim};">Can also cover: ${names.join(` <span style="color:${th.textFaint};">·</span> `)}</div>`;
}

// ─── Right panel ────────────────────────────────────────────────────────────
function fieldLabelHtml(th, label) {
  return `<div style="font-size:20px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${th.textFaint};">${esc(label)}</div>`;
}
function targetBulletHtml(th, b, idx) {
  if (!b || !(b.name || '').trim()) return '';
  const pr = PRIORITY.find(x => x.key === b.importance);
  const chip = pr ? `<span style="margin-left:10px;padding:3px 12px;border-radius:7px;background:${pr.color};
      color:#1f2937;font-size:19px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;">${esc(pr.label)}</span>` : '';
  const details = [b.ageRange, b.budget].filter(Boolean).join(' · ');
  return `<div style="margin-top:16px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;">
        <span style="font-size:19px;font-weight:900;color:${th.accent};margin-right:8px;">#${idx + 1}</span>
        <span style="font-size:27px;font-weight:800;color:${th.text};">${esc(b.name)}</span>${chip}
      </div>
      ${b.attributes ? `<div style="margin-top:6px;font-size:22px;color:${th.textDim};">${esc(b.attributes)}</div>` : ''}
      ${details ? `<div style="margin-top:3px;font-size:21px;color:${th.textFaint};">${esc(details)}</div>` : ''}
    </div>`;
}
function targetProfileHtml(th, bullets) {
  const rows = (bullets || []).map((b, i) => targetBulletHtml(th, b, i)).filter(Boolean).join('');
  return `<div>${fieldLabelHtml(th, 'Target profiles')}${rows || `<div style="font-size:22px;color:${th.textFaint};margin-top:10px;">None added.</div>`}</div>`;
}

// Optional "STRENGTHS / NEEDS" block — manual bullets, one per line, each
// typed with a leading "+" (kept, green) or "-"/"−" (needs, red) sign that's
// stripped from the displayed text and used only to pick the bullet's
// colour. Sits between the paragraph and Target profiles; hidden entirely
// when there's nothing typed, same "hide if empty" convention as every other
// optional field on this page.
function parseStrengthsNeeds(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const sign = l[0] === '+' ? '+' : (l[0] === '-' || l[0] === '−') ? '-' : null;
    const body = sign ? l.slice(1).trim() : l;
    return { sign, body };
  }).filter(it => it.body);
}
function strengthsNeedsHtml(th, text, w) {
  const items = parseStrengthsNeeds(text);
  if (!items.length) return '';
  const rows = items.map(it => {
    const color = it.sign === '-' ? '#f87171' : it.sign === '+' ? '#4ade80' : th.textDim;
    const bullet = it.sign === '-' ? '−' : it.sign === '+' ? '+' : '•';
    return `<div style="display:flex;gap:9px;margin-top:7px;">
        <span style="flex-shrink:0;font-weight:900;color:${color};font-size:22px;line-height:1.3;">${bullet}</span>
        <span style="font-size:21px;color:${th.textDim};line-height:1.3;">${esc(it.body)}</span>
      </div>`;
  }).join('');
  return `<div style="margin-top:18px;width:${w}px;">${fieldLabelHtml(th, 'Strengths / Needs')}${rows}</div>`;
}
function strengthsNeedsHeight(w, text) {
  const items = parseStrengthsNeeds(text);
  if (!items.length) return 0;
  let h = 18 + 26; // margin-top + field label
  items.forEach(it => { h += 7 + estimateWrapHeight(it.body, 21, w - 31, 1.3); });
  return h;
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
// typed name — the three are mutually exclusive (starterKind).
function slotTopInfo(th, entry, groupState, players) {
  if (!entry) return null;
  if (entry.starterKind === 'target' && entry.starterTargetIdx != null) {
    const b = groupState.targetBullets[entry.starterTargetIdx];
    if (b && b.name) return { text: `#${entry.starterTargetIdx + 1} ${b.name}`, color: priorityColor(b.importance) };
  } else if (entry.starterKind === 'player' && entry.starterKey) {
    const p = players.find(x => playerKey(x) === entry.starterKey);
    if (p) return { text: p.name, color: th.text };
  } else if (entry.starterKind === 'text' && (entry.starterText || '').trim()) {
    return { text: entry.starterText.trim(), color: th.text };
  }
  return null;
}
// A slot's depth name: an existing squad player OR any typed name.
function slotBottomInfo(entry, players) {
  if (!entry) return null;
  if (entry.depthKind === 'text' && (entry.depthText || '').trim()) return { text: entry.depthText.trim() };
  if (entry.depthKey) {
    const p = players.find(x => playerKey(x) === entry.depthKey);
    if (p) return { text: p.name };
  }
  return null;
}
const DEPTH_TOP_FONT_MAX = 19, DEPTH_TOP_FONT_MIN = 14, DEPTH_TOP_LINE_H = 1.2;
const DEPTH_BOTTOM_FONT_MAX = 16, DEPTH_BOTTOM_FONT_MIN = 12, DEPTH_BOTTOM_LINE_H = 1.18;
const DEPTH_TOP_PAD = 22, DEPTH_BADGE_H = 22, DEPTH_TOP_MARGIN = 12, DEPTH_BOTTOM_MARGIN = 4, DEPTH_BOTTOM_RESERVE = 26, DEPTH_CARD_MIN_H = 150;
// All top-row names share one font size (the largest that keeps every slot's
// text to at most 2 lines), and all depth names share one smaller size —
// never one slot shrinking independently of its neighbours. Also returns the
// card's own content height so the outline can grow to fit instead of ever
// clipping or overlapping the decorative penalty-box line at its foot.
// Per-char width ratios for estimateLines, calibrated heavier than the
// generic 0.56 default — these lines render font-weight 800/600, which
// measurably runs wider per character than the plain body text 0.56 was
// calibrated for (see statusTextHtml's own note on bold caps). Using the
// plain default here under-counted real wrapped lines on long typed names,
// sizing the card a line short and letting the depth name overlap the
// decorative box beneath it — erring wide instead means the estimate can
// only ever ask for MORE room than needed, never less.
const DEPTH_TOP_CHAR_W = 0.64, DEPTH_BOTTOM_CHAR_W = 0.6;
function depthLayoutFor(innerW, shape, groupState, players, th) {
  const slots = shape.slots.map((label, i) => groupState.depthSlots[i]);
  const tops = slots.map(entry => slotTopInfo(th, entry, groupState, players));
  const bottoms = slots.map(entry => slotBottomInfo(entry, players));
  const fitUniform = (infos, maxFsz, minFsz, charW) => {
    for (let fsz = maxFsz; fsz >= minFsz; fsz--) {
      if (infos.every(info => !info || estimateLines(info.text, fsz, innerW, charW) <= 2)) return fsz;
    }
    return minFsz;
  };
  const topFsz = fitUniform(tops, DEPTH_TOP_FONT_MAX, DEPTH_TOP_FONT_MIN, DEPTH_TOP_CHAR_W);
  const bottomFsz = fitUniform(bottoms, DEPTH_BOTTOM_FONT_MAX, DEPTH_BOTTOM_FONT_MIN, DEPTH_BOTTOM_CHAR_W);
  // Not capped at 2 — an unusually long typed name that still doesn't fit
  // two lines even at the floor font grows the card another line rather
  // than ever being silently clipped.
  const topLines = Math.max(1, ...tops.map(info => info ? estimateLines(info.text, topFsz, innerW, DEPTH_TOP_CHAR_W) : 1));
  const bottomLines = Math.max(1, ...bottoms.map(info => info ? estimateLines(info.text, bottomFsz, innerW, DEPTH_BOTTOM_CHAR_W) : 1));
  const hasTop = tops.some(Boolean), hasBottom = bottoms.some(Boolean);
  const topBlockH = hasTop ? DEPTH_TOP_MARGIN + topLines * Math.ceil(topFsz * DEPTH_TOP_LINE_H) : 0;
  const bottomBlockH = hasBottom ? DEPTH_BOTTOM_MARGIN + bottomLines * Math.ceil(bottomFsz * DEPTH_BOTTOM_LINE_H) : 0;
  const cardH = Math.max(DEPTH_CARD_MIN_H, DEPTH_TOP_PAD + DEPTH_BADGE_H + topBlockH + bottomBlockH + DEPTH_BOTTOM_RESERVE);
  return { tops, bottoms, topFsz, bottomFsz, cardH };
}
// Slot content only — no card border (the mockup's "no boxes around slots"):
// a small grey position badge, a bold starter name/typed name/target profile
// line, and a smaller grey depth name underneath — sized uniformly across
// every slot in the shape (depthLayoutFor), wrapping (normally to 2 lines,
// more only if an unusually long typed name needs it) rather than ever
// being cut off.
function depthSlotCardHtml(w, th, slotLabel, top, bottom, topFsz, bottomFsz) {
  const innerW = Math.max(40, w - 20);
  // No line-clamp: depthLayoutFor already sized the card to whatever number
  // of lines this text actually needs, so it wraps in full rather than ever
  // being visually truncated.
  const wrapStyle = '';
  const badge = `<span style="display:inline-block;padding:3px 11px;border-radius:6px;background:${th.panelBorder};
      color:${th.textDim};font-size:15px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;">${esc(slotLabel)}</span>`;
  const topHtml = top
    ? `<div style="margin-top:${DEPTH_TOP_MARGIN}px;font-size:${topFsz}px;font-weight:800;color:${top.color};line-height:${DEPTH_TOP_LINE_H};${wrapStyle}">${esc(top.text)}</div>` : '';
  const bottomHtml = bottom
    ? `<div style="margin-top:${DEPTH_BOTTOM_MARGIN}px;font-size:${bottomFsz}px;font-weight:600;color:${th.textFaint};line-height:${DEPTH_BOTTOM_LINE_H};${wrapStyle}">${esc(bottom.text)}</div>` : '';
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
function depthSlotsRowHtml(w, th, shape, groupState, players) {
  const slots = shape.slots;
  const gap = 16;
  const slotW = Math.floor((w - gap * (slots.length - 1)) / slots.length);
  const layout = depthLayoutFor(slotW, shape, groupState, players, th);
  const cards = slots.map((label, i) => `<div style="width:${slotW}px;">${depthSlotCardHtml(slotW, th, label, layout.tops[i], layout.bottoms[i], layout.topFsz, layout.bottomFsz)}</div>`).join(`<div style="width:${gap}px;flex-shrink:0;"></div>`);
  const boxW = Math.round(w * 0.32);
  return `<div style="position:relative;width:${w}px;height:${layout.cardH}px;box-sizing:border-box;
              border:1px solid ${th.panelBorder};border-radius:14px;padding:${DEPTH_TOP_PAD}px 16px 0;overflow:hidden;">
      <div style="display:flex;">${cards}</div>
      <div style="position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:${boxW}px;height:20px;
                  border:1px solid ${th.panelBorder};border-bottom:none;border-radius:6px 6px 0 0;"></div>
    </div>`;
}
// Height estimate for the right-panel layout budget (paragraphFitFont) —
// must use the exact same depthLayoutFor the renderer does, so the budget
// can never disagree with what actually draws.
function depthBlockHeightFor(w, shape, groupState, players) {
  if (!shape) return 0;
  const gap = 16;
  const slotW = Math.floor((w - gap * (shape.slots.length - 1)) / shape.slots.length);
  const cardH = depthLayoutFor(slotW, shape, groupState, players, THEMES.dark).cardH;
  return 26 + 26 + 14 + cardH; // margin-top + header label + margin + card
}

// ─── Right panel fit budget ─────────────────────────────────────────────────
// This page must always fit the fixed 1920×1080 canvas, and the depth slice
// at the bottom must never be the thing that gives: everything ABOVE it
// (heading/headline/target profiles) is treated as a fixed, reserved cost,
// the depth slice itself is a fixed, reserved cost, and the one genuinely
// variable-length field — the typed paragraph — gets whatever's left, with
// its own font shrinking (24px down to a floor of 18px) to make that work.
// Heights below are estimates (character-count word-wrap, the same approach
// the rest of this codebase already uses for pagination — e.g.
// recruitmentShared.js's targetListRowHeight — rather than a live DOM
// measurement mid-export), deliberately generous for every block EXCEPT the
// paragraph, so the one thing the estimate might get wrong errs toward
// shrinking the paragraph sooner, never toward letting it overflow into the
// depth slice. The paragraph's own container also gets a hard CSS
// max-height+overflow:hidden as a second, unconditional guarantee.
const PARA_FONT_MAX = 24, PARA_FONT_MIN = 18;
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
function targetProfilesHeight(w, bullets) {
  const active = (bullets || []).filter(b => b && (b.name || '').trim());
  if (!active.length) return 26 + 10 + 29; // field label + "None added" line
  let h = 26; // field label line
  active.forEach(b => {
    h += 16 + 35; // margin-top + #n/name/chip header line
    if (b.attributes) h += 6 + estimateWrapHeight(b.attributes, 22, w, 1.3);
    const details = [b.ageRange, b.budget].filter(Boolean).join(' · ');
    if (details) h += 3 + 27;
  });
  return h;
}
// Returns the font size (24..18) the paragraph should render at, how tall
// its reserved box is, and whether it still doesn't fit even at the floor
// (the signal the editor uses to show its "trim it" warning). `shape`/
// `players` let the depth slice's own (now dynamic, not fixed-height) size
// feed into the same budget the paragraph shrinks around.
function paragraphFitFont(w, availH, groupState, shape, players) {
  const headingH = 46;
  const headlineH = (groupState.verdictHeadline || '').trim()
    ? 18 + estimateWrapHeight(groupState.verdictHeadline, 34, w, 1.25) : 0;
  const tpH = 24 + targetProfilesHeight(w, groupState.targetBullets);
  const snH = strengthsNeedsHeight(w, groupState.strengthsNeeds);
  const depthH = shape ? depthBlockHeightFor(w, shape, groupState, players || []) : 0;
  const reserved = headingH + headlineH + tpH + snH + depthH;
  const text = (groupState.paragraph || '').trim();
  const budget = Math.max(0, availH - reserved - (text ? 14 : 0));
  if (!text) return { fontSize: PARA_FONT_MAX, fits: true, budget };
  // Snap the box to a whole number of lines at whichever font size is used,
  // so a clip (when even the floor size doesn't fit) lands on a line break
  // rather than slicing through the middle of a line of text.
  const snap = (fs) => Math.floor(budget / (fs * 1.4)) * (fs * 1.4);
  for (let fs = PARA_FONT_MAX; fs >= PARA_FONT_MIN; fs--) {
    if (estimateWrapHeight(text, fs, w) <= budget) return { fontSize: fs, fits: true, budget: snap(fs) };
  }
  return { fontSize: PARA_FONT_MIN, fits: false, budget: snap(PARA_FONT_MIN) };
}

function monthViewHtml(w, availH, th, groupState, team, players, group) {
  const heading = groupState.viewHeading || 'Summer View';
  const activeShape = shapeFor(group, groupState.depthShape);
  const { fontSize: paraFsz, budget: paraBudget } = paragraphFitFont(w, availH, groupState, activeShape, players);
  return `<div style="width:${w}px;box-sizing:border-box;">
      <div style="font-size:38px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;color:${th.accent};">${esc(heading)}</div>
      ${groupState.verdictHeadline ? `<div style="margin-top:18px;font-size:34px;font-weight:800;color:${th.text};line-height:1.25;">${mdBold(groupState.verdictHeadline)}</div>` : ''}
      ${groupState.paragraph ? `<div style="margin-top:14px;max-height:${paraBudget}px;overflow:hidden;font-size:${paraFsz}px;color:${th.textDim};line-height:1.4;">${mdBold(groupState.paragraph)}</div>` : ''}
      ${strengthsNeedsHtml(th, groupState.strengthsNeeds, w)}
      <div style="margin-top:24px;">${targetProfileHtml(th, groupState.targetBullets)}</div>
      ${activeShape ? `<div style="margin-top:26px;">
        ${depthHeaderHtml(th, resolveDepthHeading(groupState, team))}
        <div style="margin-top:14px;">${depthSlotsRowHtml(w, th, activeShape, groupState, players)}</div>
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

export function buildPositionReviewElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, list, photoOverrides, players } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const group = overlay.activeGroup;
  const groupState = overlay.groups[group];
  const headerHtml = overlay.headerColor === 'none' ? '' : pageHeaderHtml(team, th, overlay.headerColor, GROUP_TITLES[group]);
  const L = computeLayout(overlay.headerColor);

  const seasonRanks = buildSeasonRanks(players, team.season);
  const alsoCoverKeys = groupState.alsoCover || [];
  const alsoCoverH = alsoCoverKeys.length ? 44 : 0;
  // Shifted down by PANEL_PAD_Y so "Current options" sits on the exact same
  // top line as the right panel's own heading (which starts PANEL_PAD_Y
  // below the panel's border, its own CSS padding-top).
  const optsTop = L.bodyTop + PANEL_PAD_Y;
  const optsH = (L.bodyH - PANEL_PAD_Y) - alsoCoverH;
  const opts1 = currentOptionsHtml(L.leftW, optsH, th, team, list, groupState, photoOverrides, overlay.statusLabels, players, seasonRanks, group);
  const alsoCoverHtml = alsoCoverLineHtml(th, alsoCoverKeys, players);

  // Optional small eyebrow line above the pink page title — only meaningful
  // when there's a title to sit above (a header is actually showing).
  const eyebrow = (groupState.eyebrow || '').trim();
  const eyebrowHtml = (eyebrow && !L.noHeader)
    ? `<div style="position:absolute;left:${MARGIN_X}px;top:12px;font-size:14px;font-weight:800;letter-spacing:.08em;
          text-transform:uppercase;color:${th.textFaint};z-index:31;">${esc(eyebrow)}</div>` : '';

  // Tiny "Data: ..." footer, bottom-left, defaulting ON (opt-out, not opt-in) — no date.
  const showFooter = overlay.showFooter !== false;
  const footerHtml = showFooter
    ? `<div style="position:absolute;left:${MARGIN_X}px;bottom:14px;font-size:14px;color:${th.textFaint};">Data: Wyscout · Scout Index</div>` : '';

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
      <div style="position:absolute;left:${MARGIN_X}px;top:${optsTop}px;width:${L.leftW}px;height:${optsH}px;">
        ${opts1.html}
        ${alsoCoverHtml ? `<div style="position:absolute;left:4px;top:${optsH + 10}px;width:${L.leftW}px;">${alsoCoverHtml}</div>` : ''}
      </div>
      <div style="position:absolute;left:${MARGIN_X + L.leftW + L.colGap}px;top:${L.bodyTop}px;width:${L.rightW}px;height:${L.bodyH}px;
                  border:1px solid ${th.panelBorder};border-radius:12px;background:${th.panelBg};box-sizing:border-box;padding:${PANEL_PAD_Y}px ${PANEL_PAD_X}px;overflow:hidden;">
        ${monthViewHtml(L.rightInnerW, L.rightInnerH, th, groupState, team, players, group)}
      </div>
      ${footerHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function PositionReview({ players, allTeams: allTeamsProp, initialTeam = null, onClose, onBack }) {
  const isMobile = useIsMobile();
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
  const [photoOverrides] = useState({});
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);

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
  const paragraphFit = useMemo(() => {
    const L = computeLayout(overlay.headerColor);
    return paragraphFitFont(L.rightInnerW, L.rightInnerH, groupState, activeShape, players);
  }, [overlay.headerColor, groupState, activeShape, players]);
  // Same "will it fit" question for the left column's full-row-width notes,
  // mirroring what currentOptionsHtml itself will compute at export time —
  // the editor's warning must never disagree with what actually renders.
  const rowFit = useMemo(() => {
    const L = computeLayout(overlay.headerColor);
    const shown = list.slice(0, DISPLAY_CAP);
    const alsoCoverH = (groupState.alsoCover || []).length ? 44 : 0;
    const optsH = (L.bodyH - PANEL_PAD_Y) - alsoCoverH;
    const dims = { ...ROW_DIMS, nameW: nameWFor(L.leftW, ROW_DIMS) };
    const { statusX } = colOffsets(dims);
    const noteW = statusX + dims.statusW - (dims.barW + dims.barGap + dims.photoD + dims.photoGap);
    const availH = Math.max(0, optsH - 54 - 36);
    return computeRowPlan(shown, groupState, noteW, availH).fits;
  }, [overlay.headerColor, list, groupState]);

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
    const keys = groupState.alsoCover || [];
    if (keys.includes(playerKey(p))) return;
    patchGroup(activeGroup, { alsoCover: [...keys, playerKey(p)] });
  };
  const removeAlsoCover = (key) => patchGroup(activeGroup, { alsoCover: (groupState.alsoCover || []).filter(k => k !== key) });

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const shown = list.slice(0, DISPLAY_CAP);
      const alsoCoverPlayers = (groupState.alsoCover || []).map(k => players.find(p => playerKey(p) === k)).filter(Boolean);
      const depthPlayers = groupState.depthSlots.flatMap(s => [s.starterKey, s.depthKey]).filter(Boolean)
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
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#8b98ad', cursor: 'pointer' }}>
                <input type="checkbox" checked={overlay.showFooter !== false}
                  onChange={e => setOverlay(o => ({ ...o, showFooter: e.target.checked }))} />
                Footer: "Data: Wyscout · Scout Index"
              </label>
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
              {!rowFit && <div style={{ ...UI.note, color: '#f87171' }}>Some notes won't fully fit even at the smallest export font — trim them.</div>}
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
                    <textarea value={override.note || ''} onChange={e => setPlayerOverride(p, { note: e.target.value })} rows={2}
                      placeholder="Note (spans the full row, wraps up to 3 lines)…" style={{ ...UI.input, marginTop: 4, padding: '3px 6px', fontSize: 10.5, resize: 'vertical', fontFamily: 'inherit' }} />
                  </div>
                );
              })}
              <PlayerAdder players={players} excludeKeys={effectiveOrder} onAdd={addToList} placeholder="+ add any player…" />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Can also cover (any position — shown as a subtle line under the list)</label>
              {(groupState.alsoCover || []).map(key => {
                const p = players.find(x => playerKey(x) === key);
                if (!p) return null;
                return (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '3px 0' }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name} <span style={{ color: '#55617a' }}>({canon(posTok(p))})</span>
                    </span>
                    <button onClick={() => removeAlsoCover(key)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 13, cursor: 'pointer' }}>×</button>
                  </div>
                );
              })}
              <PlayerAdder players={players} excludeKeys={groupState.alsoCover || []} onAdd={addAlsoCover} placeholder="+ add a player who can cover here…" />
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
              <label style={UI.label}>Strengths / Needs (optional — one per line; hidden if empty)</label>
              <textarea style={{ ...UI.input, minHeight: 72, resize: 'vertical', fontFamily: 'inherit' }}
                value={groupState.strengthsNeeds} onChange={e => patchGroup(activeGroup, { strengthsNeeds: e.target.value })}
                placeholder={'+ Ball progression\n− Recovery pace\n− Aerial dominance'} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Target profiles — up to 3 (#1, #2, #3)</label>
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
              <label style={UI.label}>Depth section — up to 3 slots</label>
              <input style={{ ...UI.input, marginBottom: 8 }} value={groupState.depthHeadingOverride || ''}
                onChange={e => patchGroup(activeGroup, { depthHeadingOverride: e.target.value })}
                placeholder={`Heading, default: ${nextSeasonLabel(team)} DEPTH`} />
              {shapesForGroup.length > 1 && (
                <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                  {shapesForGroup.map(s => (
                    <button key={s.key} onClick={() => setDepthShape(s.key)}
                      style={{ flex: 1, padding: '5px 0', borderRadius: 5, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                               border: `1px solid ${groupState.depthShape === s.key ? '#3b7de8' : '#1e2d45'}`,
                               background: groupState.depthShape === s.key ? '#0e2040' : 'transparent',
                               color: groupState.depthShape === s.key ? '#93c5fd' : '#8b98ad' }}>{s.label}</button>
                  ))}
                </div>
              )}
              {activeShape && activeShape.slots.map((slotLabel, i) => {
                const entry = groupState.depthSlots[i] || emptySlot();
                const starterValue = entry.starterKind === 'target' ? `t:${entry.starterTargetIdx}` : entry.starterKind === 'player' ? `p:${entry.starterKey}` : '';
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
                    <input style={{ ...UI.input, fontSize: 10.5, marginBottom: 4 }}
                      value={entry.starterKind === 'text' ? (entry.starterText || '') : ''}
                      onChange={e => {
                        const v = e.target.value;
                        if (v) patchSlot(i, { starterKind: 'text', starterText: v, starterKey: null, starterTargetIdx: null });
                        else patchSlot(i, { starterKind: null, starterText: '' });
                      }}
                      placeholder="…or type any name" />
                    <select style={{ ...UI.select, fontSize: 10.5, marginBottom: 4 }}
                      value={entry.depthKind === 'player' ? (entry.depthKey || '') : ''}
                      onChange={e => {
                        const v = e.target.value;
                        if (v) patchSlot(i, { depthKind: 'player', depthKey: v, depthText: '' });
                        else patchSlot(i, { depthKind: null, depthKey: null });
                      }}>
                      <option value="">Depth — none</option>
                      {list.map(p => <option key={playerKey(p)} value={playerKey(p)}>{p.name}</option>)}
                    </select>
                    <input style={{ ...UI.input, fontSize: 10.5 }}
                      value={entry.depthKind === 'text' ? (entry.depthText || '') : ''}
                      onChange={e => {
                        const v = e.target.value;
                        if (v) patchSlot(i, { depthKind: 'text', depthText: v, depthKey: null });
                        else patchSlot(i, { depthKind: null, depthText: '' });
                      }}
                      placeholder="…or type any name" />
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
