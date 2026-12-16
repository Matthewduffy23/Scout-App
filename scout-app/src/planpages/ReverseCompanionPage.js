// ReverseCompanionPage.js — "Reverse" companion page, follows a Scouting
// Card. Same header/layout language as Scouting View, but shows the blocks a
// Quick Card has that a Scouting Card doesn't: style hexagons, career chart,
// team context, GBE points, market/xValue — each independently toggleable.
// Reuses QuickCard.js's own exported chart builders (rolesRankedSvgHtml,
// careerTrajectorySvg, teamRangeBarHtml, gbePanelHtml, pillColor, cmToFeet)
// rather than a second hand-synced copy of any of them.
import React, { useState, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS } from '../cardAssets';
import { photoUrl } from '../photoName';
import { useIsMobile, deliverPng, preloadCardImages } from '../utils';
import { esc, UI, playerKey } from '../TeamReport';
import { formatMV, formatFoot, valueGapPct } from '../constants';
import { rolesRankedSvgHtml, careerTrajectorySvg, teamRangeBarHtml, gbePanelHtml, pillColor, cmToFeet } from '../QuickCard';
import { reverseCompanionStore, emptyReverseOverlay } from './planStore';

const W = 1920, H = 1080;
const BG = '#0a0f1c', PINK = '#ff66c4';

