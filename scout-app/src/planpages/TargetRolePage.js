// TargetRolePage.js — "Target Role" plan page, one per target profile.
// Two sources: 'review' profiles (#1, #2…) linked to Position Review's own
// target profiles (positionReviewStore's groups[group].targetBullets), or a
// free-standing 'custom' profile with its own typed title and position
// badge, not tied to any Position Review group. Quality bar matches
// Position Review / Quick Card: #0a0f1c, Montserrat, pink #ff66c4 section
// accents, nothing smaller than this app's slide-size floor (body 22px,
// labels 18px, chart labels 18px, chart values 20px bold).
//
// Left: title + importance chip + a small position badge (e.g. "LCB"),
// then a big one-sentence Role brief, In Possession/Out of Possession/
// Finances & Age as label/text rows, then Must-haves (✓)/Nice-to-haves (+)
// as two lists — every section hidden when blank, never a "Not written
// yet" placeholder. Right: one large TEAM STYLE | ROLE DEMAND split radar
// (RADAR RULE — RoleSplitRadar.js, 1:1 port of CLUB-ALL-IN's own
// _rr_split_polar_fig: red->green ramp, team-left/role-right).
import React, { useState, useEffect, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueLogo, leagueFlag, leagueDisplayName } from '../cardAssets';
import { useIsMobile, deliverPng, extractClubColors } from '../utils';
import { esc, UI, preloadImages, setSharedImageMap } from '../TeamReport';
import { CANVA_W, CANVA_H, FORMATIONS, HEADER_COLOR_PRESETS, headerInkFor } from '../Pitch';
import { PRIORITY, GROUP_ORDER, GROUP_LABELS, positionReviewStore, PAGE_MARGIN_X } from '../recruitmentShared';
import { SEASON_RECENCY_ORDER, hasMetrics } from '../constants';
import { splitRoleRadarSvg, splitRadarLegendHtml } from './RoleSplitRadar';
import { teamStyleRadarData, roleDemandRadarData, rolePlayerRadarData, ROLE_GROUP_LABELS } from './roleRadarConfig';
import { targetRoleStore, emptyTargetRoleProfile } from './planStore';

const W = CANVA_W, H = CANVA_H;
const BG = '#0a0f1c', PINK = '#ff66c4';
// Same 4-colour priority palette as the Profile Snapshot's own Priority
// colour picker further down this file — reused here for the mini pitch's
// "priority" colour mode, one colour per highlighted slot.
const MINI_PITCH_PRIORITY_COLORS = [['Green', '#4ade80'], ['Yellow', '#facc15'], ['Orange', '#fb923c'], ['Red', '#f87171']];

// Every season a player has real metrics for, most recent first — same
// recency rule constants.js's latestSeasonDetail itself walks, so a blank
// "use the default" picker selection always lands on the same season that
// function would have picked.
function rolePlayerSeasons(player) {
  if (!player || !player.seasonsDetail) return [];
  const seen = new Set();
  const ordered = [];
  SEASON_RECENCY_ORDER.forEach(s => {
    if (seen.has(s)) return;
    seen.add(s);
    if (hasMetrics(player.seasonsDetail[s])) ordered.push(s);
  });
  Object.keys(player.seasonsDetail).forEach(s => {
    if (!seen.has(s) && hasMetrics(player.seasonsDetail[s])) { seen.add(s); ordered.push(s); }
  });
  return ordered;
}

// Position Review's 6 groups -> this app's role-radar groups (posToRk shape).
const GROUP_TO_ROLE = { GK: 'GK', CB: 'CB', FB: 'FB', CM: 'CM', 'AM/W': 'ATT', ST: 'CF' };
// A sensible default formation slot per group, for the position badge.
const GROUP_DEFAULT_SLOT = { GK: 'GK', CB: 'CB1', FB: 'LB', CM: 'CM', 'AM/W': 'AM', ST: 'ST' };
// Labels that don't encode a side on their own (CB/CM/DM cover both the left
// and right slot of a back/double pivot) — prefixed with L/R so the badge
// reads "LCB" rather than a bare, ambiguous "CB".
const SIDE_AMBIGUOUS = new Set(['CB', 'CM', 'DM']);

function profileKey(group, idx) { return `${group}:${idx}`; }
function wordsOf(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }
function capWords(text, n) { return wordsOf(text).slice(0, n).join(' '); }
function positionBadge(formation, slotId) {
  const slot = (FORMATIONS[formation] || []).find(s => s.id === slotId);
  if (!slot) return '';
  if (SIDE_AMBIGUOUS.has(slot.label) && (slot.side === 'L' || slot.side === 'R')) return slot.side + slot.label;
  return slot.label;
}

// Small horizontal pitch for the header band's optional mini pitch — reuses
// FORMATIONS (the same table the position-badge picker above already reads),
// rotated: FORMATIONS' own x/y are top(attack)/bottom(defence) in the
// vertical convention every other pitch picker in this app uses, so GK sits
// left and the striker sits right here ("like the Scouting Card" pitch) via
// (100-y, x). Lines are semi-transparent white with no fill (deliberately —
// so the box blends with any header colour, or with none) rather than the
// Scouting Card's own dark-filled/grey-line version. `dotColors` is a
// { slotId: hex } map for highlighted slots only — any slot not in it stays
// the fixed grey, whichever colour mode the caller resolved those hexes from.
function miniPitchHtml(formation, dotColors, x, y, w, h) {
  const slots = FORMATIONS[formation] || [];
  const lineColor = 'rgba(255,255,255,0.4)';
  // Dots ~15% bigger than the original 4-7px range.
  const dotR = Math.max(4.6, Math.min(8.05, w * 0.0322));
  const dots = slots.map(s => {
    const cx = ((100 - s.y) / 100) * w;
    const cy = (s.x / 100) * h;
    const fill = Object.prototype.hasOwnProperty.call(dotColors, s.id) ? dotColors[s.id] : '#8b96ad';
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${dotR}" fill="${fill}" stroke="rgba(255,255,255,0.6)" stroke-width="1"/>`;
  }).join('');
  const boxW = w * 0.16, boxH = h * 0.56, boxY = (h - boxH) / 2;
  const goalW = w * 0.05, goalH = h * 0.26, goalY = (h - goalH) / 2;
  const cR = Math.min(w, h) * 0.16;
  return `<div style="position:absolute;left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;">
      <svg width="${w.toFixed(1)}" height="${h.toFixed(1)}" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" style="position:absolute;left:0;top:0;">
        <rect x="1" y="1" width="${(w - 2).toFixed(1)}" height="${(h - 2).toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="1.5" rx="4"/>
        <line x1="${(w / 2).toFixed(1)}" y1="1" x2="${(w / 2).toFixed(1)}" y2="${(h - 1).toFixed(1)}" stroke="${lineColor}" stroke-width="1.5"/>
        <circle cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" r="${cR.toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="1.5"/>
        <rect x="1" y="${boxY.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="1.5"/>
        <rect x="1" y="${goalY.toFixed(1)}" width="${goalW.toFixed(1)}" height="${goalH.toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="1.5"/>
        <rect x="${(w - boxW - 1).toFixed(1)}" y="${boxY.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="1.5"/>
        <rect x="${(w - goalW - 1).toFixed(1)}" y="${goalY.toFixed(1)}" width="${goalW.toFixed(1)}" height="${goalH.toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="1.5"/>
        ${dots}
      </svg>
    </div>`;
}

// Real canvas text measurement for the header's title-vs-team-name fit
// (below) — a character-count estimate was tried first and was off by
// enough (~13%) to still let a long title's badge chip run under the team
// name block it's meant to clear. `letterSpacingPx` adds CSS letter-spacing's
// effect, which measureText alone doesn't account for.
let _measureCanvas = null;
function measureTextWidth(text, font, letterSpacingPx = 0) {
  const s = String(text || '');
  if (!s) return 0;
  if (!_measureCanvas) _measureCanvas = document.createElement('canvas');
  const ctx = _measureCanvas.getContext('2d');
  ctx.font = font;
  return ctx.measureText(s).width + letterSpacingPx * Math.max(0, s.length - 1);
}

