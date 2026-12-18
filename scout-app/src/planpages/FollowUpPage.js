// FollowUpPage.js — quiet follow-up slide that sits after a Quick Card or a
// Scouting Card (replaces the old "Reverse" page: no player header, photo,
// score tiles or "REVERSE" label — just a small name+club line, top right).
// Two variants, picked by `overlay.variant` (a toggle in the editor, since
// this page doesn't know which export the user is about to place it after):
//   'quickCard'    — comparison radar + physical radar (if data exists) +
//                     a written block (Key Attributes/Strengths/Development
//                     Areas).
//   'scoutingCard' — comparison radar + physical radar (if data exists) +
//                     style hexagons + career chart + team context bars,
//                     with an optional GBE panel (off by default).
// The comparison radar is the exact same two-dataset overlay component as
// the Coach Card "Impact" chart (CoachQuickCard.js's dualRadarSvg — the red
// vs blue overlaid-polygon radar with its own legend, extracted into a
// data-source-agnostic core so a player's percentiles can drive it the same
// way a team-season's metrics drive Impact).
import React, { useState, useEffect, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest } from '../cardAssets';
import { useIsMobile, deliverPng, preloadCardImages, extractClubColors } from '../utils';
import { esc, UI, radarRowsSvg, playerKey } from '../TeamReport';
import { HEADER_COLOR_PRESETS, headerInkFor } from '../Pitch';
import { dualRadarSvg } from '../CoachQuickCard';
import { ALL_SEASONS, latestSeasonDetail, hasMetrics } from '../constants';
import { physicalFor, physicalValue, physicalGrade, physicalArchetype, PHYSICAL_METRICS } from '../physicalConfig';
import { PHYSICAL_METRIC_LABEL } from '../CustomScatter';
import { rolesRankedSvgHtml, careerTrajectorySvg, teamRangeBarHtml, gbePanelHtml } from '../QuickCard';
import { followUpStore, emptyFollowUpOverlay } from './planStore';

const W = 1920, H = 1080;
const BG = '#0a0f1c', PINK = '#ff66c4';
const DEFAULT_METRIC_COUNT = 8;
const MAX_WRITTEN_LINES = 5;

// Default comparison-radar metrics per position group — the same metric sets
// Matty's Streamlit comparison radar (Player-Comparison-App-HQ/app.py's
// CB_METRICS/FB_METRICS/CM_METRICS/ATT_METRICS/ST_METRICS) uses, translated
// from Wyscout's raw column names to this app's own short g-data labels
// (same translation table as ClubTool.js's MLABEL, which maps the identical
// Wyscout names to what's actually stored in players.json). Still just a
// default — fully overridable per player via overlay.compareMetrics.
const POSITION_DEFAULT_METRICS = {
  CB: ['AERIAL DUELS', 'AERIAL DUEL %', 'DEFENSIVE DUELS', 'DEF DUEL %', 'PADJ INTERCEPTIONS', 'PASSES', 'PASS %', 'PROGRESSIVE PASSES', 'FORWARD PASSES', 'PROGRESSIVE RUNS', 'DRIBBLES'],
  FB: ['AERIAL DUEL %', 'DEFENSIVE DUELS', 'DEF DUEL %', 'PADJ INTERCEPTIONS', 'PASSES', 'PROGRESSIVE PASSES', 'FORWARD PASSES', 'PROGRESSIVE RUNS', 'DRIBBLES', 'XA', 'PASSES TO BOX'],
  CM: ['DEFENSIVE DUELS', 'DEF DUEL %', 'PADJ INTERCEPTIONS', 'PASSES', 'PASS %', 'PROGRESSIVE PASSES', 'GOALS: NON-PENALTY', 'PROGRESSIVE RUNS', 'DRIBBLES', 'XA', 'PASSES TO BOX'],
  ATT: ['AERIAL DUEL %', 'DEFENSIVE DUELS', 'PASSES', 'PASS %', 'PASSES TO BOX', 'DEEP COMPLETIONS', 'GOALS: NON-PENALTY', 'XG', 'PROGRESSIVE RUNS', 'DRIBBLES', 'XA'],
  CF: ['GOALS: NON-PENALTY', 'XG', 'SHOTS', 'DRIBBLES', 'DRIBBLE %', 'TOUCHES IN BOX', 'AERIAL DUELS', 'AERIAL DUEL %', 'PASSES', 'PASS %', 'XA'],
};
// Falls back to the player's own top-N by value when their position has no
// curated default set (GK) or none of the curated labels exist in their data.
function defaultMetricLabelsFor(player, all) {
  const byLabel = Object.fromEntries(all);
  const curated = (POSITION_DEFAULT_METRICS[player.roleKey] || []).filter(l => byLabel[l] != null);
  return curated.length ? curated : all.slice(0, DEFAULT_METRIC_COUNT).map(r => r[0]);
}

