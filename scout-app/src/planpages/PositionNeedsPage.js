// PositionNeedsPage.js — "Key Position Needs" plan page (mock_position_needs.png).
// Two columns ordered by priority. Each need: position badge, title, importance
// (Crucial/Important/Depth), one-line reason (**bold** names), tags (role/age/
// fee). Auto-seeded from a saved Key Targets board's per-slot need where set,
// fully editable thereafter and saved locally per club — same sidebar-editor +
// PNG-only-preview convention as the other plan pages.
import React, { useState, useEffect, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueLogo, leagueFlag } from '../cardAssets';
import { useIsMobile, deliverPng } from '../utils';
import { UI, preloadImages, setSharedImageMap } from '../TeamReport';
import { CANVA_W, CANVA_H, FORMATIONS } from '../Pitch';
import { PRIORITY, pageHeaderHtml, PAGE_HEADER_H, PAGE_MARGIN_X, clubKey, mdBold, getNeed } from '../recruitmentShared';
import { loadBoards } from '../boardStorage';
import { positionNeedsStore, emptyPositionNeedsOverlay, emptyNeedEntry } from './planStore';

const W = CANVA_W, H = CANVA_H;
const BG = '#0a0f1c';
const TH = { bg: BG, text: '#fff', accent: '#ff66c4', textDim: '#9aa3b8' };

function boardForClub(team) {
  const k = clubKey(team);
  return loadBoards().find(b => b.club && clubKey(b.club) === k) || null;
}

// Seed one need entry per formation slot that has a saved Key Targets need.
function seedFromBoard(board) {
  if (!board) return [];
  const slots = FORMATIONS[board.formation] || FORMATIONS['4-2-3-1'];
  const out = [];
  slots.forEach(slot => {
    const need = getNeed(board, slot.id);
    if (!need) return;
    out.push({
      id: slot.id, posBadge: slot.label, title: need.title || `Need: ${slot.label}`,
      importance: need.importance, reason: need.description || '',
      role: '', ageTag: need.ageRange || '', feeTag: need.budget || '',
    });
  });
  return out;
}

const PRIORITY_ORDER = { crucial: 0, important: 1, depth: 2 };

function needCardHtml(n) {
  const pr = PRIORITY.find(p => p.key === n.importance);
  const color = pr ? pr.color : '#475569';
  const tags = [n.role, n.ageTag, n.feeTag].filter(t => t && t.trim());
  return `<div style="position:relative;padding-left:22px;">
      <div style="position:absolute;left:0;top:2px;bottom:2px;width:4px;background:${color};border-radius:2px;"></div>
      <div style="display:flex;align-items:center;gap:12px;">
        <span style="display:inline-block;padding:5px 11px;border-radius:6px;background:#1c2436;color:#c7cedd;
            font-size:16px;font-weight:800;">${n.posBadge || ''}</span>
        <span style="flex:1;font-size:26px;font-weight:800;color:#fff;">${n.title}</span>
        ${pr ? `<span style="font-size:15px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:${color};">${pr.label}</span>` : ''}
      </div>
      <div style="margin-top:9px;font-size:19px;color:#c7cedd;line-height:1.35;">${mdBold(n.reason || '')}</div>
      ${tags.length ? `<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
          ${tags.map(t => `<span style="padding:5px 12px;border:1px solid rgba(255,255,255,0.18);border-radius:6px;
              color:#aab2c8;font-size:14px;font-weight:700;">${t}</span>`).join('')}
        </div>` : ''}
    </div>`;
}

