// SquadDepth.js — Team page "Squad Depth" sheet + "Best XI" mode (Phase C).
//
// Matches the Squad Depth Streamlit app (OneDrive\Documents\GitHub\Depth-Chart
// \app.py): same FORMATIONS table and auto-fill-by-position-with-depth-order
// engine (both already ported to this app as TeamReport.js's buildXI/FORMATIONS
// for the Team Report XI panel — reused here rather than duplicated), same
// move/reorder + add-any-player/typed-name + remove editor (TeamReport.js's
// XiSlotEditor, likewise reused as-is), and the same colour-cue priority order
// minus ESC (Pitch.js's depthPlayerColor — youth grey > on-loan green >
// contract-year red/amber > white; ESC blue was dropped per spec, not ported).
// Two of the Streamlit app's remaining cues have no equivalent field in this
// app's player data ("loaned out", a dedicated youth flag) — documented in
// Pitch.js rather than silently dropped.
//
// Deliberate departure from the Streamlit app: that app lets you drag players
// directly on the pitch graphic. This app's export tools (Team Report, Next
// Move Sheet) all use a sidebar list-editor + a PNG you only see once you
// export, with no live on-canvas preview — so Squad Depth follows that same,
// already-proven convention (reusing XiSlotEditor verbatim) rather than
// building a new drag-and-drop canvas just for this one sheet.
import React, { useState, useMemo, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueFlag, leagueLogo, leagueDisplayName } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import {
  preloadImages, setSharedImageMap, XiSlotEditor, UI, esc, contractLeft, usePhotoOverrides,
} from './TeamReport';
import {
  FORMATIONS, buildXI, faceImage, FACE_BG, SILHOUETTE, gradeColor, allToks, playerKey,
  depthPlayerColor, DEPTH_COLOR_LEGEND, slotRoleScore, STATUS_COLOR, STATUS_LABELS,
  CANVA_W, CANVA_H, CPX, CPY, CPW, CPH, landscapePitchHtml, canvaSlotPx, canvaBadgeHtml,
  portraitPitchHtml, portraitBadgeHtml, portraitSlotPct, PORTRAIT_EDGE_MAXW, headerInkFor,
  HEADER_COLOR_PRESETS,
} from './Pitch';
import { THEMES } from './NextMoveSheet';
import { usePlayerOverrides, withPlayerOverrides } from './recruitmentShared';
import { physicalFor, physicalGrade } from './physicalConfig';
import { ALL_SEASONS } from './constants';

const W = CANVA_W, H = CANVA_H;
const PORT_W = 1080, PORT_MARGIN_X = 48;
const FORMATION_NAMES = Object.keys(FORMATIONS);

export function squadFor(players, team) {
  const norm = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();
  return (players || []).filter(p =>
    String(p.team).toLowerCase() === String(team.team).toLowerCase() &&
    norm(p.league) === norm(team.league));
}

// Item 3: squadFor's team/league match alone has no idea WHEN a player was
// there — a player whose top-level p.team field is stale (left the club,
// retired) still passed it, which is why a departed player could show up on
// the auto-filled depth chart just because his last-known club happens to be
// this one. The real answer is in allSeasonsSummary (one row per season
// actually played, {s, team, mins}): keep a squadFor() candidate only if he
// has a row at THIS club in team.season (the club's own latest season,
// "last 2 seasons" widens that to team.season + the one before it in
// ALL_SEASONS). Accepts either season label form a row might use ('2026-27'
// vs '2026'), same trick seasonMinutes() uses. Fails OPEN (keeps the player)
// when there's no season history to check at all — a Lite-tier player with
// no allSeasonsSummary shouldn't vanish from the roster for lack of data,
// and neither should the whole squad if team.season itself is unset.
const altSeasonForm = (s) => {
  const str = String(s);
  return str.includes('-') ? String(Number(str.slice(0, 4)) + 1) : str;
};
export function currentSquadFor(players, team, includeLastTwoSeasons = false) {
  const raw = squadFor(players, team);
  if (!team.season) return raw;
  const idx = ALL_SEASONS.indexOf(team.season);
  const baseList = idx === -1 ? [team.season] : ALL_SEASONS.slice(idx, includeLastTwoSeasons ? idx + 2 : idx + 1);
  const seasons = new Set();
  baseList.forEach(s => { seasons.add(String(s)); seasons.add(altSeasonForm(s)); });
  const teamLc = String(team.team).trim().toLowerCase();
  return raw.filter(p => {
    const rows = Array.isArray(p.allSeasonsSummary) ? p.allSeasonsSummary : [];
    if (!rows.length) return true;
    return rows.some(r => r && seasons.has(String(r.s)) && String(r.team || '').trim().toLowerCase() === teamLc);
  });
}

// Item 5: the "⚡" athletic-grade icon. Simplified on purpose — this reads
// physical.json's own precomputed Own-league/Percentile grade (physicalGrade's
// defaults), not whatever benchmark scope/metric mode the main table's
// sidebar happens to have selected elsewhere in the app (that machinery is
// built out of App.js component state — live pools, benchmark leagues — that
// a plain export-builder function has no reach into). This is also the
// table's own default, so it's the number most people would see first anyway.
function athleticGradeFor(p, physicalData) {
  if (!physicalData || !p) return null;
  for (const s of ALL_SEASONS) {
    const rec = physicalFor(physicalData, p.id, s);
    if (rec) return physicalGrade(rec);
  }
  return null;
}

