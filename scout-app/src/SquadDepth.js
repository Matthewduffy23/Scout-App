// SquadDepth.js — Team page "Squad Depth" sheet + "Best XI" mode (Phase C).
//
// Matches the Squad Depth Streamlit app (OneDrive\Documents\GitHub\Depth-Chart
// \app.py): same FORMATIONS table and auto-fill-by-position-with-depth-order
// engine (both already ported to this app as TeamReport.js's buildXI/FORMATIONS
// for the Team Report XI panel — reused here rather than duplicated), same
// move/reorder + add-any-player/typed-name + remove editor (TeamReport.js's
// XiSlotEditor, likewise reused as-is), and the same colour-cue priority order
// (Pitch.js's depthPlayerColor — ESC blue > youth grey > on-loan green >
// contract-year red/amber > white). Two of the Streamlit app's cues have no
// equivalent field in this app's player data ("loaned out", a dedicated youth
// flag) — documented in Pitch.js rather than silently dropped.
//
// Deliberate departure from the Streamlit app: that app lets you drag players
// directly on the pitch graphic. This app's export tools (Team Report, Next
// Move Sheet) all use a sidebar list-editor + a PNG you only see once you
// export, with no live on-canvas preview — so Squad Depth follows that same,
// already-proven convention (reusing XiSlotEditor verbatim) rather than
// building a new drag-and-drop canvas just for this one sheet.
import React, { useState, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueFlag, leagueLogo, leagueDisplayName } from './cardAssets';
import { photoUrl } from './photoName';
import { useIsMobile, deliverPng } from './utils';
import {
  preloadImages, setSharedImageMap, XiSlotEditor, UI, esc, contractLeft,
} from './TeamReport';
import {
  FORMATIONS, buildXI, faceImage, FACE_BG, SILHOUETTE, gradeColor, bestRole,
  depthPlayerColor, DEPTH_COLOR_LEGEND, slotRoleScore,
} from './Pitch';
import { THEMES } from './NextMoveSheet';

const W = 1920, H = 1080;
const FORMATION_NAMES = Object.keys(FORMATIONS);

function squadFor(players, team) {
  const norm = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();
  return (players || []).filter(p =>
    String(p.team).toLowerCase() === String(team.team).toLowerCase() &&
    norm(p.league) === norm(team.league));
}

function imageUrlsFor(team, shown) {
  const urls = [teamCrest(team.team), leagueLogo(team.league), leagueFlag(team.league)];
  for (const p of shown) {
    urls.push(photoUrl(p.name, p.team));
    if (p && p.league) urls.push(leagueFlag(p.league));
  }
  return [...new Set(urls.filter(u => u && !String(u).startsWith('data:')))];
}

// ─── PNG export template ────────────────────────────────────────────────────
const PITCH_X0 = 70, PITCH_Y0 = 150, PITCH_W = 1780, PITCH_H = 830;

