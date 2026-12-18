// TeamPerformancePage.js — "Team Performance" plan page (mock_team_performance.png).
// Lives in the team profile next to Summary/Review/etc. Snapshot row (Position/
// xPosition/W-D-L/Goals), typed Playing style + up to 5 Strengths/5 Weaknesses
// in a two-column card, and the Streamlit team-performance pizza radar (RADAR
// RULE — TeamReport.js's radarRowsSvg/radarColor, extended to the full
// 12-metric list), with optional dashed reference lines for the league's
// automatic-promotion/play-off/relegation bands. Same sidebar-editor +
// PNG-only-preview convention as ExecutiveSummary.js/PositionReview.js.
import React, { useState, useEffect, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueLogo, leagueFlag, leagueDisplayName } from '../cardAssets';
import { useIsMobile, deliverPng, extractClubColors } from '../utils';
import { esc, UI, radarRowsSvg, radarColor, rawMetric, preloadImages, setSharedImageMap } from '../TeamReport';
import { CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, headerInkFor, titleColorFor } from '../Pitch';
import { PAGE_MARGIN_X } from '../recruitmentShared';
import { ALL_SEASONS } from '../constants';
import { teamPerformanceStore, emptyPerformanceOverlay, performanceRadarRows, performanceRankPercentile, PERFORMANCE_METRIC_LABELS } from './planStore';

const W = CANVA_W, H = CANVA_H;
const BG = '#0a0f1c', PINK = '#ff66c4';
const RING_COLOR_DEFAULT = '#38bdf8';

function wordsOf(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }
function capWords(text, n) { return wordsOf(text).slice(0, n).join(' '); }

// Real canvas text measurement for the stat strip's shrink-to-fit (below) —
// a long custom tile value (e.g. "Possession Based") must shrink to its own
// tile's width rather than wrapping under the next tile.
let _measureCanvas = null;
function measureTextWidth(text, font) {
  const s = String(text || '');
  if (!s) return 0;
  if (!_measureCanvas) _measureCanvas = document.createElement('canvas');
  const ctx = _measureCanvas.getContext('2d');
  ctx.font = font;
  return ctx.measureText(s).width;
}

function perfHeaderHtml(team, overlay) {
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league);
  const flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:20px;height:20px;object-fit:contain;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:20px;height:14px;object-fit:cover;border-radius:2px;" />` : '');
  const crestHtml = crestUrl ? `<img src="${esc(crestUrl)}" style="width:52px;height:52px;object-fit:contain;" />` : '';
  const games = team.matches != null ? `${team.matches} games` : null;
  const sub = [leagueName, games, 'percentile vs league clubs'].filter(Boolean).join(' &middot; ');
  // Blank pageTitle auto-fills "<season> Performance" (renders uppercase,
  // so "2024-25 PERFORMANCE") and tracks the season picker; typing one's
  // own title freezes it against further season changes.
  const titleText = (overlay.pageTitle || '').trim() || `${team.season || ''} Performance`;
  // Optional header colour band (off by default — page looks exactly as
  // before). Title colour resolved by the shared titleColorFor (Pitch.js) —
  // same rule Target Role's header uses.
  const ink = overlay.showHeaderColor ? headerInkFor(overlay.headerColor) : null;
  const titleColor = titleColorFor(ink, overlay.titleColor, PINK);
  return `<div style="position:absolute;left:0;top:0;width:${W}px;height:150px;${ink ? `background:${ink.bg};` : ''}">
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:24px;font-size:58px;font-weight:800;color:${titleColor};
                  text-transform:uppercase;letter-spacing:-.5px;line-height:1;">${esc(titleText)}</div>
      <div style="position:absolute;right:${PAGE_MARGIN_X}px;top:16px;display:flex;align-items:center;gap:14px;">
        <div style="text-align:right;">
          <div style="font-size:28px;font-weight:800;color:${ink ? ink.text : '#fff'};line-height:1;">${esc(team.team)}</div>
          <div style="margin-top:7px;display:flex;align-items:center;justify-content:flex-end;gap:8px;">
            <span style="font-size:18px;color:${ink ? ink.textFaint : '#9aa3b8'};font-weight:600;line-height:1;">${sub}</span>${badgeHtml}
          </div>
        </div>
        ${crestHtml}
      </div>
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:0;height:1px;background:${ink ? ink.border : 'rgba(255,255,255,0.13)'};"></div>
    </div>`;
}

// Clean stat strip — big number + small caption, no boxed tile around it.
// `tileW` (fixed equal-width column, set by the caller) lets long free text
// in a custom tile shrink to fit instead of wrapping under the next tile —
// same font/weight/colour/caption styling either way.
function statStripItemHtml(value, valueColor, label, tileW) {
  const v = String(value ?? '');
  let fontSize = 42;
  if (tileW) {
    const w = measureTextWidth(v, '800 42px Montserrat, sans-serif');
    if (w > tileW) fontSize = Math.max(16, Math.floor((42 * tileW) / w));
  }
  return `<div style="min-width:0;overflow:hidden;">
      <div style="font-size:${fontSize}px;font-weight:800;line-height:1;color:${valueColor};white-space:nowrap;">${esc(value)}</div>
      <div style="margin-top:8px;font-size:16px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8b96ad;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${label}</div>
    </div>`;
}
// Same percentile formula as the radar's own reference rings
// (planStore.js's performanceRankPercentile) and the same ramp as the radar
// slices (TeamReport.js's radarColor) — so a Key Numbers rank or a
// Position/xPosition rank reads the identical colour a radar slice at that
// percentile would.
function rankPercentile(rank, size) {
  if (!rank || !size || size < 2) return null;
  return Math.max(0, Math.min(100, ((size - rank) / (size - 1)) * 100));
}
function rankColor(rank, size) {
  const p = rankPercentile(rank, size);
  return p == null ? '#fff' : radarColor(p);
}
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

