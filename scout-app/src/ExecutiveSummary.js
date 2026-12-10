// ExecutiveSummary.js — "Executive Summary" plan page (Item 1): the first
// page of Matty's recruitment plan deck, same 1920x1080 dark Montserrat
// language as his Canva slides (pink section headings, white body). Reuses
// this app's established export convention — a sidebar editor + a PNG-only
// preview, the same fixed-canvas/absolutely-positioned-regions technique
// every other export tool here uses (KeyTargetsBoard.js/SquadDepth.js) —
// rather than inventing a new one for two new tools at once.
//
// Reachable both from Team Index (a club already selected, via the new
// SUMMARY button) and from Custom Scatter (a sibling full-screen mode, same
// convention as its own "Key Targets Board" button) — `initialTeam` is set
// in the former case and null in the latter, where ClubPickerInput picks one.
//
// 2026-12-10 simplification pass (slide-size legibility): bigger minimum
// font sizes throughout, only 4 editable KPI tiles, Position Needs is now a
// ranked list (only positions that need work, max 5) instead of a strip
// across every formation slot, Top Targets is a compact vertical list (max
// 4, no empty placeholder boxes), recommendations became 3 numbered
// headline+line cards plus a budget/window pill, performance chips moved
// behind an optional toggle, and the age/quality chart moved out to its own
// separate "Squad Age Profile" export (buildSquadAgeProfileElement below).
import React, { useState, useMemo, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueFlag, leagueLogo, leagueDisplayName } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import {
  preloadImages, setSharedImageMap, UI, esc, gradeColor, formatMoney, playerKey, foldIncludes,
  seasonEndYear, leagueSizeFor, findCoachForTeam,
} from './TeamReport';
import {
  CANVA_W, CANVA_H, HEADER_COLOR_PRESETS, headerInkFor, FORMATIONS,
} from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { loadBoards } from './boardStorage';
import { currentSquadFor } from './SquadDepth';
import { PRIORITY, execSummaryStore, clubKey } from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const HDR_H = 150, GAP = 18, MARGIN_X = 48, MARGIN_BOTTOM = 48;
const LEVEL_COLOR = { A: '#22c55e', B: '#f97316', C: '#eab308' };

// ─── KPI catalog — exactly 4 shown at once, user-pickable ───────────────────
const KPI_CATALOG = [
  { key: 'squadSize', label: 'Squad size' },
  { key: 'avgAge', label: 'Avg age' },
  { key: 'avgScore', label: 'Avg career score' },
  { key: 'totalXValue', label: 'Total xValue' },
  { key: 'contractsExpiring', label: 'Contracts expiring' },
  { key: 'escSlots', label: 'ESC slots' },
  { key: 'loans', label: 'Loans' },
];
const DEFAULT_KPI_KEYS = ['avgScore', 'avgAge', 'contractsExpiring', 'escSlots'];

function emptyOverlay() {
  return {
    theme: 'dark', headerColor: null, formation: '4-2-3-1', coach: '',
    escUsed: '', escAvailable: '', loansOut: '',
    kpiKeys: DEFAULT_KPI_KEYS.slice(),
    showChips: false,
    needsPriority: {}, needsText: {},
    targets: null, // null = not yet touched -> auto-seed from a Key Targets board
    recommendations: [{ headline: '', line: '' }, { headline: '', line: '' }, { headline: '', line: '' }],
    windowBudget: '',
  };
}

