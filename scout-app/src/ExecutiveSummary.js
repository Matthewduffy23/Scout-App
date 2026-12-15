// ExecutiveSummary.js — "Executive Summary" plan page: the first page of
// Matty's recruitment plan deck, same 1920x1080 dark Montserrat language as
// the rest of the recruitment-plan exports (Position Review / Key Targets).
// Reuses this app's established export convention — a sidebar editor + a
// PNG-only preview, the same fixed-canvas/absolutely-positioned-regions
// technique every other export tool here uses.
//
// Reachable both from Team Index (a club already selected, via the SUMMARY
// button) and from Custom Scatter (a sibling full-screen mode, same
// convention as its own "Key Targets Board" button) — `initialTeam` is set
// in the former case and null in the latter, where ClubPickerInput picks one.
//
// 2026-12-11 rebuild to match summary.png exactly: a typed headline sentence
// (pink **highlight** words, mdPink) replaces the old "Situation" label.
// Below it, a removable row of up to 5 team-performance tiles — Attack,
// Defence, Position, xPosition, Goals Conceded — ALL shown as a league rank
// "Nth / N" (never a raw score or percentile), coloured by quartile.
// Attack/Defence/Goals Conceded are ranked here (recruitmentShared's
// teamStatRank) since the data's own attack/defence/goalsAgainst are raw
// scores, not ranks; Position/xPosition reuse the data's own precomputed
// pointsRank/xPointsRank (xPosition falls back to a typed line if the team
// has no xPointsRank). Three columns below: WHERE WE ARE (3 selectable big
// stats, squad-quality now shown as a league RANK, not a raw average),
// WHAT WE NEED (numbered needs pulled from a saved Key Targets board's own
// per-slot need — recruitmentShared's getNeed/emptyNeed — title + importance
// + one description line, same editable-override pattern as before) and
// WHO WE WANT (max 3 target rows, restyled as a plain row with no border
// box, same auto-seed-from-board mechanism as before). A typed, hide-if-
// empty Budget/Window/ESC slots/Outgoing line replaces the old single
// "windowBudget" field. The age/quality chart stays its own separate
// "Squad Age Profile" export (buildSquadAgeProfileElement, unchanged).
import React, { useState, useMemo, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueLogo, leagueFlag } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import {
  preloadImages, setSharedImageMap, UI, esc, gradeColor, formatMoney, foldIncludes,
  seasonEndYear, rawMetric, usePhotoOverrides, PhotoUploadButton, playerKey,
} from './TeamReport';
import { CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, FORMATIONS } from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { loadBoards } from './boardStorage';
import { currentSquadFor } from './SquadDepth';
import {
  PRIORITY, execSummaryStore, clubKey, mdPink,
  pageHeaderHtml, PAGE_HEADER_H, PAGE_MARGIN_X, ordinal,
  TARGET_STATUS_CHIPS, resolveTargetStatusLabel, targetProfileRowHtml, migrateTargetStatus,
  getNeed, emptyNeed, teamStatRank, quartileColor, usePlayerOverrides, withPlayerOverrides,
} from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const GAP = 18, MARGIN_BOTTOM = 48;

// ─── "Where we are" stat catalog — exactly 3 shown, user-pickable, hidden
// if no value. Squad quality is now a league RANK ("9th"), not a raw avg.
const KPI_CATALOG = [
  { key: 'squadQualityRank', label: 'Squad quality' },
  { key: 'avgAge', label: 'Avg age' },
  { key: 'contractsExpiring', label: 'Contracts expiring' },
  { key: 'escSlots', label: 'ESC slots' },
  { key: 'xValue', label: 'xValue' },
  { key: 'squadCost', label: 'Squad cost' },
];
const DEFAULT_KPI_KEYS = ['squadQualityRank', 'avgAge', 'contractsExpiring'];

// ─── Team performance tile catalog — 5 fixed slots, each independently
// pickable from this 11-item list (not a toggle-list of which show).
const PERF_TILES = [
  { key: 'attack', label: 'Attack' },
  { key: 'defence', label: 'Defence' },
  { key: 'position', label: 'Position' },
  { key: 'xposition', label: 'xPosition' },
  { key: 'conceded', label: 'Goals Conceded' },
  { key: 'scored', label: 'Goals Scored' },
  { key: 'xg', label: 'xG' },
  { key: 'xga', label: 'xGA' },
  { key: 'possession', label: 'Possession' },
  { key: 'pressing', label: 'Pressing' },
  { key: 'points', label: 'Points' },
];
const DEFAULT_PERF_KEYS = ['attack', 'defence', 'position', 'xposition', 'conceded'];
// Position/xPosition are handled separately (precomputed pointsRank/
// xPointsRank on the team row); everything else ranks via teamStatRank —
// either a plain field already on the team row, or (xG/xGA) a value only
// reachable through the radar's own metricGroups lookup (rawMetric).
const PERF_SOURCES = {
  attack: { field: 'attack', dir: 'desc' },
  defence: { field: 'defence', dir: 'desc' },
  conceded: { field: 'goalsAgainst', dir: 'asc' },
  scored: { field: 'goalsFor', dir: 'desc' },
  possession: { field: 'possession', dir: 'desc' },
  pressing: { field: 'pressing', dir: 'desc' },
  points: { field: 'points', dir: 'desc' },
  xg: { group: 'Attack', name: 'xG', dir: 'desc' },
  xga: { group: 'Defence', name: 'xG Against', dir: 'asc' },
};
function metricRank(team, allTeams, source) {
  if (source.field) return teamStatRank(team, allTeams, source.field, source.dir);
  const key = `__${source.group}_${source.name}`.replace(/\s+/g, '_');
  const mapped = (allTeams || []).map(t => ({ ...t, [key]: rawMetric(t, source.group, source.name) }));
  const teamMapped = { ...team, [key]: rawMetric(team, source.group, source.name) };
  return teamStatRank(teamMapped, mapped, key, source.dir);
}
// Always exactly 5 slots — pads/truncates whatever was saved (or the
// catalog default) so a slot picker always has something to show.
function normalizePerfKeys(arr) {
  const src = (Array.isArray(arr) && arr.length) ? arr : DEFAULT_PERF_KEYS;
  return Array.from({ length: 5 }, (_, i) => src[i] || null);
}