// League rank for one raw metric — "better" counts strictly-better readings
// in the same league+season pool so a tie never under- or over-states rank.
function leagueRank(team, allTeams, group, name, invert) {
  const pool = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  const v = rawMetric(team, group, name);
  if (v == null) return { value: null, rank: null, size: pool.length };
  const vals = pool.map(t => rawMetric(t, group, name)).filter(x => x != null);
  if (!vals.length) return { value: v, rank: null, size: pool.length };
  const better = invert ? vals.filter(x => x < v).length : vals.filter(x => x > v).length;
  return { value: v, rank: better + 1, size: vals.length };
}

// A tidy metric | value | league-rank table row — thin hairline under each
// row, no boxed card, reads like a clean stats sheet rather than a tile grid.
// Takes already-formatted display strings (not a raw value+decimals) so the
// same row renderer covers both the auto-computed presets and fully custom,
// freely-typed rows.
function keyNumberRowHtml(label, valText, rankText, rankCol, isLast) {
  return `<div style="display:flex;align-items:center;padding:14px 0;${isLast ? '' : 'border-bottom:1px solid rgba(255,255,255,0.07);'}">
      <div style="flex:1;font-size:19px;font-weight:700;color:#c8d2e0;">${esc(label)}</div>
      <div style="width:110px;text-align:right;font-size:22px;font-weight:800;color:#fff;">${esc(valText)}</div>
      <div style="width:150px;text-align:right;font-size:18px;font-weight:700;color:${rankCol};">${esc(rankText)}</div>
    </div>`;
}
// The 4 auto-computed metrics this table has always shown — still the
// default row set when the user hasn't touched keyNumberRows at all.
// Exported so the editor sidebar can show the same placeholders/labels.
export const KEY_NUMBER_PRESETS = {
  xg: { label: 'xG per 90', decimals: 2, compute: (team, allTeams) => leagueRank(team, allTeams, 'Attack', 'xG', false) },
  xga: { label: 'xGA per 90', decimals: 2, compute: (team, allTeams) => leagueRank(team, allTeams, 'Defence', 'xG Against', true) },
  poss: { label: 'Possession %', decimals: 1, compute: (team, allTeams) => leagueRank(team, allTeams, 'Possession', 'Possession', false) },
  ppda: { label: 'PPDA', decimals: 1, compute: (team, allTeams) => leagueRank(team, allTeams, 'Pressing', 'PPDA', true) },
};
export function defaultKeyNumberRows() {
  return Object.keys(KEY_NUMBER_PRESETS).map(source => ({ id: source, source, label: '', valueText: '', rankText: '' }));
}
// Resolves one row to its final label/value/rank/colour — a preset row's own
// typed overrides win field-by-field over its auto-computed default; a
// custom row (no matching preset) is manual end to end, "—" until typed.
function resolveKeyNumberRow(row, team, allTeams) {
  const preset = KEY_NUMBER_PRESETS[row.source];
  if (preset) {
    const r = preset.compute(team, allTeams);
    return {
      label: (row.label && row.label.trim()) || preset.label,
      valueText: (row.valueText && row.valueText.trim()) || (r.value != null ? r.value.toFixed(preset.decimals) : '—'),
      rankText: (row.rankText && row.rankText.trim()) || (r.rank != null ? `${ordinal(r.rank)} / ${r.size}` : '—'),
      rankCol: (row.rankText && row.rankText.trim()) ? '#fff' : rankColor(r.rank, r.size),
    };
  }
  return {
    label: (row.label && row.label.trim()) || 'Metric',
    valueText: (row.valueText && row.valueText.trim()) || '—',
    rankText: (row.rankText && row.rankText.trim()) || '—',
    rankCol: '#fff',
  };
}

// "4-3-3 (10) · 4-2-3-1 (4)" from whatever shape the team's own data happens
// to carry (a few plausible ones handled; none found just means no auto
// default, same as any other overlay field with nothing typed yet).
function autoFormationsText(team) {
  const f = team && team.formations;
  if (!f) return '';
  if (Array.isArray(f)) {
    if (!f.length) return '';
    if (typeof f[0] === 'string') return f.filter(Boolean).join(' &middot; ');
    return f.filter(x => x && x.formation)
      .map(x => (x.count != null ? `${x.formation} (${x.count})` : x.formation)).join(' &middot; ');
  }
  if (typeof f === 'object') {
    const entries = Object.entries(f).filter(([k, v]) => k && v != null).sort((a, b) => b[1] - a[1]);
    return entries.length ? entries.map(([k, v]) => `${k} (${v})`).join(' &middot; ') : '';
  }
  return '';
}
// Subtle (bottom-right, under the radar legend): small and low-contrast,
// not competing with anything else on the page.
function formationsLineHtml(text, subtle) {
  if (subtle) {
    return `<div style="font-size:13px;font-weight:600;color:#4b5468;">
        <span style="text-transform:uppercase;letter-spacing:.06em;font-weight:700;margin-right:8px;">Formations used</span>${esc(text)}
      </div>`;
  }
  return `<div style="font-size:17px;font-weight:700;color:#9aa3b8;">
      <span style="color:#5b6478;text-transform:uppercase;letter-spacing:.06em;font-size:14px;font-weight:800;margin-right:10px;">Formations used</span>${esc(text)}
    </div>`;
}

// Fixed size always — 20px item text, 38px row-top-to-row-top spacing (the
// 30px icon's own height + 8px margin-bottom = 38) — no auto-fit/shrink of
// any kind; an oversized card shows a warning in the editor instead (see
// teamPerformanceCardOverflow below).
function swItemsHtml(items, positive) {
  const color = positive ? '#4ade80' : '#f87171';
  const bg = positive ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)';
  const sym = positive ? '+' : '&minus;';
  return items.map(s => `<div style="display:flex;align-items:center;gap:12px;margin-bottom:8px;">
      <span style="width:30px;height:30px;border-radius:50%;background:${bg};color:${color};display:flex;align-items:center;
          justify-content:center;font-size:16px;font-weight:800;flex-shrink:0;">${sym}</span>
      <span style="font-size:20px;font-weight:700;color:#e4e9f4;line-height:1.2;">${esc(capWords(s, 8))}</span>
    </div>`).join('');
}