function imageUrlsFor(team, shown) {
  const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
  for (const p of shown) {
    urls.push(photoUrl(p.name, p.team));
    if (p && p.league) urls.push(leagueFlag(p.league));
  }
  return [...new Set(urls.filter(u => u && !String(u).startsWith('data:')))];
}

// ─── PNG export template ────────────────────────────────────────────────────
// Landscape pitch (GK left → ST right), ported 1:1 from the Streamlit depth-
// chart app's "Canva" 1920×1080 mode (Pitch.js's landscapePitchHtml/
// canvaSlotPx/canvaBadgeHtml/canvaLegendBarHtml) — same pitch SVG, same slot-
// label badge, same top legend strip. Depth mode matches that app exactly:
// no photos, just the badge and name rows coloured by contract status. Best
// XI is this app's own addition (the Streamlit app has no photo mode to port
// from) — it reuses the identical corrected pitch/slot math so its formation
// coordinates, proportions and edge-clamping are the same ones proven here,
// which is also what fixes the old vertical layout's GK-clipping/overlap bugs.

// Depth mode: text-only node, 1:1 with the Streamlit app's player row
// (name + contract suffix, bold/larger for the starter, dimmer for depth).
// Streamlit's own depthShown is small in practice; this app's slider goes up
// to 6, so rows past the starter are sized down a touch from the literal
// 29px/20px the Streamlit app uses, to keep a full slot legible — a
// deliberate, documented departure, not a silent guess.
// Contract years render as a small rounded pill (status colour, faded fill)
// trailing the name — not "+2" glued straight onto it as plain text — so the
// name itself stays the dominant, clean element of the row. The multi-
// position marker stays a plain superscript "*" right after the name (its
// meaning is spelled out once, in the bottom legend, not per-row).
function contractPillHtml(p, season, col, fsz) {
  const yr = contractLeft(p, season);
  const label = (p._statusOverride === 'loan' || p.onLoan) ? 'Loan' : yr;
  if (!label) return '';
  const pillFsz = Math.max(11, Math.round(fsz * 0.47));
  return `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:9px;
              background:${col}2b;color:${col};font-size:${pillFsz}px;font-weight:800;
              vertical-align:middle;position:relative;top:-${Math.round(fsz * 0.18)}px;white-space:nowrap;">${esc(label)}</span>`;
}
// Shared by both orientations: the starter + depth name stack for one slot.
// bigFsz/smallFsz are the starter / depth-row font sizes (equal when
// sameSize is on); only the sizing scale differs between landscape and
// portrait, never the row logic itself (colour, * suffix, contract pill).
function depthRowsHtml(list, season, sameSize, bigFsz, smallFsz, rowGap = 9, allWhite = false) {
  let rows = '';
  list.forEach((p, i) => {
    const col = depthPlayerColor(p, season, allWhite);
    const multi = allToks(p.position || '').length >= 4;
    const fw = i === 0 ? '700' : '400';
    const fsz = (i === 0 || sameSize) ? bigFsz : smallFsz;
    const mt = i === 0 ? '' : `margin-top:${rowGap}px;`;
    const typed = p._typed ? 'font-style:italic;opacity:.82;' : '';
    const star = multi ? `<span style="font-size:${Math.round(fsz * 0.55)}px;opacity:.7;">&thinsp;*</span>` : '';
    const pill = contractPillHtml(p, season, col, fsz);
    rows += `<div style="color:${col};font-size:${fsz}px;line-height:1.4;font-weight:${fw};${mt}${typed}
                white-space:nowrap;text-shadow:0 0 6px rgba(0,0,0,1);">${esc(p.name)}${star}${pill}</div>`;
  });
  if (!rows) rows = `<div style="color:#4b5563;font-size:${smallFsz}px;">&#8212;</div>`;
  return rows;
}
function depthNodeHtml(slot, starter, depth, season, depthShown, sameSize, allWhite) {
  const { x, y, transform, align } = canvaSlotPx(slot.x, slot.y, slot.id);
  const list = [starter, ...(depth || [])].filter(Boolean).slice(0, 1 + depthShown);
  const rows = depthRowsHtml(list, season, sameSize, 32, 21, 9, allWhite);
  return `<div style="position:absolute;left:${x}px;top:${y}px;transform:${transform};
              text-align:${align};z-index:10;">${canvaBadgeHtml(slot.label)}<div>${rows}</div></div>`;
}
// Portrait depth node: same per-slot name stack, repositioned as left/top %
// within the vertical pitch box (portraitSlotPct/portraitPitchHtml) instead
// of canvaSlotPx's landscape pixel math, with app.py's portrait badge style
// (portraitBadgeHtml) and its font-size ratio scaled up for this box's own
// resolution (badge 15 / name 14 / — in app.py's 700px-wide canvas — scaled
// ~1.42x to this box's ~984px-wide pitch: badge 21 / starter name 20).
function portraitDepthNodeHtml(slot, starter, depth, season, depthShown, sameSize, allWhite) {
  const { leftPct, topPct } = portraitSlotPct(slot.x, slot.y);
  const isEdge = slot.x < 20 || slot.x > 80;
  const list = [starter, ...(depth || [])].filter(Boolean).slice(0, 1 + depthShown);
  const rows = depthRowsHtml(list, season, sameSize, 20, 14, 6, allWhite);
  const maxw = isEdge ? `max-width:${PORTRAIT_EDGE_MAXW}px;` : '';
  return `<div style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translate(-50%,-50%);
              text-align:center;z-index:10;${maxw}">${portraitBadgeHtml(slot.label)}<div>${rows}</div></div>`;
}

