// ScoutingViewPage.js — "Scouting View" companion page (mock_scouting_view.png),
// reachable from a player profile's Export menu, follows a Quick Card. Header
// (photo/name/position/age/foot/height/club/contract/value), Key Attributes +
// Development Areas chips, Overview paragraph (**bold**=pink), Current level/
// Potential boxes. Right: the app's own physical radar (same radarRowsSvg/
// physicalConfig pipeline PlayerCard.js's own "⬇ PNG" physical export uses) +
// Athletic Grade/archetype; falls back to a "top role scores" chart (the
// player's own best metrics, same radar component) when there's no physical
// data, captioned so the substitution is explicit.
import React, { useState, useEffect, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS } from '../cardAssets';
import { photoUrl } from '../photoName';
import { useIsMobile, deliverPng, preloadCardImages } from '../utils';
import { esc, UI, radarRowsSvg, radarColor, playerKey } from '../TeamReport';
import { mdPink } from '../recruitmentShared';
import { ALL_SEASONS, formatMV, latestSeasonDetail } from '../constants';
import { physicalFor, physicalValue, physicalGrade, physicalArchetype, PHYSICAL_METRICS, gradeWord } from '../physicalConfig';
import { PHYSICAL_METRIC_LABEL } from '../CustomScatter';
import { scoutingViewStore, emptyScoutingViewOverlay } from './planStore';

const W = 1920, H = 1080;
const BG = '#0a0f1c', PINK = '#ff66c4';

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
// Fallback when there's no physical.json coverage: the player's own best
// season metrics (sd.g.A/D/P, already 0-100 percentiles) — same radar look,
// different data, captioned as a substitution rather than silently passed off.
function topRoleScoreRows(player) {
  const sd = latestSeasonDetail(player);
  if (!sd || !sd.g) return [];
  const all = [...(sd.g.A || []), ...(sd.g.D || []), ...(sd.g.P || [])]
    .filter(r => Array.isArray(r) && r.length >= 2 && isFinite(Number(r[1])));
  return all.sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 9).map(r => [String(r[0]).toUpperCase(), Number(r[1])]);
}

function chipHtml(text, color, bg, border) {
  return `<span style="display:inline-block;padding:8px 16px;margin:0 10px 10px 0;border-radius:8px;
      background:${bg};color:${color};border:1px solid ${border};font-size:17px;font-weight:700;">${esc(text)}</span>`;
}
function boxHtml(label, value) {
  return `<div style="flex:1;box-sizing:border-box;border:1px solid rgba(255,255,255,0.13);border-radius:10px;
      padding:16px 18px;background:#121621;">
      <div style="font-size:14px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8b96ad;">${label}</div>
      <div style="margin-top:8px;font-size:22px;font-weight:800;color:#fff;">${value && value.trim() ? esc(value) : '<span style="color:#5b6478;">—</span>'}</div>
    </div>`;
}