function nodeHtml(slot, starter, depth, mode, season, th, photoOverrides, depthShown) {
  const cx = PITCH_X0 + (Math.max(6, Math.min(94, slot.x)) / 100) * PITCH_W;
  const cy = PITCH_Y0 + (Math.max(4, Math.min(96, slot.y)) / 100) * PITCH_H;
  const isXI = mode === 'bestxi';
  const FACE = isXI ? 132 : 92;
  const SLOT_W = isXI ? 230 : 212;
  const left = Math.max(4, Math.min(W - SLOT_W - 4, cx - SLOT_W / 2));
  const top = Math.max(2, Math.min(H - FACE - 120, cy - FACE / 2 - 28));

  const img = starter ? faceImage(starter, photoOverrides) : '';
  const sc = !starter ? null : isXI ? slotRoleScore(starter, slot.label) : (typeof starter.careerScore === 'number' ? starter.careerScore : null);
  const nameColor = starter ? depthPlayerColor(starter, season) : th.textFaint;
  const ringColor = (!starter || nameColor === '#ffffff') ? 'rgba(190,203,224,0.30)' : nameColor;

  const face = starter
    ? `<div style="position:absolute;left:50%;margin-left:-${FACE / 2}px;top:0;width:${FACE}px;height:${FACE}px;
                   border-radius:50%;background-color:${FACE_BG};background-image:url('${img || SILHOUETTE}');
                   background-size:cover;background-position:center top;background-repeat:no-repeat;
                   border:2px solid ${ringColor};box-shadow:0 0 0 3px rgba(255,255,255,0.04);"></div>`
    : `<div style="position:absolute;left:50%;margin-left:-${FACE / 2}px;top:0;width:${FACE}px;height:${FACE}px;
                   border-radius:50%;background:rgba(255,255,255,0.05);border:1.5px dashed rgba(255,255,255,0.22);
                   display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#5b6578;">${slot.label}</div>`;

  const scoreHtml = (sc == null) ? '' : `
    <div style="position:absolute;left:50%;margin-left:${FACE / 2 + 8}px;top:${FACE / 2 - (isXI ? 16 : 13)}px;
                font-size:${isXI ? 28 : 22}px;font-weight:800;color:${gradeColor(sc)};">${Math.round(sc)}</div>`;

  const nameHtml = `
    <div style="font-size:${isXI ? 18 : 15}px;font-weight:800;color:${nameColor};margin-top:9px;
                text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
      ${starter ? esc(starter.name) : '—'}</div>`;

  const subHtml = !starter ? '' : isXI
    ? `<div style="font-size:11.5px;color:${th.textFaint};text-align:center;margin-top:1px;">${esc(bestRole(starter) || slot.label)}</div>`
    : `<div style="font-size:10.5px;color:${th.textFaint};text-align:center;margin-top:1px;">${esc(contractLeft(starter, season) || '')}</div>`;

  const depthHtml = isXI ? '' : (depth || []).slice(0, depthShown).map(d => {
    const c = depthPlayerColor(d, season);
    const typed = d._typed ? 'font-style:italic;opacity:0.82;' : '';
    return `<div style="font-size:12.5px;color:${c};line-height:1.55;white-space:nowrap;overflow:hidden;
                        text-overflow:ellipsis;${typed}">${esc(d.name)}</div>`;
  }).join('');

  return `<div style="position:absolute;left:${left}px;top:${top}px;width:${SLOT_W}px;">
    <div style="position:relative;height:${FACE}px;">${face}${scoreHtml}</div>
    ${nameHtml}${subHtml}
    <div style="margin-top:5px;text-align:center;">${depthHtml}</div>
  </div>`;
}

function pitchMarkingsHtml(lineColor) {
  return `
    <div style="position:absolute;left:0;top:50%;width:100%;height:1px;background:${lineColor};"></div>
    <div style="position:absolute;left:50%;top:50%;width:170px;height:170px;margin:-85px 0 0 -85px;
                border:1px solid ${lineColor};border-radius:50%;"></div>
    <div style="position:absolute;left:50%;top:0;width:380px;height:118px;margin-left:-190px;
                border:1px solid ${lineColor};border-top:none;"></div>
    <div style="position:absolute;left:50%;bottom:0;width:380px;height:118px;margin-left:-190px;
                border:1px solid ${lineColor};border-bottom:none;"></div>`;
}

function legendHtml(th) {
  const items = DEPTH_COLOR_LEGEND.map(l =>
    `<span style="display:inline-flex;align-items:center;margin-right:22px;">
       <span style="width:9px;height:9px;border-radius:50%;background:${l.color};margin-right:6px;display:inline-block;"></span>
       <span style="font-size:12px;color:${th.textDim};">${esc(l.label)}</span>
     </span>`).join('');
  return `<div style="position:absolute;left:70px;bottom:18px;white-space:nowrap;">${items}</div>`;
}