// The matching Key Targets board for this club, if one was saved — same
// club-match rule KeyTargetsBoard itself uses for "Show current squad"
// (team+league, case/period-insensitive via clubKey).
function boardForClub(team) {
  const k = clubKey(team);
  return loadBoards().find(b => b.club && clubKey(b.club) === k) || null;
}
function autoTargetsFromBoard(board) {
  if (!board) return [];
  const order = { A: 0, B: 1, C: 2 };
  const all = [];
  for (const slotId of Object.keys(board.targets || {})) {
    for (const t of board.targets[slotId] || []) all.push({ ...t, slotId });
  }
  all.sort((a, b) => (order[a.level] ?? 3) - (order[b.level] ?? 3));
  return all.slice(0, 4);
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
// point it resolves the fullest (latest-season) row so the KPI/chip data
// that only teams_final.json carries still works regardless of which of the
// two entry points opened this tool.
function resolveTeamRow(pick, allTeams) {
  if (!pick) return null;
  if (pick.season && pick.attack != null) return pick;
  if (!allTeams || !allTeams.length) return pick;
  const rows = allTeams.filter(t => String(t.team).toLowerCase() === String(pick.team).toLowerCase() && String(t.league) === String(pick.league));
  if (!rows.length) return pick;
  const latest = rows.slice().sort((a, b) => (a.season < b.season ? -1 : 1)).pop();
  return { ...latest, crest: pick.crest };
}

function resolveTargetPlayer(t, players) {
  if (t.kind !== 'player') return null;
  return (players || []).find(p => playerKey(p) === t.key) || null;
}
function targetNote(t, players) {
  const p = resolveTargetPlayer(t, players);
  if (!p) return '';
  if (p.gbeTotal != null) return `${p.gbeTotal} GBE pts${p.escEligible ? ' · ESC' : ''}`;
  return p.escEligible ? 'ESC eligible' : '';
}

// ─── KPI tile row — 4 tiles, big 64px numbers ───────────────────────────────
function kpiTileHtml(left, w, th, label, value, sub) {
  return `<div style="position:absolute;left:${left}px;top:0;width:${w}px;height:100%;
              border:1px solid ${th.panelBorder};border-radius:12px;box-sizing:border-box;
              padding:20px 24px;background:${th.panelBg};">
      <div style="font-size:20px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${th.textFaint};">${esc(label)}</div>
      <div style="font-size:64px;font-weight:800;color:${th.text};margin-top:8px;line-height:1;">${esc(value)}</div>
      ${sub ? `<div style="font-size:20px;color:${th.textDim};margin-top:8px;">${esc(sub)}</div>` : ''}
    </div>`;
}
function kpiRowHtml(y, h, th, kpis) {
  const innerW = W - 2 * MARGIN_X, gap = 20;
  const tileW = Math.floor((innerW - gap * (kpis.length - 1)) / kpis.length);
  const tiles = kpis.map((k, i) => kpiTileHtml(i * (tileW + gap), tileW, th, k.label, k.value, k.sub)).join('');
  return `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${tiles}</div>`;
}

// ─── Team performance chips (optional toggle, off by default) ──────────────
function chipHtml(left, w, th, label, score) {
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score));
  const col = score == null ? '#475569' : gradeColor(score);
  return `<div style="position:absolute;left:${left}px;top:0;width:${w}px;height:100%;box-sizing:border-box;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <span style="font-size:20px;font-weight:700;color:${th.text};">${esc(label)}</span>
        <span style="font-size:22px;font-weight:800;color:${col};">${score == null ? '—' : score.toFixed(1)}</span>
      </div>
      <div style="margin-top:8px;height:10px;border-radius:5px;background:${th.panelBorder};overflow:hidden;">
        <div style="width:${pct}%;height:100%;background:${col};"></div>
      </div>
    </div>`;
}
function chipsRowHtml(y, h, th, chips) {
  const innerW = W - 2 * MARGIN_X, gap = 20;
  const w = Math.floor((innerW - gap * (chips.length - 1)) / chips.length);
  const html = chips.map((c, i) => chipHtml(i * (w + gap), w, th, c.label, c.score)).join('');
  return `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${html}</div>`;
}