// Item 5: the role label the player's own profile would show — unlike the
// shared bestRole() (TeamReport.js, re-exported via Pitch.js), which strips
// the trailing position token because its own callers already show the
// position some other way, this sheet's whole point is a standalone card
// where that suffix IS the position context, so it has to stay (spec's own
// example is "Ball Carrier ATT", not "Ball Carrier"). topRoleScores backs
// the "Top 3 role scores" option below it.
const POS_SUFFIX_RE = /\s+(GK|CB|FB|RB|LB|DM|CM|AM|RW|LW|ST|CF|WNG|ATT)$/i;
function topRoleScores(p, n = 3) {
  const rs = p && p.roleCareerScores;
  if (!rs || typeof rs !== 'object') return [];
  return Object.keys(rs).map(k => ({ label: k, score: Number(rs[k]) }))
    .filter(r => !isNaN(r.score)).sort((a, b) => b.score - a.score).slice(0, n);
}
const bestRoleFull = (p) => (topRoleScores(p, 1)[0] || {}).label || '';

// Best XI: keeps photos, same pitch/slot math as depth mode but a fixed,
// always-centred card (a photo can't grow left/right the way a text row
// can) clamped inside the canvas so nothing clips at the edges. Shows which
// score it is ("Role score") rather than a bare number.
// Item 5 rework: no more colour-coded contract/youth rings around the photo
// (that cue stays Squad Depth-only) — every block gets the same neutral
// border and the same vertical stack (photo, name, role label, score), so
// blocks read as one consistent set rather than some players "flagged" and
// others not. scoreMode picks which number the block's score row is:
// 'career' (default, the same figure as the player's own profile) or 'role'
// (this slot's role score, the sheet's previous and only score). showAthletic
// adds a small "⚡" beside the name for outfield players (GK excluded — no
// athletic-grade field is computed for keepers) graded >=75. topRoles swaps
// the single role line for a compact 3-across row of the player's best roles
// (full label + score each), a denser alternative rather than an addition —
// the single score below still shows either way, so there's always exactly
// one "headline" number per card regardless of which role display is on.
function bestXiBlockHtml(slot, starter, { th, face, nameSz, roleSz, scoreSz, scoreMode, showAthletic, physicalData, photoOverrides, topRoles }) {
  const img = starter ? faceImage(starter, photoOverrides) : '';
  const sc = !starter ? null : scoreMode === 'role' ? slotRoleScore(starter, slot.label) : starter.careerScore;
  const grade = (starter && showAthletic && slot.label !== 'GK') ? athleticGradeFor(starter, physicalData) : null;
  const boltHtml = (grade != null && grade >= 75) ? ' ⚡' : '';

  const faceHtml = starter
    ? `<div style="width:${face}px;height:${face}px;margin:0 auto;border-radius:50%;background-color:${FACE_BG};
                   background-image:url('${img || SILHOUETTE}');background-size:cover;background-position:center top;
                   background-repeat:no-repeat;border:2.5px solid rgba(190,203,224,0.38);"></div>`
    : `<div style="width:${face}px;height:${face}px;margin:0 auto;border-radius:50%;background:rgba(255,255,255,0.05);
                   border:1.5px dashed rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;
                   font-size:${Math.round(face * 0.11)}px;font-weight:700;color:#5b6578;">${slot.label}</div>`;

  const nameHtml = `<div style="font-size:${nameSz}px;font-weight:800;color:${th.text};margin-top:${Math.round(face * (topRoles ? 0.06 : 0.09))}px;
      text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${starter ? esc(starter.name) + boltHtml : '—'}</div>`;

  let roleHtml;
  if (starter && topRoles) {
    // Three short, stacked rows rather than one packed horizontal line —
    // role names vary a lot in length, and a single row either truncates
    // unpredictably or forces a tiny unreadable font to fit every player.
    // Stripped of the position suffix here (unlike the single-role line
    // below): with three on show at once the suffix is mostly repetition,
    // not new information, and dropping it buys back width for the name.
    const roles = topRoleScores(starter, 3);
    const rowSz = Math.round(roleSz * 0.62);
    const rows = (roles.length ? roles : [{ label: slot.label, score: null }]).map(r =>
      `<div style="display:flex;justify-content:space-between;gap:8px;font-size:${rowSz}px;line-height:1.05;">
         <span style="color:${th.text};font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.label.replace(POS_SUFFIX_RE, ''))}</span>
         ${r.score == null ? '' : `<span style="color:${th.textFaint};font-weight:700;flex-shrink:0;">${Math.round(r.score)}</span>`}
       </div>`).join('');
    roleHtml = `<div style="margin-top:1px;padding:0 6px;">${rows}</div>`;
  } else {
    roleHtml = `<div style="font-size:${roleSz}px;font-weight:700;color:${th.text};text-align:center;margin-top:3px;
        white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${starter ? esc(bestRoleFull(starter) || slot.label) : ''}</div>`;
  }

  const scoreCaptionHtml = (sc == null) ? '' : `<div style="font-size:${Math.round(scoreSz * 0.34)}px;font-weight:700;letter-spacing:.06em;
      text-transform:uppercase;color:${th.textFaint};text-align:center;margin-top:${Math.round(face * (topRoles ? 0.05 : 0.10))}px;">${scoreMode === 'role' ? 'Role score' : 'Career score'}</div>`;
  const scoreHtml = (sc == null) ? '' : `<div style="font-size:${scoreSz}px;font-weight:800;color:${gradeColor(sc)};
      line-height:1;text-align:center;margin-top:3px;">${Math.round(sc)}</div>`;

  return `${faceHtml}${nameHtml}${roleHtml}${scoreCaptionHtml}${scoreHtml}`;
}
function bestXiNodeHtml(slot, starter, th, photoOverrides, opts) {
  const { x, y } = canvaSlotPx(slot.x, slot.y, slot.id);
  const FACE = 124, CARD_W = 248;
  const left = Math.max(4, Math.min(W - CARD_W - 4, x - CARD_W / 2));
  const bottomReserve = opts && opts.topRoles ? 215 : 170;
  const top = Math.max(60, Math.min(H - FACE - bottomReserve, y - FACE / 2 - 26));
  const inner = bestXiBlockHtml(slot, starter, {
    th, face: FACE, nameSz: 19, roleSz: 14, scoreSz: 27, photoOverrides, ...opts,
  });
  return `<div style="position:absolute;left:${left}px;top:${top}px;width:${CARD_W}px;z-index:10;">${inner}</div>`;
}
// Portrait Best XI block — same vertical stack, repositioned as left/top %
// within the vertical pitch box like portraitDepthNodeHtml, at a size
// proportioned to this box's own (smaller) width.
function portraitBestXiNodeHtml(slot, starter, th, photoOverrides, opts) {
  const { leftPct, topPct } = portraitSlotPct(slot.x, slot.y);
  const FACE = 74, CARD_W = 168;
  const inner = bestXiBlockHtml(slot, starter, {
    th, face: FACE, nameSz: 13.5, roleSz: 10.5, scoreSz: 19, photoOverrides, ...opts,
  });
  return `<div style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translate(-50%,-50%);
              width:${CARD_W}px;z-index:10;">${inner}</div>`;
}

