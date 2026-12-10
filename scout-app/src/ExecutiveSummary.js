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
import { PRIORITY, priorityColor, execSummaryStore, clubKey } from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const HDR_H = 150, FOOT_H = 64, GAP = 16, MARGIN_X = 48;
const BODY_TOP = HDR_H + GAP, BODY_BOTTOM = H - FOOT_H - GAP;

function emptyOverlay() {
  return {
    theme: 'dark', headerColor: null, formation: '4-2-3-1', coach: '',
    escUsed: '', escAvailable: '', loansOut: '',
    needsPriority: {}, needsText: {},
    targets: null, // null = not yet touched -> auto-seed from a Key Targets board
    recommendations: ['', '', ''], windowBudget: '',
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

// ─── KPI tile row ───────────────────────────────────────────────────────────
function kpiTileHtml(left, w, th, label, value, sub) {
  return `<div style="position:absolute;left:${left}px;top:0;width:${w}px;height:100%;
              border:1px solid ${th.panelBorder};border-radius:10px;box-sizing:border-box;
              padding:14px 16px;background:${th.panelBg};">
      <div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${th.textFaint};">${esc(label)}</div>
      <div style="font-size:30px;font-weight:800;color:${th.text};margin-top:6px;line-height:1;">${esc(value)}</div>
      ${sub ? `<div style="font-size:12.5px;color:${th.textDim};margin-top:5px;">${esc(sub)}</div>` : ''}
    </div>`;
}
function kpiRowHtml(y, h, th, kpis) {
  const innerW = W - 2 * MARGIN_X, gap = 16;
  const tileW = Math.floor((innerW - gap * (kpis.length - 1)) / kpis.length);
  const tiles = kpis.map((k, i) => kpiTileHtml(i * (tileW + gap), tileW, th, k.label, k.value, k.sub)).join('');
  return `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${tiles}</div>`;
}

// ─── Team performance chips ─────────────────────────────────────────────────
function chipHtml(left, w, th, label, score) {
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score));
  const col = score == null ? '#475569' : gradeColor(score);
  return `<div style="position:absolute;left:${left}px;top:0;width:${w}px;height:100%;box-sizing:border-box;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <span style="font-size:14px;font-weight:700;color:${th.text};">${esc(label)}</span>
        <span style="font-size:18px;font-weight:800;color:${col};">${score == null ? '—' : score.toFixed(1)}</span>
      </div>
      <div style="margin-top:7px;height:8px;border-radius:5px;background:${th.panelBorder};overflow:hidden;">
        <div style="width:${pct}%;height:100%;background:${col};"></div>
      </div>
      <div style="margin-top:4px;font-size:10.5px;color:${th.textFaint};">League percentile</div>
    </div>`;
}
function chipsRowHtml(y, h, th, chips) {
  const innerW = W - 2 * MARGIN_X, gap = 16;
  const w = Math.floor((innerW - gap * (chips.length - 1)) / chips.length);
  const html = chips.map((c, i) => chipHtml(i * (w + gap), w, th, c.label, c.score)).join('');
  return `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${html}</div>`;
}

// ─── Position needs strip ───────────────────────────────────────────────────
function needItemHtml(left, w, th, slot, priority, need) {
  const dot = priority ? `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${priorityColor(priority)};margin-right:6px;flex-shrink:0;"></span>` : '';
  const maxChars = 56;
  const clean = (need || '—').trim();
  const shown = clean.length > maxChars ? `${clean.slice(0, maxChars - 1).trimEnd()}…` : clean;
  return `<div style="position:absolute;left:${left}px;top:0;width:${w}px;height:100%;box-sizing:border-box;padding-right:10px;">
      <div style="display:inline-block;padding:3px 10px;border-radius:7px;background:#b8bfc9;color:#1f2937;
                  font-size:13px;font-weight:900;letter-spacing:.05em;">${esc(slot.label)}</div>
      <div style="margin-top:6px;display:flex;align-items:flex-start;">
        ${dot}<span style="font-size:11.5px;color:${th.textDim};line-height:1.3;">${esc(shown)}</span>
      </div>
    </div>`;
}
function needsStripHtml(y, h, th, slots, needsPriority, needsText, autoNeeds) {
  const innerW = W - 2 * MARGIN_X, gap = 10;
  const w = Math.floor((innerW - gap * (slots.length - 1)) / slots.length);
  const html = slots.map((slot, i) => {
    const text = (needsText[slot.id] || '').trim() || autoNeeds[slot.id] || '';
    return needItemHtml(i * (w + gap), w, th, slot, needsPriority[slot.id], text);
  }).join('');
  return `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${html}</div>`;
}