export function buildSquadDepthElement(team, opts = {}) {
  const {
    squad = [], formation = '4-2-3-1', mode = 'depth', season = null,
    xiSlotLists = null, xiOverridePool = null, theme = 'dark', images = {},
    photoOverrides = {}, depthShown = 4,
  } = opts;
  setSharedImageMap(images);
  const depthCount = mode === 'bestxi' ? 0 : Math.max(depthShown, 8);
  const xi = buildXI(formation, squad, depthCount, season, null, xiOverridePool, xiSlotLists);
  const th = THEMES[theme] || THEMES.dark;
  const lineColor = theme === 'light' ? 'rgba(20,35,20,0.22)' : 'rgba(255,255,255,0.10)';

  const crest = teamCrest(team.team);
  const flag = leagueFlag(team.league);
  const nodes = xi.map(({ slot, starter, depth }) => nodeHtml(slot, starter, depth, mode, season, th, photoOverrides, depthShown)).join('');

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="sd-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      <div style="position:absolute;left:0;top:0;width:100%;height:120px;
                  background:${th.headerBg};border-bottom:1px solid ${th.headerBorder};
                  display:flex;align-items:center;padding:0 48px;box-sizing:border-box;">
        ${crest ? `<img src="${crest}" style="width:72px;height:72px;object-fit:contain;margin-right:22px;" />` : ''}
        <div>
          <div style="font-size:34px;font-weight:800;color:${th.text};line-height:1.1;">${esc(team.team)}</div>
          <div style="font-size:15px;color:${th.textDim};margin-top:4px;display:flex;align-items:center;">
            ${flag ? `<img src="${flag}" style="width:16px;height:11px;object-fit:cover;margin-right:6px;border-radius:2px;" />` : ''}
            ${esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league)} &nbsp;·&nbsp; ${esc(team.season || '')}
          </div>
        </div>
        <div style="margin-left:auto;text-align:right;">
          <div style="font-size:20px;font-weight:800;color:${th.accent};letter-spacing:0.04em;">
            ${mode === 'bestxi' ? 'BEST XI' : 'SQUAD DEPTH'}</div>
          <div style="font-size:13px;color:${th.textFaint};margin-top:2px;">${esc(formation)}</div>
        </div>
      </div>
      <div style="position:absolute;left:30px;top:138px;right:30px;bottom:${mode === 'bestxi' ? 20 : 54}px;
                  border-radius:12px;overflow:hidden;
                  background:linear-gradient(180deg,rgba(34,197,94,0.06),rgba(34,197,94,0.02));
                  border:1px solid ${lineColor};">
        ${pitchMarkingsHtml(lineColor)}
        ${nodes}
      </div>
      ${mode === 'bestxi' ? '' : legendHtml(th)}
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Config modal ───────────────────────────────────────────────────────────
export default function SquadDepth({ team, players, onClose }) {
  const isMobile = useIsMobile();
  const [formation, setFormation] = useState('4-2-3-1');
  const [mode, setMode] = useState('depth'); // 'depth' | 'bestxi'
  const [theme, setTheme] = useState('dark');
  const [depthShown, setDepthShown] = useState(4);
  const [xiLists, setXiLists] = useState({});
  const [photoOverrides, setPhotoOverrides] = useState({});
  const [freeText, setFreeText] = useState([]); // typed, non-roster "players"
  const [typedName, setTypedName] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const squad = useMemo(() => squadFor(players, team), [players, team]);
  const overridePool = useMemo(() => [...squad, ...freeText], [squad, freeText]);
  // Search pool for "+ add": every player in the database, not just this
  // squad — a scouting target can be slotted into the depth chart before
  // he's actually signed, same idea as Team Report's own outsider picks.
  const searchPool = useMemo(() => [...(players || []), ...freeText], [players, freeText]);

  const xi = useMemo(() => buildXI(formation, squad,
    mode === 'bestxi' ? 0 : Math.max(depthShown, 8), team.season, null, overridePool, xiLists),
    [formation, squad, mode, depthShown, team.season, overridePool, xiLists]);

  const addTyped = () => {
    const name = typedName.trim();
    if (!name) return;
    setFreeText(ft => [...ft, { name, team: team.team, league: team.league, position: 'CM', _typed: true }]);
    setTypedName('');
  };

  const handleDownload = async () => {
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const shown = xi.flatMap(({ starter, depth }) => [starter, ...(depth || [])]).filter(Boolean);
      const urls = imageUrlsFor(team, shown);
      const images = await preloadImages(urls, (d, t) => setProgress(`Images ${d}/${t}`));
      setProgress('Rendering…');
      el = buildSquadDepthElement(team, {
        squad, formation, mode, season: team.season, xiSlotLists: xiLists,
        xiOverridePool: overridePool, theme, images, photoOverrides, depthShown,
      });
      const cardNode = el.querySelector('#sd-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(team.team).replace(/\s+/g, '_')}_${mode === 'bestxi' ? 'best_xi' : 'squad_depth'}.png`);
    } catch (e) {
      console.error('[SquadDepth] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false); setProgress('');
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999,
                  display: 'flex', alignItems: isMobile ? 'flex-start' : 'center',
                  justifyContent: 'center', padding: isMobile ? 6 : 0 }}
         onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#09111e', border: '1px solid #1e2d45', borderRadius: 12,
                    padding: isMobile ? 14 : 22, boxShadow: '0 8px 40px rgba(0,0,0,.7)',
                    width: isMobile ? '100%' : 460, maxWidth: isMobile ? 460 : undefined,
                    boxSizing: isMobile ? 'border-box' : undefined,
                    maxHeight: isMobile ? '97vh' : '88vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#e2e8f4' }}>
            {team.team} — Squad Depth / Best XI
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b',
                   fontSize: 18, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 2 }}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {['depth', 'bestxi'].map(m => (
              <button key={m} onClick={() => setMode(m)}
                style={{ flex: 1, padding: '8px 0', borderRadius: 6, cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                         border: `1px solid ${mode === m ? '#3b7de8' : '#1e2d45'}`,
                         background: mode === m ? '#0e2040' : 'transparent',
                         color: mode === m ? '#93c5fd' : '#8b98ad' }}>
                {m === 'depth' ? 'Squad Depth' : 'Best XI'}
              </button>
            ))}
          </div>

          <div style={UI.block}>
            <label style={UI.label}>Formation</label>
            <select style={UI.select} value={formation} onChange={e => setFormation(e.target.value)}>
              {FORMATION_NAMES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>

          <div style={UI.block}>
            <label style={UI.label}>Theme</label>
            <div style={{ display: 'flex', gap: 6 }}>
              {['dark', 'light'].map(t => (
                <button key={t} onClick={() => setTheme(t)}
                  style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                           border: `1px solid ${theme === t ? '#3b7de8' : '#1e2d45'}`,
                           background: theme === t ? '#0e2040' : 'transparent',
                           color: theme === t ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{t}</button>
              ))}
            </div>
          </div>

          {mode === 'depth' && (
            <div style={UI.block}>
              <label style={UI.label}>Depth shown per slot ({depthShown})</label>
              <input type="range" min={2} max={6} value={depthShown}
                onChange={e => setDepthShown(Number(e.target.value))} style={{ width: '100%' }} />
            </div>
          )}

          {mode === 'depth' && (
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Add a typed name (not in the database)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={typedName} onChange={e => setTypedName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addTyped(); }}
                  placeholder="e.g. a trialist, unsigned target…" style={{ ...UI.input, flex: 1 }} />
                <button onClick={addTyped} style={{ padding: '0 12px', borderRadius: 5, border: '1px solid #1e2d45',
                         background: 'transparent', color: '#93c5fd', fontSize: 11, cursor: 'pointer' }}>Add</button>
              </div>
              {freeText.length > 0 && (
                <div style={UI.note}>
                  {freeText.map(f => f.name).join(', ')} — now searchable below ("+ add" on any slot).
                </div>
              )}
            </div>
          )}

          <div style={UI.block}>
            <label style={UI.label}>
              {mode === 'bestxi' ? 'Starters (auto-filled, editable)' : 'Depth chart (auto-filled, editable)'}
            </label>
            <XiSlotEditor xi={xi} pool={searchPool} lists={xiLists} setLists={setXiLists}
              teamName={team.team} photoOverrides={photoOverrides} setPhotoOverrides={setPhotoOverrides}
              starKeys={[]} setStarKeys={() => {}} />
          </div>

          {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}
        </div>

        <button onClick={handleDownload} disabled={downloading}
          style={{ marginTop: 14, padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? (progress || 'Working…') : 'Download PNG (1920×1080)'}
        </button>
      </div>
    </div>
  );
}