// ─── Position needs — ranked list, only positions that need work, max 5 ────
function needRowHtml(th, slot, priority, need) {
  const pr = PRIORITY.find(p => p.key === priority);
  const col = pr ? pr.color : '#64748b';
  const wordDark = priority === 'depth'; // yellow needs dark text for contrast
  return `<div style="border:1px solid ${th.panelBorder};border-radius:10px;padding:14px 18px;background:${th.panelBg};">
      <div style="display:flex;align-items:center;gap:12px;">
        <span style="display:inline-block;padding:5px 12px;border-radius:7px;background:#b8bfc9;color:#1f2937;
                    font-size:20px;font-weight:900;letter-spacing:.04em;">${esc(slot.label)}</span>
        <span style="display:inline-block;padding:5px 14px;border-radius:7px;background:${col};
                    color:${wordDark ? '#1f2937' : '#fff'};font-size:20px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;">${esc(pr ? pr.label : '—')}</span>
      </div>
      <div style="margin-top:10px;font-size:24px;color:${th.text};line-height:1.3;">${esc(need || '—')}</div>
    </div>`;
}
function needsListHtml(w, h, th, slots, needsPriority, needsText, autoNeeds) {
  const order = { crucial: 0, important: 1, depth: 2 };
  const rows = slots
    .map(slot => ({ slot, priority: needsPriority[slot.id] || null, text: (needsText[slot.id] || '').trim() || autoNeeds[slot.id] || '' }))
    .filter(r => r.priority || r.text)
    .sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3))
    .slice(0, 5);
  const gap = 14;
  // Fixed per-row height — the editor's own UI caps need text to one short
  // line, so there's no wrapping to account for.
  const rowH = 108;
  const stacked = rows.map((r, i) => `<div style="position:absolute;left:0;top:${i * (rowH + gap)}px;width:${w}px;">${needRowHtml(th, r.slot, r.priority, r.text)}</div>`).join('');
  const empty = !rows.length ? `<div style="color:${th.textFaint};font-size:22px;margin-top:8px;">No position needs flagged.</div>` : '';
  return `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;">
      <div style="font-size:38px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:${th.accent};margin-bottom:18px;">Position needs</div>
      <div style="position:relative;">${stacked}</div>
      ${empty}
    </div>`;
}

// ─── Top targets — compact vertical list, max 4, no empty placeholders ──────
function targetRowHtml(th, t, players) {
  const img = t.kind === 'player' ? photoUrl(t.name, t.team) : null;
  const crestUrl = t.kind === 'player' && t.team ? teamCrest(t.team) : null;
  const note = targetNote(t, players);
  const feeOrX = t.fee || (t.xValue != null ? formatMoney(t.xValue) : null);
  const levelChip = t.level ? `<span style="flex-shrink:0;width:40px;height:40px;line-height:40px;text-align:center;
      border-radius:8px;background:${LEVEL_COLOR[t.level] || '#64748b'};color:#0b1220;font-size:22px;font-weight:900;">${t.level}</span>` : '';
  return `<div style="border:1px solid ${th.panelBorder};border-radius:12px;padding:14px 18px;display:flex;gap:16px;align-items:center;background:${th.panelBg};">
      <div style="width:70px;height:70px;border-radius:50%;flex-shrink:0;background-color:#1a2233;
                  background-image:url('${img || ''}');background-size:cover;background-position:center top;"></div>
      <div style="min-width:0;flex:1;">
        <div style="font-size:30px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</div>
        <div style="margin-top:4px;font-size:22px;color:${th.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:7px;">
          ${crestUrl ? `<img src="${esc(crestUrl)}" style="width:20px;height:20px;object-fit:contain;flex-shrink:0;" />` : ''}
          ${[t.team, t.age != null ? `${t.age}y` : null, feeOrX, note || null].filter(Boolean).join(' · ')}
        </div>
      </div>
      ${levelChip}
    </div>`;
}
function targetsListHtml(w, h, th, targets, players) {
  const shown = targets.slice(0, 4);
  const gap = 14, rowH = 108;
  const stacked = shown.map((t, i) => `<div style="position:absolute;left:0;top:${i * (rowH + gap)}px;width:${w}px;">${targetRowHtml(th, t, players)}</div>`).join('');
  const empty = !shown.length ? `<div style="color:${th.textFaint};font-size:22px;margin-top:8px;">No targets added yet.</div>` : '';
  return `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;">
      <div style="font-size:38px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:${th.accent};margin-bottom:18px;">Top targets</div>
      <div style="position:relative;">${stacked}</div>
      ${empty}
    </div>`;
}

// ─── Squad age/quality mini chart (shared by the inline toggle — kept here
// only for buildSquadAgeProfileElement's full-size version below) ──────────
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