function percentileLegendHtml() {
  const chip = (label, pct) => `<div style="display:flex;align-items:center;gap:7px;">
      <span style="width:12px;height:12px;border-radius:3px;background:${radarColor(pct)};display:inline-block;"></span>
      <span style="color:#9aa4bf;font-size:18px;">${label}</span></div>`;
  return `<div style="display:flex;gap:22px;align-items:center;">
      ${chip('Top 25%', 87.5)}${chip('Average', 50)}${chip('Bottom 25%', 12.5)}
    </div>`;
}
// A ring is "team in position N" when fromRank===toRank, else "average of
// positions X-Y" — the legend spells out whichever the user set up, using
// their own label when they typed one.
function ringDefaultLabel(r) {
  const from = Number(r.fromRank) || 1, to = Number(r.toRank) || from;
  return from === to ? `${ordinal(from)} place` : `Avg ${ordinal(from)}-${ordinal(to)}`;
}
function customRingLegendHtml(rings) {
  // hideLabel keeps the dotted circle itself on the radar (that's driven by
  // `benchmarks`, computed separately) but drops just this chip from the
  // legend — for when the colour alone is enough and 4 lines' worth of text
  // would be more clutter than help.
  const items = (rings || []).filter(r => r && r.color && !r.hideLabel);
  if (!items.length) return '';
  return `<div style="display:flex;gap:20px;flex-wrap:wrap;margin-top:10px;">
      ${items.map(r => `<div style="display:flex;align-items:center;gap:7px;">
          <span style="width:16px;height:0;border-top:3px dotted ${esc(r.color)};display:inline-block;"></span>
          <span style="color:#9aa4bf;font-size:18px;">${esc((r.label && r.label.trim()) || ringDefaultLabel(r))}</span></div>`).join('')}
    </div>`;
}
function medianRingLegendHtml(show) {
  if (!show) return '';
  return `<div style="display:flex;align-items:center;gap:7px;margin-top:10px;">
      <span style="width:16px;height:0;border-top:1.5px dotted rgba(255,255,255,0.7);display:inline-block;"></span>
      <span style="color:#9aa4bf;font-size:18px;">Median (50th)</span></div>`;
}

// Left column's stacked-section geometry up to (not including) the card —
// shared by buildTeamPerformanceElement and the overflow check below, so
// the two never disagree about where the card starts. Depends only on the
// overlay, not on team data, since snapshot/key-numbers render at a fixed
// size regardless of their content.
function teamPerformanceCardLayout(overlay) {
  const bodyTop = 150 + 28;
  const snapshotH = overlay.showSnapshot ? 70 : 0;
  const tableHeadH = 44, rowH = 52;
  const keyRows = overlay.showKeyNumbers ? ((overlay.keyNumberRows && overlay.keyNumberRows.length) ? overlay.keyNumberRows : defaultKeyNumberRows()) : [];
  const tableH = overlay.showKeyNumbers ? (tableHeadH + rowH * keyRows.length) : 0;
  const showSW = overlay.showStrengths || overlay.showWeaknesses;
  const showCard = overlay.showPlayingStyle || showSW;
  const sections = [];
  if (overlay.showSnapshot) sections.push({ isCard: false });
  if (overlay.showKeyNumbers) sections.push({ isCard: false });
  if (showCard) sections.push({ isCard: true });
  const gaps = [];
  for (let i = 1; i < sections.length; i++) gaps.push(sections[i].isCard ? 48 : 32);
  let y = bodyTop, gapIdx = 0;
  const nextGap = () => (gaps[gapIdx++] ?? 32);
  if (overlay.showSnapshot) y += snapshotH + nextGap();
  if (overlay.showKeyNumbers) y += tableH + nextGap();
  return { cardY: y, showCard, showSW };
}
// No auto-fit/shrink any more on the Playing Style/Strengths/Weaknesses
// card — fixed sizes always. This estimates whether the card's natural
// height (same line-count-estimate device used throughout this app) would
// run past the page's own bottom margin (y=1050), so the editor can warn
// instead of silently resizing or clipping.
export function teamPerformanceCardOverflow(overlay) {
  const { cardY, showCard, showSW } = teamPerformanceCardLayout(overlay);
  if (!showCard) return false;
  const styleText = (overlay.playingStyle || '').trim();
  const strengths = (overlay.strengths || []).filter(s => s.trim());
  const weaknesses = (overlay.weaknesses || []).filter(s => s.trim());
  const linesFor = (words, wordsPerLine) => (words ? Math.max(1, Math.ceil(words / wordsPerLine)) : 0);
  // No word cap any more — the export always shows the full text (item 3:
  // never truncate on export, the 90-word guideline is editor-only), so
  // the overflow estimate must use the real, uncapped word count too.
  const psWords = overlay.showPlayingStyle ? wordsOf(styleText).length : 0;
  const psNaturalH = overlay.showPlayingStyle ? (32 + linesFor(psWords, 9) * 24 * 1.4) : 0;
  const itemH = (text) => 8 + Math.max(30, linesFor(Math.min(wordsOf(text).length, 8), 5) * 20 * 1.2);
  const colNaturalH = (items) => 36 + (items.length ? items.reduce((s, t) => s + itemH(t), 0) : 22);
  const swColH = showSW ? Math.max(
    overlay.showStrengths ? colNaturalH(strengths) : 0,
    overlay.showWeaknesses ? colNaturalH(weaknesses) : 0,
  ) : 0;
  const swBlockNaturalH = showSW ? (18 + swColH + 8) : 0;
  const dividerNaturalH = (overlay.showPlayingStyle && showSW) ? 21 : 0;
  const cardNaturalH = psNaturalH + dividerNaturalH + swBlockNaturalH;
  const PAGE_BOTTOM = H - 30;
  return cardNaturalH > (PAGE_BOTTOM - cardY);
}