function freeTextLinesOf(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
}
// Bullet list, not a chip grid — each typed line as its own pink-dot row, up
// to MAX_WRITTEN_LINES so a long paste doesn't blow the panel's own height budget.
function bulletLinesHtml(text) {
  const lines = freeTextLinesOf(text).slice(0, MAX_WRITTEN_LINES);
  if (!lines.length) return '<span style="color:#4b5468;font-size:20px;">None added.</span>';
  return lines.map(l => `<div style="display:flex;gap:12px;align-items:flex-start;margin-bottom:12px;">
      <span style="color:${PINK};font-size:20px;line-height:1.35;flex-shrink:0;">&#8226;</span>
      <span style="font-size:22px;font-weight:700;color:#e4e9f4;line-height:1.35;">${esc(l)}</span>
    </div>`).join('');
}

// ── Physical radar data (same pipeline as ScoutingViewPage.js's own physical
// block — PlayerCard.js's "⬇ PNG" physical export) — duplicated here as the
// same handful of lines rather than exported, since ScoutingViewPage.js
// doesn't export it either (each companion page derives it the same way).
function physicalRecordFor(player, physicalData) {
  if (!physicalData) return null;
  for (const s of ALL_SEASONS) { const rec = physicalFor(physicalData, player.id, s); if (rec) return rec; }
  return null;
}
function physicalRadarRows(rec) {
  const rows = [];
  for (const m of PHYSICAL_METRICS) {
    const v = physicalValue(rec, m.key, 'pct', 'own');
    if (v == null) continue;
    const norm = m.key.replace(/_/g, ' ').toLowerCase();
    rows.push([(PHYSICAL_METRIC_LABEL[norm] || m.key).toUpperCase(), v]);
  }
  return rows;
}
// Seasons this player actually has metrics for, newest first — the season
// picker's option list; '' always means "latest with data" (the old,
// only, behaviour before a per-side season choice existed).
export function playerMetricSeasons(player) {
  const sd = player.seasonsDetail || {};
  return ALL_SEASONS.filter(s => hasMetrics(sd[s]));
}
// Player's own metric percentiles (sd.g.A/D/P, position-specific, already
// 0-100), de-duped by label and ranked highest-first so a sensible default
// selection (top 8) is available before the user picks their own subset —
// also the physical radar's own data source's sibling for score lookups.
// `season` picks one of playerMetricSeasons(player); '' or omitted = latest.
export function allMetricRows(player, season) {
  const sd = (season && (player.seasonsDetail || {})[season]) || latestSeasonDetail(player);
  if (!sd || !sd.g) return [];
  const all = [...(sd.g.A || []), ...(sd.g.D || []), ...(sd.g.P || [])]
    .filter(r => Array.isArray(r) && r.length >= 2 && isFinite(Number(r[1])));
  const seen = new Set(), out = [];
  all.forEach(r => {
    const label = String(r[0]).toUpperCase();
    if (!seen.has(label)) { seen.add(label); out.push([label, Number(r[1])]); }
  });
  return out.sort((a, b) => b[1] - a[1]);
}
// Looks up the SAME metric labels (by name, not by rank) on a second player,
// so the comparison radar reads as "these two players, same axes" rather
// than each player's own independently-ranked top metrics.
function matchingValuesFor(labels, comparePlayer, compareSeason) {
  if (!comparePlayer) return labels.map(() => null);
  const byLabel = Object.fromEntries(allMetricRows(comparePlayer, compareSeason));
  return labels.map(l => (byLabel[l] != null ? byLabel[l] : null));
}
// Fits a box of the given aspect ratio at ~fillFrac of the available content
// box, bounded by both axes — the general "chart size comes from the panel,
// never a fixed small default" rule, applied once here for every radar this
// page draws (comparison panels AND the physical radar both call this).
function fitAspect(contentW, contentH, aspectWtoH, fillFrac = 0.85) {
  const maxW = contentW * fillFrac, maxH = contentH * fillFrac;
  let w = maxW, h = w / aspectWtoH;
  if (h > maxH) { h = maxH; w = h * aspectWtoH; }
  return { w: Math.floor(w), h: Math.floor(h) };
}