export function buildScoutingViewElement({ player, physicalData, overlay }) {
  // Real photo, same silhouette-on-failure convention utils.js's
  // preloadCardImages uses elsewhere (resolved before toPng runs — see
  // handleDownload's preloadCardImages(el) call) — never the mockup's bare
  // initials circle, per the brief ("real photos/crests where the mockups
  // show initials").
  const photoHtml = `<img src="${esc(photoUrl(player.name, player.team))}" onerror="this.onerror=null;this.src='/fallback.png';"
      style="width:96px;height:96px;border-radius:50%;object-fit:cover;background:#1c2436;" />`;
  const subBits = [
    player.position, player.age, player.foot ? (player.foot[0].toUpperCase() + player.foot.slice(1)) : null,
    player.height, `${player.team} (${player.league})`, player.contractYear,
    player.xValue != null ? formatMV(player.xValue) : null,
  ].filter(v => v != null && String(v).trim() !== '');
  const headerHtml = `<div style="position:absolute;left:0;top:0;width:${W}px;height:150px;">
      <div style="position:absolute;left:48px;top:30px;display:flex;align-items:center;gap:20px;">
        ${photoHtml}
        <div>
          <div style="font-size:44px;font-weight:800;color:#fff;line-height:1;">${esc(player.name)}</div>
          <div style="margin-top:8px;font-size:19px;color:#9aa3b8;">${subBits.map(esc).join(' &middot; ')}</div>
        </div>
      </div>
      <div style="position:absolute;right:48px;top:30px;text-align:right;">
        <div style="font-size:22px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Scouting View</div>
        <div style="margin-top:4px;font-size:16px;color:#8b96ad;">Companion to Quick Card</div>
      </div>
      <div style="position:absolute;left:48px;right:48px;bottom:0;height:1px;background:rgba(255,255,255,0.13);"></div>
    </div>`;

  const bodyTop = 190;
  const keyAttrs = overlay.keyAttributes.filter(t => t.trim());
  const devAreas = overlay.developmentAreas.filter(t => t.trim());
  const leftHtml = `<div style="position:absolute;left:48px;top:${bodyTop}px;width:900px;">
      <div style="font-size:24px;font-weight:800;color:${PINK};margin-bottom:12px;">Key Attributes</div>
      <div style="margin-bottom:26px;">${keyAttrs.length ? keyAttrs.map(t => chipHtml(t, '#4ade80', 'rgba(34,197,94,0.14)', 'rgba(34,197,94,0.35)')).join('') : '<span style="color:#5b6478;font-size:16px;">None added.</span>'}</div>
      <div style="font-size:24px;font-weight:800;color:${PINK};margin-bottom:12px;">Development Areas</div>
      <div style="margin-bottom:26px;">${devAreas.length ? devAreas.map(t => chipHtml(t, '#fbbf24', 'rgba(217,119,6,0.18)', 'rgba(217,119,6,0.4)')).join('') : '<span style="color:#5b6478;font-size:16px;">None added.</span>'}</div>
      <div style="font-size:24px;font-weight:800;color:${PINK};margin-bottom:10px;">Overview</div>
      <div style="font-size:19px;color:#c7cedd;line-height:1.4;margin-bottom:26px;">${overlay.overview.trim() ? mdPink(overlay.overview) : '<span style="color:#5b6478;">No overview written yet.</span>'}</div>
      <div style="display:flex;gap:16px;">
        ${boxHtml('Current level', overlay.currentLevel)}
        ${boxHtml('Potential', overlay.potential)}
      </div>
    </div>`;

  const rec = physicalRecordFor(player, physicalData);
  const hasPhysical = !!rec;
  const grade = hasPhysical ? physicalGrade(rec, 'own') : null;
  const arch = hasPhysical ? physicalArchetype(rec, 'own') : null;
  const radarRows = hasPhysical ? physicalRadarRows(rec) : topRoleScoreRows(player);
  const radarSize = 640;
  const radarX = W - 48 - radarSize;
  let y = bodyTop;
  const rightTitleHtml = `<div style="position:absolute;left:${radarX}px;top:${y}px;width:${radarSize}px;text-align:center;
      font-size:24px;font-weight:800;color:${PINK};text-transform:uppercase;letter-spacing:.04em;">Physical Profile</div>`;
  y += 56;
  const gradeHtml = hasPhysical ? `<div style="position:absolute;left:${radarX}px;top:${y}px;width:${radarSize}px;text-align:center;">
      <span style="font-size:58px;font-weight:900;color:${radarColor(grade)};">${grade}</span>
      <span style="font-size:17px;font-weight:700;color:#9aa3b8;margin-left:10px;">Athletic Grade &middot; ${esc(arch || '')}</span>
    </div>` : '';
  y += hasPhysical ? 84 : 20;
  const radarSvg = radarRowsSvg(radarSize, radarSize, radarRows, { wrapLabels: true, fontSize: 15 });
  const radarHtml = `<div style="position:absolute;left:${radarX}px;top:${y}px;width:${radarSize}px;height:${radarSize}px;">${radarSvg}</div>`;
  y += radarSize + 6;
  const captionHtml = `<div style="position:absolute;left:${radarX}px;top:${y}px;width:${radarSize}px;text-align:center;
      font-size:15px;font-style:italic;color:#6b7690;">
      ${hasPhysical ? `Percentiles vs ${esc(player.league)} ${esc(player.position || '')}s` : 'No physical data &rarr; shows the top role scores chart instead'}
    </div>`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="sv-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${leftHtml}
      ${rightTitleHtml}
      ${gradeHtml}
      ${radarHtml}
      ${captionHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

export default function ScoutingViewModal({ player, physicalData, onClose }) {
  const isMobile = useIsMobile();
  const [overlay, setOverlay] = useState(emptyScoutingViewOverlay());
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = scoutingViewStore.load(player);
    setOverlay(saved ? { ...emptyScoutingViewOverlay(), ...saved } : emptyScoutingViewOverlay());
  }, [player && playerKey(player)]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => scoutingViewStore.save(player, overlay);
  const setListItem = (key, i, value) => {
    const next = overlay[key].slice();
    next[i] = value;
    patch({ [key]: next });
  };

  const handleDownload = async () => {
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      el = buildScoutingViewElement({ player, physicalData, overlay });
      await preloadCardImages(el);
      const cardNode = el.querySelector('#sv-root') || el;
      const opts = { width: W, height: H, pixelRatio: 1, backgroundColor: BG, fontEmbedCSS: MONTSERRAT_EMBED_CSS };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(player.name).replace(/\s+/g, '_')}_scouting_view.png`);
    } catch (e) {
      console.error('[ScoutingViewPage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex',
                  alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'center', padding: isMobile ? 6 : 0 }}>
      <div style={{ background: '#0b0f1a', borderRadius: 10, border: '1px solid #1e2d45', width: isMobile ? '100%' : 860,
                    maxHeight: '94vh', overflowY: 'auto', padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Scouting View — {player.name}</span>
          <button onClick={onClose} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>Close ×</button>
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Key attributes (up to 4)</label>
          {overlay.keyAttributes.map((t, i) => (
            <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t} onChange={e => setListItem('keyAttributes', i, e.target.value)} placeholder={`Attribute ${i + 1}`} />
          ))}
          <label style={{ ...UI.label, marginTop: 6 }}>Development areas (up to 2)</label>
          {overlay.developmentAreas.map((t, i) => (
            <input key={i} style={{ ...UI.input, marginBottom: 5 }} value={t} onChange={e => setListItem('developmentAreas', i, e.target.value)} placeholder={`Area ${i + 1}`} />
          ))}
        </div>

        <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
          <label style={UI.label}>Overview (**bold** = pink)</label>
          <textarea style={{ ...UI.input, minHeight: 70, resize: 'vertical', fontFamily: 'inherit', marginBottom: 8 }}
            value={overlay.overview} onChange={e => patch({ overview: e.target.value })} />
          <div style={{ display: 'flex', gap: 6 }}>
            <input style={{ ...UI.input, flex: 1 }} value={overlay.currentLevel} onChange={e => patch({ currentLevel: e.target.value })} placeholder="Current level" />
            <input style={{ ...UI.input, flex: 1 }} value={overlay.potential} onChange={e => patch({ potential: e.target.value })} placeholder="Potential" />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
          <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save</button>
        </div>
        {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}
        <button onClick={handleDownload} disabled={downloading}
          style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? 'Working…' : 'Download Scouting View (1920×1080)'}
        </button>
      </div>
    </div>
  );
}
