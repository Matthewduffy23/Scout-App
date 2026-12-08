// KeyTargetsBoard.js — "Board" mode for Custom Scatter (Phase D).
//
// Matches the Squad Depth Streamlit app's "NEW SIGNING / TARGET — add to
// slot" feature (app.py, near its sidebar's end): a free-text label added to
// a formation slot, with a colour (red/orange/yellow there). This board
// generalises that into a full per-position recruitment tool: a target can
// be a typed placeholder OR a real player from the whole database, each
// slot also carries a free-text "team need", and the red/orange/yellow
// colour becomes an editable A/B/C priority level — same three colours,
// same priority order, just letters instead of a colour picker so the
// level reads as a grade rather than a swatch choice.
//
// Reuses Pitch.js's FORMATIONS (same table as Squad Depth and Team Report's
// XI panel — one formation table for every pitch-shaped feature in the app)
// and Next Move Sheet's ClubPickerInput + THEMES, rather than building a
// second club-search control or a second light/dark token set.
import React, { useState, useMemo } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueFlag, leagueDisplayName } from './cardAssets';
import { useIsMobile, deliverPng } from './utils';
import { photoUrl } from './photoName';
import { preloadImages, setSharedImageMap, UI, esc, playerKey, foldIncludes } from './TeamReport';
import { FORMATIONS, faceImage, FACE_BG, SILHOUETTE } from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { loadBoards, upsertBoard, deleteBoard } from './boardStorage';

const W = 1920, H = 1080;
const FORMATION_NAMES = Object.keys(FORMATIONS);
const LEVELS = ['A', 'B', 'C'];
// Same three colours as the Streamlit app's NEW SIGNING red/orange/yellow
// picker, in the same priority order (A = most urgent = red).
const LEVEL_COLOR = { A: '#ef4444', B: '#f97316', C: '#eab308' };
const TEMPLATE_NEED = 'Depth / competition for the starting shirt';

function emptyBoard(formation) {
  return { id: null, name: 'Untitled board', formation, theme: 'dark', club: null, needs: {}, targets: {} };
}
function templateBoard(formation) {
  const b = emptyBoard(formation);
  for (const slot of (FORMATIONS[formation] || [])) b.needs[slot.id] = TEMPLATE_NEED;
  return b;
}