function emptyOverlay() {
  return {
    theme: 'dark', headerColor: null, formation: '4-2-3-1',
    escUsed: '', escAvailable: '',
    kpiKeys: DEFAULT_KPI_KEYS.slice(),
    perfKeys: normalizePerfKeys(DEFAULT_PERF_KEYS),
    xPositionText: '',
    headline: '',
    perspective: 'they', // 'we' | 'they' — drives the first two column headings
    targetsHeading: '', // editable third-column heading, default "Key Targets"
    needsPriority: {}, needsTitle: {}, needsText: {},
    targets: null, // null = not yet touched -> auto-seed from a Key Targets board
    budgetText: '', windowText: '', escSlotsText: '', outgoingText: '',
    squadCostValue: '', squadCostSub: '',
  };
}

// The matching Key Targets board for this club, if one was saved — same
// club-match rule KeyTargetsBoard itself uses for "Show current squad"
// (team+league, case/period-insensitive via clubKey).
function boardForClub(team) {
  const k = clubKey(team);
  return loadBoards().find(b => b.club && clubKey(b.club) === k) || null;
}
// Lead Targets, auto-seeded from the saved board: flattens every slot's
// targets, attaches the slot's position label (not stored on the raw target
// itself — Key Targets only attaches it at render time), ranks by the
// newer `status` vocab where set and falls back to the older `level` (A/B/C)
// a board may still carry, then keeps the best 6 — "up to 6 targets" per spec.
const STATUS_RANK = Object.fromEntries(TARGET_STATUS_CHIPS.map((s, i) => [s.key, i]));
const LEVEL_RANK = { A: 0, B: 1, C: 2 };
function autoTargetsFromBoard(board) {
  if (!board) return [];
  const slots = FORMATIONS[board.formation] || FORMATIONS['4-2-3-1'];
  const slotLabel = {};
  slots.forEach(s => { slotLabel[s.id] = s.label; });
  const all = [];
  for (const slotId of Object.keys(board.targets || {})) {
    for (const t of board.targets[slotId] || []) all.push({ ...t, position: t.position || slotLabel[slotId] || null });
  }
  all.sort((a, b) => {
    const ra = a.status != null ? (STATUS_RANK[a.status] ?? 5) : (LEVEL_RANK[a.level] ?? 5);
    const rb = b.status != null ? (STATUS_RANK[b.status] ?? 5) : (LEVEL_RANK[b.level] ?? 5);
    return ra - rb;
  });
  return all.slice(0, 6);
}