function panelHtml(x, y, w, h, title, innerHtml) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;
      border:1px solid rgba(255,255,255,0.13);border-radius:14px;background:#121621;padding:24px 28px;overflow:hidden;
      display:flex;flex-direction:column;">
      <div style="font-size:20px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;flex-shrink:0;">${title}</div>
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden;">${innerHtml}</div>
    </div>`;
}

// Comparison radar: the exact same two-dataset overlay component as Coach
// Card's Impact chart (dualRadarSvg), fed the subject's selected metric
// percentiles as dataset A and the compare player's matching values as
// dataset B. `panelW`/`panelH` is the AVAILABLE content box (not a chart
// size) — the chart itself is fit to 85% of it at the component's own 4:3
// aspect (_dualRadarCore's fixed 560x420 viewBox), so passing the real
// panel box, not a guessed square, is what actually sizes the chart.
function comparisonRadarHtml(subject, subjectSeason, comparePlayer, compareSeason, panelW, panelH, selectedLabels) {
  const all = allMetricRows(subject, subjectSeason);
  if (!all.length) return { html: '<div style="color:#5b6478;font-size:20px;">No metric data available.</div>', hasCompare: false };
  const byLabel = Object.fromEntries(all);
  const chosen = (selectedLabels && selectedLabels.length) ? selectedLabels.filter(l => byLabel[l] != null) : [];
  const labels = chosen.length ? chosen : defaultMetricLabelsFor(subject, all);
  const compareValues = matchingValuesFor(labels, comparePlayer, compareSeason);
  const hasCompare = !!(comparePlayer && compareValues.some(v => v != null));
  const rows = labels.map((l, i) => [l, byLabel[l], compareValues[i]]);
  const subA = [subject.team, subject.league].filter(Boolean).join(' · ');
  const subB = comparePlayer ? [comparePlayer.team, comparePlayer.league].filter(Boolean).join(' · ') : '';
  // Legend is its own HTML row above the chart, not dualRadarSvg's built-in
  // in-SVG corner text — that corner text sits right where the topmost
  // metric's own spoke label lands at this panel's size, and with no
  // comparison picked its right side used to show the dead "No comparison
  // selected" filler. Passing '' for all four name/sub args suppresses that
  // in-SVG text entirely.
  const legendH = 46;
  const svg = dualRadarSvg(rows, '', '', '', '');
  const { w: chartW, h: chartH } = fitAspect(panelW, panelH - legendH, 560 / 420, 0.92);
  const nameCol = (name, sub, color) => `<div style="min-width:0;max-width:${(chartW - 24) / 2}px;">
      <div style="font-size:18px;font-weight:800;color:${color};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(name)}</div>
      ${sub ? `<div style="font-size:12px;font-weight:600;color:${color};opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(sub)}</div>` : ''}
    </div>`;
  const legendHtml = `<div style="display:flex;justify-content:space-between;align-items:flex-start;width:${chartW}px;height:${legendH}px;gap:16px;">
      ${nameCol(subject.name, subA, '#C81E1E')}
      ${comparePlayer ? nameCol(comparePlayer.name, subB, '#1D4ED8') : ''}
    </div>`;
  // The chart box is exactly 560:420 (_dualRadarCore's own viewBox ratio),
  // so its "height:100%;width:auto" sizing fills it with no overflow and no
  // under-fill either way — a near-square wrapper (the old approach) forced
  // a height-driven fit whose matching width overshot the panel, clipping
  // the left/right-anchored metric labels against the panel's own edge.
  const html = `<div style="display:flex;flex-direction:column;align-items:center;">
      ${legendHtml}
      <div style="position:relative;width:${chartW}px;height:${chartH}px;">${svg}</div>
    </div>`;
  return { html, hasCompare };
}

export function buildFollowUpElement({ player, comparePlayer, comparePlayer2, physicalData, overlay }) {
  const margin = 48;
  // Name/club gets its own quiet strip above the panels (not overlaid on top
  // of them — at the old top:28 it sat directly over the Physical panel's
  // own top-right corner once that panel's content area started at the same
  // y as the page body, cramping both).
  const subBits = [player.team, player.league].filter(Boolean);
  // Name itself is never allowed to shrink/truncate (flex-shrink:0, nowrap);
  // the team/league bit ellipsizes instead if the two together ever run past
  // this strip's width (min-width:0 is what actually lets a flex child
  // shrink below its own text's natural width — without it text-overflow
  // never engages at all).
  // Optional header colour band (off by default — page looks exactly as
  // before), same shared preset system as Squad Depth/Key Targets.
  const ink = overlay.showHeaderColor ? headerInkFor(overlay.headerColor) : null;
  const headerHtml = `${ink ? `<div style="position:absolute;left:0;top:0;width:${W}px;height:62px;background:${ink.bg};"></div>` : ''}
    <div style="position:absolute;left:${margin}px;right:${margin}px;top:18px;min-height:32px;display:flex;align-items:baseline;justify-content:flex-end;gap:14px;flex-wrap:nowrap;overflow:hidden;">
      <span style="font-size:24px;font-weight:800;color:${ink ? ink.text : '#fff'};white-space:nowrap;flex-shrink:0;">${esc(player.name)}</span>
      ${subBits.length ? `<span style="font-size:16px;color:${ink ? ink.textFaint : '#8b96ad'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;">${subBits.map(esc).join(' &middot; ')}</span>` : ''}
    </div>
    <div style="position:absolute;left:${margin}px;right:${margin}px;top:62px;height:1px;background:${ink ? ink.border : 'rgba(255,255,255,0.13)'};"></div>`;

  const bodyTop = 88;
  const rec = physicalRecordFor(player, physicalData);
  const hasPhysical = !!rec;
  const heroH = 580;
  const heroContentH = heroH - 82; // minus panelHtml's own padding + title row
  const useDualCompare = overlay.layout === 'dualCompare';
  const totalHeroW = W - margin * 2;
  // The physical radar is drawn as a square dial — splitting the row into
  // two EQUAL-width panels (the old approach) gave it a box ~1.5x wider
  // than tall (892x498 at this page's real margins), so a square chart
  // filling that box top-to-bottom could only ever reach ~55% of its
  // width — "still tiny" wasn't a rendering bug, it was a panel shaped
  // wrong for a square chart. Giving the physical panel a near-square
  // outer width instead (close to heroH) and handing the freed-up width to
  // the Comparison panel (whose 4:3 chart wants width anyway) is what
  // actually lets an 85%-of-content-box square dial read as large.
  let compPanelW, physPanelW;
  if (useDualCompare) {
    compPanelW = physPanelW = (totalHeroW - 40) / 2;
  } else if (hasPhysical) {
    physPanelW = Math.min(heroH, totalHeroW * 0.46);
    compPanelW = totalHeroW - 40 - physPanelW;
  } else {
    compPanelW = totalHeroW;
    physPanelW = 0;
  }
  // Panel's own real content box (panelHtml pads 28px each side) — every
  // radar on this page is sized FROM this box, never a fixed small default.
  const compContentW = compPanelW - 56;

  const comp = comparisonRadarHtml(player, overlay.subjectSeason, comparePlayer, overlay.compareSeason, compContentW, heroContentH, overlay.compareMetrics);
  const compInner = `<div style="display:flex;flex-direction:column;align-items:center;">${comp.html}</div>`;
  const blocks = [panelHtml(margin, bodyTop, compPanelW, heroH, 'Comparison', compInner)];

  if (useDualCompare) {
    const comp2 = comparisonRadarHtml(player, overlay.subjectSeason, comparePlayer2, overlay.compareSeason2, physPanelW - 56, heroContentH, overlay.compareMetrics2);
    const comp2Inner = `<div style="display:flex;flex-direction:column;align-items:center;">${comp2.html}</div>`;
    blocks.push(panelHtml(margin + compPanelW + 40, bodyTop, physPanelW, heroH, 'Comparison 2', comp2Inner));
  } else if (hasPhysical) {
    const grade = physicalGrade(rec, 'own');
    const arch = physicalArchetype(rec, 'own');
    const physRows = physicalRadarRows(rec);
    const titleRowH = 34;
    const physContentW = physPanelW - 56;
    const physContentH = heroContentH - titleRowH;
    // Canvas close to the content box itself (not shrunk again by a second
    // 85%-fill pass — the box is already sized to be close to square), then
    // an explicit radius computed from the REAL worst-case wrapped-label
    // width at this fontSize/wrapChars (not radarRowsSvg's own generic,
    // much more conservative estimate for an unwrapped label) so the
    // label-fit pass starts right at the true answer instead of a guess it
    // then has to shrink away from — that one-directional shrink (never
    // grows back) is what silently collapsed this radar twice before.
    const radarSize = Math.floor(Math.min(physContentW, physContentH) * 0.95);
    const labelGap = 10, fontSize = 13, wrapChars = 10;
    const worstLabelW = wrapChars * 0.62 * fontSize;
    const radius = Math.max(40, radarSize / 2 - labelGap - worstLabelW);
    const physSvg = radarRowsSvg(radarSize, radarSize, physRows, {
      wrapLabels: true, radius, labelGap, fontSize, fontWeight: 700, wrapChars,
    });
    const physInner = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="font-size:20px;font-weight:700;color:#c8d2e0;margin-bottom:10px;">Grade <span style="font-weight:900;color:#4ade80;">${grade ?? '—'}</span> &middot; ${esc(arch || '')}</div>
        <div style="position:relative;width:${radarSize}px;height:${radarSize}px;" data-radar-size="${radarSize}" data-panel-content-w="${physContentW}">${physSvg}</div>
      </div>`;
    blocks.push(panelHtml(margin + compPanelW + 40, bodyTop, physPanelW, heroH, 'Physical Profile', physInner));
  }

  const belowY = bodyTop + heroH + 24;
  const belowMaxH = H - belowY - 20;
  const belowContentH = belowMaxH - 82;

  if (overlay.variant === 'quickCard') {
    // Panel height fits the actual content (up to MAX_WRITTEN_LINES bullets
    // per column) instead of always stretching to fill the rest of the
    // page — a two-bullet list no longer sits inside a half-empty box.
    const maxLines = Math.max(1, freeTextLinesOf(overlay.keyAttributesText).length,
      freeTextLinesOf(overlay.strengthsText).length, freeTextLinesOf(overlay.developmentAreasText).length);
    const shownLines = Math.min(MAX_WRITTEN_LINES, maxLines);
    const writtenH = Math.min(belowMaxH, 56 /* top/bottom padding */ + 40 /* pink label */ + shownLines * 46);
    const writtenInner = `<div style="display:flex;gap:48px;align-items:flex-start;height:100%;">
        <div style="flex:1;min-width:0;">
          <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;">Key Attributes</div>
          <div>${bulletLinesHtml(overlay.keyAttributesText)}</div>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;">Strengths</div>
          <div>${bulletLinesHtml(overlay.strengthsText)}</div>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;">Development Areas</div>
          <div>${bulletLinesHtml(overlay.developmentAreasText)}</div>
        </div>
      </div>`;
    blocks.push(`<div style="position:absolute;left:${margin}px;top:${belowY}px;width:${W - margin * 2}px;height:${writtenH}px;
        box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:14px;background:#121621;padding:28px 32px;overflow:hidden;">
        ${writtenInner}</div>`);
  } else {
    const belowH = belowMaxH;
    const showGbe = overlay.showGbe;
    const colGap = 24;
    // GBE gets its own wider column — its threshold-bar rows (fixed-width
    // label + value text either side of the bar) were clipping at their
    // right edge when squeezed into an equal 1/4 share; giving it more room
    // than Style/Career/Team Context need is cheaper than trimming its rows.
    const totalColsW = W - margin * 2 - colGap * (showGbe ? 3 : 2);
    const gbeColW = showGbe ? 480 : 0;
    const colW = showGbe ? (totalColsW - gbeColW) / 3 : totalColsW / 3;
    // Content width/height kept inside panelHtml's own 28px/24px padding so
    // nothing placed at these exact dimensions gets clipped by its
    // overflow:hidden — each column previously assumed less padding than the
    // panel actually reserves, overflowing the right/bottom edge.
    const colContentW = colW - 56;
    const gbeColContentW = gbeColW - 56;
    // Same role count as the Quick Card Style section (QuickCard.js's own
    // realRoles: top 6, not an independently-chosen smaller number).
    const roles = player.qcRoleCareerScores || player.qcLatestRoles || {};
    const ranked = Object.entries(roles).sort((a, b) => b[1] - a[1]).slice(0, 6);
    // rolesRankedSvgHtml's own height is role-count * a fixed row height, so
    // at 6 rows (up from 4) a flat 1.15x upscale could run past this panel's
    // real content-height budget — shrink the scale instead of overflowing.
    const hexNaturalH = ranked.length * 46 + 8;
    // rolesRankedSvgHtml caps its own SVG at this fixed natural width
    // (labelW 172 + 10 hexes * 22px + 9 gaps * 1px + 6px right pad) no
    // matter how big a maxWidth it's given — so scaling up by height alone
    // (the old formula) could stretch that fixed-width SVG past colContentW
    // and clip its right edge; bounding the scale by width too keeps the
    // scaled result inside the column always.
    const hexNaturalW = 172 + 10 * 22 + 9 * 1 + 6;
    const hexScale = ranked.length ? Math.min(1.15, belowContentH / hexNaturalH, colContentW / hexNaturalW) : 1.15;
    const hexInner = ranked.length
      ? `<div style="transform:scale(${hexScale});transform-origin:top left;">${rolesRankedSvgHtml(hexNaturalW, ranked)}</div>`
      : '<div style="color:#5b6478;font-size:20px;">No style data.</div>';
    const careerInner = careerTrajectorySvg(player, colContentW, belowContentH, overlay.showCareerForecast, player.roleKey || 'CM', false, false);
    const teamCtxInner = teamRangeBarHtml(player, player.roleKey || 'CM', colContentW);
    const cols = [
      panelHtml(margin, belowY, colW, belowH, 'Style', hexInner),
      panelHtml(margin + colW + colGap, belowY, colW, belowH, 'Career', careerInner),
      panelHtml(margin + (colW + colGap) * 2, belowY, colW, belowH, 'Team Context', teamCtxInner),
    ];
    if (showGbe) {
      cols.push(panelHtml(margin + (colW + colGap) * 3, belowY, gbeColW, belowH, 'GBE Points', gbePanelHtml(player, gbeColContentW, { bordered: false })));
    }
    blocks.push(...cols);
  }

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="fu-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${blocks.join('')}
      ${headerHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

export default function FollowUpModal({ player, players, physicalData, onClose }) {
  const isMobile = useIsMobile();
  const [overlay, setOverlay] = useState(emptyFollowUpOverlay());
  const [compareQuery, setCompareQuery] = useState('');
  const [compareQuery2, setCompareQuery2] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);

  useEffect(() => {
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    extractClubColors(teamCrest(player.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [player && player.team]);

  useEffect(() => {
    const saved = followUpStore.load(player);
    setOverlay(saved ? { ...emptyFollowUpOverlay(), ...saved } : emptyFollowUpOverlay());
    setCompareQuery('');
    setCompareQuery2('');
  }, [player && playerKey(player)]);

  const comparePlayer = useMemo(() => {
    if (!overlay.compareKey || !players) return null;
    return players.find(p => playerKey(p) === overlay.compareKey) || null;
  }, [overlay.compareKey, players]);

  const comparePlayer2 = useMemo(() => {
    if (!overlay.compareKey2 || !players) return null;
    return players.find(p => playerKey(p) === overlay.compareKey2) || null;
  }, [overlay.compareKey2, players]);

  const compareSuggestions = useMemo(() => {
    if (!players || !compareQuery.trim()) return [];
    const q = compareQuery.trim().toLowerCase();
    return players.filter(p => p !== player
      && (String(p.name || '').toLowerCase().includes(q) || String(p.team || '').toLowerCase().includes(q))
    ).slice(0, 8);
  }, [players, compareQuery, player]);

  const compareSuggestions2 = useMemo(() => {
    if (!players || !compareQuery2.trim()) return [];
    const q = compareQuery2.trim().toLowerCase();
    return players.filter(p => p !== player
      && (String(p.name || '').toLowerCase().includes(q) || String(p.team || '').toLowerCase().includes(q))
    ).slice(0, 8);
  }, [players, compareQuery2, player]);

  const subjectSeasons = useMemo(() => playerMetricSeasons(player), [player && playerKey(player)]);
  const compareSeasons = useMemo(() => comparePlayer ? playerMetricSeasons(comparePlayer) : [], [comparePlayer]);
  const compareSeasons2 = useMemo(() => comparePlayer2 ? playerMetricSeasons(comparePlayer2) : [], [comparePlayer2]);

  const metricCandidates = useMemo(() => allMetricRows(player, overlay.subjectSeason),
    [player && playerKey(player), overlay.subjectSeason]);
  const defaultMetricLabels = useMemo(() => defaultMetricLabelsFor(player, metricCandidates), [player, metricCandidates]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => followUpStore.save(player, overlay);
  const toggleMetric = (label, which = 'compareMetrics') => {
    const have = (overlay[which] || []).length ? overlay[which] : defaultMetricLabels;
    const next = have.includes(label) ? have.filter(m => m !== label) : [...have, label];
    patch({ [which]: next });
  };

  const handleDownload = async () => {
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      el = buildFollowUpElement({ player, comparePlayer, comparePlayer2, physicalData, overlay });
      await preloadCardImages(el);
      const cardNode = el.querySelector('#fu-root') || el;
      const opts = { width: W, height: H, pixelRatio: 1, backgroundColor: BG, fontEmbedCSS: MONTSERRAT_EMBED_CSS };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(player.name).replace(/\s+/g, '_')}_followup.png`);
    } catch (e) {
      console.error('[FollowUpPage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex',
                  alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'center', padding: isMobile ? 6 : 0 }}>
      <div style={{ background: '#0b0f1a', borderRadius: 10, border: '1px solid #1e2d45', width: isMobile ? '100%' : 420,
                    maxHeight: '94vh', overflowY: 'auto', padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Follow-up — {player.name}</span>
          <button onClick={onClose} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>Close ×</button>
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Follows</label>
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            {[['quickCard', 'Quick Card'], ['scoutingCard', 'Scouting Card']].map(([v, label]) => (
              <button key={v} onClick={() => patch({ variant: v })}
                style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: overlay.variant === v ? '1px solid #3b82f6' : '1px solid #1e2d45',
                         background: overlay.variant === v ? 'rgba(59,130,246,0.15)' : 'transparent',
                         color: overlay.variant === v ? '#93c5fd' : '#8b96ad', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
                {label}
              </button>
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
          <label style={UI.label}>{player.name}'s season (comparison radar)</label>
          <select value={overlay.subjectSeason} onChange={e => patch({ subjectSeason: e.target.value })}
            style={{ ...UI.input, width: '100%', boxSizing: 'border-box', marginTop: 4 }}>
            <option value="">Latest ({subjectSeasons[0] || '—'})</option>
            {subjectSeasons.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Comparison radar — compare vs</label>
          {!comparePlayer ? (
            <>
              <input value={compareQuery} onChange={e => setCompareQuery(e.target.value)} placeholder="Search a player…"
                style={{ ...UI.input, width: '100%', boxSizing: 'border-box' }} />
              {compareSuggestions.length > 0 && (
                <div style={{ marginTop: 4, border: '1px solid #1e2d45', borderRadius: 6, overflow: 'hidden' }}>
                  {compareSuggestions.map((p, i) => (
                    <div key={playerKey(p) + '|' + i} onClick={() => { patch({ compareKey: playerKey(p), compareSeason: '' }); setCompareQuery(''); }}
                      style={{ padding: '6px 8px', fontSize: 11.5, color: '#c8d2e0', cursor: 'pointer', borderBottom: '1px solid #16233a' }}>
                      {p.name} <span style={{ color: '#5b6478' }}>({p.team})</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 11, color: '#60a5fa' }}>vs {comparePlayer.name} ({comparePlayer.team})</span>
                <button onClick={() => patch({ compareKey: '', compareSeason: '' })} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '1px 7px', cursor: 'pointer' }}>✕</button>
              </div>
              <select value={overlay.compareSeason} onChange={e => patch({ compareSeason: e.target.value })}
                style={{ ...UI.input, width: '100%', boxSizing: 'border-box', marginTop: 6 }}>
                <option value="">Latest ({compareSeasons[0] || '—'})</option>
                {compareSeasons.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </>
          )}
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Comparison radar metrics ({(overlay.compareMetrics || []).length || defaultMetricLabels.length}/{metricCandidates.length} shown — defaults to this position's usual set)</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', maxHeight: 160, overflowY: 'auto' }}>
            {metricCandidates.map(([label]) => (
              <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', color: '#c8d2e0', fontSize: 11, cursor: 'pointer', width: '47%' }}>
                <input type="checkbox"
                  checked={(overlay.compareMetrics || []).length ? overlay.compareMetrics.includes(label) : defaultMetricLabels.includes(label)}
                  onChange={() => toggleMetric(label)} />
                {label}
              </label>
            ))}
          </div>
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Second panel</label>
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            {[['physical', 'Physical'], ['dualCompare', 'Two comparison radars']].map(([v, label]) => (
              <button key={v} onClick={() => patch({ layout: v })}
                style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: overlay.layout === v ? '1px solid #3b82f6' : '1px solid #1e2d45',
                         background: overlay.layout === v ? 'rgba(59,130,246,0.15)' : 'transparent',
                         color: overlay.layout === v ? '#93c5fd' : '#8b96ad', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {overlay.layout === 'dualCompare' && (
          <>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Comparison radar 2 — compare vs</label>
              {!comparePlayer2 ? (
                <>
                  <input value={compareQuery2} onChange={e => setCompareQuery2(e.target.value)} placeholder="Search a player…"
                    style={{ ...UI.input, width: '100%', boxSizing: 'border-box' }} />
                  {compareSuggestions2.length > 0 && (
                    <div style={{ marginTop: 4, border: '1px solid #1e2d45', borderRadius: 6, overflow: 'hidden' }}>
                      {compareSuggestions2.map((p, i) => (
                        <div key={playerKey(p) + '|' + i} onClick={() => { patch({ compareKey2: playerKey(p), compareSeason2: '' }); setCompareQuery2(''); }}
                          style={{ padding: '6px 8px', fontSize: 11.5, color: '#c8d2e0', cursor: 'pointer', borderBottom: '1px solid #16233a' }}>
                          {p.name} <span style={{ color: '#5b6478' }}>({p.team})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <span style={{ fontSize: 11, color: '#60a5fa' }}>vs {comparePlayer2.name} ({comparePlayer2.team})</span>
                    <button onClick={() => patch({ compareKey2: '', compareSeason2: '' })} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '1px 7px', cursor: 'pointer' }}>✕</button>
                  </div>
                  <select value={overlay.compareSeason2} onChange={e => patch({ compareSeason2: e.target.value })}
                    style={{ ...UI.input, width: '100%', boxSizing: 'border-box', marginTop: 6 }}>
                    <option value="">Latest ({compareSeasons2[0] || '—'})</option>
                    {compareSeasons2.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </>
              )}
            </div>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Comparison radar 2 metrics ({(overlay.compareMetrics2 || []).length || defaultMetricLabels.length}/{metricCandidates.length} shown)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', maxHeight: 160, overflowY: 'auto' }}>
                {metricCandidates.map(([label]) => (
                  <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', color: '#c8d2e0', fontSize: 11, cursor: 'pointer', width: '47%' }}>
                    <input type="checkbox"
                      checked={(overlay.compareMetrics2 || []).length ? overlay.compareMetrics2.includes(label) : defaultMetricLabels.includes(label)}
                      onChange={() => toggleMetric(label, 'compareMetrics2')} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </>
        )}

        {overlay.variant === 'quickCard' ? (
          <>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Key attributes (free text, one per line)</label>
              <textarea style={{ ...UI.input, minHeight: 70, resize: 'vertical', fontFamily: 'inherit' }}
                value={overlay.keyAttributesText} onChange={e => patch({ keyAttributesText: e.target.value })}
                placeholder={'e.g.\nElite 1v1 defender\nReads danger early'} />
            </div>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Strengths (free text, one per line)</label>
              <textarea style={{ ...UI.input, minHeight: 70, resize: 'vertical', fontFamily: 'inherit' }}
                value={overlay.strengthsText} onChange={e => patch({ strengthsText: e.target.value })}
                placeholder={'e.g.\nAerial duels\nLine-breaking passes'} />
            </div>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Development areas (free text, one per line)</label>
              <textarea style={{ ...UI.input, minHeight: 70, resize: 'vertical', fontFamily: 'inherit' }}
                value={overlay.developmentAreasText} onChange={e => patch({ developmentAreasText: e.target.value })}
                placeholder={'e.g.\nLeft-foot finishing\nRecovery pace'} />
            </div>
          </>
        ) : (
          <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer', marginBottom: 6 }}>
              <input type="checkbox" checked={overlay.showGbe} onChange={e => patch({ showGbe: e.target.checked })} />
              Show GBE Points panel
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={overlay.showCareerForecast} onChange={e => patch({ showCareerForecast: e.target.checked })} />
              Show career potential/projection line
            </label>
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
          <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save</button>
        </div>
        {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}
        <button onClick={handleDownload} disabled={downloading}
          style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? 'Working…' : 'Download Follow-up (1920×1080)'}
        </button>
      </div>
    </div>
  );
}