// Wraps onto a second line rather than truncating — a 6-word phrase at 22px
// in this column can run past one line, and a clipped ellipsis reads worse
// than a wrap on a page whose whole point is readable, real scouting text.
// `scale` shrinks the row's text/icon/spacing together, same lever the body
// text uses, so a long must-have/nice-to-have list shrinks in step with the
// rest of the card instead of being the one thing left to overflow it.
function listRowHtml(text, icon, color, scale) {
  const fs = Math.round(22 * scale), iconSize = Math.round(24 * scale), mb = Math.round(14 * scale);
  return `<div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:${mb}px;">
      <span style="width:${iconSize}px;height:${iconSize}px;border-radius:6px;background:${color}22;border:1px solid ${color};color:${color};
          display:flex;align-items:center;justify-content:center;font-size:${Math.round(13 * scale)}px;font-weight:800;flex-shrink:0;margin-top:1px;">${icon}</span>
      <span style="font-size:${fs}px;font-weight:700;color:#e4e9f4;line-height:1.2;">${esc(text)}</span>
    </div>`;
}
// Word count across every field on the card, weighting each must/nice-to-have
// row by a flat overhead (icon + padding take vertical space regardless of
// how short the text is) — the single number both buildTargetRoleElement's
// own scale-down and the editor's "still too long" warning are driven from,
// so the two never disagree about what counts as long.
export function targetRoleTotalWords(profile) {
  const mustHaves = (profile.mustHaves || []).filter(t => t && t.trim());
  const niceToHaves = (profile.niceToHaves || []).filter(t => t && t.trim());
  const listWords = [...mustHaves, ...niceToHaves].reduce((s, t) => s + wordsOf(t).length, 0);
  const listOverhead = (mustHaves.length + niceToHaves.length) * 3;
  const snapshotWords = ['age', 'budget', 'contract', 'foot', 'priority', 'priorityNote'].reduce((s, f) => s + wordsOf(profile[f]).length, 0);
  const financesAgeWords = profile.showFinancesAge ? wordsOf(profile.financesAge).length : 0;
  return wordsOf(profile.role).length + wordsOf(profile.roleInTeam).length
    + wordsOf(profile.inPossession).length + wordsOf(profile.outOfPossession).length + financesAgeWords
    + snapshotWords + listWords + listOverhead;
}
// Past this point even the smallest tier below is unlikely to keep everything
// inside the card without the overflow:hidden backstop quietly dropping the
// tail — the editor surfaces this as a warning rather than letting it clip silently.
export const TARGET_ROLE_OVERFLOW_WARN_WORDS = 300;

// In Possession/Out of Possession are now FIXED size (no auto-fit/shrink) —
// this estimates (same line-count device used throughout this app) whether
// they, plus the rest of the card, would run past the card's own bottom
// edge even after Finances & Age (still shrink-to-fit, unaffected) gives up
// all the ground it can — buildTargetRoleElement and this must stay in
// step, which is why both read the same literal 32/25/1.4 constants.
export function targetRoleFieldsOverflow(profile) {
  const headerH = 150;
  const bodyTop = headerH + 24;
  const cardW = 820;
  const cardH = H - bodyTop - 24;
  const mustHaves = profile.mustHaves.filter(t => t && t.trim()).slice(0, 4);
  const niceToHaves = profile.niceToHaves.filter(t => t && t.trim()).slice(0, 4);
  const roleWords = capWords(profile.role, 40);
  const linesFor = (words, wordsPerLine) => (words ? Math.max(1, Math.ceil(words / wordsPerLine)) : 0);
  const roleLines = linesFor(Math.min(wordsOf(profile.role).length, 40), 7);
  const roleNaturalH = roleWords ? (roleLines * 26 * 1.32 + 28) : 0;
  const snapshotFields = ['age', 'budget', 'contract', 'foot', 'priority'].filter(f => String(profile[f] || '').trim());
  const priorityNoteText = (profile.priorityNote || '').trim();
  const wrapTwoRows = !!profile.snapshotWrapTwoRows;
  const snapshotInnerW = cardW - 80;
  const colsFor = (n) => Math.max(1, wrapTwoRows ? Math.min(3, n) : n);
  const colWidthFor = (n) => { const cols = colsFor(n); return (snapshotInnerW - 24 * (cols - 1)) / cols; };
  let priorityOwnLine = false;
  if (snapshotFields.includes('priority') && priorityNoteText) {
    const colW = colWidthFor(snapshotFields.length);
    const valueW = measureTextWidth(profile.priority, '700 20px Montserrat, sans-serif');
    const noteW = measureTextWidth(priorityNoteText, '600 13px Montserrat, sans-serif');
    if (valueW + 7 + noteW > colW - 4) priorityOwnLine = true;
  }
  const mainFields = priorityOwnLine ? snapshotFields.filter(f => f !== 'priority') : snapshotFields;
  const mainCols = colsFor(mainFields.length || 1);
  const snapshotMainRows = mainFields.length ? Math.ceil(mainFields.length / mainCols) : 0;
  const snapshotRowH = 13.5 + 4 + 20 * 1.25 * 2;
  const snapshotFixedH = (snapshotMainRows || priorityOwnLine)
    ? (snapshotMainRows * snapshotRowH + Math.max(0, snapshotMainRows - 1) * 16
       + (priorityOwnLine ? snapshotRowH + 16 : 0) + 26 + 22)
    : 0;
  const listItemNaturalH = (text) => linesFor(Math.min(wordsOf(text).length, 6), 4) * 22 * 1.2 + 14;
  const listColNaturalH = (items) => 28 + (items.length ? items.reduce((s, t) => s + listItemNaturalH(t), 0) : 22);
  const listsNaturalH = (mustHaves.length || niceToHaves.length)
    ? (10 + Math.max(listColNaturalH(mustHaves), listColNaturalH(niceToHaves)))
    : 0;
  const ioFieldNaturalH = (text) => {
    const words = Math.min(wordsOf(text).length, 60);
    if (!words) return 0;
    return 32 + 7 + linesFor(words, 8) * 25 * 1.4 + 24;
  };
  const inPossessionNaturalH = ioFieldNaturalH(profile.inPossession);
  const outOfPossessionNaturalH = ioFieldNaturalH(profile.outOfPossession);
  const FIELD_LH = 1.46;
  const financesNaturalH = (fontSize) => profile.showFinancesAge
    ? (24 + 7 + linesFor(Math.min(wordsOf(profile.financesAge).length, 60), 7) * fontSize * FIELD_LH + 24)
    : 0;
  const availH = cardH - 76;
  const fixedH = snapshotFixedH + roleNaturalH + listsNaturalH + inPossessionNaturalH + outOfPossessionNaturalH;
  const availForFinances = availH - fixedH;
  let financesFontSize = 29;
  while (financesFontSize > 20 && financesNaturalH(financesFontSize) > availForFinances) financesFontSize--;
  return (fixedH + financesNaturalH(financesFontSize)) > availH;
}

// A label/text row (In Possession / Out of Possession / Finances & Age,
// titles themselves editable) — white body below the pink label, omitted
// entirely when blank. `fontSize`/`titleFontSize` are chosen by the caller:
// In Possession/Out of Possession are always 25px/32px (no auto-fit —
// targetRoleFieldsOverflow warns instead of shrinking them); Finances &
// Age is still the one field on the old shrink-to-fit lever
// (financesFontSize), so long text there never overlaps the section below
// it instead of just overflowing the card.
function fieldRowHtml(label, text, maxWords, fontSize, lineHeight, titleFontSize = 24) {
  const words = capWords(text, maxWords);
  if (!words) return '';
  return `<div style="margin-bottom:24px;">
      <div style="font-size:${titleFontSize}px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.06em;margin-bottom:7px;">${esc(label)}</div>
      <div style="font-size:${fontSize}px;color:#e4e9f4;line-height:${lineHeight};font-weight:700;">${esc(words)}</div>
    </div>`;
}
// Profile Snapshot strip — small key/value items, hidden when blank, so
// Age/Budget/Contract/Foot/Priority only take up room when typed. One equal-
// width row by default (grid-template-columns:repeat(N,1fr)); buildTargetRoleElement's
// snapshotWrapTwoRows path instead caps that at 3 columns, wrapping onto a
// 2nd row. Either way the row count is exact — ceil(itemCount/cols) —
// regardless of how long a value's text runs, which is what lets
// buildTargetRoleElement's own height budget estimate this block's size
// correctly instead of guessing at unpredictable flex-wrap behaviour.
// `note` (Priority only) renders beside the value in the same row — see
// buildTargetRoleElement's own real-text-width check for when that combination
// is moved out to its own full-width line instead.
function snapshotItemHtml(label, value, valueColor, note) {
  const v = String(value || '').trim();
  if (!v) return '';
  const noteText = String(note || '').trim();
  return `<div style="min-width:0;">
      <div style="font-size:13.5px;font-weight:800;color:#5b6478;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;">${esc(label)}</div>
      <div style="display:flex;align-items:baseline;gap:7px;flex-wrap:nowrap;">
        <span style="font-size:20px;font-weight:700;color:${esc(valueColor || '#e4e9f4')};line-height:1.25;overflow-wrap:break-word;">${esc(v)}</span>
        ${noteText ? `<span style="font-size:13px;font-weight:600;color:#fff;white-space:nowrap;">${esc(noteText)}</span>` : ''}
      </div>
    </div>`;
}