// ─── Top targets row ────────────────────────────────────────────────────────
const LEVEL_COLOR = { A: '#22c55e', B: '#f97316', C: '#eab308' };
function targetTileHtml(left, w, th, t, players) {
  const img = t.kind === 'player' ? photoUrl(t.name, t.team) : null;
  const crestUrl = t.kind === 'player' && t.team ? teamCrest(t.team) : null;
  const note = targetNote(t, players);
  const feeOrX = t.fee || (t.xValue != null ? formatMoney(t.xValue) : null);
  const levelChip = t.level ? `<span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;
      border-radius:5px;background:${LEVEL_COLOR[t.level] || '#64748b'};color:#0b1220;font-size:11px;font-weight:900;flex-shrink:0;">${t.level}</span>` : '';
  return `<div style="position:absolute;left:${left}px;top:0;width:${w}px;height:100%;box-sizing:border-box;
              border:1px solid ${th.panelBorder};border-radius:10px;padding:12px;display:flex;gap:10px;align-items:center;background:${th.panelBg};">
      <div style="width:56px;height:56px;border-radius:50%;flex-shrink:0;background-color:#1a2233;
                  background-image:url('${img || ''}');background-size:cover;background-position:center top;"></div>
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;gap:6px;">
          ${levelChip}
          <span style="font-size:15px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</span>
        </div>
        <div style="margin-top:3px;font-size:11px;color:${th.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:5px;">
          ${crestUrl ? `<img src="${esc(crestUrl)}" style="width:13px;height:13px;object-fit:contain;flex-shrink:0;" />` : ''}
          ${[t.team, t.age != null ? `${t.age}y` : null].filter(Boolean).join(' · ')}
        </div>
        <div style="margin-top:3px;font-size:11.5px;color:${th.textFaint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${[t.score != null ? `Score ${Math.round(t.score)}` : null, feeOrX, note || null].filter(Boolean).join(' · ') || '—'}
        </div>
      </div>
    </div>`;
}
function targetsRowHtml(y, h, th, targets, players) {
  const innerW = W - 2 * MARGIN_X, gap = 16, n = 6;
  const w = Math.floor((innerW - gap * (n - 1)) / n);
  const tiles = [];
  for (let i = 0; i < n; i++) {
    if (targets[i]) tiles.push(targetTileHtml(i * (w + gap), w, th, targets[i], players));
    else tiles.push(`<div style="position:absolute;left:${i * (w + gap)}px;top:0;width:${w}px;height:100%;box-sizing:border-box;
        border:1px dashed ${th.panelBorder};border-radius:10px;display:flex;align-items:center;justify-content:center;
        color:${th.textFaint};font-size:11px;">No target</div>`);
  }
  return `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${innerW}px;height:${h}px;">${tiles.join('')}</div>`;
}

// ─── Squad age/quality mini chart ───────────────────────────────────────────
function ageQualityChartHtml(w, h, th, squad) {
  const padL = 46, padR = 16, padT = 14, padB = 30;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const AGE_MIN = 16, AGE_MAX = 36;
  const xOf = (age) => padL + ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * plotW;
  const yOf = (score) => padT + (1 - Math.max(0, Math.min(100, score)) / 100) * plotH;
  const peakX1 = xOf(24), peakX2 = xOf(29);
  const pts = squad.filter(p => typeof p.age === 'number' && typeof p.careerScore === 'number');
  const dots = pts.map(p => `<circle cx="${xOf(p.age).toFixed(1)}" cy="${yOf(p.careerScore).toFixed(1)}" r="5.5"
      fill="${gradeColor(p.careerScore)}" opacity="0.9" />`).join('');
  const gridY = [0, 25, 50, 75, 100].map(v => `<line x1="${padL}" y1="${yOf(v).toFixed(1)}" x2="${w - padR}" y2="${yOf(v).toFixed(1)}"
      stroke="${th.gridLine}" stroke-width="1" />
      <text x="${padL - 8}" y="${(yOf(v) + 4).toFixed(1)}" font-size="10" text-anchor="end" fill="${th.textFaint}">${v}</text>`).join('');
  const gridX = [18, 22, 26, 30, 34].map(a => `<text x="${xOf(a).toFixed(1)}" y="${h - padB + 16}" font-size="10" text-anchor="middle" fill="${th.textFaint}">${a}</text>`).join('');
  return `<div style="position:relative;width:${w}px;height:${h}px;">
      <div style="font-size:14px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:${th.text};margin-bottom:6px;">Squad age – quality</div>
      <svg width="${w}" height="${h - 24}" viewBox="0 0 ${w} ${h - 24}">
        <rect x="${peakX1.toFixed(1)}" y="${padT}" width="${(peakX2 - peakX1).toFixed(1)}" height="${plotH}" fill="#38bdf8" opacity="0.10" />
        <text x="${((peakX1 + peakX2) / 2).toFixed(1)}" y="${padT + 14}" font-size="10" text-anchor="middle" fill="#7dd3fc">Peak age</text>
        ${gridY}
        ${gridX}
        ${dots}
      </svg>
    </div>`;
}