// ─── Header / footer bars (Item 4 redesign) ────────────────────────────────
// A real header, same convention as every other export in the app (crest +
// identity left, sheet title right) instead of the old single thin top strip
// that doubled as the legend. The colour legend now lives in its own bottom
// bar so the header can stay purely identity + title, matching how Next Move
// Sheet/QuickCard etc. separate "who/what this is" from "how to read it".
const SD_HDR_H = 150, SD_FOOT_H = 64, SD_GAP = 16;
// Portrait canvas (Item 4): reuses the same header/footer band heights as
// landscape, with a vertical pitch box of the app.py-matching 1:1.42 aspect
// ratio (984 x 1397 at this canvas's own width) sandwiched between them —
// same fixed-canvas-with-absolutely-positioned-regions approach as the
// landscape build, just transposed, rather than a free-flowing/measured
// layout (every region here stays position:absolute, so the container needs
// a real height up front, not an auto one).
const PORT_PITCH_W = PORT_W - 2 * PORT_MARGIN_X;
const PORT_PITCH_H = Math.round(PORT_PITCH_W * 1.42);
const PORT_H = SD_HDR_H + SD_GAP + PORT_PITCH_H + SD_GAP + SD_FOOT_H + 20;
function squadDepthHeaderHtml(team, mode, formation, th, width = W, headerColor = null) {
  const ink = headerInkFor(headerColor) || { bg: th.headerBg, border: th.headerBorder, text: th.text, textFaint: th.textFaint, accent: th.accent };
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league);
  const flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const title = mode === 'bestxi' ? 'Best XI' : 'Squad Depth';
  const crestSize = 98, crestTop = Math.round((SD_HDR_H - crestSize) / 2);
  const crestHtml = crestUrl
    ? `<img src="${esc(crestUrl)}" style="position:absolute;left:44px;top:${crestTop}px;width:${crestSize}px;height:${crestSize}px;object-fit:contain;" />`
    : '';
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:24px;height:24px;object-fit:contain;flex-shrink:0;"
         onerror="this.onerror=null;${flagUrl ? `this.src='${esc(flagUrl)}';this.style.objectFit='cover';this.style.borderRadius='2px';this.style.width='24px';this.style.height='16px';` : "this.style.opacity=0;"}" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:24px;height:16px;object-fit:cover;border-radius:2px;flex-shrink:0;" />` : '');
  const textLeft = crestUrl ? 44 + crestSize + 24 : 44;
  // Title label reserves ~210px on the right; team-name max-width is capped
  // to whatever's left so a narrower (portrait) header never overlaps it.
  const nameMaxW = Math.max(160, Math.min(900, width - textLeft - 210));
  return `<div style="position:absolute;top:0;left:0;width:${width}px;height:${SD_HDR_H}px;
              background:${ink.bg};border-bottom:1px solid ${ink.border};box-sizing:border-box;z-index:30;">
      ${crestHtml}
      <div style="position:absolute;left:${textLeft}px;top:26px;font-size:38px;font-weight:800;color:${ink.text};
                  white-space:nowrap;max-width:${nameMaxW}px;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.3px;">${esc(team.team)}</div>
      <div style="position:absolute;left:${textLeft}px;top:82px;display:flex;align-items:center;gap:9px;">
        ${badgeHtml}
        <span style="font-size:19px;color:${ink.text};font-weight:600;white-space:nowrap;">${leagueName}</span>
        ${team.season ? `<span style="font-size:15px;color:${ink.textFaint};">· ${esc(team.season)}</span>` : ''}
        <span style="font-size:15px;color:${ink.textFaint};">· ${esc(formation)}</span>
      </div>
      <div style="position:absolute;right:48px;top:0;height:${SD_HDR_H}px;display:flex;align-items:center;">
        <div style="font-size:30px;font-weight:800;color:${ink.accent};letter-spacing:.01em;white-space:nowrap;">${title}</div>
      </div>
    </div>`;
}
function squadDepthFooterHtml({ words, caption, marginX, th, width = W }) {
  const wordsHtml = (words || []).map(w =>
    `<span style="color:${w.color};font-weight:700;">${w.label}</span>`).join('&ensp;&ensp;');
  return `<div style="position:absolute;left:${marginX}px;width:${width - 2 * marginX}px;bottom:18px;height:28px;
              display:flex;justify-content:space-between;align-items:center;z-index:30;
              font-size:18px;color:${th.textFaint};letter-spacing:.02em;
              border-top:1px solid ${th.headerBorder};padding-top:14px;box-sizing:content-box;">
      <span>${wordsHtml}</span>
      <span>${esc(caption)}</span>
    </div>`;
}