export function buildTeamPerformanceElement({ team, allTeams, overlay }, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const bodyTop = 150 + 28;
  const cardW = 900;
  // Radar geometry, fixed up front: the left column's card height is capped
  // against the legend's top (legendY), and the radar itself sits ~30px
  // lower than a flush top so it reads as vertically centred in the gap
  // between the header rule and the legend — legendY is computed off the
  // UN-shifted radar top, so the legend itself never moves.
  const radarSize = 840;
  const radarX = W - PAGE_MARGIN_X - radarSize;
  const radarYBase = 118;
  const radarY = radarYBase + 30;
  const legendY = radarYBase + radarSize + 16;

  const styleText = overlay.playingStyle.trim();
  const strengths = overlay.strengths.filter(s => s.trim());
  const weaknesses = overlay.weaknesses.filter(s => s.trim());
  const showSW = overlay.showStrengths || overlay.showWeaknesses;
  const showCard = overlay.showPlayingStyle || showSW;
  const formationsText = (overlay.formationsText && overlay.formationsText.trim()) || autoFormationsText(team);
  const showFormationsBlock = !!(overlay.showFormations && formationsText);

  // Natural (un-gapped) height of each stacked block, worked out up front —
  // including the card's OWN real content height (estimated from its actual
  // text, not a flat guess) — so everything can be checked against the real
  // 1080px budget before drawing anything. "Formations used" no longer
  // lives in this column (moved to a subtle line under the radar legend),
  // so it no longer eats into this budget at all.
  const snapshotH = overlay.showSnapshot ? 70 : 0;
  let keyRows = [], tableH = 0;
  const tableHeadH = 44, rowH = 52;
  if (overlay.showKeyNumbers) {
    keyRows = (overlay.keyNumberRows && overlay.keyNumberRows.length) ? overlay.keyNumberRows : defaultKeyNumberRows();
    tableH = tableHeadH + rowH * keyRows.length;
  }

  // Fixed gap rhythm: 32px between stacked sections, 48px right before the
  // card (Key Numbers -> Playing Style) — a hard requirement, not something
  // that shrinks under a long Strengths/Weaknesses list or grows to fill
  // leftover space; only the Playing Style body text itself gives ground
  // when the card runs long (psFontSize below).
  const sections = [];
  if (overlay.showSnapshot) sections.push({ isCard: false });
  if (overlay.showKeyNumbers) sections.push({ isCard: false });
  if (showCard) sections.push({ isCard: true });
  const gaps = [];
  for (let i = 1; i < sections.length; i++) gaps.push(sections[i].isCard ? 48 : 32);

  // Left column stacks whichever of snapshot / key-numbers is switched on,
  // each one shifting the next block up to close the gap instead of leaving
  // a hole where a hidden block used to sit. Neither is a boxed tile grid
  // any more — big numbers with small captions, and a thin-ruled table —
  // so the left side reads as one clean stats sheet, one consistent left
  // margin (PAGE_MARGIN_X). `gaps` is consumed in the same visible order as
  // `sections` above, so it lines up correctly whichever subset is shown.
  let y = bodyTop;
  let gapIdx = 0;
  const nextGap = () => (gaps[gapIdx++] ?? 32);
  let snapshotHtml = '';
  if (overlay.showSnapshot) {
    const posRank = team.pointsRank, leagueSize = team.leagueSize;
    const xposRank = team.xPointsRank;
    const ov = overlay.snapshotOverrides || {};
    const posText = (ov.position && ov.position.trim()) || (posRank != null ? ordinal(posRank) : '—');
    const xposText = (ov.xPosition && ov.xPosition.trim()) || (xposRank != null ? ordinal(xposRank) : '—');
    const wdlText = (ov.wdl && ov.wdl.trim()) || `${team.wins ?? '—'}-${team.draws ?? '—'}-${team.losses ?? '—'}`;
    const gfgaText = (ov.gfga && ov.gfga.trim()) || `${team.goalsFor ?? '—'}:${team.goalsAgainst ?? '—'}`;
    const tileW = (cardW - 54 * 3) / 4;
    const posTile = statStripItemHtml(posText, (ov.position && ov.position.trim()) ? '#fff' : rankColor(posRank, leagueSize), `Position / ${leagueSize || '—'}`, tileW);
    const xposTile = statStripItemHtml(xposText, (ov.xPosition && ov.xPosition.trim()) ? '#fff' : rankColor(xposRank, leagueSize), `xPosition / ${leagueSize || '—'}`, tileW);
    let tileWidths, tileHtmls;
    if (overlay.showStyleTile) {
      // W-D-L and GF:GA (slots 3+4) are both removed, replaced by one tile
      // spanning their combined width (2 tiles + the gap between them) —
      // same statStripItemHtml value/caption styling as every other tile.
      const styleTileW = tileW * 2 + 54;
      const styleValue = (overlay.styleTileValue || '').trim() || '—';
      const styleCaption = (overlay.styleTileCaption || '').trim() || 'STYLE';
      tileWidths = [tileW, tileW, styleTileW];
      tileHtmls = [posTile, xposTile, statStripItemHtml(styleValue, '#fff', styleCaption, styleTileW)];
    } else {
      tileWidths = [tileW, tileW, tileW, tileW];
      tileHtmls = [posTile, xposTile, statStripItemHtml(wdlText, '#fff', 'W-D-L', tileW), statStripItemHtml(gfgaText, '#fff', 'GF:GA', tileW)];
    }
    snapshotHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${y}px;width:${cardW}px;display:flex;gap:54px;">
        ${tileHtmls.map((html, i) => `<div style="width:${tileWidths[i]}px;flex-shrink:0;">${html}</div>`).join('')}
      </div>`;
    y += snapshotH + nextGap();
  }

  let keyNumbersHtml = '';
  if (overlay.showKeyNumbers) {
    const rowsHtml = keyRows.map((row, i) => {
      const r = resolveKeyNumberRow(row, team, allTeams);
      return keyNumberRowHtml(r.label, r.valueText, r.rankText, r.rankCol, i === keyRows.length - 1);
    }).join('');
    keyNumbersHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${y}px;width:${cardW}px;">
        <div style="display:flex;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,0.18);">
          <div style="flex:1;font-size:14px;font-weight:800;color:#5b6478;text-transform:uppercase;letter-spacing:.06em;">Key numbers</div>
          <div style="width:110px;text-align:right;font-size:14px;font-weight:800;color:#5b6478;text-transform:uppercase;letter-spacing:.06em;">Value</div>
          <div style="width:150px;text-align:right;font-size:14px;font-weight:800;color:#5b6478;text-transform:uppercase;letter-spacing:.06em;">League rank</div>
        </div>
        ${rowsHtml}
      </div>`;
    y += tableH + nextGap();
  }
  const cardY = y;

  // Fixed sizes always — no auto-fit/shrink of any kind on this card any
  // more; an oversized card shows a warning in the editor instead of
  // resizing (see teamPerformanceCardOverflow below, used by the page
  // component).
  const styleLabel = (overlay.playingStyleLabel || '').trim() || 'Overview';
  let cardInner = '';
  if (overlay.showPlayingStyle) {
    cardInner += `<div>
        <div style="font-size:30px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.06em;margin-bottom:12px;">${esc(styleLabel)}</div>
        <div style="font-size:24px;font-weight:700;color:#e4e9f4;line-height:1.4;">${styleText ? esc(styleText) : '<span style="color:#4b5468;font-size:20px;font-weight:600;">No playing style written yet.</span>'}</div>
      </div>`;
  }
  if (overlay.showPlayingStyle && showSW) {
    cardInner += `<div style="margin:21px 0 0 0;height:1px;background:rgba(255,255,255,0.1);"></div>`;
  }
  if (showSW) {
    const cols = [];
    if (overlay.showStrengths) cols.push(`<div style="flex:1;min-width:0;">
        <div style="font-size:18px;font-weight:800;color:#4ade80;text-transform:uppercase;letter-spacing:.06em;margin-bottom:18px;">Strengths</div>
        ${strengths.length ? swItemsHtml(strengths, true) : '<span style="color:#4b5468;font-size:18px;">None added.</span>'}
      </div>`);
    if (overlay.showWeaknesses) cols.push(`<div style="flex:1;min-width:0;">
        <div style="font-size:18px;font-weight:800;color:#f87171;text-transform:uppercase;letter-spacing:.06em;margin-bottom:18px;">Weaknesses</div>
        ${weaknesses.length ? swItemsHtml(weaknesses, false) : '<span style="color:#4b5468;font-size:18px;">None added.</span>'}
      </div>`);
    cardInner += `<div style="padding:18px 0 8px 0;display:flex;gap:40px;">${cols.join('')}</div>`;
  }
  // No max-height/overflow:hidden any more — the container's height is
  // simply its content's natural height, which may run down to the page's
  // own bottom margin (never clipped).
  const leftCardHtml = showCard ? `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${cardY}px;width:${cardW}px;">
      ${cardInner}
    </div>` : '';

  // Radar — same plain style as the app's other team radars (TeamReport.js's
  // own radarPanelHtml): wedges + wrapped labels only, no value chips/boxes.
  // Bigger, filling the right side; smaller label text so the full 12-metric
  // set fits neatly around it without touching the wedges or each other
  // (layoutRadarLabels' own collision-avoidance still backstops this).
  // Selectable metric subset + up to 4 user-defined dashed reference rings
  // ("team in position N" or "average of positions X-Y"), plus one optional
  // solid median ring. radarSize/radarX/radarY/legendY are fixed up top.
  const metricLabels = (overlay.radarMetrics && overlay.radarMetrics.length) ? overlay.radarMetrics : null;
  const radarRows = performanceRadarRows(team, allTeams, metricLabels);
  const rings = (overlay.customRings || []).slice(0, 4);
  // One flat dotted circle per ring — the percentile that league position
  // itself sits at, constant across every slice (not a per-metric average
  // any more, so it stays simple to read as "roughly a 18th-place level").
  const benchmarks = rings.map(r => {
    const from = Number(r.fromRank) || 1, to = Number(r.toRank) || from;
    const pct = performanceRankPercentile(team, allTeams, from, to);
    return pct != null ? { pct, color: r.color || RING_COLOR_DEFAULT } : null;
  }).filter(Boolean);
  if (overlay.showMedianRing) benchmarks.push({ pct: 50, median: true });
  const radarSvg = radarRowsSvg(radarSize, radarSize, radarRows, {
    wrapLabels: true, fontSize: 15, fontWeight: 800, wrapChars: 16, labelGap: 30, benchmarks,
  });
  const radarHtml = `<div style="position:absolute;left:${radarX}px;top:${radarY}px;width:${radarSize}px;height:${radarSize}px;">${radarSvg}</div>
      <div style="position:absolute;left:${radarX}px;top:${legendY}px;width:${radarSize}px;">
        ${percentileLegendHtml()}${customRingLegendHtml(rings)}${medianRingLegendHtml(overlay.showMedianRing)}
      </div>
      ${showFormationsBlock ? `<div style="position:absolute;right:${PAGE_MARGIN_X}px;bottom:16px;text-align:right;">${formationsLineHtml(formationsText, true)}</div>` : ''}`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="tp-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${perfHeaderHtml(team, overlay)}
      ${snapshotHtml}
      ${keyNumbersHtml}
      ${leftCardHtml}
      ${radarHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

// `noTrim`: this field is never truncated on export any more (just a
// guideline for the editor) — the message says so instead of the usual
// "will be trimmed", which would be false for it.
function WordCounter({ count, max, noTrim }) {
  const over = count > max;
  const overText = noTrim ? ' — long, consider trimming for readability (shown in full either way)' : ' — over limit, will be trimmed';
  return <span style={{ fontSize: 10, fontWeight: 700, color: over ? '#f87171' : '#5b6478', marginLeft: 6 }}>{count}/{max} words{over ? overText : ''}</span>;
}

export default function TeamPerformancePage({ players, allTeams, initialTeam, onClose, onBack }) {
  const isMobile = useIsMobile();
  const norm = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();
  // Every season this team has its own row for, newest first (ALL_SEASONS'
  // own order) — the picker below switches which of these rows feeds the
  // whole page (stat strip, key numbers, ranks, radar, reference rings all
  // read off `team` directly or off `allTeams` pooled by team.league +
  // team.season, so swapping the row is the entire reload).
  const teamSeasons = useMemo(() => {
    if (!initialTeam) return [];
    const have = new Set((allTeams || [])
      .filter(t => String(t.team).toLowerCase() === String(initialTeam.team).toLowerCase() && norm(t.league) === norm(initialTeam.league))
      .map(t => String(t.season)));
    const ordered = ALL_SEASONS.filter(s => have.has(s));
    have.forEach(s => { if (!ordered.includes(s)) ordered.push(s); });
    return ordered;
  }, [allTeams, initialTeam]);
  const [selectedSeason, setSelectedSeason] = useState(initialTeam && initialTeam.season);
  useEffect(() => {
    setSelectedSeason(initialTeam && initialTeam.season);
  }, [initialTeam && initialTeam.team, initialTeam && initialTeam.league]);
  const team = useMemo(() => {
    if (!initialTeam) return initialTeam;
    if (!selectedSeason || String(selectedSeason) === String(initialTeam.season)) return initialTeam;
    return (allTeams || []).find(t => String(t.team).toLowerCase() === String(initialTeam.team).toLowerCase()
      && norm(t.league) === norm(initialTeam.league) && String(t.season) === String(selectedSeason)) || initialTeam;
  }, [allTeams, initialTeam, selectedSeason]);

  const [overlay, setOverlay] = useState(emptyPerformanceOverlay());
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);

  useEffect(() => {
    if (!team) return;
    const saved = teamPerformanceStore.load(team);
    setOverlay(saved ? { ...emptyPerformanceOverlay(), ...saved } : emptyPerformanceOverlay());
  }, [team && team.team, team && team.league]);

  useEffect(() => {
    if (!team) return;
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    extractClubColors(teamCrest(team.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [team && team.team]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => { if (team) teamPerformanceStore.save(team, overlay); };
  const setListItem = (key, i, value) => {
    const next = overlay[key].slice();
    next[i] = value;
    patch({ [key]: next });
  };
  const toggleMetric = (label) => {
    const have = overlay.radarMetrics || [];
    const next = have.includes(label) ? have.filter(m => m !== label) : [...have, label];
    patch({ radarMetrics: next });
  };
  const addRing = () => {
    if ((overlay.customRings || []).length >= 4) return;
    const ring = { id: `r${Date.now()}`, fromRank: 1, toRank: 1, color: RING_COLOR_DEFAULT, label: '', hideLabel: false };
    patch({ customRings: [...(overlay.customRings || []), ring] });
  };
  const patchRing = (id, p) => {
    patch({ customRings: (overlay.customRings || []).map(r => (r.id === id ? { ...r, ...p } : r)) });
  };
  const removeRing = (id) => {
    patch({ customRings: (overlay.customRings || []).filter(r => r.id !== id) });
  };

  // Key numbers: starts as the virtual 4-preset default (xG/xGA/Possession/
  // PPDA, auto-computed); the first add/remove/edit materialises the full
  // concrete list into overlay.keyNumberRows so later edits build on it
  // instead of silently reverting to the defaults.
  const keyRows = (overlay.keyNumberRows && overlay.keyNumberRows.length) ? overlay.keyNumberRows : defaultKeyNumberRows();
  const patchKeyRow = (id, p) => patch({ keyNumberRows: keyRows.map(r => (r.id === id ? { ...r, ...p } : r)) });
  const removeKeyRow = (id) => patch({ keyNumberRows: keyRows.filter(r => r.id !== id) });
  const addKeyRow = () => patch({ keyNumberRows: [...keyRows, { id: `k${Date.now()}`, source: 'custom', label: '', valueText: '', rankText: '' }] });
  const patchSnapshot = (p) => patch({ snapshotOverrides: { ...(overlay.snapshotOverrides || {}), ...p } });

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      const images = await preloadImages(urls.filter(Boolean));
      el = buildTeamPerformanceElement({ team, allTeams, overlay }, { images });
      const cardNode = el.querySelector('#tp-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: BG,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_team_performance.png`);
    } catch (e) {
      console.error('[TeamPerformancePage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  const back = onBack || onClose;
  const styleWordCount = wordsOf(overlay.playingStyle).length;
  const cardOverflow = teamPerformanceCardOverflow(overlay);
  const checkRow = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#c8d2e0', fontSize: 12, cursor: 'pointer' };
  const ringInput = { width: 50, background: '#0e1726', border: '1px solid #1e2d45', borderRadius: 5, color: '#e2e8f4', fontSize: 11, padding: '4px 6px', textAlign: 'center' };

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 400, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Team Performance</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        {!team && <div style={UI.note}>No club selected.</div>}

        {team && (
          <>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Season — reloads the stat strip, key numbers, ranks, radar and reference rings</label>
              <select style={UI.select} value={String(team.season)} onChange={e => setSelectedSeason(e.target.value)}>
                {teamSeasons.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <label style={{ ...UI.label, marginTop: 8 }}>Page title (blank = "{String(team.season || '')} Performance", follows the season)</label>
              <input style={{ ...UI.input }} value={overlay.pageTitle}
                onChange={e => patch({ pageTitle: e.target.value })} placeholder={`${team.season || ''} Performance`} />
              <label style={{ ...UI.label, marginTop: 8 }}>Title colour (Auto = pink, switching to white only if a header band makes pink unreadable; the other 3 are manual and always apply)</label>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                {[['auto', 'Auto'], ['pink', 'Pink'], ['white', 'White'], ['black', 'Black']].map(([c, label]) => (
                  <button key={c} onClick={() => patch({ titleColor: c })}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${(overlay.titleColor || 'auto') === c ? '#3b7de8' : '#1e2d45'}`,
                             background: (overlay.titleColor || 'auto') === c ? '#0e2040' : 'transparent',
                             color: (overlay.titleColor || 'auto') === c ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginBottom: 6 }}>
                <input type="checkbox" checked={overlay.showHeaderColor} onChange={e => patch({ showHeaderColor: e.target.checked })} />
                Header colour band
              </label>
              {overlay.showHeaderColor && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  {[...HEADER_COLOR_PRESETS,
                    ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
                    ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
                  ].map(([name, hex]) => {
                    const on = overlay.headerColor === hex;
                    return (
                      <button key={name} title={name} onClick={() => patch({ headerColor: hex })}
                        style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                                 border: on ? '2px solid #60a5fa' : '1px solid #1e2d45', background: hex }} />
                    );
                  })}
                  <input type="color" title="Custom colour" value={overlay.headerColor || '#1e3a8a'}
                    onChange={e => patch({ headerColor: e.target.value })}
                    style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                </div>
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Section title (default "Overview")</label>
              <input style={{ ...UI.input, marginBottom: 8 }} value={overlay.playingStyleLabel}
                onChange={e => patch({ playingStyleLabel: e.target.value })} placeholder="Overview" />
              <label style={UI.label}>Body text (suggested max 90 words — never truncated on export)</label>
              <textarea style={{ ...UI.input, minHeight: 60, resize: 'vertical', fontFamily: 'inherit' }}
                value={overlay.playingStyle} onChange={e => patch({ playingStyle: e.target.value })}
                placeholder="e.g. Direct, vertical build-up in a medium-high defensive block." />
              <WordCounter count={styleWordCount} max={90} noTrim />
            </div>

            {cardOverflow && (
              <div style={{ ...UI.note, color: '#fbbf24', background: '#2d1a00', border: '1px solid #92400e', borderRadius: 6, padding: '6px 8px' }}>
                ⚠ Playing style + Strengths/Weaknesses won't all fit at their fixed sizes — trim the text, or some of it may run past the bottom of the card.
              </div>
            )}

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Strengths (up to 5, max 8 words each)</label>
              {overlay.strengths.map((s, i) => (
                <div key={i} style={{ marginBottom: 5 }}>
                  <input style={{ ...UI.input }} value={s}
                    onChange={e => setListItem('strengths', i, e.target.value)} placeholder={`Strength ${i + 1}`} />
                  {s.trim() && <WordCounter count={wordsOf(s).length} max={8} />}
                </div>
              ))}
            </div>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Weaknesses (up to 5, max 8 words each)</label>
              {overlay.weaknesses.map((s, i) => (
                <div key={i} style={{ marginBottom: 5 }}>
                  <input style={{ ...UI.input }} value={s}
                    onChange={e => setListItem('weaknesses', i, e.target.value)} placeholder={`Weakness ${i + 1}`} />
                  {s.trim() && <WordCounter count={wordsOf(s).length} max={8} />}
                </div>
              ))}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Show on this page</label>
              <label style={checkRow}>
                <input type="checkbox" checked={overlay.showSnapshot} onChange={e => patch({ showSnapshot: e.target.checked })} />
                Snapshot tiles (position / xPosition / W-D-L / goals)
              </label>
              <label style={checkRow}>
                <input type="checkbox" checked={overlay.showKeyNumbers} onChange={e => patch({ showKeyNumbers: e.target.checked })} />
                Key numbers strip (xG / xGA / possession / PPDA)
              </label>
              <label style={checkRow}>
                <input type="checkbox" checked={overlay.showPlayingStyle} onChange={e => patch({ showPlayingStyle: e.target.checked })} />
                Playing style
              </label>
              <label style={checkRow}>
                <input type="checkbox" checked={overlay.showStrengths} onChange={e => patch({ showStrengths: e.target.checked })} />
                Strengths
              </label>
              <label style={checkRow}>
                <input type="checkbox" checked={overlay.showWeaknesses} onChange={e => patch({ showWeaknesses: e.target.checked })} />
                Weaknesses
              </label>
              <label style={checkRow}>
                <input type="checkbox" checked={overlay.showFormations} onChange={e => patch({ showFormations: e.target.checked })} />
                Formations used (small line, bottom-right under the radar legend)
              </label>
            </div>

            {overlay.showFormations && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={UI.label}>Formations used (blank = auto from data if available)</label>
                <input style={{ ...UI.input }} value={overlay.formationsText}
                  onChange={e => patch({ formationsText: e.target.value })}
                  placeholder={autoFormationsText(team) || 'e.g. 4-3-3 (10) · 4-2-3-1 (4)'} />
              </div>
            )}

            {overlay.showSnapshot && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={UI.label}>Snapshot stats (blank = auto-filled from the team's own data)</label>
                {[['position', `Position (auto: ${team.pointsRank != null ? ordinal(team.pointsRank) : '—'})`],
                  ['xPosition', `xPosition (auto: ${team.xPointsRank != null ? ordinal(team.xPointsRank) : '—'})`]].map(([f, ph]) => (
                  <input key={f} style={{ ...UI.input, marginBottom: 5 }} value={(overlay.snapshotOverrides || {})[f] || ''}
                    onChange={e => patchSnapshot({ [f]: e.target.value })} placeholder={ph} />
                ))}

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginTop: 8 }}>
                  <input type="checkbox" checked={!!overlay.showStyleTile} onChange={e => patch({ showStyleTile: e.target.checked })} />
                  Style tile — removes W-D-L and GF:GA, replaces both with one free-text tile
                </label>
                {overlay.showStyleTile ? (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input style={{ ...UI.input, flex: 1 }} value={overlay.styleTileValue}
                      onChange={e => patch({ styleTileValue: e.target.value })} placeholder='Value (e.g. "Possession-Based")' />
                    <input style={{ ...UI.input, flex: 1 }} value={overlay.styleTileCaption}
                      onChange={e => patch({ styleTileCaption: e.target.value })} placeholder='Caption (default "STYLE")' />
                  </div>
                ) : (
                  <>
                    <input style={{ ...UI.input, marginBottom: 5 }} value={(overlay.snapshotOverrides || {}).wdl || ''}
                      onChange={e => patchSnapshot({ wdl: e.target.value })}
                      placeholder={`W-D-L (auto: ${team.wins ?? '—'}-${team.draws ?? '—'}-${team.losses ?? '—'})`} />
                    <input style={{ ...UI.input }} value={(overlay.snapshotOverrides || {}).gfga || ''}
                      onChange={e => patchSnapshot({ gfga: e.target.value })}
                      placeholder={`GF:GA (auto: ${team.goalsFor ?? '—'}:${team.goalsAgainst ?? '—'})`} />
                  </>
                )}
              </div>
            )}

            {overlay.showKeyNumbers && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={UI.label}>Key numbers rows — add/remove, or type over any field (blank = auto)</label>
                {keyRows.map(row => {
                  const preset = KEY_NUMBER_PRESETS[row.source];
                  const r = resolveKeyNumberRow(row, team, allTeams);
                  return (
                    <div key={row.id} style={{ border: '1px solid #1e2d45', borderRadius: 6, padding: 8, marginBottom: 6 }}>
                      <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                        <input style={{ ...UI.input, flex: 1, fontSize: 11 }} value={row.label}
                          onChange={e => patchKeyRow(row.id, { label: e.target.value })}
                          placeholder={preset ? preset.label : 'Metric name'} />
                        <button onClick={() => removeKeyRow(row.id)}
                          style={{ background: 'transparent', border: '1px solid #3a1e2d', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>✕</button>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <input style={{ ...UI.input, flex: 1, fontSize: 11 }} value={row.valueText}
                          onChange={e => patchKeyRow(row.id, { valueText: e.target.value })} placeholder={`Value (auto: ${r.valueText})`} />
                        <input style={{ ...UI.input, flex: 1, fontSize: 11 }} value={row.rankText}
                          onChange={e => patchKeyRow(row.id, { rankText: e.target.value })} placeholder={`Rank (auto: ${r.rankText})`} />
                      </div>
                    </div>
                  );
                })}
                <button onClick={addKeyRow} style={{ width: '100%', padding: '7px 0', borderRadius: 6, border: '1px dashed #2c3850', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>+ Add row</button>
              </div>
            )}

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Radar metrics ({(overlay.radarMetrics || []).length || PERFORMANCE_METRIC_LABELS.length}/{PERFORMANCE_METRIC_LABELS.length} shown)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
                {PERFORMANCE_METRIC_LABELS.map(label => (
                  <label key={label} style={{ ...checkRow, width: '47%', fontSize: 11 }}>
                    <input type="checkbox"
                      checked={!(overlay.radarMetrics || []).length || overlay.radarMetrics.includes(label)}
                      onChange={() => toggleMetric(label)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Reference rings — dotted circle at that league position's percentile, up to 4 — this league has {team.leagueSize ?? '—'} teams</label>
              {(overlay.customRings || []).map(r => (
                <div key={r.id} style={{ border: '1px solid #1e2d45', borderRadius: 6, padding: 8, marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: 10.5, color: '#8b98ad' }}>Position</span>
                    <input type="number" min={1} max={team.leagueSize || undefined} style={ringInput} value={r.fromRank}
                      onChange={e => patchRing(r.id, { fromRank: e.target.value })} />
                    <span style={{ fontSize: 10.5, color: '#8b98ad' }}>to</span>
                    <input type="number" min={1} max={team.leagueSize || undefined} style={ringInput} value={r.toRank}
                      onChange={e => patchRing(r.id, { toRank: e.target.value })} />
                    <input type="color" value={r.color} onChange={e => patchRing(r.id, { color: e.target.value })}
                      style={{ width: 28, height: 24, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }} />
                    <button onClick={() => removeRing(r.id)}
                      style={{ marginLeft: 'auto', background: 'transparent', border: '1px solid #3a1e2d', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>Remove</button>
                  </div>
                  <input style={{ ...UI.input, fontSize: 11, marginBottom: 6 }} value={r.label}
                    onChange={e => patchRing(r.id, { label: e.target.value })}
                    placeholder={`Label (default: "${ringDefaultLabel(r)}")`} />
                  <label style={{ ...checkRow, fontSize: 10.5 }}>
                    <input type="checkbox" checked={!!r.hideLabel} onChange={e => patchRing(r.id, { hideLabel: e.target.checked })} />
                    Hide this label in the legend (line still shows on the radar)
                  </label>
                </div>
              ))}
              {(overlay.customRings || []).length < 4
                ? <button onClick={addRing} style={{ width: '100%', padding: '7px 0', borderRadius: 6, border: '1px dashed #2c3850', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>+ Add reference ring</button>
                : <div style={UI.note}>4 of 4 rings used — remove one to add another.</div>}
              <label style={{ ...checkRow, marginTop: 8 }}>
                <input type="checkbox" checked={!!overlay.showMedianRing} onChange={e => patch({ showMedianRing: e.target.checked })} />
                Median ring — dotted, thinner line at the 50th percentile
              </label>
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? 'Working…' : 'Download Team Performance (1920×1080)'}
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