// Panels stretch to fill whichever height the balanced-grid layout below
// gives them (never a fixed rowH per panel) specifically so toggling any
// subset of the 5 blocks off still fills the page — no leftover empty
// bottom-right the way a fixed-height stack left one.
function panelHtml(x, y, w, h, title, innerHtml) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;
      border:1px solid rgba(255,255,255,0.13);border-radius:12px;background:#121621;padding:20px 24px;overflow:hidden;
      display:flex;flex-direction:column;">
      <div style="font-size:18px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:10px;flex-shrink:0;">${title}</div>
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;overflow:hidden;">${innerHtml}</div>
    </div>`;
}

function statTile(label, value, color, sub) {
  return `<div style="flex:1;box-sizing:border-box;background:#07090f;border:1px solid #1b2636;border-radius:9px;padding:14px;text-align:center;">
      <div style="font-size:11px;font-weight:700;color:#5e6678;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px;">${esc(label)}</div>
      <div style="font-size:24px;font-weight:800;color:${color};line-height:1;">${esc(value)}</div>
      ${sub ? `<div style="margin-top:4px;font-size:11px;color:#475569;">${esc(sub)}</div>` : ''}
    </div>`;
}

function xValueBodyHtml(player, w) {
  if (player.xValue == null) return '<div style="color:#5b6478;font-size:16px;">No xValue data.</div>';
  const gapPct = valueGapPct(player);
  const gapColor = gapPct == null ? '#94a3b8' : gapPct > 20 ? '#4ade80' : gapPct < -20 ? '#f87171' : '#94a3b8';
  const gapSub = gapPct == null ? '' : gapPct > 20 ? 'Undervalued' : gapPct < -20 ? 'Overvalued' : 'Fair value';
  const perfPct = player.rawPct ?? player.perfPct;
  return `<div style="width:${w}px;">
      <div style="display:flex;gap:14px;margin-bottom:16px;">
        ${statTile('xValue', formatMV(player.xValue), '#93c5fd', player.xValueMvSource === 'model' ? 'Model estimate' : player.xValueMvSource === 'wyscout' ? 'Wyscout' : '')}
        ${statTile('Actual MV', player.marketValue > 0 ? formatMV(player.marketValue) : '—', '#94a3b8', player.marketValue > 0 ? (player.marketValueSource === 'cies' ? 'CIES estimate' : 'Wyscout') : 'No MV data')}
        ${statTile('Value Gap', gapPct != null ? (gapPct > 0 ? '+' : '') + gapPct.toFixed(0) + '%' : '—', gapColor, gapSub)}
      </div>
      <div style="font-size:14px;color:#8b96ad;">
        ${perfPct != null ? `Performance: <strong style="color:#c8d4e8;">${perfPct.toFixed(0)}th pct</strong> in league &middot; ` : ''}Contract: <strong style="color:#c8d4e8;">${player.xValueContractYrs ?? '—'}${player.xValueContractYrs != null ? ' yrs' : ''}</strong>
      </div>
    </div>`;
}

function bodyFor(key, player, contentW, contentH) {
  switch (key) {
    case 'showStyleHex': {
      const roles = player.qcRoleCareerScores || player.qcLatestRoles || {};
      const ranked = Object.entries(roles).sort((a, b) => b[1] - a[1]).slice(0, 6);
      return ranked.length ? rolesRankedSvgHtml(contentW, ranked) : '<div style="color:#5b6478;font-size:16px;">No style data.</div>';
    }
    case 'showTeamContext':
      return teamRangeBarHtml(player, player.roleKey || 'CM', contentW);
    case 'showGbe':
      return gbePanelHtml(player, contentW, { bordered: false });
    case 'showCareer':
      return careerTrajectorySvg(player, contentW, contentH, false, player.roleKey || 'CM', false, false);
    case 'showXValue':
      return xValueBodyHtml(player, contentW);
    default:
      return '';
  }
}

// Column grouping is by content weight, not a fixed "left/right" pairing of
// unrelated things: Team Context always renders up to 4 metric bars (~300px+)
// and Career Trajectory wants real height to read well, so those two share
// the 2-up column; the other three are each compact enough to sit three-up
// in the remaining column without clipping.
const PANEL_DEFS = [
  { key: 'showStyleHex', title: 'Style Hexagons', col: 'left' },
  { key: 'showGbe', title: 'GBE Points', col: 'left' },
  { key: 'showXValue', title: 'Market / xValue', col: 'left' },
  { key: 'showTeamContext', title: 'Team Context', col: 'right' },
  { key: 'showCareer', title: 'Career Trajectory', col: 'right' },
];

export function buildReverseCompanionElement({ player, overlay }) {
  const photoHtml = `<img src="${esc(photoUrl(player.name, player.team))}" onerror="this.onerror=null;this.src='/fallback.png';"
      style="width:110px;height:110px;border-radius:50%;object-fit:cover;background:#1c2436;" />`;
  const subBits = [
    player.position, player.age != null ? `${player.age}y` : null,
    player.foot ? formatFoot(player.foot) : null, cmToFeet(player.height),
    player.team, player.league,
  ].filter(v => v != null && String(v).trim() !== '');
  const headerH = 200;
  const careerColor = pillColor(player.careerScore).bg;
  const potentialColor = pillColor(player.potentialScore).bg;
  const tiles = [
    statTile('Career', player.careerScore != null ? player.careerScore.toFixed(1) : '—', careerColor),
    statTile('Potential', player.potentialScore != null ? player.potentialScore.toFixed(1) : '—', potentialColor),
    statTile('xValue', player.xValue != null ? formatMV(player.xValue) : '—', '#93c5fd'),
  ].join('');
  const headerHtml = `<div style="position:absolute;left:0;top:0;width:${W}px;height:${headerH}px;">
      <div style="position:absolute;left:48px;top:28px;display:flex;align-items:center;gap:22px;">
        ${photoHtml}
        <div>
          <div style="font-size:42px;font-weight:800;color:#fff;line-height:1;">${esc(player.name)}</div>
          <div style="margin-top:9px;font-size:19px;color:#9aa3b8;">${subBits.map(esc).join(' &middot; ')}</div>
        </div>
      </div>
      <div style="position:absolute;right:48px;top:24px;width:430px;">
        <div style="text-align:right;font-size:20px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Reverse</div>
        <div style="text-align:right;margin-top:2px;margin-bottom:12px;font-size:14px;color:#8b96ad;">Companion to Scouting Card</div>
        <div style="display:flex;gap:10px;">${tiles}</div>
      </div>
      <div style="position:absolute;left:48px;right:48px;bottom:0;height:1px;background:rgba(255,255,255,0.13);"></div>
    </div>`;

  const bodyTop = headerH + 20;
  const bodyH = H - 40 - bodyTop;
  const colGap = 24;
  const colW = (W - 96 - colGap) / 2;

  let active = PANEL_DEFS.filter(p => overlay[p.key]);
  const blocks = [];

  if (active.length === 0) {
    blocks.push(`<div style="position:absolute;left:48px;top:${bodyTop}px;width:${W - 96}px;height:${bodyH}px;
        display:flex;align-items:center;justify-content:center;color:#5b6478;font-size:18px;">No blocks selected.</div>`);
  } else if (active.length === 1) {
    const p = active[0];
    const w = colW * 2 + colGap;
    blocks.push(panelHtml(48, bodyTop, w, bodyH, p.title, bodyFor(p.key, player, w - 48, bodyH - 90)));
  } else {
    let left = active.filter(p => p.col === 'left');
    let right = active.filter(p => p.col === 'right');
    // Each fixed group can end up empty if its own panels are all toggled
    // off — move one panel across so neither column, and so no bottom-right
    // area, is ever left empty while the other column still holds two.
    if (left.length === 0) left.push(right.pop());
    if (right.length === 0) right.push(left.pop());

    [[left, 48], [right, 48 + colW + colGap]].forEach(([panels, x]) => {
      const panelH = (bodyH - colGap * (panels.length - 1)) / panels.length;
      let y = bodyTop;
      panels.forEach(p => {
        blocks.push(panelHtml(x, y, colW, panelH, p.title, bodyFor(p.key, player, colW - 48, panelH - 90)));
        y += panelH + colGap;
      });
    });
  }

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="rc-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${blocks.join('')}
    </div>`;
  document.body.appendChild(container);
  return container;
}

export default function ReverseCompanionModal({ player, onClose }) {
  const isMobile = useIsMobile();
  const [overlay, setOverlay] = useState(emptyReverseOverlay());
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = reverseCompanionStore.load(player);
    setOverlay(saved ? { ...emptyReverseOverlay(), ...saved } : emptyReverseOverlay());
  }, [player && playerKey(player)]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => reverseCompanionStore.save(player, overlay);

  const handleDownload = async () => {
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      el = buildReverseCompanionElement({ player, overlay });
      await preloadCardImages(el);
      const cardNode = el.querySelector('#rc-root') || el;
      const opts = { width: W, height: H, pixelRatio: 1, backgroundColor: BG, fontEmbedCSS: MONTSERRAT_EMBED_CSS };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(player.name).replace(/\s+/g, '_')}_reverse_companion.png`);
    } catch (e) {
      console.error('[ReverseCompanionPage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  const toggles = [
    ['showStyleHex', 'Style hexagons'], ['showCareer', 'Career chart'], ['showTeamContext', 'Team context'],
    ['showGbe', 'GBE points'], ['showXValue', 'Market / xValue'],
  ];

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex',
                  alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'center', padding: isMobile ? 6 : 0 }}>
      <div style={{ background: '#0b0f1a', borderRadius: 10, border: '1px solid #1e2d45', width: isMobile ? '100%' : 420,
                    maxHeight: '94vh', overflowY: 'auto', padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Reverse — {player.name}</span>
          <button onClick={onClose} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>Close ×</button>
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Blocks to show</label>
          {toggles.map(([key, label]) => (
            <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', color: '#c8d2e0', fontSize: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={overlay[key]} onChange={e => patch({ [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
          <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save</button>
        </div>
        {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}
        <button onClick={handleDownload} disabled={downloading}
          style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? 'Working…' : 'Download Reverse Companion (1920×1080)'}
        </button>
      </div>
    </div>
  );
}