// ─── Recommendations panel ──────────────────────────────────────────────────
function recommendationsHtml(w, h, th, recs, windowBudget) {
  const bullets = recs.filter(r => (r || '').trim()).map(r => `<div style="display:flex;gap:10px;margin-top:10px;">
      <span style="color:#ff66c4;font-size:16px;line-height:1.3;">●</span>
      <span style="font-size:15px;color:${th.text};line-height:1.35;">${esc(r)}</span>
    </div>`).join('') || `<div style="font-size:12.5px;color:${th.textFaint};margin-top:10px;">No recommendations added yet.</div>`;
  return `<div style="width:${w}px;height:${h}px;box-sizing:border-box;">
      <div style="font-size:14px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:${th.text};">Key recommendations</div>
      ${bullets}
      ${windowBudget ? `<div style="margin-top:16px;padding-top:14px;border-top:1px solid ${th.panelBorder};
          font-size:14px;font-weight:700;color:#ff66c4;">${esc(windowBudget)}</div>` : ''}
    </div>`;
}

// ─── Header / footer ────────────────────────────────────────────────────────
function execHeaderHtml(team, th, headerColor, coach, formation) {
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
  const nameMaxW = Math.max(160, Math.min(900, W - textLeft - 320));
  const subtitle = [
    `<span style="font-size:19px;color:${ink.text};font-weight:600;">${leagueName}</span>`,
    team.season ? `<span style="font-size:15px;color:${ink.textFaint};">${esc(team.season)}</span>` : null,
    `<span style="font-size:15px;color:${ink.textFaint};">${esc(formation)}</span>`,
    coach ? `<span style="font-size:15px;color:${ink.textFaint};">Coach: ${esc(coach)}</span>` : null,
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
        <div style="font-size:30px;font-weight:800;color:${ink.accent};letter-spacing:.01em;white-space:nowrap;">Executive Summary</div>
      </div>
    </div>`;
}
function execFooterHtml(th) {
  const words = PRIORITY.map(p => `<span style="color:${p.color};font-weight:700;">${esc(p.label)}</span>`).join('&ensp;&ensp;');
  return `<div style="position:absolute;left:${MARGIN_X}px;width:${W - 2 * MARGIN_X}px;bottom:18px;height:28px;
              display:flex;justify-content:space-between;align-items:center;z-index:30;
              font-size:18px;color:${th.textFaint};letter-spacing:.02em;
              border-top:1px solid ${th.headerBorder};padding-top:14px;box-sizing:content-box;">
      <span>${words}</span>
      <span>Board-level one-page summary</span>
    </div>`;
}

