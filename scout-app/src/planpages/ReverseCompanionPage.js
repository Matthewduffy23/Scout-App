// ReverseCompanionPage.js — "Reverse" companion page, follows a Scouting
// Card. Same header/layout language as Scouting View, but shows the blocks a
// Quick Card has that a Scouting Card doesn't: style hexagons, career chart,
// team context, GBE points, xValue — each independently toggleable. Reuses
// QuickCard.js's own exported chart builders (rolesRankedSvgHtml,
// careerTrajectorySvg, teamRangeBarHtml, gbeThresholdBar) rather than a
// second hand-synced copy of any of them.
import React, { useState, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS } from '../cardAssets';
import { photoUrl } from '../photoName';
import { useIsMobile, deliverPng, preloadCardImages } from '../utils';
import { esc, UI, playerKey } from '../TeamReport';
import { formatMV } from '../constants';
import { rolesRankedSvgHtml, careerTrajectorySvg, teamRangeBarHtml, gbeThresholdBar } from '../QuickCard';
import { reverseCompanionStore, emptyReverseOverlay } from './planStore';

const W = 1920, H = 1080;
const BG = '#0a0f1c', PINK = '#ff66c4';

function panelHtml(x, y, w, h, title, innerHtml) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;
      border:1px solid rgba(255,255,255,0.13);border-radius:12px;background:#121621;padding:18px 20px;overflow:hidden;">
      <div style="font-size:17px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;margin-bottom:10px;">${title}</div>
      ${innerHtml}
    </div>`;
}

export function buildReverseCompanionElement({ player, overlay }) {
  const photoHtml = `<img src="${esc(photoUrl(player.name, player.team))}" onerror="this.onerror=null;this.src='/fallback.png';"
      style="width:96px;height:96px;border-radius:50%;object-fit:cover;background:#1c2436;" />`;
  const subBits = [player.position, player.age, player.team, player.league].filter(Boolean);
  const headerHtml = `<div style="position:absolute;left:0;top:0;width:${W}px;height:150px;">
      <div style="position:absolute;left:48px;top:30px;display:flex;align-items:center;gap:20px;">
        ${photoHtml}
        <div>
          <div style="font-size:44px;font-weight:800;color:#fff;line-height:1;">${esc(player.name)}</div>
          <div style="margin-top:8px;font-size:19px;color:#9aa3b8;">${subBits.map(esc).join(' &middot; ')}</div>
        </div>
      </div>
      <div style="position:absolute;right:48px;top:30px;text-align:right;">
        <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Reverse</div>
        <div style="margin-top:4px;font-size:16px;color:#8b96ad;">Companion to Scouting Card</div>
      </div>
      <div style="position:absolute;left:48px;right:48px;bottom:0;height:1px;background:rgba(255,255,255,0.13);"></div>
    </div>`;

  const blocks = [];
  const colW = (W - 96 - 24) / 2;
  let leftY = 190, rightY = 190;
  const rowH = 290;

  if (overlay.showStyleHex) {
    const roles = (player.qcRoleCareerScores || player.qcLatestRoles || {});
    const ranked = Object.entries(roles).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const body = ranked.length ? rolesRankedSvgHtml(colW - 40, ranked) : '<div style="color:#5b6478;font-size:15px;">No style data.</div>';
    blocks.push(panelHtml(48, leftY, colW, rowH, 'Style Hexagons', body));
    leftY += rowH + 24;
  }
  if (overlay.showCareer) {
    const svg = careerTrajectorySvg(player, colW - 40, rowH - 60, false, player.roleKey || 'CM', false, false);
    blocks.push(panelHtml(48 + colW + 24, rightY, colW, rowH, 'Career Trajectory', svg));
    rightY += rowH + 24;
  }
  if (overlay.showTeamContext) {
    const tcH = rowH + 60; // 4 metric bars run taller than the hex/career panels
    const body = teamRangeBarHtml(player, player.roleKey || 'CM', colW - 40);
    blocks.push(panelHtml(48, leftY, colW, tcH, 'Team Context', body));
    leftY += tcH + 24;
  }
  if (overlay.showGbe) {
    const total = player.gbeTotal != null ? player.gbeTotal : null;
    const pass = total != null ? total >= 15 : null;
    const body = total != null
      ? `<div style="display:flex;align-items:center;gap:16px;">
          <span style="font-size:40px;font-weight:900;color:#fff;">${total} pts</span>
          <span style="font-size:17px;font-weight:800;color:${pass ? '#3da65b' : '#c7363c'};background:${pass ? '#3da65b' : '#c7363c'}22;
              border:1px solid ${pass ? '#3da65b' : '#c7363c'};border-radius:6px;padding:6px 16px;">${pass ? 'PASS' : 'FAIL'}</span>
        </div>${gbeThresholdBar('GBE Points', total, 30, colW - 80)}`
      : '<div style="color:#5b6478;font-size:15px;">No GBE data.</div>';
    blocks.push(panelHtml(48 + colW + 24, rightY, colW, 220, 'GBE Points', body));
    rightY += 220 + 24;
  }
  if (overlay.showXValue) {
    const body = player.xValue != null
      ? `<div style="font-size:40px;font-weight:900;color:#fff;">${esc(formatMV(player.xValue))}</div>`
      : '<div style="color:#5b6478;font-size:15px;">No xValue data.</div>';
    blocks.push(panelHtml(48, Math.max(leftY, rightY), colW, 140, 'xValue', body));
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
    ['showGbe', 'GBE points'], ['showXValue', 'xValue'],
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