export async function buildTargetRoleElement({ team, allTeams, players, displayTitle, roleGroup, bullet, profile }) {
  // Montserrat is registered via a global @font-face (public/index.html) but
  // may not have finished loading yet — measuring text against a fallback
  // font here would size the title-fit math against the wrong metrics.
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* measure with best-effort metrics */ } }
  const title = displayTitle;
  const pr = PRIORITY.find(p => p.key === bullet.importance);
  // Badge is either typed free text (custom profiles, or anyone who just
  // wants to override it) or chosen via the formation/slot pickers — typed
  // wins when both are set, since it's the more deliberate of the two.
  // Typed text can list several positions comma-separated (e.g. "LCB, RCB,
  // LB") — each becomes its own chip, never one chip wrapping; with "Fade
  // secondary positions" on, every chip after the first renders at ~55%
  // opacity to keep the first (primary) position visually dominant.
  const badgeText = profile.hideBadge ? '' : ((profile.badgeOverride || '').trim() || positionBadge(profile.formation, profile.slotId));
  const badges = badgeText ? badgeText.split(',').map(s => s.trim()).filter(Boolean) : [];
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league), flagUrl = leagueFlag(team.league);
  const leagueNameRaw = String(leagueDisplayName ? leagueDisplayName(team.league) : (team.league || ''));
  const leagueName = esc(leagueNameRaw);
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:20px;height:20px;object-fit:contain;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:20px;height:14px;object-fit:cover;border-radius:2px;" />` : '');
  const roleInTeamWords = capWords(profile.roleInTeam, 14);
  // Header height grows a touch to fit "Role in team" as a real subtitle
  // line (24px, white) under the title row, not the old tiny grey line that
  // used to live inside the card itself.
  const headerH = 150;
  // A long typed title (overriding the usual short "#1 Centre Back" default)
  // can otherwise run under the team name/crest block pinned to the right —
  // shrink it to fit the row instead, same shrink-before-clip lever used
  // everywhere else on this card. Every width here is real canvas text
  // measurement (see measureTextWidth above), including the team name/league
  // column's own width, which a fixed reserve estimate previously got wrong
  // and could leave the badge chip running under "Barcelona".
  const leagueRowExtraW = (logoUrl || flagUrl) ? 20 + 7 : 0;
  const teamNameW = measureTextWidth(team.team, '800 28px Montserrat, sans-serif');
  const leagueRowW = measureTextWidth(leagueNameRaw + (team.season ? ` · ${team.season}` : ''), '600 18px Montserrat, sans-serif') + leagueRowExtraW;
  const rightColW = Math.max(teamNameW, leagueRowW);
  const rightBlockReserve = rightColW + (crestUrl ? 14 + 52 : 0) + 12; // +12px safety margin
  const titleRowMaxW = W - PAGE_MARGIN_X * 2 - rightBlockReserve;
  const badgeItemW = (b) => measureTextWidth(b, '800 20px Montserrat, sans-serif', 0.6) + 32 + 2;
  const badgeW = badges.length ? (badges.reduce((s, b) => s + badgeItemW(b), 0) + (badges.length - 1) * 8 + 18) : 0;
  const prW = pr ? (measureTextWidth(pr.label.toUpperCase(), '800 19px Montserrat, sans-serif') + 36 + 2 + 18) : 0;
  const titleMaxW = Math.max(200, titleRowMaxW - badgeW - prW);
  // Base title size +10px total (was 52, +6, +2, +2) — the title-fit
  // measurement below uses the same new base so titleScale still shrinks
  // against the real rendered size.
  const TITLE_BASE_FS = 62;
  const titleRawW = measureTextWidth(title.toUpperCase(), `800 ${TITLE_BASE_FS}px Montserrat, sans-serif`, -0.5);
  const titleScale = titleRawW > titleMaxW ? Math.max(0.45, titleMaxW / titleRawW) : 1;
  const badgesHtml = badges.length
    ? `<div style="display:flex;align-items:center;gap:8px;">
        ${badges.map((b, i) => `<span style="padding:9px 16px;border-radius:9px;background:#1b2436;border:1px solid #2c3850;color:#dde3f0;font-size:20px;font-weight:800;letter-spacing:.03em;${i > 0 && profile.fadeSecondaryPositions ? 'opacity:0.55;' : ''}">${esc(b)}</span>`).join('')}
      </div>`
    : '';
  // Optional mini pitch in the header's empty middle gap — between the
  // title row's real rendered width (title + badges + priority chip, same
  // reserve math as titleMaxW above) and the team-name/crest block pinned
  // to the right (rightBlockReserve). Skipped (not warned) if that gap is
  // too narrow to hold anything legible.
  const titleRowEndX = PAGE_MARGIN_X + titleRawW * titleScale + badgeW + prW;
  const clubBlockStartX = W - PAGE_MARGIN_X - rightBlockReserve;
  const miniPitchGapW = clubBlockStartX - titleRowEndX;
  const MINI_PITCH_ASPECT = 1.5;
  // ~8% bigger than before, still kept inside the header band: the fit
  // margins shrink by the same 1.08 so the box that comes out the other end
  // of the same fit-to-available-space math is ~8% larger while still
  // clearing the header's own top/bottom (MINI_PITCH_PAD_V) and the
  // title/club-info blocks either side (MINI_PITCH_SIDE_MARGIN).
  const MINI_PITCH_GROW = 1.08;
  const MINI_PITCH_SIDE_MARGIN = 20 / MINI_PITCH_GROW, MINI_PITCH_PAD_V = 20 / MINI_PITCH_GROW;
  const miniPitchMaxH = headerH - MINI_PITCH_PAD_V * 2;
  const miniPitchAvailW = miniPitchGapW - MINI_PITCH_SIDE_MARGIN * 2;
  const miniPitchW = Math.min(miniPitchAvailW, miniPitchMaxH * MINI_PITCH_ASPECT) * MINI_PITCH_GROW;
  const miniPitchH = miniPitchW / MINI_PITCH_ASPECT;
  // Highlighted-dot colours: 'plain' = one swatch for every highlighted
  // slot; 'priority' = each highlighted slot's own colour from
  // miniPitchSlotPriority (defaulting to green if a slot was highlighted
  // before ever getting assigned one).
  const miniPitchColorFor = (id) => profile.miniPitchColorMode === 'priority'
    ? ((profile.miniPitchSlotPriority && profile.miniPitchSlotPriority[id]) || '#4ade80')
    : (profile.miniPitchColor || PINK);
  const miniPitchDotColors = Object.fromEntries((profile.miniPitchSlots || []).map(id => [id, miniPitchColorFor(id)]));
  const miniPitchHtmlBlock = (profile.showMiniPitch && miniPitchW >= 110)
    ? miniPitchHtml(profile.miniPitchFormation, miniPitchDotColors,
        titleRowEndX + (miniPitchGapW - miniPitchW) / 2, (headerH - miniPitchH) / 2, miniPitchW, miniPitchH)
    : '';
  // Optional header colour band (off by default — page looks exactly as
  // before). Title colour: 'auto' (default) stays pink, switching to white
  // only when the band's own readable-ink check (ink.accent, Squad Depth's
  // same "pink unless unreadable" rule) says plain pink wouldn't read on
  // this background — a manual pick (pink/white/black) always wins instead,
  // band on or off, since a deliberate override is never auto-contrasted away.
  const ink = profile.showHeaderColor ? headerInkFor(profile.headerColor) : null;
  const TITLE_COLORS = { pink: PINK, white: '#ffffff', black: '#000000' };
  const titleColorChoice = profile.titleColor || 'auto';
  const titleColor = titleColorChoice === 'auto'
    ? ((ink && ink.accent !== PINK) ? '#ffffff' : PINK)
    : (TITLE_COLORS[titleColorChoice] || PINK);
  const headerHtml = `<div style="position:absolute;left:0;top:0;width:${W}px;height:${headerH}px;${ink ? `background:${ink.bg};` : ''}">
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:20px;display:flex;align-items:center;gap:18px;">
        <span style="font-size:${Math.round(TITLE_BASE_FS * titleScale)}px;font-weight:800;color:${titleColor};text-transform:uppercase;letter-spacing:-.5px;line-height:1;white-space:nowrap;">${esc(title)}</span>
        ${badgesHtml}
        ${pr ? `<span style="padding:7px 18px;border-radius:8px;background:${pr.color};color:#1f2937;font-size:19px;font-weight:800;text-transform:uppercase;">${pr.label}</span>` : ''}
      </div>
      ${miniPitchHtmlBlock}
      ${roleInTeamWords ? `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:92px;font-size:24px;font-weight:700;color:${(ink && ink.text !== '#ffffff') ? '#4b5563' : '#c8d0dc'};">${esc(roleInTeamWords)}</div>` : ''}
      <div style="position:absolute;right:${PAGE_MARGIN_X}px;top:16px;display:flex;align-items:center;gap:14px;">
        <div>
          <div style="font-size:28px;font-weight:800;color:${ink ? ink.text : '#fff'};text-align:right;">${esc(team.team)}</div>
          <div style="margin-top:4px;display:flex;align-items:center;justify-content:flex-end;gap:7px;">
            <span style="font-size:18px;color:${ink ? ink.textFaint : '#9aa3b8'};font-weight:600;">${leagueName}${team.season ? ` &middot; ${esc(team.season)}` : ''}</span>${badgeHtml}
          </div>
        </div>
        ${crestUrl ? `<img src="${esc(crestUrl)}" style="width:52px;height:52px;object-fit:contain;" />` : ''}
      </div>
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:0;height:1px;background:${ink ? ink.border : 'rgba(255,255,255,0.13)'};"></div>
    </div>`;

  // Left card: brief (pull-quote), profile snapshot strip, in/out of
  // possession blocks, then the two must/nice-to-have lists — all in normal
  // document flow so the card's height absorbs however much content there
  // is instead of needing per-section hand-computed y-offsets.
  const bodyTop = headerH + 24;
  const cardW = 820;
  const cardH = H - bodyTop - 24;
  const mustHaves = profile.mustHaves.filter(t => t && t.trim()).slice(0, 4);
  const niceToHaves = profile.niceToHaves.filter(t => t && t.trim()).slice(0, 4);
  const roleWords = capWords(profile.role, 40);

  // Real line-count-estimated height budget (same device as Team
  // Performance's own shrink-to-fit) instead of a coarse word-count tier —
  // a tier good enough for most profiles still let a full 4+4 must/nice-to-
  // have list (the longest real case) run past the card's bottom edge.
  // Conservative (undercount-per-line) wordsPerLine figures so the estimate
  // errs toward MORE required height / more shrink, never less.
  const linesFor = (words, wordsPerLine) => (words ? Math.max(1, Math.ceil(words / wordsPerLine)) : 0);
  const roleLines = linesFor(Math.min(wordsOf(profile.role).length, 40), 7);
  const roleNaturalH = roleWords ? (roleLines * 26 * 1.32 + 28) : 0;
  // Snapshot strip: one row, equal-width columns by default
  // (grid-template-columns:repeat(N,1fr)); snapshotWrapTwoRows caps that at
  // 3 columns, wrapping as before. Item font sizes are hardcoded, so —
  // like Team Performance's key-numbers table — this block's height is
  // FIXED overhead, computed exactly from its real row count rather than
  // guessed at. Priority's value+note combo gets a real canvas-text-width
  // check against its own column's width (not a word-count guess) — if it
  // won't fit, Priority drops out of the shared row onto its own full-width
  // line instead of wrapping or bleeding into the next column.
  const snapshotFields = ['age', 'budget', 'contract', 'foot', 'priority'].filter(f => String(profile[f] || '').trim());
  const priorityNoteText = (profile.priorityNote || '').trim();
  const wrapTwoRows = !!profile.snapshotWrapTwoRows;
  const snapshotInnerW = cardW - 80; // card's own 40px left+right padding
  const colsFor = (n) => Math.max(1, wrapTwoRows ? Math.min(3, n) : n);
  const colWidthFor = (n) => { const cols = colsFor(n); return (snapshotInnerW - 24 * (cols - 1)) / cols; };
  let priorityOwnLine = false;
  if (snapshotFields.includes('priority') && priorityNoteText) {
    const colW = colWidthFor(snapshotFields.length);
    const valueW = measureTextWidth(profile.priority, '700 20px Montserrat, sans-serif');
    const noteW = measureTextWidth(priorityNoteText, '600 13px Montserrat, sans-serif');
    if (valueW + 7 + noteW > colW - 4) priorityOwnLine = true;
  }
  const mainFields = priorityOwnLine ? snapshotFields.filter(f => f !== 'priority') : snapshotFields;
  const mainCols = colsFor(mainFields.length || 1);
  const snapshotMainRows = mainFields.length ? Math.ceil(mainFields.length / mainCols) : 0;
  const snapshotRowH = 13.5 + 4 + 20 * 1.25 * 2;
  const snapshotFixedH = (snapshotMainRows || priorityOwnLine)
    ? (snapshotMainRows * snapshotRowH + Math.max(0, snapshotMainRows - 1) * 16
       + (priorityOwnLine ? snapshotRowH + 16 : 0) + 26 + 22)
    : 0;
  const listItemNaturalH = (text) => linesFor(Math.min(wordsOf(text).length, 6), 4) * 22 * 1.2 + 14;
  const listColNaturalH = (items) => 28 + (items.length ? items.reduce((s, t) => s + listItemNaturalH(t), 0) : 22);
  const listsNaturalH = (mustHaves.length || niceToHaves.length)
    ? (10 + Math.max(listColNaturalH(mustHaves), listColNaturalH(niceToHaves)))
    : 0;
  // Role brief, snapshot strip and the must/nice-to-have lists always render
  // at full size (they must stay fully visible) and use the full available
  // card height. In Possession/Out of Possession are now FIXED size (32px
  // title / 25px body, line-height 1.4) — no auto-fit/shrink; an oversized
  // card shows a warning in the editor instead (targetRoleFieldsOverflow,
  // which this must stay in step with). Finances & Age (optional) is the
  // only field left on the old shrink-to-fit lever, 1px steps down to an
  // 18px floor, using whatever room is left once the fixed fields are
  // accounted for.
  const FIELD_LH = 1.46; // Finances & Age's own line-height, unchanged
  const financesNaturalH = (fontSize) => profile.showFinancesAge
    ? (24 + 7 + linesFor(Math.min(wordsOf(profile.financesAge).length, 60), 7) * fontSize * FIELD_LH + 24)
    : 0;
  const ioFieldNaturalH = (text) => {
    const words = Math.min(wordsOf(text).length, 60);
    if (!words) return 0;
    return 32 + 7 + linesFor(words, 8) * 25 * 1.4 + 24;
  };
  const availH = cardH - 76; // card's own 38px top+bottom padding
  const fixedFieldsH = ioFieldNaturalH(profile.inPossession) + ioFieldNaturalH(profile.outOfPossession);
  const availForFinances = availH - snapshotFixedH - roleNaturalH - listsNaturalH - fixedFieldsH;
  let financesFontSize = 29;
  while (financesFontSize > 20 && financesNaturalH(financesFontSize) > availForFinances) financesFontSize--;
  const roleHtml = roleWords
    ? `<div style="border-left:4px solid ${PINK};padding-left:22px;margin-bottom:28px;">
         <div style="font-size:26px;font-weight:800;color:#fff;line-height:1.32;">${esc(roleWords)}</div>
       </div>`
    : '';

  const SNAPSHOT_LABELS = { age: 'Age', budget: 'Budget', contract: 'Contract', foot: 'Foot', priority: 'Priority' };
  const mainItemsHtml = mainFields.map(f => f === 'priority'
    ? snapshotItemHtml('Priority', profile.priority, profile.priorityColor, priorityOwnLine ? '' : priorityNoteText)
    : snapshotItemHtml(SNAPSHOT_LABELS[f], profile[f])
  ).filter(Boolean);
  const mainGridHtml = mainItemsHtml.length
    ? `<div style="display:grid;grid-template-columns:repeat(${mainCols},1fr);column-gap:24px;row-gap:16px;">${mainItemsHtml.join('')}</div>`
    : '';
  const priorityRowHtml = priorityOwnLine
    ? `<div style="margin-top:16px;">${snapshotItemHtml('Priority', profile.priority, profile.priorityColor, priorityNoteText)}</div>`
    : '';
  const snapshotHtml = (mainGridHtml || priorityRowHtml)
    ? `<div style="margin-bottom:26px;padding-bottom:22px;border-bottom:1px solid rgba(255,255,255,0.1);">${mainGridHtml}${priorityRowHtml}</div>`
    : '';

  const rowsHtml = [
    fieldRowHtml((profile.inPossessionLabel || '').trim() || 'In possession', profile.inPossession, 60, 25, 1.4, 32),
    fieldRowHtml((profile.outOfPossessionLabel || '').trim() || 'Out of possession', profile.outOfPossession, 60, 25, 1.4, 32),
    // Finances & age: an optional 3rd section, off by default — rendered
    // only once the page's own "+ Add section" has switched it on. Still
    // the one field left on the shrink-to-fit lever (financesFontSize
    // above, now based at 29 down to a 20px floor).
    profile.showFinancesAge
      ? fieldRowHtml((profile.financesAgeLabel || '').trim() || 'Finances & age', profile.financesAge, 60, financesFontSize, FIELD_LH, 24)
      : '',
  ].filter(Boolean).join('');

  const mustHavesLabel = (profile.mustHavesLabel || '').trim() || 'Must-haves';
  const niceToHavesLabel = (profile.niceToHavesLabel || '').trim() || 'Nice-to-haves';
  // An empty column (no items typed) renders nothing at all — no heading, no
  // "None set." placeholder — so when only one side has content it takes
  // the row alone (the lone flex:1 child fills the full width).
  const mustHavesColHtml = mustHaves.length ? `<div style="flex:1;min-width:0;">
      <div style="font-size:18px;font-weight:800;color:#fff;text-transform:uppercase;letter-spacing:.06em;margin-bottom:12px;">${esc(mustHavesLabel)}</div>
      ${mustHaves.map(t => listRowHtml(capWords(t, 6), '&#10003;', '#4ade80', 1)).join('')}
    </div>` : '';
  const niceToHavesColHtml = niceToHaves.length ? `<div style="flex:1;min-width:0;">
      <div style="font-size:18px;font-weight:800;color:#8b96ad;text-transform:uppercase;letter-spacing:.06em;margin-bottom:12px;">${esc(niceToHavesLabel)}</div>
      ${niceToHaves.map(t => listRowHtml(capWords(t, 6), '&#43;', '#93c5fd', 1)).join('')}
    </div>` : '';
  const listsHtml = (mustHavesColHtml || niceToHavesColHtml)
    ? `<div style="display:flex;gap:40px;margin-top:10px;">${mustHavesColHtml}${niceToHavesColHtml}</div>`
    : '';

  const hasAnyContent = roleWords || snapshotHtml || rowsHtml || listsHtml;
  const leftCardHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${bodyTop}px;width:${cardW}px;height:${cardH}px;
      box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:14px;background:#121621;padding:38px 40px;overflow:hidden;">
      ${roleHtml}
      ${snapshotHtml}
      ${rowsHtml}
      ${listsHtml}
      ${!hasAnyContent ? '<span style="color:#4b5468;font-size:22px;">Nothing written yet for this profile.</span>' : ''}
    </div>`;

  // Right column: one large split radar with TEAM STYLE / ROLE DEMAND
  // headings directly above each half, sized and margined so labels at
  // this app's 18px floor clear the canvas edge (verified against the
  // longest real aggLabels set, FB's 7-metric list).
  const rightX = PAGE_MARGIN_X + cardW + 40;
  const rightW = W - PAGE_MARGIN_X - rightX;
  const radarSize = 720;
  const radarX = rightX + (rightW - radarSize) / 2;
  const headingY = bodyTop + 10;
  const radarY = headingY + 52;

  const rGroup = roleGroup || 'CM';
  // TEAM STYLE half can read a different club+season than this page's own
  // (e.g. a new manager's old team) — blank team name means "this page's
  // own team", same as always.
  const altTeamName = (profile.teamStyleTeam || '').trim();
  const styleTeam = altTeamName
    ? (allTeams || []).find(t => String(t.team).toLowerCase() === altTeamName.toLowerCase()
        && (!profile.teamStyleLeague || String(t.league) === profile.teamStyleLeague)
        && (!profile.teamStyleSeason || String(t.season) === profile.teamStyleSeason)) || team
    : team;
  const usingAltTeam = styleTeam !== team;
  const teamRows = teamStyleRadarData(styleTeam, allTeams, rGroup).map(r => [r.label.toUpperCase(), r.pct]);
  // ROLE DEMAND half can read either the team's own role-average (the
  // original source) or one specific player's percentiles on the same
  // metrics — rolePlayer is looked up fresh here (not trusted from the
  // sidebar's own selection state) so the exported PNG always matches
  // whatever's actually saved on the profile.
  const rolePlayer = profile.roleSource === 'player' && profile.rolePlayerName
    ? (players || []).find(p => p.name === profile.rolePlayerName && p.team === profile.rolePlayerTeam
        && p.league === profile.rolePlayerLeague && String(p.season) === String(profile.rolePlayerSeason))
    : null;
  // Which of the player's own seasons to show — blank (or a season he no
  // longer has data for) falls back to his most recent, same recency rule
  // as everywhere else (rolePlayerSeasons above).
  const rolePlayerSeasonChoices = rolePlayer ? rolePlayerSeasons(rolePlayer) : [];
  const rolePlayerDisplaySeason = rolePlayer
    ? ((profile.rolePlayerDisplaySeason && rolePlayerSeasonChoices.includes(profile.rolePlayerDisplaySeason))
        ? profile.rolePlayerDisplaySeason : rolePlayerSeasonChoices[0])
    : null;
  const roleRows = (rolePlayer ? rolePlayerRadarData(rolePlayer, players, rGroup, rolePlayerDisplaySeason) : roleDemandRadarData(team, allTeams, players, rGroup))
    .map(r => [r.label.toUpperCase(), r.pct]);
  const roleHeadingText = rolePlayer ? `${rolePlayer.name} ${rolePlayerDisplaySeason || ''}`.trim() : 'Role Demand';
  const headingHtml = `<div style="position:absolute;left:${radarX}px;top:${headingY}px;width:${radarSize}px;display:flex;justify-content:space-between;">
      <span style="font-size:24px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Team Style</span>
      <span style="font-size:24px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">${esc(roleHeadingText)}</span>
    </div>`;
  const legendY = radarY + radarSize + 20;
  const defaultCaption = rolePlayer
    ? `Team style vs ${roleHeadingText}'s own percentiles on the same ${ROLE_GROUP_LABELS[rGroup] || ''} metrics`
    : `Team style and role demands vs ${leagueName} ${ROLE_GROUP_LABELS[rGroup] || ''}s`;
  const captionText = (profile.captionText && profile.captionText.trim()) ? profile.captionText.trim() : defaultCaption;
  const altCrestUrl = usingAltTeam ? teamCrest(styleTeam.team) : '';
  const altCaptionHtml = usingAltTeam
    ? `<div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-top:6px;">
        ${altCrestUrl ? `<img src="${esc(altCrestUrl)}" style="width:18px;height:18px;object-fit:contain;" />` : ''}
        <span style="font-size:14px;font-weight:700;color:#9aa3b8;">Team style: ${esc(styleTeam.team)} ${esc(styleTeam.season || '')}</span>
      </div>`
    : '';
  // sizeScale grows only the dial itself (R, and every label with it, since
  // labels sit at R+18 — see RoleSplitRadar.js's own placement rule) inside
  // the SAME w/h box, so radarX/radarY/legendY/the caption below are
  // completely unaffected — 1.15 * 1.1 * 1.1 = 10% bigger again on top of the
  // previous 10% bump.
  const radarHtml = `<div style="position:absolute;left:${radarX}px;top:${radarY}px;width:${radarSize}px;height:${radarSize}px;">${splitRoleRadarSvg(radarSize, radarSize, teamRows, roleRows, { labelFontSize: 18, sizeScale: 1.3915 })}</div>
      <div style="position:absolute;left:${radarX}px;top:${legendY}px;width:${radarSize}px;">${splitRadarLegendHtml()}</div>
      <div style="position:absolute;left:${rightX}px;top:${legendY + 40}px;width:${rightW}px;text-align:center;font-size:15px;font-style:italic;color:#6b7690;">
        ${esc(captionText)}
      </div>
      <div style="position:absolute;left:${rightX}px;top:${legendY + 40 + 26}px;width:${rightW}px;">${altCaptionHtml}</div>`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="tr-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${leftCardHtml}
      ${headingHtml}
      ${radarHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

function WordCounter({ count, max }) {
  const over = count > max;
  return <span style={{ fontSize: 10, fontWeight: 700, color: over ? '#f87171' : '#5b6478', marginLeft: 6 }}>{count}/{max} words{over ? ' — over limit, will be trimmed' : ''}</span>;
}

export default function TargetRolePage({ players, allTeams, initialTeam, onClose, onBack }) {
  const isMobile = useIsMobile();
  const team = initialTeam;
  // 'review' = the existing 3-slot-per-group flow, linked to Position
  // Review's own target bullets. 'custom' = a free-standing profile with its
  // own typed title and position badge, not tied to any Position Review group
  // — stored under its own generated id instead of a group:idx slot.
  const [mode, setMode] = useState('review');
  const [group, setGroup] = useState('CB');
  const [idx, setIdx] = useState(0);
  const [customId, setCustomId] = useState(null);
  const [store, setStore] = useState({});
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [teamStyleQuery, setTeamStyleQuery] = useState('');
  const [rolePlayerQuery, setRolePlayerQuery] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);

  useEffect(() => {
    if (!team) return;
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    extractClubColors(teamCrest(team.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [team && team.team]);

  const reviewOverlay = useMemo(() => (team ? positionReviewStore.load(team) : null), [team && team.team, team && team.league]);
  const bullets = (reviewOverlay && reviewOverlay.groups && reviewOverlay.groups[group] && reviewOverlay.groups[group].targetBullets) || [];
  const bullet = mode === 'review' ? (bullets[idx] || { name: '', importance: null }) : { name: '', importance: null };

  useEffect(() => {
    if (!team) return;
    setStore(targetRoleStore.load(team) || {});
  }, [team && team.team, team && team.league, team && team.season]);

  const customList = store.__customList || [];
  useEffect(() => {
    if (mode === 'custom' && !customId && customList.length) setCustomId(customList[0].id);
  }, [mode, customId, customList]);

  const key = mode === 'custom' ? (customId ? `custom:${customId}` : null) : profileKey(group, idx);
  const baseDefaults = mode === 'custom'
    ? { formation: '4-2-3-1', slotId: (FORMATIONS['4-2-3-1'] || [])[0]?.id || '', roleGroup: 'CB' }
    : { formation: '4-2-3-1', slotId: GROUP_DEFAULT_SLOT[group], roleGroup: GROUP_TO_ROLE[group] || 'CB' };
  const profile = { ...emptyTargetRoleProfile(), ...baseDefaults, ...((key && store[key]) || {}) };
  // Title is edited inline on this page (profile.titleOverride below), not
  // via a separate naming step — this is just the fallback shown until
  // something's typed.
  const autoTitle = mode === 'custom' ? 'New Target Profile' : `#${idx + 1} ${GROUP_LABELS[group] || group}`;
  const displayTitle = (profile.titleOverride || '').trim() || autoTitle;

  const teamStyleSuggestions = useMemo(() => {
    if (!allTeams || !teamStyleQuery.trim()) return [];
    const q = teamStyleQuery.trim().toLowerCase();
    return allTeams.filter(t => String(t.team || '').toLowerCase().includes(q)).slice(0, 8);
  }, [allTeams, teamStyleQuery]);

  const rolePlayerSuggestions = useMemo(() => {
    if (!players || !rolePlayerQuery.trim()) return [];
    const q = rolePlayerQuery.trim().toLowerCase();
    return players.filter(p => String(p.name || '').toLowerCase().includes(q)).slice(0, 8);
  }, [players, rolePlayerQuery]);
  const selectedRolePlayer = useMemo(() => {
    if (!profile.rolePlayerName) return null;
    return (players || []).find(p => p.name === profile.rolePlayerName && p.team === profile.rolePlayerTeam
      && p.league === profile.rolePlayerLeague && String(p.season) === String(profile.rolePlayerSeason)) || null;
  }, [players, profile.rolePlayerName, profile.rolePlayerTeam, profile.rolePlayerLeague, profile.rolePlayerSeason]);
  const rolePlayerSeasonChoices = useMemo(() => rolePlayerSeasons(selectedRolePlayer), [selectedRolePlayer]);

  const patchProfile = (p) => { if (key) setStore(s => ({ ...s, [key]: { ...profile, ...p } })); };
  const setListItem = (field, i, value) => {
    const next = profile[field].slice();
    next[i] = value;
    patchProfile({ [field]: next });
  };
  const toggleMiniPitchSlot = (id) => {
    const have = profile.miniPitchSlots || [];
    patchProfile({ miniPitchSlots: have.includes(id) ? have.filter(s => s !== id) : [...have, id] });
  };
  const setMiniPitchSlotPriority = (id, hex) => {
    patchProfile({ miniPitchSlotPriority: { ...(profile.miniPitchSlotPriority || {}), [id]: hex } });
  };
  const miniPitchDotColorFor = (id) => profile.miniPitchColorMode === 'priority'
    ? ((profile.miniPitchSlotPriority && profile.miniPitchSlotPriority[id]) || '#4ade80')
    : (profile.miniPitchColor || PINK);
  const save = () => { if (team) targetRoleStore.save(team, store); };

  // + New immediately creates and selects a blank profile — no separate
  // "type a title, then add" step; the title field further down (shared
  // with 'review' mode) is where it actually gets named.
  const addCustomProfile = () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setStore(s => ({ ...s, __customList: [...(s.__customList || []), { id }] }));
    setCustomId(id);
  };
  const deleteCustomProfile = (id) => {
    setStore(s => {
      const next = { ...s, __customList: (s.__customList || []).filter(c => c.id !== id) };
      delete next[`custom:${id}`];
      return next;
    });
    if (customId === id) setCustomId(null);
  };

  const totalWords = targetRoleTotalWords(profile);
  const overflowWarning = totalWords > TARGET_ROLE_OVERFLOW_WARN_WORDS;
  const fieldsOverflow = targetRoleFieldsOverflow(profile);

  const handleDownload = async () => {
    if (!team || !key) return;
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      const images = await preloadImages(urls.filter(Boolean));
      setSharedImageMap(images);
      el = await buildTargetRoleElement({ team, allTeams, players, displayTitle, roleGroup: profile.roleGroup, bullet, profile });
      const cardNode = el.querySelector('#tr-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: BG,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      const fileTag = mode === 'custom' ? displayTitle.replace(/\s+/g, '_') : `${group}_${idx + 1}`;
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_target_role_${fileTag}.png`);
    } catch (e) {
      console.error('[TargetRolePage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  const back = onBack || onClose;
  const slots = FORMATIONS[profile.formation] || FORMATIONS['4-2-3-1'];

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 420, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Target Role</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        {!team && <div style={UI.note}>No club selected.</div>}

        {team && (
          <>
            <div style={UI.block}>
              <label style={UI.label}>Source</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[['review', 'Position Review'], ['custom', 'Custom']].map(([m, label]) => (
                  <button key={m} onClick={() => setMode(m)}
                    style={{ flex: 1, padding: '7px 0', borderRadius: 6, cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                             border: `1px solid ${mode === m ? '#3b7de8' : '#1e2d45'}`,
                             background: mode === m ? '#0e2040' : 'transparent',
                             color: mode === m ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
            </div>

            {mode === 'review' ? (
              <>
                <div style={UI.block}>
                  <label style={UI.label}>Position group</label>
                  <select style={UI.select} value={group} onChange={e => { setGroup(e.target.value); setIdx(0); }}>
                    {GROUP_ORDER.map(g => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
                  </select>
                </div>
                <div style={UI.block}>
                  <label style={UI.label}>Target profile slot</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[0, 1, 2].map(i => (
                      <button key={i} onClick={() => setIdx(i)}
                        style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                                 border: `1px solid ${idx === i ? '#3b7de8' : '#1e2d45'}`,
                                 background: idx === i ? '#0e2040' : 'transparent',
                                 color: idx === i ? '#93c5fd' : '#8b98ad' }}>#{i + 1}{bullets[i] && bullets[i].name ? '' : ' (empty)'}</button>
                    ))}
                  </div>
                  {bullet.name && <div style={UI.note}>From Position Review: "{bullet.name}"{bullet.importance ? ` · ${bullet.importance}` : ''}</div>}
                </div>
              </>
            ) : (
              <div style={UI.block}>
                <label style={UI.label}>Custom target profiles</label>
                {customList.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                    {customList.map(c => {
                      const p = store[`custom:${c.id}`] || {};
                      const label = (p.titleOverride || '').trim() || 'New Target Profile';
                      return (
                        <div key={c.id} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <button onClick={() => setCustomId(c.id)}
                            style={{ flex: 1, textAlign: 'left', padding: '6px 8px', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                                     border: `1px solid ${customId === c.id ? '#3b7de8' : '#1e2d45'}`,
                                     background: customId === c.id ? '#0e2040' : 'transparent',
                                     color: customId === c.id ? '#93c5fd' : '#c8d2e0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</button>
                          <button onClick={() => deleteCustomProfile(c.id)} title="Delete"
                            style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '5px 8px', cursor: 'pointer' }}>✕</button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <button onClick={addCustomProfile}
                  style={{ width: '100%', padding: '7px 0', borderRadius: 6, border: '1px dashed #2c3850', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>+ New profile</button>
                {customId && (
                  <>
                    <label style={{ ...UI.label, marginTop: 8 }}>Role group (drives the Team Style/Role Demand radar)</label>
                    <select style={UI.select} value={profile.roleGroup} onChange={e => patchProfile({ roleGroup: e.target.value })}>
                      {Object.keys(ROLE_GROUP_LABELS).map(k => <option key={k} value={k}>{ROLE_GROUP_LABELS[k]}</option>)}
                    </select>
                  </>
                )}
                {!customList.length && <div style={UI.note}>No custom profiles yet — click + New profile to start one.</div>}
              </div>
            )}

            {key && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={UI.label}>Title (optional — overrides "{autoTitle}")</label>
                <input style={{ ...UI.input }} value={profile.titleOverride} onChange={e => patchProfile({ titleOverride: e.target.value })}
                  placeholder="e.g. Emmanuel Fernandez Replacement" />
                <label style={{ ...UI.label, marginTop: 8 }}>Title colour (Auto = pink, switching to white only if a header band makes pink unreadable; the other 3 are manual and always apply)</label>
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  {[['auto', 'Auto'], ['pink', 'Pink'], ['white', 'White'], ['black', 'Black']].map(([c, label]) => (
                    <button key={c} onClick={() => patchProfile({ titleColor: c })}
                      style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                               border: `1px solid ${(profile.titleColor || 'auto') === c ? '#3b7de8' : '#1e2d45'}`,
                               background: (profile.titleColor || 'auto') === c ? '#0e2040' : 'transparent',
                               color: (profile.titleColor || 'auto') === c ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                  ))}
                </div>
              </div>
            )}

            {key && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginBottom: 6 }}>
                  <input type="checkbox" checked={profile.showHeaderColor} onChange={e => patchProfile({ showHeaderColor: e.target.checked })} />
                  Header colour band
                </label>
                {profile.showHeaderColor && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    {[...HEADER_COLOR_PRESETS,
                      ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
                      ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
                    ].map(([name, hex]) => {
                      const on = profile.headerColor === hex;
                      return (
                        <button key={name} title={name} onClick={() => patchProfile({ headerColor: hex })}
                          style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                                   border: on ? '2px solid #60a5fa' : '1px solid #1e2d45', background: hex }} />
                      );
                    })}
                    <input type="color" title="Custom colour" value={profile.headerColor || '#1e3a8a'}
                      onChange={e => patchProfile({ headerColor: e.target.value })}
                      style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                  </div>
                )}
              </div>
            )}

            {key && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginBottom: 6 }}>
                  <input type="checkbox" checked={profile.showMiniPitch} onChange={e => patchProfile({ showMiniPitch: e.target.checked })} />
                  Mini pitch in the header
                </label>
                {profile.showMiniPitch && (
                  <>
                    <select style={{ ...UI.select, marginBottom: 8 }} value={profile.miniPitchFormation}
                      onChange={e => patchProfile({ miniPitchFormation: e.target.value, miniPitchSlots: [] })}>
                      {Object.keys(FORMATIONS).map(f => <option key={f} value={f}>{f}</option>)}
                    </select>
                    <div style={{ position: 'relative', width: '100%', aspectRatio: '1.5', border: '1px solid rgba(255,255,255,0.3)', borderRadius: 4, background: '#0b1220' }}>
                      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.3)' }} />
                      {(FORMATIONS[profile.miniPitchFormation] || []).map(s => {
                        const on = (profile.miniPitchSlots || []).includes(s.id);
                        return (
                          <button key={s.id} type="button" title={s.label} onClick={() => toggleMiniPitchSlot(s.id)}
                            style={{ position: 'absolute', left: `${100 - s.y}%`, top: `${s.x}%`, transform: 'translate(-50%,-50%)',
                                     width: 16, height: 16, borderRadius: '50%', padding: 0, cursor: 'pointer',
                                     border: '1px solid rgba(255,255,255,0.5)', background: on ? miniPitchDotColorFor(s.id) : '#8b96ad' }} />
                        );
                      })}
                    </div>
                    <div style={UI.note}>Click a position to highlight it on the exported header's mini pitch.</div>

                    <label style={{ ...UI.label, marginTop: 8 }}>Highlighted colour</label>
                    <div style={{ display: 'flex', gap: 6, marginTop: 4, marginBottom: 8 }}>
                      {[['plain', 'Plain colour'], ['priority', 'Priority colours']].map(([m, label]) => (
                        <button key={m} onClick={() => patchProfile({ miniPitchColorMode: m })}
                          style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                                   border: `1px solid ${(profile.miniPitchColorMode || 'plain') === m ? '#3b7de8' : '#1e2d45'}`,
                                   background: (profile.miniPitchColorMode || 'plain') === m ? '#0e2040' : 'transparent',
                                   color: (profile.miniPitchColorMode || 'plain') === m ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                      ))}
                    </div>

                    {(profile.miniPitchColorMode || 'plain') === 'plain' ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        {[...HEADER_COLOR_PRESETS,
                          ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
                          ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
                        ].map(([name, hex]) => {
                          const on = (profile.miniPitchColor || PINK) === hex;
                          return (
                            <button key={name} title={name} onClick={() => patchProfile({ miniPitchColor: hex })}
                              style={{ width: 22, height: 22, borderRadius: 6, cursor: 'pointer', padding: 0,
                                       border: on ? '2px solid #60a5fa' : '1px solid #1e2d45', background: hex }} />
                          );
                        })}
                        <input type="color" title="Custom colour" value={profile.miniPitchColor || PINK}
                          onChange={e => patchProfile({ miniPitchColor: e.target.value })}
                          style={{ width: 22, height: 22, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                      </div>
                    ) : (
                      (profile.miniPitchSlots || []).length === 0
                        ? <div style={UI.note}>Highlight a position above to assign it a priority colour.</div>
                        : (profile.miniPitchSlots || []).map(id => {
                            const slot = (FORMATIONS[profile.miniPitchFormation] || []).find(s => s.id === id);
                            return (
                              <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                <span style={{ fontSize: 11, color: '#c8d2e0', width: 40 }}>{slot ? slot.label : id}</span>
                                {MINI_PITCH_PRIORITY_COLORS.map(([name, hex]) => (
                                  <button key={name} title={name} onClick={() => setMiniPitchSlotPriority(id, hex)}
                                    style={{ width: 18, height: 18, borderRadius: '50%', cursor: 'pointer', padding: 0,
                                             border: miniPitchDotColorFor(id) === hex ? '2px solid #fff' : '1px solid #1e2d45', background: hex }} />
                                ))}
                              </div>
                            );
                          })
                    )}
                  </>
                )}
              </div>
            )}

            {overflowWarning && (
              <div style={{ ...UI.note, color: '#fbbf24', background: '#2d1a00', border: '1px solid #92400e', borderRadius: 6, padding: '6px 8px' }}>
                ⚠ This profile has a lot of text ({totalWords} words) — even shrunk down it may run tight on the card. Consider trimming a section.
              </div>
            )}

            {!key && <div style={UI.note}>Pick or add a custom profile above to start editing it.</div>}

            {key && <>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Role brief (max 40 words, blank hides this section)</label>
              <textarea style={{ ...UI.input, minHeight: 50, resize: 'vertical', fontFamily: 'inherit', marginBottom: 2 }}
                value={profile.role} onChange={e => patchProfile({ role: e.target.value })} />
              <WordCounter count={wordsOf(profile.role).length} max={40} />

              <label style={{ ...UI.label, marginTop: 8 }}>Role in team (optional, e.g. "Starting LCB beside Taylor")</label>
              <input style={{ ...UI.input }} value={profile.roleInTeam} onChange={e => patchProfile({ roleInTeam: e.target.value })} />
              <WordCounter count={wordsOf(profile.roleInTeam).length} max={14} />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Profile snapshot (blank hides each item)</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[['age', 'Age'], ['budget', 'Budget'], ['contract', 'Contract'], ['foot', 'Foot'], ['priority', 'Priority']].map(([f, ph]) => (
                  <input key={f} style={{ ...UI.input, flex: '1 1 45%' }} value={profile[f]}
                    onChange={e => patchProfile({ [f]: e.target.value })} placeholder={ph} />
                ))}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginTop: 8 }}>
                <input type="checkbox" checked={!!profile.snapshotWrapTwoRows} onChange={e => patchProfile({ snapshotWrapTwoRows: e.target.checked })} />
                Wrap to two rows (default: one row, equal columns)
              </label>
              <label style={{ ...UI.label, marginTop: 8 }}>Priority colour (e.g. "Crucial" in red)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {['#e4e9f4', '#f87171', '#fb923c', '#facc15', '#4ade80'].map(c => (
                  <button key={c} onClick={() => patchProfile({ priorityColor: c === '#e4e9f4' ? '' : c })}
                    title={c}
                    style={{
                      width: 22, height: 22, borderRadius: '50%', background: c, cursor: 'pointer',
                      border: (profile.priorityColor || '#e4e9f4') === c ? '2px solid #fff' : '1px solid #1e2d45',
                    }} />
                ))}
                <input type="color" value={profile.priorityColor || '#e4e9f4'}
                  onChange={e => patchProfile({ priorityColor: e.target.value })}
                  style={{ width: 26, height: 22, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }} />
              </div>
              <label style={{ ...UI.label, marginTop: 8 }}>Priority note (optional, e.g. "first-choice starter" — moves Priority to its own line if it won't fit)</label>
              <input style={{ ...UI.input }} value={profile.priorityNote}
                onChange={e => patchProfile({ priorityNote: e.target.value })} placeholder="e.g. first-choice starter" />
            </div>

            {fieldsOverflow && (
              <div style={{ ...UI.note, color: '#fbbf24', background: '#2d1a00', border: '1px solid #92400e', borderRadius: 6, padding: '6px 8px' }}>
                ⚠ In Possession/Out of Possession at their fixed size won't all fit on the card — trim the text, or some of it may run past the bottom.
              </div>
            )}

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input style={{ ...UI.input, flex: 1, fontSize: 10.5 }} value={profile.inPossessionLabel}
                  onChange={e => patchProfile({ inPossessionLabel: e.target.value })} placeholder="In possession" />
              </div>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit', marginTop: 4, marginBottom: 2 }}
                value={profile.inPossession} onChange={e => patchProfile({ inPossession: e.target.value })} />
              <WordCounter count={wordsOf(profile.inPossession).length} max={60} />

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
                <input style={{ ...UI.input, flex: 1, fontSize: 10.5 }} value={profile.outOfPossessionLabel}
                  onChange={e => patchProfile({ outOfPossessionLabel: e.target.value })} placeholder="Out of possession" />
              </div>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit', marginTop: 4, marginBottom: 2 }}
                value={profile.outOfPossession} onChange={e => patchProfile({ outOfPossession: e.target.value })} />
              <WordCounter count={wordsOf(profile.outOfPossession).length} max={60} />

              {profile.showFinancesAge ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
                    <input style={{ ...UI.input, flex: 1, fontSize: 10.5 }} value={profile.financesAgeLabel}
                      onChange={e => patchProfile({ financesAgeLabel: e.target.value })} placeholder="Finances & age" />
                    <button onClick={() => patchProfile({ showFinancesAge: false })} title="Remove this section"
                      style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '1px 7px', cursor: 'pointer' }}>✕</button>
                  </div>
                  <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit', marginTop: 4, marginBottom: 2 }}
                    value={profile.financesAge} onChange={e => patchProfile({ financesAge: e.target.value })} />
                  <WordCounter count={wordsOf(profile.financesAge).length} max={60} />
                </>
              ) : (
                <button onClick={() => patchProfile({ showFinancesAge: true })}
                  style={{ width: '100%', marginTop: 10, padding: '7px 0', borderRadius: 6, border: '1px dashed #2c3850', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>+ Add section</button>
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Must-haves heading (up to 4 items)</label>
              <input style={{ ...UI.input, marginBottom: 6 }} value={profile.mustHavesLabel}
                onChange={e => patchProfile({ mustHavesLabel: e.target.value })} placeholder="Must-haves" />
              {profile.mustHaves.map((t, i) => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t}
                  onChange={e => setListItem('mustHaves', i, e.target.value)} placeholder={`Must-have ${i + 1}`} />
              ))}
              <label style={{ ...UI.label, marginTop: 6 }}>Nice-to-haves heading (up to 4 items)</label>
              <input style={{ ...UI.input, marginBottom: 6 }} value={profile.niceToHavesLabel}
                onChange={e => patchProfile({ niceToHavesLabel: e.target.value })} placeholder="Nice-to-haves" />
              {profile.niceToHaves.map((t, i) => (
                <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t}
                  onChange={e => setListItem('niceToHaves', i, e.target.value)} placeholder={`Nice-to-have ${i + 1}`} />
              ))}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginBottom: 8 }}>
                <input type="checkbox" checked={!!profile.hideBadge} onChange={e => patchProfile({ hideBadge: e.target.checked })} />
                Hide the position tag beside the title
              </label>
              {!profile.hideBadge && <>
                <label style={UI.label}>Position badge — choose from a formation, or type your own (typed wins)</label>
                <select style={{ ...UI.select, marginBottom: 6 }} value={profile.formation} onChange={e => patchProfile({ formation: e.target.value, slotId: (FORMATIONS[e.target.value] || [])[0]?.id || '' })}>
                  {Object.keys(FORMATIONS).map(f => <option key={f} value={f}>{f}</option>)}
                </select>
                <select style={{ ...UI.select, marginBottom: 6 }} value={profile.slotId} onChange={e => patchProfile({ slotId: e.target.value })}>
                  {slots.map(s => <option key={s.id} value={s.id}>{s.label} ({s.id})</option>)}
                </select>
                <input style={{ ...UI.input }} value={profile.badgeOverride} onChange={e => patchProfile({ badgeOverride: e.target.value })}
                  placeholder="Type to override — comma-separate for multiple chips, e.g. LCB, RCB, LB" />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginTop: 8 }}>
                  <input type="checkbox" checked={!!profile.fadeSecondaryPositions} onChange={e => patchProfile({ fadeSecondaryPositions: e.target.checked })} />
                  Fade secondary positions (chips after the first at ~55% opacity)
                </label>
              </>}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Team Style radar source (blank = {team.team})</label>
              {!profile.teamStyleTeam ? (
                <>
                  <input value={teamStyleQuery} onChange={e => setTeamStyleQuery(e.target.value)} placeholder="Search a team…"
                    style={{ ...UI.input, width: '100%', boxSizing: 'border-box' }} />
                  {teamStyleSuggestions.length > 0 && (
                    <div style={{ marginTop: 4, border: '1px solid #1e2d45', borderRadius: 6, overflow: 'hidden' }}>
                      {teamStyleSuggestions.map((t, i) => (
                        <div key={`${t.team}|${t.league}|${t.season}|${i}`}
                          onClick={() => { patchProfile({ teamStyleTeam: t.team, teamStyleLeague: t.league, teamStyleSeason: t.season }); setTeamStyleQuery(''); }}
                          style={{ padding: '6px 8px', fontSize: 11.5, color: '#c8d2e0', cursor: 'pointer', borderBottom: '1px solid #16233a' }}>
                          {t.team} <span style={{ color: '#5b6478' }}>({t.league} {t.season})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, color: '#60a5fa' }}>{profile.teamStyleTeam} ({profile.teamStyleLeague} {profile.teamStyleSeason})</span>
                  <button onClick={() => patchProfile({ teamStyleTeam: '', teamStyleLeague: '', teamStyleSeason: '' })}
                    style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '1px 7px', cursor: 'pointer' }}>✕</button>
                </div>
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Role Demand radar source</label>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                {[['demand', 'Role demand'], ['player', 'Player']].map(([s, label]) => (
                  <button key={s} onClick={() => patchProfile({ roleSource: s })}
                    style={{ flex: 1, padding: '7px 0', borderRadius: 6, cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                             border: `1px solid ${(profile.roleSource || 'demand') === s ? '#3b7de8' : '#1e2d45'}`,
                             background: (profile.roleSource || 'demand') === s ? '#0e2040' : 'transparent',
                             color: (profile.roleSource || 'demand') === s ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
              {profile.roleSource === 'player' && (
                !profile.rolePlayerName ? (
                  <>
                    <input value={rolePlayerQuery} onChange={e => setRolePlayerQuery(e.target.value)} placeholder="Search a player…"
                      style={{ ...UI.input, width: '100%', boxSizing: 'border-box' }} />
                    {rolePlayerSuggestions.length > 0 && (
                      <div style={{ marginTop: 4, border: '1px solid #1e2d45', borderRadius: 6, overflow: 'hidden' }}>
                        {rolePlayerSuggestions.map((p, i) => (
                          <div key={`${p.name}|${p.team}|${p.league}|${p.season}|${i}`}
                            onClick={() => {
                              patchProfile({ rolePlayerName: p.name, rolePlayerTeam: p.team, rolePlayerLeague: p.league, rolePlayerSeason: p.season });
                              setRolePlayerQuery('');
                            }}
                            style={{ padding: '6px 8px', fontSize: 11.5, color: '#c8d2e0', cursor: 'pointer', borderBottom: '1px solid #16233a' }}>
                            {p.name} <span style={{ color: '#5b6478' }}>({p.team}, {p.league} {p.season})</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 11, color: '#60a5fa' }}>{profile.rolePlayerName} ({profile.rolePlayerTeam}, {profile.rolePlayerLeague} {profile.rolePlayerSeason})</span>
                      <button onClick={() => patchProfile({ rolePlayerName: '', rolePlayerTeam: '', rolePlayerLeague: '', rolePlayerSeason: '', rolePlayerDisplaySeason: '' })}
                        style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '1px 7px', cursor: 'pointer' }}>✕</button>
                    </div>
                    {rolePlayerSeasonChoices.length > 0 && (
                      <>
                        <label style={{ ...UI.label, marginTop: 8 }}>Season (default latest: {rolePlayerSeasonChoices[0]})</label>
                        <select style={UI.select} value={rolePlayerSeasonChoices.includes(profile.rolePlayerDisplaySeason) ? profile.rolePlayerDisplaySeason : rolePlayerSeasonChoices[0]}
                          onChange={e => patchProfile({ rolePlayerDisplaySeason: e.target.value })}>
                          {rolePlayerSeasonChoices.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </>
                    )}
                  </>
                )
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Caption under the chart (blank uses the default)</label>
              <textarea style={{ ...UI.input, minHeight: 44, resize: 'vertical', fontFamily: 'inherit' }}
                value={profile.captionText} onChange={e => patchProfile({ captionText: e.target.value })}
                placeholder={`Team style and role demands vs ${team.league || 'the league'}...`} />
            </div>
            </>}

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading || !key}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: (downloading || !key) ? 'default' : 'pointer',
                       background: (downloading || !key) ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? 'Working…' : !key ? 'Pick or add a profile first' : 'Download Target Role (1920×1080)'}
            </button>
          </>
        )}
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure on the left, then download — no live on-canvas preview; the PNG is the preview.
      </div>
    </div>
  );
}