// ─── Per-slot editor ────────────────────────────────────────────────────────
function TargetSlotEditor({ slot, board, setBoard, players }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const targets = board.targets[slot.id] || [];

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const used = new Set(targets.filter(x => x.kind === 'player').map(x => x.key));
    return (players || [])
      .filter(p => p && foldIncludes(p.name, t) && !used.has(playerKey(p)))
      .sort((a, b) => (b.careerScore || 0) - (a.careerScore || 0))
      .slice(0, 8);
  }, [q, players, targets]);

  const setNeed = (text) => setBoard(b => ({ ...b, needs: { ...b.needs, [slot.id]: text } }));
  const addTarget = (t) => {
    setBoard(b => ({ ...b, targets: { ...b.targets, [slot.id]: [...(b.targets[slot.id] || []), t] } }));
    setOpen(false); setQ('');
  };
  const addPlayer = (p) => addTarget({ id: `${playerKey(p)}:${Date.now()}`, kind: 'player', key: playerKey(p), name: p.name, team: p.team, league: p.league, level: 'A' });
  const addTyped = () => { const name = q.trim(); if (!name) return; addTarget({ id: `typed:${Date.now()}`, kind: 'text', name, level: 'A' }); };
  const removeTarget = (id) => setBoard(b => ({ ...b, targets: { ...b.targets, [slot.id]: (b.targets[slot.id] || []).filter(x => x.id !== id) } }));
  const setLevel = (id, level) => setBoard(b => ({ ...b, targets: { ...b.targets, [slot.id]: (b.targets[slot.id] || []).map(x => x.id === id ? { ...x, level } : x) } }));

  return (
    <div style={{ marginBottom: 6, border: '1px solid #16233a', borderRadius: 6, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', background: '#0d1220', padding: '4px 8px' }}>
        <span style={{ flex: 1, fontSize: 10, fontWeight: 800, color: '#6f7c92' }}>{slot.label}</span>
        <button onClick={() => setOpen(o => !o)} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 4, color: '#60a5fa', fontSize: 9, padding: '1px 7px', cursor: 'pointer' }}>+ target</button>
      </div>
      <div style={{ padding: '6px 8px', background: '#080e19' }}>
        <input value={board.needs[slot.id] || ''} onChange={e => setNeed(e.target.value)}
          placeholder="Team need for this position…" style={{ ...UI.input, fontSize: 10.5, marginBottom: 6 }} />
        {!targets.length && <div style={{ fontSize: 10, color: '#475569' }}>No targets yet.</div>}
        {targets.map(t => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', padding: '3px 0' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: t.kind === 'text' ? '#93a1b5' : '#c8d2e0',
                           fontStyle: t.kind === 'text' ? 'italic' : 'normal', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {t.name}{t.team ? <span style={{ color: '#64748b' }}> · {t.team}</span> : null}
            </span>
            {LEVELS.map(l => (
              <button key={l} onClick={() => setLevel(t.id, l)} title={`Level ${l}`}
                style={{ marginLeft: 3, width: 18, height: 18, borderRadius: 4, fontSize: 9.5, fontWeight: 800, cursor: 'pointer',
                         border: `1px solid ${t.level === l ? LEVEL_COLOR[l] : '#1e2d45'}`,
                         background: t.level === l ? `${LEVEL_COLOR[l]}22` : 'transparent',
                         color: t.level === l ? LEVEL_COLOR[l] : '#55617a' }}>{l}</button>
            ))}
            <button onClick={() => removeTarget(t.id)} title="Remove"
              style={{ marginLeft: 6, background: 'transparent', border: 'none', color: '#64748b', fontSize: 13, lineHeight: 1, cursor: 'pointer' }}>×</button>
          </div>
        ))}
        {open && (
          <div style={{ marginTop: 6, borderTop: '1px solid #101a2c', paddingTop: 6 }}>
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search any player…" style={{ ...UI.input, fontSize: 11 }} />
            {results.map(p => (
              <div key={playerKey(p)} onClick={() => addPlayer(p)}
                   style={{ display: 'flex', padding: '4px 2px', cursor: 'pointer', borderBottom: '1px solid #101a2c' }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#c8d2e0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.name} <span style={{ color: '#55617a' }}>· {p.team}</span>
                </span>
              </div>
            ))}
            {q.trim().length >= 2 && (
              <button onClick={addTyped} style={{ marginTop: 4, width: '100%', padding: '4px 0', background: 'transparent', border: '1px dashed #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, cursor: 'pointer' }}>
                + Add "{q.trim()}" as a typed name
              </button>
            )}
            {!results.length && q.trim().length >= 2 && <div style={UI.note}>No player match — add as a typed name instead.</div>}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PNG export template ────────────────────────────────────────────────────
const PITCH_X0 = 70, PITCH_Y0 = 150, PITCH_W = 1780, PITCH_H = 830;
const TARGETS_SHOWN = 4; // the editor can hold more; the exported pitch keeps 4 per slot legible

function boardNodeHtml(slot, board, th) {
  const cx = PITCH_X0 + (Math.max(6, Math.min(94, slot.x)) / 100) * PITCH_W;
  const cy = PITCH_Y0 + (Math.max(4, Math.min(96, slot.y)) / 100) * PITCH_H;
  const SLOT_W = 230;
  const left = Math.max(4, Math.min(W - SLOT_W - 4, cx - SLOT_W / 2));
  const top = Math.max(2, Math.min(H - 260, cy - 90));
  const need = board.needs[slot.id] || '';
  const targets = (board.targets[slot.id] || []).slice(0, TARGETS_SHOWN);

  const rows = targets.map(t => {
    const color = LEVEL_COLOR[t.level] || LEVEL_COLOR.A;
    const img = t.kind === 'player' ? faceImage({ name: t.name, team: t.team }) : '';
    const face = `<div style="width:26px;height:26px;border-radius:50%;flex-shrink:0;background-color:${FACE_BG};
                   background-image:url('${img || SILHOUETTE}');background-size:cover;background-position:center top;
                   border:1.5px solid ${color};"></div>`;
    return `<div style="display:flex;align-items:center;gap:7px;margin-top:5px;">
        ${face}
        <span style="flex:1;min-width:0;font-size:12px;font-weight:700;color:${t.kind === 'text' ? th.textFaint : th.text};
                     font-style:${t.kind === 'text' ? 'italic' : 'normal'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</span>
        <span style="width:16px;height:16px;border-radius:4px;flex-shrink:0;font-size:9.5px;font-weight:800;line-height:16px;
                     text-align:center;color:${color};border:1px solid ${color};">${esc(t.level || 'A')}</span>
      </div>`;
  }).join('');

  return `<div style="position:absolute;left:${left}px;top:${top}px;width:${SLOT_W}px;">
    <div style="font-size:12.5px;font-weight:800;color:${th.textDim};text-align:center;">${esc(slot.label)}</div>
    ${need ? `<div style="font-size:10px;color:${th.textFaint};text-align:center;margin:3px 0 6px;line-height:1.3;
                          max-height:26px;overflow:hidden;">${esc(need)}</div>` : '<div style="height:9px;"></div>'}
    ${rows || `<div style="font-size:10.5px;color:${th.textFaint};text-align:center;opacity:0.6;">No targets</div>`}
  </div>`;
}

function legendHtml(th) {
  const items = LEVELS.map(l =>
    `<span style="display:inline-flex;align-items:center;margin-right:22px;">
       <span style="width:14px;height:14px;border-radius:4px;border:1px solid ${LEVEL_COLOR[l]};color:${LEVEL_COLOR[l]};
                    font-size:9px;font-weight:800;line-height:14px;text-align:center;margin-right:6px;display:inline-block;">${l}</span>
       <span style="font-size:12px;color:${th.textDim};">${l === 'A' ? 'Top priority' : l === 'B' ? 'Priority' : 'Depth watch'}</span>
     </span>`).join('');
  return `<div style="position:absolute;left:70px;bottom:18px;white-space:nowrap;">${items}</div>`;
}

export function buildBoardElement(board, opts = {}) {
  const { images = {} } = opts;
  setSharedImageMap(images);
  const th = THEMES[board.theme] || THEMES.dark;
  const lineColor = board.theme === 'light' ? 'rgba(20,35,20,0.22)' : 'rgba(255,255,255,0.10)';
  const slots = FORMATIONS[board.formation] || FORMATIONS['4-2-3-1'];
  const crest = board.club ? teamCrest(board.club.team) : null;
  const flag = board.club ? leagueFlag(board.club.league) : null;
  const nodes = slots.map(slot => boardNodeHtml(slot, board, th)).join('');

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.innerHTML = `
    <div id="ktb-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      <div style="position:absolute;left:0;top:0;width:100%;height:120px;background:${th.headerBg};
                  border-bottom:1px solid ${th.headerBorder};display:flex;align-items:center;padding:0 48px;box-sizing:border-box;">
        ${crest ? `<img src="${crest}" style="width:72px;height:72px;object-fit:contain;margin-right:22px;" />` : ''}
        <div>
          <div style="font-size:30px;font-weight:800;color:${th.text};line-height:1.1;">${esc(board.name || 'Key Targets')}</div>
          <div style="font-size:14px;color:${th.textDim};margin-top:4px;display:flex;align-items:center;">
            ${board.club ? `${flag ? `<img src="${flag}" style="width:16px;height:11px;object-fit:cover;margin-right:6px;border-radius:2px;" />` : ''}
              ${esc(board.club.team)} &nbsp;·&nbsp; ${esc(leagueDisplayName ? leagueDisplayName(board.club.league) : board.club.league)}`
              : 'Key Targets Board'}
          </div>
        </div>
        <div style="margin-left:auto;text-align:right;">
          <div style="font-size:20px;font-weight:800;color:${th.accent};letter-spacing:0.04em;">KEY TARGETS</div>
          <div style="font-size:13px;color:${th.textFaint};margin-top:2px;">${esc(board.formation)}</div>
        </div>
      </div>
      <div style="position:absolute;left:30px;top:138px;right:30px;bottom:54px;border-radius:12px;overflow:hidden;
                  background:linear-gradient(180deg,rgba(34,197,94,0.06),rgba(34,197,94,0.02));border:1px solid ${lineColor};">
        <div style="position:absolute;left:0;top:50%;width:100%;height:1px;background:${lineColor};"></div>
        <div style="position:absolute;left:50%;top:50%;width:170px;height:170px;margin:-85px 0 0 -85px;border:1px solid ${lineColor};border-radius:50%;"></div>
        <div style="position:absolute;left:50%;top:0;width:380px;height:118px;margin-left:-190px;border:1px solid ${lineColor};border-top:none;"></div>
        <div style="position:absolute;left:50%;bottom:0;width:380px;height:118px;margin-left:-190px;border:1px solid ${lineColor};border-bottom:none;"></div>
        ${nodes}
      </div>
      ${legendHtml(th)}
    </div>`;
  document.body.appendChild(container);
  return container;
}

// ─── Main component ─────────────────────────────────────────────────────────
export default function KeyTargetsBoard({ players, onBack }) {
  const isMobile = useIsMobile();
  const [board, setBoard] = useState(() => emptyBoard('4-2-3-1'));
  const [savedBoards, setSavedBoards] = useState(() => loadBoards());
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const slots = FORMATIONS[board.formation] || FORMATIONS['4-2-3-1'];
  const setFormation = (f) => setBoard(b => ({ ...b, formation: f }));

  const startBlank = () => setBoard(emptyBoard(board.formation));
  const startTemplate = () => setBoard(templateBoard(board.formation));

  const save = () => {
    const name = (board.name || '').trim() || 'Untitled board';
    const toSave = { ...board, name };
    const saved = upsertBoard(toSave); // mutates toSave.id in place if it was missing
    setBoard(toSave);
    setSavedBoards(saved);
  };
  const load = (b) => setBoard(JSON.parse(JSON.stringify(b)));
  const remove = (id) => setSavedBoards(deleteBoard(id));

  const handleDownload = async () => {
    setDownloading(true); setProgress('Loading images…'); setError('');
    let el = null;
    try {
      const { toPng } = await import('html-to-image');
      const urls = [];
      if (board.club) urls.push(teamCrest(board.club.team), leagueFlag(board.club.league));
      for (const slot of slots) {
        for (const t of (board.targets[slot.id] || [])) {
          if (t.kind === 'player') urls.push(photoUrl(t.name, t.team));
        }
      }
      const images = await preloadImages(urls.filter(Boolean), (d, t) => setProgress(`Images ${d}/${t}`));
      setProgress('Rendering…');
      el = buildBoardElement(board, { images });
      const cardNode = el.querySelector('#ktb-root') || el;
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[board.theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      await deliverPng(dataUrl, `${String(board.name || 'key_targets').replace(/\s+/g, '_')}.png`);
    } catch (e) {
      console.error('[KeyTargetsBoard] download failed:', e);
      setError(String((e && e.message) || e));
    } finally {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      setDownloading(false); setProgress('');
    }
  };

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: isMobile ? 'column' : 'row' }}>
      <div style={{ width: isMobile ? '100%' : 380, flexShrink: 0, borderRight: isMobile ? 'none' : '1px solid #1e2d45',
                    borderBottom: isMobile ? '1px solid #1e2d45' : 'none', overflowY: 'auto', padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#e2e8f4' }}>Key Targets Board</span>
          <button onClick={onBack} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 5, color: '#8b98ad', fontSize: 10, padding: '3px 8px', cursor: 'pointer' }}>← Scatter</button>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Board name</label>
          <input style={UI.input} value={board.name} onChange={e => setBoard(b => ({ ...b, name: e.target.value }))} />
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
          <button onClick={startBlank} style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#8b98ad', fontSize: 11, cursor: 'pointer' }}>Start Blank</button>
          <button onClick={startTemplate} style={{ flex: 1, padding: '7px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#8b98ad', fontSize: 11, cursor: 'pointer' }}>Key Targets Template</button>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Club (optional, for the header)</label>
          <ClubPickerInput players={players} value={board.club} onChange={c => setBoard(b => ({ ...b, club: c }))} />
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Formation</label>
          <select style={UI.select} value={board.formation} onChange={e => setFormation(e.target.value)}>
            {FORMATION_NAMES.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Theme</label>
          <div style={{ display: 'flex', gap: 6 }}>
            {['dark', 'light'].map(t => (
              <button key={t} onClick={() => setBoard(b => ({ ...b, theme: t }))}
                style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                         border: `1px solid ${board.theme === t ? '#3b7de8' : '#1e2d45'}`,
                         background: board.theme === t ? '#0e2040' : 'transparent',
                         color: board.theme === t ? '#93c5fd' : '#8b98ad', textTransform: 'capitalize' }}>{t}</button>
            ))}
          </div>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Positions &amp; targets</label>
          {slots.map(slot => (
            <TargetSlotEditor key={slot.id} slot={slot} board={board} setBoard={setBoard} players={players} />
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
          <button onClick={save} style={{ flex: 1, padding: '8px 0', borderRadius: 6, border: '1px solid #1e2d45', background: 'transparent', color: '#93c5fd', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>💾 Save board</button>
        </div>

        {savedBoards.length > 0 && (
          <div style={UI.block}>
            <label style={UI.label}>Saved boards (this browser)</label>
            {savedBoards.map(b => (
              <div key={b.id} style={{ display: 'flex', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid #16233a' }}>
                <span onClick={() => load(b)} style={{ flex: 1, minWidth: 0, fontSize: 11, color: '#c8d2e0', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {b.name} <span style={{ color: '#55617a' }}>· {b.formation}</span>
                </span>
                <button onClick={() => remove(b.id)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: 11, cursor: 'pointer' }}>remove</button>
              </div>
            ))}
          </div>
        )}

        {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

        <button onClick={handleDownload} disabled={downloading}
          style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? (progress || 'Working…') : 'Download PNG (1920×1080)'}
        </button>
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure the board on the left, then download — like the rest of this app's export tools, there's
        no live on-canvas preview; the PNG is the preview.
      </div>
    </div>
  );
}
