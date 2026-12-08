// SquadDepth.js — Team page "Squad Depth" sheet + "Best XI" mode (Phase C).
//
// Matches the Squad Depth Streamlit app (OneDrive\Documents\GitHub\Depth-Chart
// \app.py): same FORMATIONS table and auto-fill-by-position-with-depth-order
// engine (both already ported to this app as TeamReport.js's buildXI/FORMATIONS
// for the Team Report XI panel — reused here rather than duplicated), same
// move/reorder + add-any-player/typed-name + remove editor (TeamReport.js's
// XiSlotEditor, likewise reused as-is), and the same colour-cue priority order
// minus ESC (Pitch.js's depthPlayerColor — youth grey > on-loan green >
// contract-year red/amber > white; ESC blue was dropped per spec, not ported).
// Two of the Streamlit app's remaining cues have no equivalent field in this
// app's player data ("loaned out", a dedicated youth flag) — documented in
// Pitch.js rather than silently dropped.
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
  FORMATIONS, buildXI, faceImage, FACE_BG, SILHOUETTE, gradeColor, bestRole, allToks,
  depthPlayerColor, DEPTH_COLOR_LEGEND, slotRoleScore,
  CANVA_W, CANVA_H, CPX, CPY, CPW, landscapePitchHtml, canvaSlotPx, canvaBadgeHtml, canvaLegendBarHtml,
} from './Pitch';
import { THEMES } from './NextMoveSheet';

const W = CANVA_W, H = CANVA_H;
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
// Landscape pitch (GK left → ST right), ported 1:1 from the Streamlit depth-
// chart app's "Canva" 1920×1080 mode (Pitch.js's landscapePitchHtml/
// canvaSlotPx/canvaBadgeHtml/canvaLegendBarHtml) — same pitch SVG, same slot-
// label badge, same top legend strip. Depth mode matches that app exactly:
// no photos, just the badge and name rows coloured by contract status. Best
// XI is this app's own addition (the Streamlit app has no photo mode to port
// from) — it reuses the identical corrected pitch/slot math so its formation
// coordinates, proportions and edge-clamping are the same ones proven here,
// which is also what fixes the old vertical layout's GK-clipping/overlap bugs.

// Depth mode: text-only node, 1:1 with the Streamlit app's player row
// (name + contract suffix, bold/larger for the starter, dimmer for depth).
// Streamlit's own depthShown is small in practice; this app's slider goes up
// to 6, so rows past the starter are sized down a touch from the literal
// 29px/20px the Streamlit app uses, to keep a full slot legible — a
// deliberate, documented departure, not a silent guess.
function depthNodeHtml(slot, starter, depth, season, depthShown) {
  const { x, y, transform, align } = canvaSlotPx(slot.x, slot.y, slot.id);
  const list = [starter, ...(depth || [])].filter(Boolean).slice(0, 1 + depthShown);
  let rows = '';
  list.forEach((p, i) => {
    const col = depthPlayerColor(p, season);
    const yr = contractLeft(p, season);
    const multi = allToks(p.position || '').length >= 4 ? ' *' : '';
    const suffix = p.onLoan ? ` L${multi}` : `${yr}${multi}`;
    const fw = i === 0 ? '700' : '400';
    const fsz = i === 0 ? '29px' : '20px';
    const mt = i === 0 ? '' : 'margin-top:5px;';
    const typed = p._typed ? 'font-style:italic;opacity:.82;' : '';
    rows += `<div style="color:${col};font-size:${fsz};line-height:1.4;font-weight:${fw};${mt}${typed}
                white-space:nowrap;text-shadow:0 0 6px rgba(0,0,0,1);">${esc(p.name)}${suffix}</div>`;
  });
  if (!rows) rows = `<div style="color:#4b5563;font-size:21px;">&#8212;</div>`;
  return `<div style="position:absolute;left:${x}px;top:${y}px;transform:${transform};
              text-align:${align};z-index:10;">${canvaBadgeHtml(slot.label)}<div>${rows}</div></div>`;
}

// Best XI: keeps photos, same pitch/slot math as depth mode but a fixed,
// always-centred card (a photo can't grow left/right the way a text row
// can) clamped inside the canvas so nothing clips at the edges. Shows which
// score it is ("Role score") rather than a bare number.
function bestXiNodeHtml(slot, starter, season, th, photoOverrides) {
  const { x, y } = canvaSlotPx(slot.x, slot.y, slot.id);
  const FACE = 120, CARD_W = 220;
  const left = Math.max(4, Math.min(W - CARD_W - 4, x - CARD_W / 2));
  const top = Math.max(60, Math.min(H - FACE - 110, y - FACE / 2 - 26));

  const img = starter ? faceImage(starter, photoOverrides) : '';
  const sc = starter ? slotRoleScore(starter, slot.label) : null;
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
    <div style="position:absolute;left:50%;margin-left:${FACE / 2 + 8}px;top:${FACE / 2 - 22}px;text-align:left;">
      <div style="font-size:28px;font-weight:800;color:${gradeColor(sc)};line-height:1;">${Math.round(sc)}</div>
      <div style="font-size:9.5px;font-weight:700;letter-spacing:.08em;color:${th.textFaint};
                  text-transform:uppercase;margin-top:2px;">Role score</div>
    </div>`;

  const nameHtml = `<div style="font-size:18px;font-weight:800;color:${nameColor};margin-top:9px;
      text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${starter ? esc(starter.name) : '—'}</div>`;
  const subHtml = starter
    ? `<div style="font-size:11.5px;color:${th.textFaint};text-align:center;margin-top:1px;">${esc(bestRole(starter) || slot.label)}</div>` : '';

  return `<div style="position:absolute;left:${left}px;top:${top}px;width:${CARD_W}px;z-index:10;">
    <div style="position:relative;height:${FACE}px;">${face}${scoreHtml}</div>
    ${nameHtml}${subHtml}
  </div>`;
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

  const nodes = mode === 'bestxi'
    ? xi.map(({ slot, starter }) => bestXiNodeHtml(slot, starter, season, th, photoOverrides)).join('')
    : xi.map(({ slot, starter, depth }) => depthNodeHtml(slot, starter, depth, season, depthShown)).join('');

  const legendWords = mode === 'bestxi' ? [] : DEPTH_COLOR_LEGEND;
  const leftText = mode === 'bestxi'
    ? `${esc(team.team)} · Best XI &nbsp;·&nbsp; role score by slot`
    : `Name + contract years &nbsp;·&nbsp; * = 4+ positions`;
  const rightText = `${esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league)} · ${esc(formation)}`;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="sd-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${landscapePitchHtml()}
      ${canvaLegendBarHtml({ left: leftText, words: legendWords, right: rightText })}
      ${nodes}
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