function avgOf(nums) {
  const v = nums.filter(x => typeof x === 'number' && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Average squad career score for every team in the same league+season (same
// currentSquadFor season-aware roster rule this tool itself uses for the
// subject club), so "rank in league" compares like for like rather than
// against stale/future rosters. Memoised by the caller — O(leagueSize) calls
// into the player array, the same order of cost buildLeagueRanks already
// accepts elsewhere in the app.
function leagueAvgScoreRank(team, allTeams, players) {
  const peers = (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season));
  if (peers.length < 2) return null;
  const rows = peers.map(t => ({ team: t.team, avg: avgOf(currentSquadFor(players, t).map(p => p.careerScore)) }))
    .filter(r => r.avg != null)
    .sort((a, b) => b.avg - a.avg);
  const i = rows.findIndex(r => String(r.team).toLowerCase() === String(team.team).toLowerCase());
  return i < 0 ? null : { rank: i + 1, size: rows.length };
}

// A club picked via ClubPickerInput only carries {team, league} (it's built
// from the player array, not teams_final.json) — no season/attack/defence/
// etc. Team Index's own buttons already pass a full teams_final.json row
// (crest attached), so this is a no-op there; from Custom Scatter's entry
// point it resolves the fullest (latest-season) row so the KPI/tile data
// that only teams_final.json carries still works regardless of which of the
// two entry points opened this tool.
// Players and teams datasets spell league names differently (players' carry
// a trailing period, e.g. "England 4.", teams' don't — the long-documented
// download-script naming gotcha), so strip it before comparing either side.
const dropTrailingPeriod = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();
function resolveTeamRow(pick, allTeams) {
  if (!pick) return null;
  if (pick.season && pick.attack != null) return pick;
  if (!allTeams || !allTeams.length) return pick;
  const rows = allTeams.filter(t => String(t.team).toLowerCase() === String(pick.team).toLowerCase() && dropTrailingPeriod(t.league) === dropTrailingPeriod(pick.league));
  if (!rows.length) return pick;
  const latest = rows.slice().sort((a, b) => (a.season < b.season ? -1 : 1)).pop();
  return { ...latest, crest: pick.crest };
}

// ─── Headline — a typed sentence, **pink** highlight words ─────────────────
function headlineHtml(w, th, text) {
  if (!text.trim()) return `<div style="font-size:24px;color:${th.textFaint};">No headline written yet.</div>`;
  return `<div style="width:${w}px;font-size:34px;font-weight:700;line-height:1.35;color:${th.text};
        display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${mdPink(text)}</div>`;
}

// ─── Team performance tiles — league rank "Nth / N", quartile-coloured ─────
function perfTileHtml(w, th, label, rankInfo, typedFallback) {
  const color = rankInfo ? quartileColor(rankInfo) : '#64748b';
  const valueHtml = rankInfo
    ? `<span style="color:${color};">${ordinal(rankInfo.rank)}</span><span style="font-size:20px;font-weight:700;color:${th.textFaint};"> / ${rankInfo.size}</span>`
    : (typedFallback && typedFallback.trim()
        ? `<span style="font-size:26px;color:${th.text};">${esc(typedFallback)}</span>`
        : `<span style="color:${th.textFaint};">—</span>`);
  return `<div style="box-sizing:border-box;border:1px solid ${th.panelBorder};border-left:4px solid ${color};
              border-radius:9px;padding:12px 10px 12px 16px;background:${th.panelBg};">
      <div style="font-size:16px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:${th.textFaint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(label)}</div>
      <div style="margin-top:6px;font-size:30px;font-weight:800;line-height:1;white-space:nowrap;">${valueHtml}</div>
    </div>`;
}
function perfTilesRowHtml(y, h, th, tiles) {
  const innerW = W - 2 * PAGE_MARGIN_X, gap = 16;
  if (!tiles.length) return '';
  const w = Math.floor((innerW - gap * (tiles.length - 1)) / tiles.length);
  const html = tiles.map((t, i) => `<div style="position:absolute;left:${i * (w + gap)}px;top:0;width:${w}px;">${perfTileHtml(w, th, t.label, t.rankInfo, t.typedFallback)}</div>`).join('');
  return `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${html}</div>`;
}

// ─── WHERE WE ARE — vertical big-number stat list, exactly 3, hide no-value ─
function statRowHtml(th, label, value, sub) {
  return `<div>
      <div style="font-size:52px;font-weight:800;color:${th.text};line-height:1;">${esc(value)}</div>
      <div style="margin-top:8px;font-size:20px;font-weight:600;color:${th.textDim};">${esc(label)}${sub ? ` ${esc(sub)}` : ''}</div>
    </div>`;
}
function statsListHtml(w, th, kpis, perspective) {
  const rows = kpis.filter(k => k.value !== '—');
  const gap = 46;
  const headH = 36 + 16;
  const stacked = rows.map(k => `<div>${statRowHtml(th, k.label, k.value, k.sub)}</div>`).join(`<div style="height:${gap}px;"></div>`);
  const empty = !rows.length ? `<div style="color:${th.textFaint};font-size:20px;">No stats available.</div>` : '';
  const estRowH = 100;
  const contentH = headH + (rows.length ? rows.length * estRowH + (rows.length - 1) * gap : 24);
  const heading = perspective === 'we' ? 'Where We Are' : 'Where They Are';
  const html = `<div style="width:${w}px;">
      <div style="font-size:34px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:${th.accent};margin-bottom:20px;">${heading}</div>
      ${stacked}${empty}
    </div>`;
  return { html, contentH };
}

// ─── WHAT WE NEED — numbered needs, title + importance + one description
// line, pulled from a saved Key Targets board's own per-slot need ─────────
function needRowHtml(th, n, title, priority, description) {
  const pr = PRIORITY.find(p => p.key === priority);
  const chip = pr ? `<span style="margin-left:10px;padding:3px 11px;border-radius:7px;background:${pr.color};
      color:#1f2937;font-size:17px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;">${esc(pr.label)}</span>` : '';
  return `<div>
      <div style="display:flex;align-items:center;flex-wrap:wrap;">
        <span style="font-size:22px;font-weight:900;color:${th.accent};margin-right:8px;">#${n}</span>
        <span style="font-size:25px;font-weight:800;color:${th.text};">${esc(title)}</span>${chip}
      </div>
      ${description ? `<div style="margin-top:5px;font-size:20px;color:${th.textDim};line-height:1.3;
          display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;">${esc(description)}</div>` : ''}
    </div>`;
}
function whatWeNeedHtml(w, th, slots, needsPriority, needsTitle, needsText, board, perspective) {
  const order = { crucial: 0, important: 1, depth: 2 };
  const rows = slots
    .map(slot => {
      const need = getNeed(board, slot.id);
      const priority = needsPriority[slot.id] || (need && need.importance) || null;
      const title = (needsTitle[slot.id] || '').trim() || (need && need.title) || slot.label;
      const description = ((needsText[slot.id] ?? '').trim()) || (need && need.description) || '';
      return { priority, title, description };
    })
    .filter(r => r.priority || r.description)
    .sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3))
    .slice(0, 5);
  const gap = 22, headH = 34 + 20;
  const stacked = rows.map((r, i) => needRowHtml(th, i + 1, r.title, r.priority, r.description)).join(`<div style="height:${gap}px;"></div>`);
  const empty = !rows.length ? `<div style="color:${th.textFaint};font-size:20px;">No priorities flagged.</div>` : '';
  const estRowH = 88; // title line + a full 2-line description (line-clamped in needRowHtml)
  const contentH = headH + (rows.length ? rows.reduce((s, r) => s + (r.description ? estRowH : 36), 0) + (rows.length - 1) * gap : 24);
  const heading = perspective === 'we' ? 'What We Need' : 'What They Need';
  const html = `<div style="width:${w}px;">
      <div style="font-size:34px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:${th.accent};margin-bottom:20px;">${heading}</div>
      ${stacked}${empty}
    </div>`;
  return { html, contentH };
}

// ─── KEY TARGETS (was "Who We Want") — editable heading, up to 6 target
// rows, each POSITION badge + photo, name, club · age · fee, status ────────
function keyTargetsHtml(w, th, targets, heading, photoOverrides) {
  const shown = (targets || []).slice(0, 6);
  const gap = 16, headH = 34 + 20;
  const stacked = shown.map(t => targetProfileRowHtml(th, t, { showPosition: true, photoOverrides })).join(`<div style="height:${gap}px;"></div>`);
  const empty = !shown.length ? `<div style="color:${th.textFaint};font-size:20px;">No targets added yet.</div>` : '';
  const contentH = headH + (shown.length ? shown.length * 58 + (shown.length - 1) * gap : 24);
  const html = `<div style="width:${w}px;">
      <div style="font-size:34px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:${th.accent};margin-bottom:20px;">${esc((heading || '').trim() || 'Key Targets')}</div>
      ${stacked}${empty}
    </div>`;
  return { html, contentH };
}

// ─── Bottom line — Budget · Window · ESC slots · Outgoing, hide if empty ──
function bottomLineHtml(th, items) {
  const shown = items.filter(it => it.value && it.value.trim());
  if (!shown.length) return '';
  return shown.map(it => `<span style="color:${th.textDim};">${esc(it.label)}</span> <b style="color:${th.text};">${esc(it.value)}</b>`).join('&emsp;&emsp;');
}

// ─── Squad age/quality mini chart (kept only for buildSquadAgeProfileElement,
// the standalone "Squad Age Profile" export) ────────────────────────────────
function ageQualityChartSvg(w, h, th, squad, { labels = false, axisTitles = false } = {}) {
  const padL = axisTitles ? 76 : 46, padR = 24, padT = 20, padB = axisTitles ? 60 : 34;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const AGE_MIN = 16, AGE_MAX = 36;
  const xOf = (age) => padL + ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * plotW;
  const yOf = (score) => padT + (1 - Math.max(0, Math.min(100, score)) / 100) * plotH;
  const peakX1 = xOf(24), peakX2 = xOf(29);
  const pts = squad.filter(p => typeof p.age === 'number' && typeof p.careerScore === 'number');
  const dots = pts.map(p => {
    const cx = xOf(p.age), cy = yOf(p.careerScore);
    const label = labels ? `<text x="${cx.toFixed(1)}" y="${(cy - 11).toFixed(1)}" font-size="13" text-anchor="middle" fill="${th.textDim}">${escXml(shortName(p.name))}</text>` : '';
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7" fill="${gradeColor(p.careerScore)}" opacity="0.92" stroke="${th.bg}" stroke-width="1.5" />${label}`;
  }).join('');
  const gridY = [0, 25, 50, 75, 100].map(v => `<line x1="${padL}" y1="${yOf(v).toFixed(1)}" x2="${w - padR}" y2="${yOf(v).toFixed(1)}"
      stroke="${th.gridLine}" stroke-width="1" />
      <text x="${padL - 10}" y="${(yOf(v) + 5).toFixed(1)}" font-size="${axisTitles ? 16 : 11}" text-anchor="end" fill="${th.textFaint}">${v}</text>`).join('');
  const gridX = [18, 22, 26, 30, 34].map(a => `<text x="${xOf(a).toFixed(1)}" y="${h - padB + 26}" font-size="${axisTitles ? 16 : 11}" text-anchor="middle" fill="${th.textFaint}">${a}</text>`).join('');
  const axisTitleSvg = axisTitles ? `
      <text x="${padL + plotW / 2}" y="${h - 8}" font-size="20" font-weight="700" text-anchor="middle" fill="${th.textDim}">Age</text>
      <text x="20" y="${padT + plotH / 2}" font-size="20" font-weight="700" text-anchor="middle" fill="${th.textDim}" transform="rotate(-90 20 ${padT + plotH / 2})">Career score</text>` : '';
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <rect x="${peakX1.toFixed(1)}" y="${padT}" width="${(peakX2 - peakX1).toFixed(1)}" height="${plotH}" fill="#38bdf8" opacity="0.10" />
      <text x="${((peakX1 + peakX2) / 2).toFixed(1)}" y="${padT + (axisTitles ? 20 : 14)}" font-size="${axisTitles ? 15 : 10}" text-anchor="middle" fill="#7dd3fc">Peak age</text>
      ${gridY}${gridX}${axisTitleSvg}${dots}
    </svg>`;
}
function escXml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : name;
}

export function buildExecutiveSummaryElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, targets, board, perfTiles, kpis, slots, photoOverrides = {} } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const noHeader = overlay.headerColor === 'none';
  const headerHtml = noHeader ? '' : pageHeaderHtml(team, th, overlay.headerColor, 'Executive Summary');
  const bodyTop = noHeader ? 24 : PAGE_HEADER_H + 28;
  const bodyBottom = H - MARGIN_BOTTOM;

  let y = bodyTop;
  const headlineH = 130;
  const headlineBlockHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${y}px;width:${W - 2 * PAGE_MARGIN_X}px;height:${headlineH}px;">${headlineHtml(W - 2 * PAGE_MARGIN_X, th, overlay.headline)}</div>`;
  y += headlineH + GAP;

  const tilesH = perfTiles.length ? 86 : 0;
  const tilesHtml = perfTiles.length ? perfTilesRowHtml(y, tilesH, th, perfTiles) : '';
  if (perfTiles.length) y += tilesH + GAP * 1.6;

  const colTop = y, colBottom = bodyBottom - 50, colH = colBottom - colTop;
  const innerW = W - 2 * PAGE_MARGIN_X, colGap = 40;
  const colW = Math.floor((innerW - 2 * colGap) / 3);

  const stats = statsListHtml(colW, th, kpis, overlay.perspective);
  const need = whatWeNeedHtml(colW, th, slots, overlay.needsPriority, overlay.needsTitle, overlay.needsText, board, overlay.perspective);
  const want = keyTargetsHtml(colW, th, targets, overlay.targetsHeading, photoOverrides);

  const colsHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${colTop}px;width:${innerW}px;height:${colH}px;overflow:hidden;">
      <div style="position:absolute;left:0;top:0;width:${colW}px;">${stats.html}</div>
      <div style="position:absolute;left:${colW + colGap}px;top:0;width:${colW}px;">${need.html}</div>
      <div style="position:absolute;left:${2 * (colW + colGap)}px;top:0;width:${colW}px;">${want.html}</div>
    </div>`;

  const bottomHtml = bottomLineHtml(th, [
    { label: 'Budget', value: overlay.budgetText },
    { label: 'Window', value: overlay.windowText },
    { label: 'ESC slots', value: overlay.escSlotsText },
    { label: 'Potential outgoings', value: overlay.outgoingText },
  ]);
  const bottomBlockHtml = bottomHtml ? `<div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:0;
      padding-top:18px;border-top:1px solid ${th.panelBorder};font-size:22px;">${bottomHtml}</div>` : '';

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="es-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${headlineBlockHtml}
      ${tilesHtml}
      ${colsHtml}
      <div style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;">
        <div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:${MARGIN_BOTTOM - 30}px;">${bottomBlockHtml}</div>
      </div>
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Squad Age Profile — a separate, standalone 1920x1080 export ──────────
export function buildSquadAgeProfileElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, squad } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const noHeader = overlay.headerColor === 'none';
  const headerHtml = noHeader ? '' : pageHeaderHtml(team, th, overlay.headerColor, 'Squad Age Profile');
  const bodyTop = noHeader ? 24 : PAGE_HEADER_H + 28;
  const bodyBottom = H - MARGIN_BOTTOM;
  const bodyH = bodyBottom - bodyTop;
  const innerW = W - 2 * PAGE_MARGIN_X;

  const chart = ageQualityChartSvg(innerW - 40, bodyH - 40, th, squad, { labels: true, axisTitles: true });
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="sap-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${bodyTop}px;width:${innerW}px;height:${bodyH}px;
                  border:1px solid ${th.panelBorder};border-radius:12px;background:${th.panelBg};box-sizing:border-box;padding:20px;">
        ${chart}
      </div>
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function ExecutiveSummary({ players: playersProp, allTeams: allTeamsProp, initialTeam = null, onClose, onBack }) {
  const isMobile = useIsMobile();
  const [playerOverrides] = usePlayerOverrides();
  const players = useMemo(() => withPlayerOverrides(playersProp, playerOverrides), [playersProp, playerOverrides]);
  const [team, setTeam] = useState(initialTeam);
  // Team Index already has teams_final.json loaded (passed as allTeams); the
  // Custom Scatter entry point doesn't, so fetch it here the one time it's
  // actually needed — same fetch TeamIndex.js itself does.
  const [allTeamsFetched, setAllTeamsFetched] = useState([]);
  useEffect(() => {
    if (allTeamsProp) return;
    let live = true;
    fetch('/teams_final.json').then(r => r.ok ? r.json() : []).catch(() => []).then(d => { if (live) setAllTeamsFetched(d || []); });
    return () => { live = false; };
  }, [allTeamsProp]);
  const allTeams = allTeamsProp || allTeamsFetched;
  // Safety net for the real race: a club picked via ClubPickerInput before
  // this fetch lands resolves to the bare {team,league} pick (resolveTeamRow's
  // own fallback when allTeams is still empty) — no season/attack/etc, so the
  // header's season, every performance tile and most KPIs silently go blank.
  // Once allTeams actually arrives, re-resolve a still-incomplete team
  // against it so the real row replaces the bare pick.
  useEffect(() => {
    if (!team || (team.season && team.attack != null)) return;
    if (!allTeams || !allTeams.length) return;
    const resolved = resolveTeamRow(team, allTeams);
    if (resolved && resolved !== team && (resolved.season || resolved.attack != null)) setTeam(resolved);
  }, [team, allTeams]);
  const [overlay, setOverlay] = useState(() => emptyOverlay());
  const [photoOverrides, setPhotoOverrides] = usePhotoOverrides();
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);

  // Load/seed the club's saved overlay (or a fresh one, auto-seeded with the
  // matching Key Targets board's targets/top needs) whenever the club changes.
  useEffect(() => {
    if (!team) return;
    const saved = execSummaryStore.load(team);
    if (saved) {
      setOverlay({
        ...emptyOverlay(), ...saved,
        kpiKeys: (saved.kpiKeys && saved.kpiKeys.length) ? saved.kpiKeys : DEFAULT_KPI_KEYS.slice(),
        perfKeys: normalizePerfKeys(saved.perfKeys),
        perspective: saved.perspective === 'we' ? 'we' : 'they',
        targets: Array.isArray(saved.targets) ? saved.targets.map(t => ({ ...t, status: migrateTargetStatus(t.status) })) : saved.targets,
      });
      return;
    }
    const board = boardForClub(team);
    setOverlay({
      ...emptyOverlay(),
      formation: (board && board.formation) || '4-2-3-1',
      targets: autoTargetsFromBoard(board),
    });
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
  const slots = FORMATIONS[overlay.formation] || FORMATIONS['4-2-3-1'];
  const board = useMemo(() => (team ? boardForClub(team) : null), [team && team.team, team && team.league]);

  const avgAge = useMemo(() => avgOf(squad.map(p => p.age)), [squad]);
  const totalXValue = useMemo(() => squad.reduce((s, p) => s + (typeof p.xValue === 'number' ? p.xValue : 0), 0), [squad]);
  const scoreRank = useMemo(() => (team ? leagueAvgScoreRank(team, allTeams, players) : null), [team, allTeams, players]);
  const contractCounts = useMemo(() => {
    if (!team || !team.season) return { thisSeason: 0, next: 0 };
    const end = seasonEndYear(team.season);
    let thisSeason = 0, next = 0;
    squad.forEach(p => {
      const cy = Number(p.contractYear);
      if (!cy || !end) return;
      const yrs = cy - end;
      if (yrs <= 0) thisSeason++; else if (yrs === 1) next++;
    });
    return { thisSeason, next };
  }, [squad, team]);

  const kpiValueFor = (key) => {
    switch (key) {
      case 'squadQualityRank': return { label: 'squad quality', value: scoreRank ? ordinal(scoreRank.rank) : '—', sub: scoreRank ? `of ${scoreRank.size}` : '' };
      case 'avgAge': return { label: 'average age', value: avgAge != null ? avgAge.toFixed(1) : '—' };
      case 'contractsExpiring': return { label: 'contracts expire this summer', value: contractCounts.thisSeason || '—' };
      case 'escSlots': return { label: 'ESC slots used / available', value: `${overlay.escUsed || '0'} / ${overlay.escAvailable || '—'}` };
      case 'xValue': return { label: 'total xValue', value: totalXValue ? formatMoney(totalXValue) : '—' };
      case 'squadCost': return { label: (overlay.squadCostSub || '').trim() || 'squad cost', value: (overlay.squadCostValue || '').trim() || '—' };
      default: return { label: key, value: '—' };
    }
  };
  const kpis = overlay.kpiKeys.slice(0, 3).map(kpiValueFor);

  const perfTiles = useMemo(() => {
    if (!team) return [];
    return overlay.perfKeys.map(key => {
      if (!key) return null;
      let rankInfo;
      if (key === 'position') rankInfo = (team.pointsRank != null && team.leagueSize != null) ? { rank: team.pointsRank, size: team.leagueSize } : null;
      else if (key === 'xposition') rankInfo = (team.xPointsRank != null && team.leagueSize != null) ? { rank: team.xPointsRank, size: team.leagueSize } : null;
      else rankInfo = PERF_SOURCES[key] ? metricRank(team, allTeams, PERF_SOURCES[key]) : null;
      return {
        key, label: (PERF_TILES.find(t => t.key === key) || {}).label || key,
        rankInfo, typedFallback: key === 'xposition' ? overlay.xPositionText : null,
      };
    }).filter(Boolean);
  }, [team, allTeams, overlay.perfKeys, overlay.xPositionText]);

  const targets = overlay.targets || [];

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => { if (team) execSummaryStore.save(team, overlay); };

  const toggleKpi = (key) => {
    const has = overlay.kpiKeys.includes(key);
    if (has) {
      if (overlay.kpiKeys.length <= 1) return;
      patch({ kpiKeys: overlay.kpiKeys.filter(k => k !== key) });
    } else {
      if (overlay.kpiKeys.length >= 3) return;
      patch({ kpiKeys: [...overlay.kpiKeys, key] });
    }
  };
  const setPerfSlot = (i, key) => {
    const next = overlay.perfKeys.slice();
    next[i] = key || null;
    patch({ perfKeys: next });
  };

  const patchTarget = (id, p) => patch({ targets: targets.map(t => t.id === id ? { ...t, ...p } : t) });

  const handleDownload = async (kind = 'summary') => {
    if (!team) return;
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      if (kind === 'summary') {
        targets.forEach(t => {
          if (t.kind === 'player') { urls.push(photoUrl(t.name, t.team)); if (t.team) urls.push(teamCrest(t.team)); }
        });
      }
      const images = await preloadImages(urls.filter(Boolean), (d, t2) => setProgress(`Images ${d}/${t2}`));
      setProgress('Rendering…');
      el = kind === 'summary'
        ? buildExecutiveSummaryElement({ team, overlay, targets, board, perfTiles, kpis, slots, photoOverrides }, { images })
        : buildSquadAgeProfileElement({ team, overlay, squad }, { images });
      const rootId = kind === 'summary' ? '#es-root' : '#sap-root';
      const cardNode = el.querySelector(rootId) || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[overlay.theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      const suffix = kind === 'summary' ? 'executive_summary' : 'squad_age_profile';
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_${suffix}.png`);
    } catch (e) {
      console.error('[ExecutiveSummary] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false); setProgress('');
    }
  };

  const back = onBack || onClose;

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 400, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Executive Summary</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Club</label>
          <ClubPickerInput players={players} value={team} onChange={c => setTeam(resolveTeamRow(c, allTeams))} />
        </div>

        {!team && <div style={UI.note}>Pick a club to auto-fill the summary.</div>}

        {team && (
          <>
            <div style={UI.block}>
              <label style={UI.label}>Formation (What We Need source)</label>
              <select style={UI.select} value={overlay.formation} onChange={e => patch({ formation: e.target.value })}>
                {Object.keys(FORMATIONS).map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Theme</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {['dark', 'light'].map(t => (
                  <button key={t} onClick={() => patch({ theme: t })}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${overlay.theme === t ? '#3b7de8' : '#1e2d45'}`,
                             background: overlay.theme === t ? '#0e2040' : 'transparent',
                             color: overlay.theme === t ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{t}</button>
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
                  const on = (overlay.headerColor || null) === hex;
                  return (
                    <button key={name} title={name} onClick={() => patch({ headerColor: hex })}
                      style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                               border: on ? '2px solid #60a5fa' : '1px solid #1e2d45',
                               background: hex || 'linear-gradient(135deg,rgb(23,26,77),rgb(17,22,42))' }} />
                  );
                })}
                <input type="color" title="Custom colour" value={(overlay.headerColor && overlay.headerColor !== 'none') ? overlay.headerColor : '#1e3a8a'}
                  onChange={e => patch({ headerColor: e.target.value })}
                  style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
                <button title="No header" onClick={() => patch({ headerColor: 'none' })}
                  style={{ padding: '0 9px', height: 26, borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                           border: overlay.headerColor === 'none' ? '2px solid #60a5fa' : '1px solid #1e2d45',
                           background: 'transparent', color: overlay.headerColor === 'none' ? '#93c5fd' : '#8b98ad' }}>None</button>
              </div>
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Perspective (drives the first two column headings)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[['we', 'We'], ['they', 'They']].map(([v, label]) => (
                  <button key={v} onClick={() => patch({ perspective: v })}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                             border: `1px solid ${overlay.perspective === v ? '#3b7de8' : '#1e2d45'}`,
                             background: overlay.perspective === v ? '#0e2040' : 'transparent',
                             color: overlay.perspective === v ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Headline (**bold** = pink highlight)</label>
              <textarea style={{ ...UI.input, minHeight: 72, resize: 'vertical', fontFamily: 'inherit' }}
                value={overlay.headline} onChange={e => patch({ headline: e.target.value })}
                placeholder="e.g. A top-10 possession side that lacks a cutting edge. **Two starters** turn a mid-table squad into a **play-off contender**." />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Team performance tiles — 5 slots, each pick from the list (league rank, never a raw score)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 6 }}>
                {overlay.perfKeys.map((key, i) => (
                  <select key={i} style={UI.select} value={key || ''} onChange={e => setPerfSlot(i, e.target.value)}>
                    <option value="">— none —</option>
                    {PERF_TILES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </select>
                ))}
              </div>
              {overlay.perfKeys.includes('xposition') && (
                <input style={UI.input} value={overlay.xPositionText} onChange={e => patch({ xPositionText: e.target.value })}
                  placeholder="xPosition fallback if no xPts data, e.g. 6th (xG model)" />
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Where We Are — pick exactly 3 (hidden automatically if a stat has no value)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {KPI_CATALOG.map(k => {
                  const on = overlay.kpiKeys.includes(k.key);
                  return (
                    <button key={k.key} onClick={() => toggleKpi(k.key)}
                      style={{ padding: '5px 9px', borderRadius: 6, fontSize: 10.5, fontWeight: 700, cursor: 'pointer',
                               border: `1px solid ${on ? '#3b7de8' : '#1e2d45'}`, background: on ? '#0e2040' : 'transparent',
                               color: on ? '#93c5fd' : '#8b98ad' }}>{k.label}</button>
                  );
                })}
              </div>
              <div style={UI.note}>{overlay.kpiKeys.length}/3 selected.</div>
            </div>

            {overlay.kpiKeys.includes('escSlots') && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={UI.label}>ESC slots</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input style={{ ...UI.input, flex: 1 }} value={overlay.escUsed} onChange={e => patch({ escUsed: e.target.value })} placeholder="Used" />
                  <input style={{ ...UI.input, flex: 1 }} value={overlay.escAvailable} onChange={e => patch({ escAvailable: e.target.value })} placeholder="Available" />
                </div>
              </div>
            )}

            {overlay.kpiKeys.includes('squadCost') && (
              <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <label style={UI.label}>Squad cost (manually typed)</label>
                <input style={{ ...UI.input, marginBottom: 6 }} value={overlay.squadCostValue} onChange={e => patch({ squadCostValue: e.target.value })} placeholder="e.g. £14.2m" />
                <input style={UI.input} value={overlay.squadCostSub} onChange={e => patch({ squadCostSub: e.target.value })} placeholder="Optional sub-label, e.g. annual wages / total fees" />
              </div>
            )}

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>What We Need (auto-pulled from a saved Key Targets board's per-slot need; override here — max 5)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {slots.map(slot => {
                  const need = getNeed(board, slot.id) || emptyNeed();
                  return (
                    <div key={slot.id} style={{ paddingBottom: 6, borderBottom: '1px solid #101a2c' }}>
                      <div style={{ display: 'flex', gap: 5, alignItems: 'center', marginBottom: 3 }}>
                        <span style={{ width: 34, flexShrink: 0, fontSize: 10, fontWeight: 800, color: '#6f7c92' }}>{slot.label}</span>
                        {PRIORITY.map(p => (
                          <button key={p.key} onClick={() => patch({ needsPriority: { ...overlay.needsPriority, [slot.id]: overlay.needsPriority[slot.id] === p.key ? null : p.key } })}
                            title={p.label}
                            style={{ width: 16, height: 16, borderRadius: '50%', flexShrink: 0, cursor: 'pointer',
                                     border: `1px solid ${p.color}`, background: (overlay.needsPriority[slot.id] || need.importance) === p.key ? p.color : 'transparent' }} />
                        ))}
                        <input style={{ ...UI.input, flex: 1, padding: '3px 6px', fontSize: 10.5 }}
                          value={overlay.needsTitle[slot.id] ?? ''} placeholder={need.title || `Title, e.g. Starting ${slot.label}`}
                          onChange={e => patch({ needsTitle: { ...overlay.needsTitle, [slot.id]: e.target.value } })} />
                      </div>
                      <input style={{ ...UI.input, padding: '3px 6px', fontSize: 10.5 }}
                        value={overlay.needsText[slot.id] ?? ''} placeholder={need.description || 'Description…'}
                        onChange={e => patch({ needsText: { ...overlay.needsText, [slot.id]: e.target.value } })} />
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Third column heading</label>
              <input style={UI.input} value={overlay.targetsHeading} onChange={e => patch({ targetsHeading: e.target.value })} placeholder="Key Targets" />
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Key Targets (up to 6 — auto-seeded from a saved Key Targets board)</label>
              {targets.map((t, i) => (
                <div key={t.id || i} style={{ padding: '6px 0', borderBottom: i < targets.length - 1 ? '1px solid #101a2c' : 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</span>
                    {t.kind === 'player' && <PhotoUploadButton playerKeyVal={playerKey(t)} photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides} />}
                    <button onClick={() => patch({ targets: targets.filter((_, j) => j !== i) })} style={{ background: 'transparent', border: 'none', color: '#64748b', fontSize: 13, cursor: 'pointer' }}>×</button>
                  </div>
                  <input style={{ ...UI.input, padding: '3px 6px', fontSize: 10.5, marginTop: 4 }}
                    value={t.position || ''} placeholder="Position, e.g. RCB"
                    onChange={e => patchTarget(t.id, { position: e.target.value })} />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                    {TARGET_STATUS_CHIPS.map(s => (
                      <button key={s.key} onClick={() => patchTarget(t.id, { status: t.status === s.key ? null : s.key })}
                        style={{ padding: '2px 6px', borderRadius: 4, fontSize: 8.5, fontWeight: 700, cursor: 'pointer',
                                 border: `1px solid ${s.color}`, background: t.status === s.key ? s.color + '33' : 'transparent', color: s.color }}>{resolveTargetStatusLabel(s.key)}</button>
                    ))}
                  </div>
                </div>
              ))}
              {targets.length < 6 && (
                <TargetAdder players={players} onAdd={(t) => patch({ targets: [...targets, t] })} />
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Bottom line (each item typed; hidden if empty)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <input style={UI.input} value={overlay.budgetText} onChange={e => patch({ budgetText: e.target.value })} placeholder="Budget, e.g. £3m" />
                <input style={UI.input} value={overlay.windowText} onChange={e => patch({ windowText: e.target.value })} placeholder="Window, e.g. January 2027" />
                <input style={UI.input} value={overlay.escSlotsText} onChange={e => patch({ escSlotsText: e.target.value })} placeholder="ESC slots, e.g. 2 available" />
                <input style={UI.input} value={overlay.outgoingText} onChange={e => patch({ outgoingText: e.target.value })} placeholder="Potential outgoings, e.g. Cabango (sell)" />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={() => handleDownload('summary')} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? (progress || 'Working…') : 'Download Executive Summary (1920×1080)'}
            </button>
            <button onClick={() => handleDownload('ageProfile')} disabled={downloading}
              style={{ width: '100%', marginTop: 8, padding: '10px 0', borderRadius: 8, cursor: downloading ? 'default' : 'pointer',
                       border: '1px solid #3b7de8', background: 'transparent', color: '#93c5fd', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? (progress || 'Working…') : 'Download Squad Age Profile (1920×1080)'}
            </button>
          </>
        )}
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure the summary on the left, then download — no live on-canvas preview; the PNG is the preview.
      </div>
    </div>
  );
}

// Minimal search-to-add control for the Who We Want list — the same
// search-then-pick shape as KeyTargetsBoard's TargetSlotEditor, simplified
// to a flat max-3 list rather than one search per formation slot.
function TargetAdder({ players, onAdd }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const t = q.trim();
    if (t.length < 2) return [];
    return (players || []).filter(p => p && p.name && foldIncludes(p.name, t))
      .sort((a, b) => (b.careerScore || 0) - (a.careerScore || 0)).slice(0, 8);
  }, [q, players]);
  const addPlayer = (p) => {
    onAdd({
      id: `${p.name}|${p.team}:${Date.now()}`, kind: 'player', key: `${p.name}|${p.team}`, name: p.name, team: p.team, league: p.league,
      age: (typeof p.age === 'number' ? p.age : null), score: (typeof p.careerScore === 'number' ? p.careerScore : null),
      xValue: (typeof p.xValue === 'number' ? p.xValue : null), fee: '', status: null, note: '', position: null,
    });
    setQ('');
  };
  const addTyped = () => { const name = q.trim(); if (!name) return; onAdd({ id: `typed:${Date.now()}`, kind: 'text', name, fee: '', status: null, note: '', position: null }); setQ(''); };
  return (
    <div style={{ marginTop: 6 }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search any player…" style={{ ...UI.input, fontSize: 11 }} />
      {results.map(p => (
        <div key={`${p.name}|${p.team}`} onClick={() => addPlayer(p)} style={{ padding: '4px 2px', cursor: 'pointer', fontSize: 11, color: '#c8d2e0', borderBottom: '1px solid #101a2c' }}>
          {p.name} <span style={{ color: '#55617a' }}>· {p.team}</span>
        </div>
      ))}
      {q.trim().length >= 2 && !results.length && (
        <button onClick={addTyped} style={{ marginTop: 4, width: '100%', padding: '4px 0', background: 'transparent', border: '1px dashed #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, cursor: 'pointer' }}>
          + Add "{q.trim()}" as a typed name
        </button>
      )}
    </div>
  );
}
