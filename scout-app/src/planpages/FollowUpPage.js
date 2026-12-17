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
import { MONTSERRAT_EMBED_CSS } from '../cardAssets';
import { useIsMobile, deliverPng, preloadCardImages } from '../utils';
import { esc, UI, radarRowsSvg, playerKey } from '../TeamReport';
import { dualRadarSvg } from '../CoachQuickCard';
import { ALL_SEASONS, latestSeasonDetail } from '../constants';
import { physicalFor, physicalValue, physicalGrade, physicalArchetype, PHYSICAL_METRICS } from '../physicalConfig';
import { PHYSICAL_METRIC_LABEL } from '../CustomScatter';
import { rolesRankedSvgHtml, careerTrajectorySvg, teamRangeBarHtml, gbePanelHtml } from '../QuickCard';
import { followUpStore, emptyFollowUpOverlay } from './planStore';

const W = 1920, H = 1080;
const BG = '#0a0f1c', PINK = '#ff66c4';
const DEFAULT_METRIC_COUNT = 8;

function freeTextLinesHtml(text) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return '<span style="color:#4b5468;font-size:20px;">None added.</span>';
  return lines.map(l => `<div style="font-size:22px;font-weight:700;color:#e4e9f4;line-height:1.4;margin-bottom:10px;">${esc(l)}</div>`).join('');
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
// Player's own metric percentiles (sd.g.A/D/P, position-specific, already
// 0-100), de-duped by label and ranked highest-first so a sensible default
// selection (top 8) is available before the user picks their own subset —
// also the physical radar's own data source's sibling for score lookups.
export function allMetricRows(player) {
  const sd = latestSeasonDetail(player);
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
function matchingValuesFor(labels, comparePlayer) {
  if (!comparePlayer) return labels.map(() => null);
  const byLabel = Object.fromEntries(allMetricRows(comparePlayer));
  return labels.map(l => (byLabel[l] != null ? byLabel[l] : null));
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
// dataset B — its own legend (name + sub-line per side) is drawn inside the
// SVG itself, same as Impact, so no separate legend element is needed here.
function comparisonRadarHtml(subject, comparePlayer, size, selectedLabels) {
  const all = allMetricRows(subject);
  if (!all.length) return { html: '<div style="color:#5b6478;font-size:20px;">No metric data available.</div>', hasCompare: false };
  const byLabel = Object.fromEntries(all);
  const defaultLabels = all.slice(0, DEFAULT_METRIC_COUNT).map(r => r[0]);
  const chosen = (selectedLabels && selectedLabels.length) ? selectedLabels.filter(l => byLabel[l] != null) : [];
  const labels = chosen.length ? chosen : defaultLabels;
  const compareValues = matchingValuesFor(labels, comparePlayer);
  const hasCompare = !!(comparePlayer && compareValues.some(v => v != null));
  const rows = labels.map((l, i) => [l, byLabel[l], compareValues[i]]);
  const subA = [subject.team, subject.league].filter(Boolean).join(' · ');
  const subB = comparePlayer ? [comparePlayer.team, comparePlayer.league].filter(Boolean).join(' · ') : '';
  const svg = dualRadarSvg(rows, subject.name, comparePlayer ? comparePlayer.name : 'No comparison selected', subA, subB);
  return { html: `<div style="position:relative;width:${size}px;height:${size}px;">${svg}</div>`, hasCompare };
}

export function buildFollowUpElement({ player, comparePlayer, physicalData, overlay }) {
  const subBits = [player.team, player.league].filter(Boolean);
  const headerHtml = `<div style="position:absolute;right:48px;top:28px;text-align:right;">
      <div style="font-size:24px;font-weight:800;color:#fff;">${esc(player.name)}</div>
      <div style="margin-top:4px;font-size:16px;color:#8b96ad;">${subBits.map(esc).join(' &middot; ')}</div>
    </div>`;

  const bodyTop = 40;
  const margin = 48;
  const rec = physicalRecordFor(player, physicalData);
  const hasPhysical = !!rec;
  // Panel content area = panelH - 48 (24px top/bottom padding) - ~34 (title
  // line + its margin) — kept in sync with panelHtml's own padding/title
  // styling so a radar sized to fit here doesn't get clipped by its parent's
  // overflow:hidden.
  const heroH = 600;
  const heroContentH = heroH - 82;
  // Below ~500px the radar's own fixed label-margin reservation eats a
  // disproportionate share of its radius (long two-line labels need the same
  // pixel margin regardless of chart size), collapsing the wedges to an
  // unreadably small cluster — so size by content height but don't go
  // below that floor.
  const radarSize = Math.min(hasPhysical ? 520 : 600, heroContentH - 20);

  const comp = comparisonRadarHtml(player, comparePlayer, radarSize, overlay.compareMetrics);
  const compPanelW = hasPhysical ? (W - margin * 2 - 40) / 2 : (W - margin * 2);
  const compInner = `<div style="display:flex;flex-direction:column;align-items:center;">${comp.html}</div>`;
  const blocks = [panelHtml(margin, bodyTop, compPanelW, heroH, 'Comparison', compInner)];

  if (hasPhysical) {
    const grade = physicalGrade(rec, 'own');
    const arch = physicalArchetype(rec, 'own');
    const physRows = physicalRadarRows(rec);
    // Same component/style as the physical export (CustomScatter.js's
    // exportPhysicalCard/exportRadarOnlyPng): wrapped labels, no value
    // chips/boxes — just sized to this panel instead of the 1080px export canvas.
    const physSvg = radarRowsSvg(radarSize, radarSize, physRows, { wrapLabels: true, fontSize: 18, fontWeight: 800, labelGap: 36 });
    const physInner = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="font-size:20px;font-weight:700;color:#c8d2e0;margin-bottom:10px;">Grade <span style="font-weight:900;color:#4ade80;">${grade ?? '—'}</span> &middot; ${esc(arch || '')}</div>
        <div style="position:relative;width:${radarSize}px;height:${radarSize}px;">${physSvg}</div>
      </div>`;
    blocks.push(panelHtml(margin + compPanelW + 40, bodyTop, compPanelW, heroH, 'Physical Profile', physInner));
  }

  const belowY = bodyTop + heroH + 24;
  const belowH = H - belowY - 20;
  const belowContentH = belowH - 82;

  if (overlay.variant === 'quickCard') {
    const writtenInner = `<div style="display:flex;gap:48px;align-items:flex-start;">
        <div style="flex:1;min-width:0;">
          <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;">Key Attributes</div>
          <div>${freeTextLinesHtml(overlay.keyAttributesText)}</div>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;">Strengths</div>
          <div>${freeTextLinesHtml(overlay.strengthsText)}</div>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:14px;">Development Areas</div>
          <div>${freeTextLinesHtml(overlay.developmentAreasText)}</div>
        </div>
      </div>`;
    blocks.push(`<div style="position:absolute;left:${margin}px;top:${belowY}px;width:${W - margin * 2}px;height:${belowH}px;
        box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:14px;background:#121621;padding:28px 32px;overflow:hidden;">
        ${writtenInner}</div>`);
  } else {
    const showGbe = overlay.showGbe;
    const n = showGbe ? 4 : 3;
    const colGap = 24;
    const colW = (W - margin * 2 - colGap * (n - 1)) / n;
    // Content width/height kept inside panelHtml's own 28px/24px padding so
    // nothing placed at these exact dimensions gets clipped by its
    // overflow:hidden — each column previously assumed less padding than the
    // panel actually reserves, overflowing the right/bottom edge.
    const colContentW = colW - 56;
    const roles = player.qcRoleCareerScores || player.qcLatestRoles || {};
    const ranked = Object.entries(roles).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const hexScale = 1.15;
    const hexInner = ranked.length
      ? `<div style="transform:scale(${hexScale});transform-origin:top left;">${rolesRankedSvgHtml(colContentW / hexScale, ranked)}</div>`
      : '<div style="color:#5b6478;font-size:20px;">No style data.</div>';
    const careerInner = careerTrajectorySvg(player, colContentW, belowContentH, false, player.roleKey || 'CM', false, false);
    const teamCtxInner = teamRangeBarHtml(player, player.roleKey || 'CM', colContentW);
    const cols = [
      panelHtml(margin, belowY, colW, belowH, 'Style', hexInner),
      panelHtml(margin + colW + colGap, belowY, colW, belowH, 'Career', careerInner),
      panelHtml(margin + (colW + colGap) * 2, belowY, colW, belowH, 'Team Context', teamCtxInner),
    ];
    if (showGbe) {
      cols.push(panelHtml(margin + (colW + colGap) * 3, belowY, colW, belowH, 'GBE Points', gbePanelHtml(player, colContentW, { bordered: false })));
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
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = followUpStore.load(player);
    setOverlay(saved ? { ...emptyFollowUpOverlay(), ...saved } : emptyFollowUpOverlay());
    setCompareQuery('');
  }, [player && playerKey(player)]);

  const comparePlayer = useMemo(() => {
    if (!overlay.compareKey || !players) return null;
    return players.find(p => playerKey(p) === overlay.compareKey) || null;
  }, [overlay.compareKey, players]);

  const compareSuggestions = useMemo(() => {
    if (!players || !compareQuery.trim()) return [];
    const q = compareQuery.trim().toLowerCase();
    return players.filter(p => p !== player
      && (String(p.name || '').toLowerCase().includes(q) || String(p.team || '').toLowerCase().includes(q))
    ).slice(0, 8);
  }, [players, compareQuery, player]);

  const metricCandidates = useMemo(() => allMetricRows(player), [player && playerKey(player)]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => followUpStore.save(player, overlay);
  const toggleMetric = (label) => {
    const have = (overlay.compareMetrics || []).length ? overlay.compareMetrics : metricCandidates.slice(0, DEFAULT_METRIC_COUNT).map(r => r[0]);
    const next = have.includes(label) ? have.filter(m => m !== label) : [...have, label];
    patch({ compareMetrics: next });
  };

  const handleDownload = async () => {
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      el = buildFollowUpElement({ player, comparePlayer, physicalData, overlay });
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
          <label style={UI.label}>Comparison radar — compare vs</label>
          {!comparePlayer ? (
            <>
              <input value={compareQuery} onChange={e => setCompareQuery(e.target.value)} placeholder="Search a player…"
                style={{ ...UI.input, width: '100%', boxSizing: 'border-box' }} />
              {compareSuggestions.length > 0 && (
                <div style={{ marginTop: 4, border: '1px solid #1e2d45', borderRadius: 6, overflow: 'hidden' }}>
                  {compareSuggestions.map((p, i) => (
                    <div key={playerKey(p) + '|' + i} onClick={() => { patch({ compareKey: playerKey(p) }); setCompareQuery(''); }}
                      style={{ padding: '6px 8px', fontSize: 11.5, color: '#c8d2e0', cursor: 'pointer', borderBottom: '1px solid #16233a' }}>
                      {p.name} <span style={{ color: '#5b6478' }}>({p.team})</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <span style={{ fontSize: 11, color: '#60a5fa' }}>vs {comparePlayer.name} ({comparePlayer.team})</span>
              <button onClick={() => patch({ compareKey: '' })} style={{ background: 'none', border: '1px solid #1e2d45', borderRadius: 5, color: '#f87171', fontSize: 10, padding: '1px 7px', cursor: 'pointer' }}>✕</button>
            </div>
          )}
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Comparison radar metrics ({(overlay.compareMetrics || []).length || Math.min(DEFAULT_METRIC_COUNT, metricCandidates.length)}/{metricCandidates.length} shown)</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', maxHeight: 160, overflowY: 'auto' }}>
            {metricCandidates.map(([label], i) => (
              <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', color: '#c8d2e0', fontSize: 11, cursor: 'pointer', width: '47%' }}>
                <input type="checkbox"
                  checked={(overlay.compareMetrics || []).length ? overlay.compareMetrics.includes(label) : i < DEFAULT_METRIC_COUNT}
                  onChange={() => toggleMetric(label)} />
                {label}
              </label>
            ))}
          </div>
        </div>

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
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#c8d2e0', fontSize: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={overlay.showGbe} onChange={e => patch({ showGbe: e.target.checked })} />
              Show GBE Points panel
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