export function buildPositionNeedsElement({ team, overlay }) {
  const headerHtml = pageHeaderHtml(team, TH, null, 'Key Position Needs');
  const bodyTop = PAGE_HEADER_H + 36;
  const sorted = overlay.needs.slice().sort((a, b) => (PRIORITY_ORDER[a.importance] ?? 3) - (PRIORITY_ORDER[b.importance] ?? 3));
  const left = sorted.filter((_, i) => i % 2 === 0);
  const right = sorted.filter((_, i) => i % 2 === 1);
  const colW = (W - 2 * PAGE_MARGIN_X - 40) / 2;
  const colHtml = (col) => col.map(n => `<div style="margin-bottom:34px;">${needCardHtml(n)}</div>`).join('');
  const bodyHtml = `<div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${bodyTop}px;width:${W - 2 * PAGE_MARGIN_X}px;display:flex;gap:40px;">
      <div style="width:${colW}px;">${colHtml(left)}</div>
      <div style="width:${colW}px;">${colHtml(right)}</div>
    </div>`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="pn-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${BG};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      ${bodyHtml}
    </div>`;
  document.body.appendChild(container);
  return container;
}

export default function PositionNeedsPage({ initialTeam, onClose, onBack }) {
  const isMobile = useIsMobile();
  const team = initialTeam;
  const [overlay, setOverlay] = useState(emptyPositionNeedsOverlay());
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const board = useMemo(() => (team ? boardForClub(team) : null), [team && team.team, team && team.league]);

  useEffect(() => {
    if (!team) return;
    const saved = positionNeedsStore.load(team);
    if (saved && Array.isArray(saved.needs) && saved.needs.length) { setOverlay(saved); return; }
    setOverlay({ needs: seedFromBoard(board) });
  }, [team && team.team, team && team.league, team && team.season]);

  const patch = (p) => setOverlay(o => ({ ...o, ...p }));
  const save = () => { if (team) positionNeedsStore.save(team, overlay); };
  const patchNeed = (id, p) => patch({ needs: overlay.needs.map(n => n.id === id ? { ...n, ...p } : n) });
  const addNeed = () => patch({ needs: [...overlay.needs, { ...emptyNeedEntry(), id: `need_${Date.now()}` }] });
  const removeNeed = (id) => patch({ needs: overlay.needs.filter(n => n.id !== id) });

  const handleDownload = async () => {
    if (!team) return;
    setDownloading(true); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
      const images = await preloadImages(urls.filter(Boolean));
      setSharedImageMap(images);
      el = buildPositionNeedsElement({ team, overlay });
      const cardNode = el.querySelector('#pn-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: BG,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_position_needs.png`);
    } catch (e) {
      console.error('[PositionNeedsPage] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false);
    }
  };

  const back = onBack || onClose;

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: onClose ? undefined : '100%' }}>
      <div style={{ width: isMobile ? '100%' : 440, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Key Position Needs</span>
          {back && <button onClick={back} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Back</button>}
        </div>

        {!team && <div style={UI.note}>No club selected.</div>}

        {team && (
          <>
            {!board && <div style={UI.note}>No saved Key Targets board for this club — add needs manually below.</div>}
            {overlay.needs.map(n => (
              <div key={n.id} style={{ marginBottom: 10, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
                <div style={{ display: 'flex', gap: 5, marginBottom: 5 }}>
                  <input style={{ ...UI.input, width: 56, flexShrink: 0 }} value={n.posBadge}
                    onChange={e => patchNeed(n.id, { posBadge: e.target.value })} placeholder="CB" />
                  <input style={{ ...UI.input, flex: 1 }} value={n.title}
                    onChange={e => patchNeed(n.id, { title: e.target.value })} placeholder="Title" />
                  <button onClick={() => removeNeed(n.id)} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}>×</button>
                </div>
                <div style={{ display: 'flex', gap: 5, marginBottom: 5 }}>
                  {PRIORITY.map(p => (
                    <button key={p.key} onClick={() => patchNeed(n.id, { importance: n.importance === p.key ? null : p.key })}
                      style={{ flex: 1, padding: '4px 0', borderRadius: 5, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                               border: `1px solid ${p.color}`, background: n.importance === p.key ? p.color + '33' : 'transparent', color: p.color }}>{p.label}</button>
                  ))}
                </div>
                <textarea style={{ ...UI.input, minHeight: 44, resize: 'vertical', fontFamily: 'inherit', marginBottom: 5 }}
                  value={n.reason} onChange={e => patchNeed(n.id, { reason: e.target.value })}
                  placeholder="Reason, **bold** names allowed" />
                <div style={{ display: 'flex', gap: 5 }}>
                  <input style={{ ...UI.input, flex: 1 }} value={n.role} onChange={e => patchNeed(n.id, { role: e.target.value })} placeholder="Starter/Rotation" />
                  <input style={{ ...UI.input, flex: 1 }} value={n.ageTag} onChange={e => patchNeed(n.id, { ageTag: e.target.value })} placeholder="u24" />
                  <input style={{ ...UI.input, flex: 1 }} value={n.feeTag} onChange={e => patchNeed(n.id, { feeTag: e.target.value })} placeholder="< £1m" />
                </div>
              </div>
            ))}
            <button onClick={addNeed} style={{ width: '100%', marginBottom: 14, padding: '7px 0', background: 'transparent', border: '1px dashed #1e2d45', borderRadius: 6, color: '#8b98ad', fontSize: 11, cursor: 'pointer' }}>+ Add need</button>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save for this club</button>
            </div>

            {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

            <button onClick={handleDownload} disabled={downloading}
              style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                       background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
              {downloading ? 'Working…' : 'Download Key Position Needs (1920×1080)'}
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