export function buildExecutiveSummaryElement(data, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const { team, overlay, squad, targets, players, chips, kpis, slots, autoNeeds } = data;
  const th = THEMES[overlay.theme] || THEMES.dark;
  const noHeader = overlay.headerColor === 'none';
  const headerHtml = noHeader ? '' : execHeaderHtml(team, th, overlay.headerColor, overlay.coach, overlay.formation);
  const bodyTop = noHeader ? GAP : BODY_TOP;

  const kpiH = 110, chipsH = 80, needsH = 100, targetsH = 180, bottomH = 260, gap = 14;
  let y = bodyTop;
  const kpiHtml = kpiRowHtml(y, kpiH, th, kpis); y += kpiH + gap;
  const chipsHtml = chipsRowHtml(y, chipsH, th, chips); y += chipsH + gap;
  const needsHtml = needsStripHtml(y, needsH, th, slots, overlay.needsPriority, overlay.needsText, autoNeeds); y += needsH + gap;
  const targHtml = targetsRowHtml(y, targetsH, th, targets, players); y += targetsH + gap;
  const bottomLeftW = 1100, bottomGap = 24, bottomRightW = (W - 2 * MARGIN_X) - bottomLeftW - bottomGap;
  const bottomHtml = `<div style="position:absolute;left:${MARGIN_X}px;top:${y}px;width:${W - 2 * MARGIN_X}px;height:${bottomH}px;">
      <div style="position:absolute;left:0;top:0;width:${bottomLeftW}px;height:${bottomH}px;border:1px solid ${th.panelBorder};
                  border-radius:10px;background:${th.panelBg};box-sizing:border-box;padding:14px 18px;">
        ${ageQualityChartHtml(bottomLeftW - 36, bottomH - 28, th, squad)}
      </div>
      <div style="position:absolute;left:${bottomLeftW + bottomGap}px;top:0;width:${bottomRightW}px;height:${bottomH}px;
                  border:1px solid ${th.panelBorder};border-radius:10px;background:${th.panelBg};box-sizing:border-box;padding:16px 20px;">
        ${recommendationsHtml(bottomRightW - 40, bottomH - 32, th, overlay.recommendations, overlay.windowBudget)}
      </div>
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
      ${needsHtml}
      ${targHtml}
      ${bottomHtml}
      ${execFooterHtml(th)}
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
    if (saved) { setOverlay({ ...emptyOverlay(), ...saved }); return; }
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

  const kpis = [
    { label: 'Squad size', value: squad.length || '—' },
    { label: 'Avg age', value: avgAge != null ? avgAge.toFixed(1) : '—' },
    { label: 'Avg career score', value: avgScore != null ? avgScore.toFixed(1) : '—', sub: scoreRank ? `${scoreRank.rank} of ${scoreRank.size} in league` : (leagueSize ? `of ${leagueSize} in league` : '') },
    { label: 'Total xValue', value: totalXValue ? formatMoney(totalXValue) : '—' },
    { label: 'Contracts expiring', value: `${contractCounts.thisSeason} / ${contractCounts.next}`, sub: 'This season / next' },
    { label: 'ESC slots', value: `${overlay.escUsed || '0'} / ${overlay.escAvailable || '?'}`, sub: 'Used / available' },
    { label: 'Loans', value: `${loansIn} / ${overlay.loansOut || '0'}`, sub: 'In / out' },
  ];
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

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      targets.forEach(t => {
        if (t.kind === 'player') { urls.push(photoUrl(t.name, t.team)); if (t.team) urls.push(teamCrest(t.team)); }
      });
      const images = await preloadImages(urls.filter(Boolean), (d, t2) => setProgress(`Images ${d}/${t2}`));
      setProgress('Rendering…');
      el = buildExecutiveSummaryElement({ team, overlay, squad, targets, players, chips, kpis, slots, autoNeeds }, { images });
      const cardNode = el.querySelector('#es-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[overlay.theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_executive_summary.png`);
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
              <label style={UI.label}>Formation (needs strip)</label>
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
              <label style={UI.label}>ESC &amp; loans (no data field — type if known)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input style={{ ...UI.input, flex: 1 }} value={overlay.escUsed} onChange={e => patch({ escUsed: e.target.value })} placeholder="ESC used" />
                <input style={{ ...UI.input, flex: 1 }} value={overlay.escAvailable} onChange={e => patch({ escAvailable: e.target.value })} placeholder="ESC available" />
                <input style={{ ...UI.input, flex: 1 }} value={overlay.loansOut} onChange={e => patch({ loansOut: e.target.value })} placeholder="Loans out" />
              </div>
              <div style={UI.note}>Loans in ({loansIn}) auto-counted from squad data.</div>
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Position needs (auto-pulled from a saved Key Targets board where one exists)</label>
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
              <label style={UI.label}>Top targets (up to 6 — auto-seeded from a saved Key Targets board)</label>
              {targets.map((t, i) => (
                <div key={t.id || i} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 0', borderBottom: '1px solid #101a2c' }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</span>
                  <button onClick={() => patch({ targets: targets.filter((_, j) => j !== i) })} style={{ background: 'transparent', border: 'none', color: '#64748b', fontSize: 13, cursor: 'pointer' }}>×</button>
                </div>
              ))}
              {targets.length < 6 && (
                <TargetAdder players={players} onAdd={(t) => patch({ targets: [...targets, t] })} />
              )}
            </div>

            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Key recommendations (3 bullets)</label>
              {[0, 1, 2].map(i => (
                <input key={i} style={{ ...UI.input, marginBottom: 6 }} value={overlay.recommendations[i] || ''}
                  onChange={e => { const r = [...overlay.recommendations]; r[i] = e.target.value; patch({ recommendations: r }); }}
                  placeholder={`Recommendation ${i + 1}`} />
              ))}
              <input style={UI.input} value={overlay.windowBudget} onChange={e => patch({ windowBudget: e.target.value })} placeholder="Window / budget line, e.g. January 2027 · £20m net" />
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? (progress || 'Working…') : 'Download PNG (1920×1080)'}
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
// to a flat max-6 list rather than one search per formation slot.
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