// ─── THE PLAN — 3 numbered recommendation cards + a budget/window pill ─────
function planCardHtml(w, th, n, rec) {
  return `<div style="width:${w}px;box-sizing:border-box;">
      <div style="display:flex;align-items:flex-start;gap:12px;">
        <span style="flex-shrink:0;font-size:32px;font-weight:900;color:${th.accent};">${n}.</span>
        <div style="min-width:0;">
          <div style="font-size:28px;font-weight:800;color:${th.text};line-height:1.25;">${esc(rec.headline || '—')}</div>
          ${rec.line ? `<div style="margin-top:6px;font-size:22px;color:${th.textDim};line-height:1.3;">${esc(rec.line)}</div>` : ''}
        </div>
      </div>
    </div>`;
}
function planHtml(w, h, th, recommendations, windowBudget) {
  const innerGap = 28;
  const colW = Math.floor((w - innerGap * 2) / 3);
  const cards = recommendations.map((r, i) => `<div style="position:absolute;left:${i * (colW + innerGap)}px;top:0;width:${colW}px;">${planCardHtml(colW, th, i + 1, r)}</div>`).join('');
  const pill = windowBudget ? `<span style="display:inline-block;margin-top:22px;padding:10px 22px;border-radius:30px;
      background:${th.accent};color:#140a12;font-size:24px;font-weight:800;">${esc(windowBudget)}</span>` : '';
  return `<div style="width:${w}px;height:${h}px;box-sizing:border-box;">
      <div style="font-size:38px;font-weight:800;text-transform:uppercase;letter-spacing:.02em;color:${th.accent};margin-bottom:18px;">The Plan</div>
      <div style="position:relative;height:140px;">${cards}</div>
      ${pill}
    </div>`;
}

// ─── Header (shared by both exports; title text is parameterised) ─────────
function summaryHeaderHtml(team, th, headerColor, coach, formation, titleText) {
  const ink = headerInkFor(headerColor) || { bg: th.headerBg, border: th.headerBorder, text: th.text, textFaint: th.textFaint, accent: th.accent };
  const crestUrl = teamCrest(team.team);
  const logoUrl = leagueLogo(team.league);
  const flagUrl = leagueFlag(team.league);
  const leagueName = esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league);
  const crestSize = 98, crestTop = Math.round((HDR_H - crestSize) / 2);
  const crestHtml = crestUrl ? `<img src="${esc(crestUrl)}" style="position:absolute;left:44px;top:${crestTop}px;width:${crestSize}px;height:${crestSize}px;object-fit:contain;" />` : '';
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:22px;height:22px;object-fit:contain;flex-shrink:0;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:22px;height:15px;object-fit:cover;border-radius:2px;flex-shrink:0;" />` : '');
  const textLeft = crestUrl ? 44 + crestSize + 24 : 44;
  const nameMaxW = Math.max(160, Math.min(900, W - textLeft - 420));
  const subtitle = [
    `<span style="font-size:20px;color:${ink.text};font-weight:600;">${leagueName}</span>`,
    team.season ? `<span style="font-size:20px;color:${ink.textFaint};">${esc(team.season)}</span>` : null,
    formation ? `<span style="font-size:20px;color:${ink.textFaint};">${esc(formation)}</span>` : null,
    coach ? `<span style="font-size:20px;color:${ink.textFaint};">Coach: ${esc(coach)}</span>` : null,
  ].filter(Boolean).join('<span style="color:' + ink.textFaint + ';margin:0 8px;">·</span>');
  return `<div style="position:absolute;top:0;left:0;width:${W}px;height:${HDR_H}px;
              background:${ink.bg};border-bottom:1px solid ${ink.border};box-sizing:border-box;z-index:30;">
      ${crestHtml}
      <div style="position:absolute;left:${textLeft}px;top:26px;font-size:38px;font-weight:800;color:${ink.text};
                  white-space:nowrap;max-width:${nameMaxW}px;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.3px;">${esc(team.team)}</div>
      <div style="position:absolute;left:${textLeft}px;top:82px;display:flex;align-items:center;gap:9px;">
        ${badgeHtml}${subtitle}
      </div>
      <div style="position:absolute;right:48px;top:0;height:${HDR_H}px;display:flex;align-items:center;">
        <div style="font-size:30px;font-weight:800;color:${ink.accent};letter-spacing:.01em;white-space:nowrap;">${esc(titleText)}</div>
      </div>
    </div>`;
}