export function buildSquadDepthElement(team, opts = {}) {
  const {
    squad = [], formation = '4-2-3-1', mode = 'depth', season = null,
    xiSlotLists = null, xiOverridePool = null, theme = 'dark', images = {},
    photoOverrides = {}, depthShown = 4, depthSameSize = false, orientation = 'landscape',
    bestXiScoreMode = 'career', bestXiShowAthletic = false, physicalData = null,
    headerColor = null, allWhite = false, bestXiTopRoles = false,
  } = opts;
  // Item 4: "No header" removes the whole identity bar, not just its colour —
  // the pitch grows to fill the space it leaves (a small top gap instead of
  // SD_HDR_H+SD_GAP), unlike the Key Targets board's header, which is only
  // ever a colour band behind a title bar that's always shown.
  const noHeader = headerColor === 'none';
  setSharedImageMap(images);
  const depthCount = mode === 'bestxi' ? 0 : Math.max(depthShown, 8);
  const xi = buildXI(formation, squad, depthCount, season, null, xiOverridePool, xiSlotLists);
  const th = THEMES[theme] || THEMES.dark;
  const isPortrait = orientation === 'portrait';
  const bestXiOpts = { scoreMode: bestXiScoreMode, showAthletic: bestXiShowAthletic, physicalData, topRoles: bestXiTopRoles };

  const legendWords = mode === 'bestxi' ? [] : DEPTH_COLOR_LEGEND;
  const caption = mode === 'bestxi'
    ? (bestXiScoreMode === 'role' ? 'Number = role score for the slot' : 'Number = career score') + (bestXiShowAthletic ? '  ·  ⚡ = athletic grade ≥ 75' : '')
    : 'Pill = yrs left on contract  ·  * = 4+ positions';

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';

  if (isPortrait) {
    const nodes = mode === 'bestxi'
      ? xi.map(({ slot, starter }) => portraitBestXiNodeHtml(slot, starter, th, photoOverrides, bestXiOpts)).join('')
      : xi.map(({ slot, starter, depth }) => portraitDepthNodeHtml(slot, starter, depth, season, depthShown, depthSameSize, allWhite)).join('');
    const pitchTop = noHeader ? SD_GAP : SD_HDR_H + SD_GAP;
    const portH = noHeader ? PORT_H - SD_HDR_H : PORT_H;
    container.innerHTML = `
      <div id="sd-root" style="width:${PORT_W}px;height:${portH}px;position:relative;overflow:hidden;
                  background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
        <style>${MONTSERRAT_EMBED_CSS}</style>
        ${noHeader ? '' : squadDepthHeaderHtml(team, mode, formation, th, PORT_W, headerColor)}
        <div style="position:absolute;left:${PORT_MARGIN_X}px;top:${pitchTop}px;width:${PORT_PITCH_W}px;height:${PORT_PITCH_H}px;">
          ${portraitPitchHtml()}
          ${nodes}
        </div>
        ${squadDepthFooterHtml({ words: legendWords, caption, marginX: PORT_MARGIN_X, th, width: PORT_W })}
      </div>`;
    document.body.appendChild(container);
    return container;
  }

  const nodes = mode === 'bestxi'
    ? xi.map(({ slot, starter }) => bestXiNodeHtml(slot, starter, th, photoOverrides, bestXiOpts)).join('')
    : xi.map(({ slot, starter, depth }) => depthNodeHtml(slot, starter, depth, season, depthShown, depthSameSize, allWhite)).join('');

  // The pitch + nodes are built exactly as canvaSlotPx/landscapePitchHtml
  // always have (same 1920×1080 coordinate space, untouched) and then scaled
  // as one unit into the band left between the header and footer bars — this
  // reuses the exact proven slot math (and its edge-clamping) rather than
  // re-deriving a second, shorter pitch rect just for this sheet. "No header"
  // just shrinks pitchTop to a small gap: the canvas itself stays a fixed
  // 1920x1080 (CANVA_W/H are shared with Key Targets' identical coordinate
  // space), so the freed space is reclaimed by scaling the pitch up to fill
  // the larger band, not by resizing the canvas.
  const pitchTop = noHeader ? SD_GAP : SD_HDR_H + SD_GAP, pitchBottom = H - SD_FOOT_H - SD_GAP;
  const s = (pitchBottom - pitchTop) / CPH;
  const pitchT = pitchTop - CPY * s;
  const marginX = Math.round((W - W * s) / 2);

  container.innerHTML = `
    <div id="sd-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${noHeader ? '' : squadDepthHeaderHtml(team, mode, formation, th, W, headerColor)}
      <div style="position:absolute;left:${marginX}px;top:${pitchT}px;width:${W}px;height:${H}px;
                  transform:scale(${s});transform-origin:top left;">
        ${landscapePitchHtml()}
        ${nodes}
      </div>
      ${squadDepthFooterHtml({ words: legendWords, caption, marginX, th })}
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Config modal ───────────────────────────────────────────────────────────
export default function SquadDepth({ team, players: playersProp, physicalData = null, onClose }) {
  const isMobile = useIsMobile();
  const [playerOverrides] = usePlayerOverrides();
  const players = useMemo(() => withPlayerOverrides(playersProp, playerOverrides), [playersProp, playerOverrides]);
  const [formation, setFormation] = useState('4-2-3-1');
  const [mode, setMode] = useState('depth'); // 'depth' | 'bestxi'
  const [theme, setTheme] = useState('dark');
  const [depthShown, setDepthShown] = useState(4);
  const [depthSameSize, setDepthSameSize] = useState(false);
  const [orientation, setOrientation] = useState('landscape'); // 'landscape' | 'portrait'
  const [bestXiScoreMode, setBestXiScoreMode] = useState('career'); // 'career' | 'role'
  const [bestXiShowAthletic, setBestXiShowAthletic] = useState(false);
  const [bestXiTopRoles, setBestXiTopRoles] = useState(false);
  const [headerColor, setHeaderColor] = useState(null); // hex | 'none' | null = theme default
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);
  useEffect(() => {
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    extractClubColors(teamCrest(team.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [team.team]);
  const [xiLists, setXiLists] = useState({});
  const [photoOverrides, setPhotoOverrides] = usePhotoOverrides();
  const [freeText, setFreeText] = useState([]); // typed, non-roster "players"
  const [typedName, setTypedName] = useState('');
  const [typedPosition, setTypedPosition] = useState('CM');
  const [typedAge, setTypedAge] = useState('');
  const [typedContractYear, setTypedContractYear] = useState('');
  const [typedStatus, setTypedStatus] = useState('normal');
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  // Item 4: "All white" (ignores every colour cue) and per-player overrides
  // (status / contract year / explicit colour), keyed by playerKey so a
  // typed player and a real one are edited the same way. Merged onto each
  // player object before buildXI ever sees them, so every consumer of the
  // resulting xi/depth rows (colour cue, contract pill, typed-name styling)
  // just reads the normal fields and needs no override-awareness of its own.
  const [allWhite, setAllWhite] = useState(false);
  const [contractOverrides, setContractOverrides] = useState({});
  // Item 3: default auto-fill pool is this club's latest-season roster only
  // (see currentSquadFor above) — this toggle widens it to the last 2
  // seasons, for a squad whose season data is thin or a roster being built
  // slightly ahead of a season's minutes landing.
  const [includeLastTwoSeasons, setIncludeLastTwoSeasons] = useState(false);
  const applyOverride = (p) => {
    const o = contractOverrides[playerKey(p)];
    return o ? { ...p, ...o } : p;
  };

  const squadRaw = useMemo(() => currentSquadFor(players, team, includeLastTwoSeasons),
    [players, team, includeLastTwoSeasons]);
  // Contract overrides merge onto the squad buildXI auto-fills from, not
  // just the explicit-pick pool — most players on the sheet are auto-filled,
  // never individually chosen in XiSlotEditor, so an override that only
  // reached the explicit-pick path would silently do nothing for them.
  const squad = useMemo(() => squadRaw.map(applyOverride), [squadRaw, contractOverrides]);
  // Search pool for "+ add": every player in the database, not just this
  // squad — a scouting target can be slotted into the depth chart before
  // he's actually signed, same idea as Team Report's own outsider picks.
  // Also doubles as buildXI's overridePool: the editor lets you pick any of
  // these, so the key resolution that turns a pick back into a player object
  // has to search the same pool, not just squad+freeText — otherwise a player
  // picked from another team can never be found and silently drops the slot.
  const searchPool = useMemo(() => [...(players || []), ...freeText], [players, freeText]);
  const overridePool = searchPool;

  const xi = useMemo(() => buildXI(formation, squad,
    mode === 'bestxi' ? 0 : Math.max(depthShown, 8), team.season, null, overridePool, xiLists),
    [formation, squad, mode, depthShown, team.season, overridePool, xiLists]);

  // Every distinct player actually on the pitch right now (starter + bench),
  // depth mode only — Best XI never shows the contract cue, so there's
  // nothing there to override. Feeds the "Contract & status" editor below.
  const onPitch = useMemo(() => {
    if (mode === 'bestxi') return [];
    const seen = new Map();
    xi.forEach(({ starter, depth }) => {
      [starter, ...(depth || [])].filter(Boolean).forEach(p => { const k = playerKey(p); if (!seen.has(k)) seen.set(k, p); });
    });
    return [...seen.values()];
  }, [xi, mode]);

  const addTyped = () => {
    const name = typedName.trim();
    if (!name) return;
    const age = Number(typedAge) || null;
    const contractYear = Number(typedContractYear) || null;
    setFreeText(ft => [...ft, {
      name, team: team.team, league: team.league, position: typedPosition, age,
      contractYear, _statusOverride: typedStatus === 'normal' ? null : typedStatus, _typed: true,
    }]);
    setTypedName(''); setTypedAge(''); setTypedContractYear(''); setTypedStatus('normal');
  };

  const handleDownload = async () => {
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const shown = xi.flatMap(({ starter, depth }) => [starter, ...(depth || [])]).filter(Boolean);
      const urls = imageUrlsFor(team, shown);
      const images = await preloadImages(urls, (d, t) => setProgress(`Images ${d}/${t}`));
      setProgress('Rendering…');
      el = buildSquadDepthElement(team, {
        squad, formation, mode, season: team.season, xiSlotLists: xiLists,
        xiOverridePool: overridePool, theme, images, photoOverrides, depthShown,
        depthSameSize, orientation, bestXiScoreMode, bestXiShowAthletic, physicalData, headerColor,
        allWhite, bestXiTopRoles,
      });
      const cardNode = el.querySelector('#sd-root') || el;
      const isPortrait = orientation === 'portrait';
      // "No header" shrinks the portrait container itself (landscape instead
      // scales the pitch to fill the freed band, same fixed W/H) — the
      // capture size has to match that real rendered height, not the
      // header-included default, or the PNG grows a blank strip at the
      // bottom where the removed header used to be.
      const portraitH = (headerColor === 'none') ? PORT_H - SD_HDR_H : PORT_H;
      const opts = {
        width: isPortrait ? PORT_W : W, height: isPortrait ? portraitH : H,
        pixelRatio: 1, backgroundColor: THEMES[theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_${mode === 'bestxi' ? 'best_xi' : 'squad_depth'}.png`);
    } catch (e) {
      console.error('[SquadDepth] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false); setProgress('');
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999,
                  display: 'flex', alignItems: isMobile ? 'flex-start' : 'center',
                  justifyContent: 'center', padding: isMobile ? 6 : 0 }}
         onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#09111e', border: '1px solid #1e2d45', borderRadius: 12,
                    padding: isMobile ? 14 : 22, boxShadow: '0 8px 40px rgba(0,0,0,.7)',
                    width: isMobile ? '100%' : 460, maxWidth: isMobile ? 460 : undefined,
                    boxSizing: isMobile ? 'border-box' : undefined,
                    maxHeight: isMobile ? '97vh' : '88vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#e2e8f4' }}>
            {team.team} — Squad Depth / Best XI
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b',
                   fontSize: 18, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 2 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {['depth', 'bestxi'].map(m => (
              <button key={m} onClick={() => setMode(m)}
                style={{ flex: 1, padding: '8px 0', borderRadius: 6, cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                         border: `1px solid ${mode === m ? '#3b7de8' : '#1e2d45'}`,
                         background: mode === m ? '#0e2040' : 'transparent',
                         color: mode === m ? '#93c5fd' : '#8b98ad' }}>
                {m === 'depth' ? 'Squad Depth' : 'Best XI'}
              </button>
            ))}
          </div>

          <div style={UI.block}>
            <label style={UI.label}>Formation</label>
            <select style={UI.select} value={formation} onChange={e => setFormation(e.target.value)}>
              {FORMATION_NAMES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>

          <div style={UI.block}>
            <label style={UI.label}>Theme</label>
            <div style={{ display: 'flex', gap: 6 }}>
              {['dark', 'light'].map(t => (
                <button key={t} onClick={() => setTheme(t)}
                  style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                           border: `1px solid ${theme === t ? '#3b7de8' : '#1e2d45'}`,
                           background: theme === t ? '#0e2040' : 'transparent',
                           color: theme === t ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{t}</button>
              ))}
            </div>
          </div>

          <div style={UI.block}>
            <label style={UI.label}>Header colour</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              {[['Theme default', null], ...HEADER_COLOR_PRESETS,
                ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
                ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
              ].map(([name, hex]) => {
                const on = headerColor === hex;
                return (
                  <button key={name} title={name} onClick={() => setHeaderColor(hex)}
                    style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                             border: on ? '2px solid #60a5fa' : '1px solid #1e2d45',
                             background: hex || 'linear-gradient(135deg,rgb(23,26,77),rgb(17,22,42))' }} />
                );
              })}
              <input type="color" title="Custom colour" value={(headerColor && headerColor !== 'none') ? headerColor : '#1e3a8a'}
                onChange={e => setHeaderColor(e.target.value)}
                style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
              <button title="No header" onClick={() => setHeaderColor('none')}
                style={{ padding: '0 9px', height: 26, borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                         border: headerColor === 'none' ? '2px solid #60a5fa' : '1px solid #1e2d45',
                         background: 'transparent', color: headerColor === 'none' ? '#93c5fd' : '#8b98ad' }}>None</button>
            </div>
          </div>

          <div style={UI.block}>
            <label style={UI.label}>Orientation</label>
            <div style={{ display: 'flex', gap: 6 }}>
              {['landscape', 'portrait'].map(o => (
                <button key={o} onClick={() => setOrientation(o)}
                  style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                           border: `1px solid ${orientation === o ? '#3b7de8' : '#1e2d45'}`,
                           background: orientation === o ? '#0e2040' : 'transparent',
                           color: orientation === o ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{o}</button>
              ))}
            </div>
          </div>

          <div style={UI.block}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input type="checkbox" checked={includeLastTwoSeasons} onChange={e => setIncludeLastTwoSeasons(e.target.checked)} />
              <span style={{ fontSize: 11.5, color: '#e2e8f4' }}>Auto-fill: include last 2 seasons (default is latest season only)</span>
            </label>
          </div>

          {mode === 'bestxi' && (
            <>
              <div style={UI.block}>
                <label style={UI.label}>Score shown</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  {['career', 'role'].map(m => (
                    <button key={m} onClick={() => setBestXiScoreMode(m)}
                      style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                               border: `1px solid ${bestXiScoreMode === m ? '#3b7de8' : '#1e2d45'}`,
                               background: bestXiScoreMode === m ? '#0e2040' : 'transparent',
                               color: bestXiScoreMode === m ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>
                      {m === 'career' ? 'Career score' : 'Role score'}
                    </button>
                  ))}
                </div>
              </div>
              <div style={UI.block}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  <input type="checkbox" checked={bestXiShowAthletic} onChange={e => setBestXiShowAthletic(e.target.checked)} />
                  <span style={{ fontSize: 11.5, color: '#e2e8f4' }}>⚡ for athletic grade ≥ 75</span>
                </label>
              </div>
              <div style={UI.block}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  <input type="checkbox" checked={bestXiTopRoles} onChange={e => setBestXiTopRoles(e.target.checked)} />
                  <span style={{ fontSize: 11.5, color: '#e2e8f4' }}>Top 3 role scores (instead of one role label)</span>
                </label>
              </div>
            </>
          )}

          {mode === 'depth' && (
            <div style={UI.block}>
              <label style={UI.label}>Depth shown per slot ({depthShown})</label>
              <input type="range" min={2} max={6} value={depthShown}
                onChange={e => setDepthShown(Number(e.target.value))} style={{ width: '100%' }} />
            </div>
          )}

          {mode === 'depth' && (
            <div style={UI.block}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={depthSameSize} onChange={e => setDepthSameSize(e.target.checked)} />
                <span style={{ fontSize: 11.5, color: '#e2e8f4' }}>Depth names same size as starter</span>
              </label>
            </div>
          )}

          {mode === 'depth' && (
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Add a typed name (not in the database)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={typedName} onChange={e => setTypedName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addTyped(); }}
                  placeholder="e.g. a trialist, unsigned target…" style={{ ...UI.input, flex: 1 }} />
                <button onClick={addTyped} style={{ padding: '0 12px', borderRadius: 5, border: '1px solid #1e2d45',
                         background: 'transparent', color: '#93c5fd', fontSize: 11, cursor: 'pointer' }}>Add</button>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <select value={typedPosition} onChange={e => setTypedPosition(e.target.value)}
                  style={{ ...UI.select, flex: 1.3, padding: '5px 6px', fontSize: 10.5 }}>
                  {['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'].map(pos => <option key={pos} value={pos}>{pos}</option>)}
                </select>
                <input value={typedAge} onChange={e => setTypedAge(e.target.value)} placeholder="Age" type="number"
                  style={{ ...UI.input, flex: 1, padding: '5px 6px', fontSize: 10.5 }} />
                <input value={typedContractYear} onChange={e => setTypedContractYear(e.target.value)} placeholder="Contract end (e.g. 2027)" type="number"
                  style={{ ...UI.input, flex: 1.6, padding: '5px 6px', fontSize: 10.5 }} />
                <select value={typedStatus} onChange={e => setTypedStatus(e.target.value)}
                  style={{ ...UI.select, flex: 1.3, padding: '5px 6px', fontSize: 10.5 }}>
                  {Object.keys(STATUS_LABELS).map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                </select>
              </div>
              {freeText.length > 0 && (
                <div style={UI.note}>
                  {freeText.map(f => f.name).join(', ')} — now searchable below ("+ add" on any slot).
                </div>
              )}
            </div>
          )}

          {mode === 'depth' && (
            <div style={UI.block}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={allWhite} onChange={e => setAllWhite(e.target.checked)} />
                <span style={{ fontSize: 11.5, color: '#e2e8f4' }}>All white (ignore contract/youth colours)</span>
              </label>
            </div>
          )}

          {mode === 'depth' && !allWhite && onPitch.length > 0 && (
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Contract & status (per player)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {onPitch.map(p => {
                  const k = playerKey(p);
                  const o = contractOverrides[k] || {};
                  const curYear = o.contractYear ?? p.contractYear ?? '';
                  const curStatus = o._statusOverride || p._statusOverride || 'auto';
                  const setO = (patch) => setContractOverrides(co => ({ ...co, [k]: { ...co[k], ...patch } }));
                  return (
                    <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 86, flexShrink: 0, fontSize: 10.5, color: '#c8d2e0',
                                     overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                      <input value={curYear} onChange={e => setO({ contractYear: Number(e.target.value) || null })}
                        placeholder="Yr" type="number" style={{ ...UI.input, width: 56, padding: '4px 5px', fontSize: 10 }} />
                      <select value={curStatus} onChange={e => setO({ _statusOverride: e.target.value === 'auto' ? null : e.target.value })}
                        style={{ ...UI.select, flex: 1, padding: '4px 5px', fontSize: 10 }}>
                        <option value="auto">Auto</option>
                        {Object.keys(STATUS_LABELS).map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                      </select>
                      <input type="color" title="Colour override" value={o._colorOverride || STATUS_COLOR[o._statusOverride] || '#ffffff'}
                        onChange={e => setO({ _colorOverride: e.target.value })}
                        style={{ width: 20, height: 20, borderRadius: 4, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                      {(o.contractYear || o._statusOverride || o._colorOverride) && (
                        <button title="Reset" onClick={() => setContractOverrides(co => { const n = { ...co }; delete n[k]; return n; })}
                          style={{ background: 'transparent', border: 'none', color: '#64748b', fontSize: 12, cursor: 'pointer', padding: '0 2px' }}>×</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={UI.block}>
            <label style={UI.label}>
              {mode === 'bestxi' ? 'Starters (auto-filled, editable)' : 'Depth chart (auto-filled, editable)'}
            </label>
            <XiSlotEditor xi={xi} pool={searchPool} lists={xiLists} setLists={setXiLists}
              teamName={team.team} photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides}
              starKeys={[]} setStarKeys={() => {}} />
          </div>

          {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}
        </div>

        <button onClick={handleDownload} disabled={downloading}
          style={{ marginTop: 14, padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? (progress || 'Working…')
            : `Download PNG (${orientation === 'portrait' ? `${PORT_W}×${PORT_H}` : `${W}×${H}`})`}
        </button>
      </div>
    </div>
  );
}