export function buildExecutiveSummaryElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, targets, players, chips, kpis, slots, autoNeeds } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const noHeader = overlay.headerColor === 'none';
  const headerHtml = noHeader ? '' : summaryHeaderHtml(team, th, overlay.headerColor, overlay.coach, overlay.formation, 'Executive Summary');
  const bodyTop = (noHeader ? 24 : HDR_H + GAP);
  const bodyBottom = H - MARGIN_BOTTOM;

  const kpiH = 166, chipsH = overlay.showChips ? 92 : 0, planH = 290, gap = GAP;
  let y = bodyTop;
  const kpiHtml = kpiRowHtml(y, kpiH, th, kpis); y += kpiH + gap;
  const chipsHtml = overlay.showChips ? chipsRowHtml(y, chipsH, th, chips) : '';
  if (overlay.showChips) y += chipsH + gap;
  const midTop = y;
  const midBottom = bodyBottom - planH - gap;
  const midH = midBottom - midTop;
  const innerW = W - 2 * MARGIN_X, midGap = 32;
  const leftW = Math.floor((innerW - midGap) * 0.52), rightW = innerW - leftW - midGap;
  const midHtml = `<div style="position:absolute;left:${MARGIN_X}px;top:${midTop}px;width:${innerW}px;height:${midH}px;">
      <div style="position:absolute;left:0;top:0;width:${leftW}px;height:${midH}px;">${needsListHtml(leftW, midH, th, slots, overlay.needsPriority, overlay.needsText, autoNeeds)}</div>
      <div style="position:absolute;left:${leftW + midGap}px;top:0;width:${rightW}px;height:${midH}px;">${targetsListHtml(rightW, midH, th, targets, players)}</div>
    </div>`;
  const planHtmlStr = `<div style="position:absolute;left:${MARGIN_X}px;top:${bodyBottom - planH}px;width:${innerW}px;height:${planH}px;">
      ${planHtml(innerW, planH, th, overlay.recommendations, overlay.windowBudget)}
    </div>`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="es-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${kpiHtml}
      ${chipsHtml}
      ${midHtml}
      ${planHtmlStr}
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
  const headerHtml = noHeader ? '' : summaryHeaderHtml(team, th, overlay.headerColor, overlay.coach, overlay.formation, 'Squad Age Profile');
  const bodyTop = (noHeader ? 24 : HDR_H + GAP);
  const bodyBottom = H - MARGIN_BOTTOM;
  const bodyH = bodyBottom - bodyTop;
  const innerW = W - 2 * MARGIN_X;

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
      <div style="position:absolute;left:${MARGIN_X}px;top:${bodyTop}px;width:${innerW}px;height:${bodyH}px;
                  border:1px solid ${th.panelBorder};border-radius:12px;background:${th.panelBg};box-sizing:border-box;padding:20px;">
        ${chart}
      </div>
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function ExecutiveSummary({ players, allTeams: allTeamsProp, initialTeam = null, onClose, onBack }) {
  const isMobile = useIsMobile();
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
  const [overlay, setOverlay] = useState(() => emptyOverlay());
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
    if (saved) { setOverlay({ ...emptyOverlay(), ...saved, kpiKeys: (saved.kpiKeys && saved.kpiKeys.length === 4) ? saved.kpiKeys : DEFAULT_KPI_KEYS.slice() }); return; }
    const board = boardForClub(team);
    setOverlay({
      ...emptyOverlay(),
      coach: (findCoachForTeam(team) || {}).name || '',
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
  const autoNeeds = useMemo(() => {
    if (!team) return {};
    const board = boardForClub(team);
    return (board && board.needs) || {};
  }, [team && team.team, team && team.league]);

  const avgAge = useMemo(() => avgOf(squad.map(p => p.age)), [squad]);
  const avgScore = useMemo(() => avgOf(squad.map(p => p.careerScore)), [squad]);
  const scoreRank = useMemo(() => (team ? leagueAvgScoreRank(team, allTeams, players) : null), [team, allTeams, players]);
  const totalXValue = useMemo(() => squad.reduce((s, p) => s + (typeof p.xValue === 'number' ? p.xValue : 0), 0), [squad]);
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
  const loansIn = useMemo(() => squad.filter(p => p.onLoan).length, [squad]);
  const leagueSize = team ? leagueSizeFor(team, allTeams) : null;

  const kpiValueFor = (key) => {
    switch (key) {
      case 'squadSize': return { label: 'Squad size', value: squad.length || '—' };
      case 'avgAge': return { label: 'Avg age', value: avgAge != null ? avgAge.toFixed(1) : '—' };
      case 'avgScore': return { label: 'Avg career score', value: avgScore != null ? avgScore.toFixed(1) : '—', sub: scoreRank ? `${scoreRank.rank} of ${scoreRank.size} in league` : (leagueSize ? `of ${leagueSize} in league` : '') };
      case 'totalXValue': return { label: 'Total xValue', value: totalXValue ? formatMoney(totalXValue) : '—' };
      case 'contractsExpiring': return { label: 'Contracts expiring', value: `${contractCounts.thisSeason} / ${contractCounts.next}`, sub: 'This season / next' };
      case 'escSlots': return { label: 'ESC slots', value: `${overlay.escUsed || '0'} / ${overlay.escAvailable || '—'}`, sub: 'Used / available' };
      case 'loans': return { label: 'Loans', value: `${loansIn} / ${overlay.loansOut || '0'}`, sub: 'In / out' };
      default: return { label: key, value: '—' };
    }
  };
  const kpis = overlay.kpiKeys.map(kpiValueFor);
  const chips = [
    { label: 'Possession', score: team ? team.possession : null },
    { label: 'Pressing', score: team ? team.pressing : null },
    { label: 'Attack', score: team ? team.attack : null },
    { label: 'Defence', score: team ? team.defence : null },
    { label: 'Quality', score: team ? (team.completeScore != null ? team.completeScore : team.overall) : null },
  ];
  const targets = overlay.targets || [];

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => { if (team) execSummaryStore.save(team, overlay); };

  const toggleKpi = (key) => {
    const has = overlay.kpiKeys.includes(key);
    if (has) {
      if (overlay.kpiKeys.length <= 1) return;
      patch({ kpiKeys: overlay.kpiKeys.filter(k => k !== key) });
    } else {
      if (overlay.kpiKeys.length >= 4) return;
      patch({ kpiKeys: [...overlay.kpiKeys, key] });
    }
  };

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
        ? buildExecutiveSummaryElement({ team, overlay, targets, players, chips, kpis, slots, autoNeeds }, { images })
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
              <label style={UI.label}>Coach</label>
              <input style={UI.input} value={overlay.coach} onChange={e => patch({ coach: e.target.value })} placeholder="Typed — not in the database" />
            </div>

            <div style={UI.block}>
              <label style={UI.label}>Formation (position needs source)</label>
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

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>KPI tiles — pick exactly 4</label>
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
              <div style={UI.note}>{overlay.kpiKeys.length}/4 selected.</div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>ESC &amp; loans (no data field — type if known)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input style={{ ...UI.input, flex: 1 }} value={overlay.escUsed} onChange={e => patch({ escUsed: e.target.value })} placeholder="ESC used" />
                <input style={{ ...UI.input, flex: 1 }} value={overlay.escAvailable} onChange={e => patch({ escAvailable: e.target.value })} placeholder="ESC available" />
                <input style={{ ...UI.input, flex: 1 }} value={overlay.loansOut} onChange={e => patch({ loansOut: e.target.value })} placeholder="Loans out" />
              </div>
              <div style={UI.note}>Loans in ({loansIn}) auto-counted from squad data.</div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={{ ...UI.label, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={overlay.showChips} onChange={e => patch({ showChips: e.target.checked })} />
                Show team performance chips (optional, off by default)
              </label>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Position needs (auto-pulled from a saved Key Targets board where one exists — only flagged positions show, max 5)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {slots.map(slot => (
                  <div key={slot.id} style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    <span style={{ width: 34, flexShrink: 0, fontSize: 10, fontWeight: 800, color: '#6f7c92' }}>{slot.label}</span>
                    {PRIORITY.map(p => (
                      <button key={p.key} onClick={() => patch({ needsPriority: { ...overlay.needsPriority, [slot.id]: overlay.needsPriority[slot.id] === p.key ? null : p.key } })}
                        title={p.label}
                        style={{ width: 16, height: 16, borderRadius: '50%', flexShrink: 0, cursor: 'pointer',
                                 border: `1px solid ${p.color}`, background: overlay.needsPriority[slot.id] === p.key ? p.color : 'transparent' }} />
                    ))}
                    <input style={{ ...UI.input, flex: 1, padding: '3px 6px', fontSize: 10.5 }}
                      value={overlay.needsText[slot.id] ?? ''} placeholder={autoNeeds[slot.id] || 'Need…'}
                      onChange={e => patch({ needsText: { ...overlay.needsText, [slot.id]: e.target.value } })} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Top targets (max 4 — auto-seeded from a saved Key Targets board)</label>
              {targets.map((t, i) => (
                <div key={t.id || i} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 0', borderBottom: '1px solid #101a2c' }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</span>
                  <button onClick={() => patch({ targets: targets.filter((_, j) => j !== i) })} style={{ background: 'transparent', border: 'none', color: '#64748b', fontSize: 13, cursor: 'pointer' }}>×</button>
                </div>
              ))}
              {targets.length < 4 && (
                <TargetAdder players={players} onAdd={(t) => patch({ targets: [...targets, t] })} />
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>The Plan — 3 numbered recommendations</label>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ marginBottom: 8, paddingBottom: 8, borderBottom: i < 2 ? '1px solid #101a2c' : 'none' }}>
                  <input style={{ ...UI.input, marginBottom: 4 }} value={overlay.recommendations[i]?.headline || ''}
                    onChange={e => { const r = overlay.recommendations.map(x => ({ ...x })); r[i].headline = e.target.value; patch({ recommendations: r }); }}
                    placeholder={`Recommendation ${i + 1} headline`} />
                  <input style={UI.input} value={overlay.recommendations[i]?.line || ''}
                    onChange={e => { const r = overlay.recommendations.map(x => ({ ...x })); r[i].line = e.target.value; patch({ recommendations: r }); }}
                    placeholder="Short line" />
                </div>
              ))}
              <input style={UI.input} value={overlay.windowBudget} onChange={e => patch({ windowBudget: e.target.value })} placeholder="Budget / window pill, e.g. Budget £5m · January 2027" />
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

// Minimal search-to-add control for the Top Targets list — the same
// search-then-pick shape as KeyTargetsBoard's TargetSlotEditor, simplified
// to a flat max-4 list rather than one search per formation slot.
function TargetAdder({ players, onAdd }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const t = q.trim();
    if (t.length < 2) return [];
    return (players || []).filter(p => p && p.name && foldIncludes(p.name, t))
      .sort((a, b) => (b.careerScore || 0) - (a.careerScore || 0)).slice(0, 8);
  }, [q, players]);
  const addPlayer = (p) => {
    onAdd({ id: `${p.name}|${p.team}:${Date.now()}`, kind: 'player', key: `${p.name}|${p.team}`, name: p.name, team: p.team, league: p.league,
      age: (typeof p.age === 'number' ? p.age : null), score: (typeof p.careerScore === 'number' ? p.careerScore : null),
      xValue: (typeof p.xValue === 'number' ? p.xValue : null), fee: '', level: 'A' });
    setQ('');
  };
  const addTyped = () => { const name = q.trim(); if (!name) return; onAdd({ id: `typed:${Date.now()}`, kind: 'text', name, fee: '', level: 'A' }); setQ(''); };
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
