// KeyTargetsBoard.js — "Board" mode for Custom Scatter (Phase D).
//
// Matches the Squad Depth Streamlit app's "NEW SIGNING / TARGET — add to
// slot" feature (app.py, near its sidebar's end): a free-text label added to
// a formation slot, with a colour (red/orange/yellow there). This board
// generalises that into a full per-position recruitment tool: a target can
// be a typed placeholder OR a real player from the whole database, each
// slot also carries a red/orange/yellow A/B/C priority level, a fee/xValue,
// and an optional signing window.
//
// Item 6 full revamp: the old bordered-card pitch layout is replaced with
// the exact Squad Depth visual language — the same big grey position badge
// (Pitch.js's canvaBadgeHtml), the same identity header bar + bottom legend
// footer (ported from SquadDepth.js's squadDepthHeaderHtml/
// squadDepthFooterHtml, same sizes/fonts, kept as a local copy rather than a
// cross-file refactor so Squad Depth's already-proven header is untouched),
// and target names rendered big/bold/capitalised in their level colour
// instead of living inside a small bordered box. "Show current squad" reuses
// SquadDepth.js's own squadFor() + Pitch.js's buildXI() to pull the
// selected club's actual starter/depth per slot, in plain white underneath
// the targets — the same auto-fill engine every other pitch-shaped export
// in the app already uses, not a second one.
//
// Reuses Pitch.js's FORMATIONS (same table as Squad Depth and Team Report's
// XI panel — one formation table for every pitch-shaped feature in the app)
// and Next Move Sheet's ClubPickerInput + THEMES, rather than building a
// second club-search control or a second light/dark token set.
import React, { useState, useMemo, useEffect } from 'react';
import { MONTSERRAT_EMBED_CSS, teamCrest, leagueFlag } from './cardAssets';
import { useIsMobile, deliverPng, extractClubColors } from './utils';
import { photoUrl } from './photoName';
import {
  preloadImages, setSharedImageMap, UI, esc, playerKey, foldIncludes, gradeColor,
  formatMoney, parseMoney,
} from './TeamReport';
import {
  FORMATIONS, buildXI, faceImage, FACE_BG, SILHOUETTE,
  CANVA_W, CANVA_H, CPX, CPY, CPW, CPH, landscapePitchHtml, canvaSlotPx, canvaBadgeHtml,
  HEADER_COLOR_PRESETS, portraitPitchHtml, portraitSlotPct,
} from './Pitch';
import { THEMES, ClubPickerInput } from './NextMoveSheet';
import { loadBoards, upsertBoard, deleteBoard } from './boardStorage';
import { squadFor } from './SquadDepth';
import {
  pageHeaderHtml, PAGE_HEADER_H, leagueRankFor, targetListRowHtml, targetListRowHeight,
  TARGET_STATUS_CHIPS, resolveTargetStatusLabel, PRIORITY, getNeed, emptyNeed,
  targetProfileRowHtml,
} from './recruitmentShared';

const W = CANVA_W, H = CANVA_H;
const FORMATION_NAMES = Object.keys(FORMATIONS);
const LEVELS = ['A', 'B', 'C'];
// Item 6: A = green (best bet) / B = orange / C = yellow, filled high-
// contrast chips — a deliberate change from the old red/orange/yellow
// urgency scale (A used to mean "most urgent", not "top grade"). Dark text
// reads cleanly on all three fills, unlike the old bordered/transparent chip
// which only worked because the text carried the colour itself.
const LEVEL_COLOR = { A: '#22c55e', B: '#f97316', C: '#eab308' };
const LEVEL_INK = '#0b1220';
const DEFAULT_LEVEL_LABELS = { A: 'Top priority', B: 'Priority', C: 'Depth watch' };
const levelLabel = (board, l) => (board.levelLabels && board.levelLabels[l]) || DEFAULT_LEVEL_LABELS[l];
const TEMPLATE_NEED = 'Depth / competition for the starting shirt';
// Item 6: Columns layout groups every slot label into one of four recruiter-
// shortlist buckets — GK / Defence / Midfield / Attack — the same grouping
// a club's own recruitment shortlist would use, rather than pitch position.
const GROUP_FOR_LABEL = {
  GK: 'GK',
  CB: 'Defence', LCB: 'Defence', RCB: 'Defence', LB: 'Defence', RB: 'Defence', LWB: 'Defence', RWB: 'Defence',
  DM: 'Midfield', CM: 'Midfield', AM: 'Midfield',
  LW: 'Attack', RW: 'Attack', ST: 'Attack',
};
const GROUP_ORDER = ['GK', 'Defence', 'Midfield', 'Attack'];

function emptyBoard(formation) {
  return {
    id: null, name: 'Untitled board', formation, theme: 'dark', headerColor: null, layout: 'needs',
    club: null, needs: {}, targets: {}, hideEmpty: false, levelLabels: {}, showCurrentSquad: false,
    scoreMode: 'hidden', statusLabels: {},
  };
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

  const need = getNeed(board, slot.id) || emptyNeed();
  const patchNeed = (patch) => setBoard(b => ({ ...b, needs: { ...b.needs, [slot.id]: { ...need, ...patch } } }));
  const addTarget = (t) => {
    setBoard(b => ({ ...b, targets: { ...b.targets, [slot.id]: [...(b.targets[slot.id] || []), t] } }));
    setOpen(false); setQ('');
  };
  const addPlayer = (p) => addTarget({
    id: `${playerKey(p)}:${Date.now()}`, kind: 'player', key: playerKey(p), name: p.name, team: p.team, league: p.league,
    age: (typeof p.age === 'number' ? p.age : null),
    score: (typeof p.careerScore === 'number' ? p.careerScore : null),
    xValue: (typeof p.xValue === 'number' ? p.xValue : null),
    fee: '', window: '', level: 'A',
  });
  const addTyped = () => { const name = q.trim(); if (!name) return; addTarget({ id: `typed:${Date.now()}`, kind: 'text', name, fee: '', window: '', level: 'A' }); };
  // Item 6: a one-click placeholder for a not-yet-identified target, same
  // idea as the Streamlit app's "NEW SIGNING / TARGET" slot label — renders
  // through the exact same typed-target path (big bold caps, level colour),
  // the name is just pre-filled and still editable like any other typed name.
  const addNewSigning = () => addTarget({ id: `newsigning:${Date.now()}`, kind: 'text', name: 'NEW SIGNING', fee: '', window: '', level: 'A' });
  const removeTarget = (id) => setBoard(b => ({ ...b, targets: { ...b.targets, [slot.id]: (b.targets[slot.id] || []).filter(x => x.id !== id) } }));
  const patchTarget = (id, patch) => setBoard(b => ({ ...b, targets: { ...b.targets, [slot.id]: (b.targets[slot.id] || []).map(x => x.id === id ? { ...x, ...patch } : x) } }));
  const setLevel = (id, level) => patchTarget(id, { level });

  return (
    <div style={{ marginBottom: 6, border: '1px solid #16233a', borderRadius: 6, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', background: '#0d1220', padding: '4px 8px', gap: 5 }}>
        <span style={{ flex: 1, fontSize: 10, fontWeight: 800, color: '#6f7c92' }}>{slot.label}</span>
        <button onClick={addNewSigning} title="Add a NEW SIGNING placeholder" style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 4, color: '#f97316', fontSize: 9, padding: '1px 7px', cursor: 'pointer' }}>+ new signing</button>
        <button onClick={() => setOpen(o => !o)} style={{ background: 'transparent', border: '1px solid #1e2d45', borderRadius: 4, color: '#60a5fa', fontSize: 9, padding: '1px 7px', cursor: 'pointer' }}>+ target</button>
      </div>
      <div style={{ padding: '6px 8px', background: '#080e19' }}>
        <input value={need.title} onChange={e => patchNeed({ title: e.target.value })}
          placeholder={`Need title, e.g. Starting ${slot.label}`} style={{ ...UI.input, fontSize: 10.5, marginBottom: 4 }} />
        <input value={need.description} onChange={e => patchNeed({ description: e.target.value })}
          placeholder="Need description (shown on the Needs/Pitch exports)…" style={{ ...UI.input, fontSize: 10.5, marginBottom: 4 }} />
        <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
          <input value={need.ageRange} onChange={e => patchNeed({ ageRange: e.target.value })}
            placeholder="Age range, e.g. 22-28" style={{ ...UI.input, flex: 1, padding: '2px 5px', fontSize: 9.5 }} />
          <input value={need.budget} onChange={e => patchNeed({ budget: e.target.value })}
            placeholder="Fee / budget, e.g. up to £2m" style={{ ...UI.input, flex: 1, padding: '2px 5px', fontSize: 9.5 }} />
        </div>
        <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
          {PRIORITY.map(pr => (
            <button key={pr.key} onClick={() => patchNeed({ importance: need.importance === pr.key ? null : pr.key })}
              style={{ flex: 1, padding: '3px 0', borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: 'pointer',
                       border: `1px solid ${pr.color}`, background: need.importance === pr.key ? pr.color : 'transparent',
                       color: need.importance === pr.key ? '#1f2937' : pr.color }}>{pr.label}</button>
          ))}
        </div>
        {!targets.length && <div style={{ fontSize: 10, color: '#475569' }}>No targets yet.</div>}
        {targets.map(t => (
          <div key={t.id} style={{ padding: '5px 0', borderBottom: '1px solid #101a2c' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: t.kind === 'text' ? '#93a1b5' : '#c8d2e0',
                             fontStyle: t.kind === 'text' ? 'italic' : 'normal', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t.name}{t.team ? <span style={{ color: '#64748b' }}> · {t.team}</span> : null}
              </span>
              {LEVELS.map(l => (
                <button key={l} onClick={() => setLevel(t.id, l)} title={levelLabel(board, l)}
                  style={{ width: 18, height: 18, borderRadius: 4, fontSize: 9.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0,
                           border: `1px solid ${LEVEL_COLOR[l]}`,
                           background: t.level === l ? LEVEL_COLOR[l] : 'transparent',
                           color: t.level === l ? LEVEL_INK : LEVEL_COLOR[l] }}>{l}</button>
              ))}
              <button onClick={() => removeTarget(t.id)} title="Remove"
                style={{ marginLeft: 1, background: 'transparent', border: 'none', color: '#64748b', fontSize: 13, lineHeight: 1, cursor: 'pointer', flexShrink: 0 }}>×</button>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
              <input value={t.fee ?? ''} onChange={e => patchTarget(t.id, { fee: e.target.value })}
                placeholder={t.kind === 'player' && t.xValue != null ? `Fee override (xValue ${formatMoney(t.xValue)})` : 'Fee (e.g. £15m)'}
                style={{ ...UI.input, flex: 1, padding: '2px 5px', fontSize: 9.5 }} />
              <input value={t.window ?? ''} onChange={e => patchTarget(t.id, { window: e.target.value })}
                placeholder="Window (e.g. January 2027)"
                style={{ ...UI.input, flex: 1, padding: '2px 5px', fontSize: 9.5 }} />
            </div>
            <div style={{ display: 'flex', gap: 3, marginTop: 4, flexWrap: 'wrap' }}>
              {TARGET_STATUS_CHIPS.map(s => (
                <button key={s.key} onClick={() => patchTarget(t.id, { status: t.status === s.key ? null : s.key })}
                  style={{ padding: '2px 6px', borderRadius: 4, fontSize: 8.5, fontWeight: 700, cursor: 'pointer',
                           border: `1px solid ${s.color}`, background: t.status === s.key ? s.color + '33' : 'transparent', color: s.color }}>{resolveTargetStatusLabel(s.key, board.statusLabels)}</button>
              ))}
            </div>
            <input value={t.note ?? ''} onChange={e => patchTarget(t.id, { note: e.target.value })}
              placeholder="Note (list view only, up to 2 lines)…" style={{ ...UI.input, marginTop: 4, padding: '2px 5px', fontSize: 9.5 }} />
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
// Item 6 revamp: no more small bordered cards — each slot is the same big
// grey position badge Squad Depth uses (canvaBadgeHtml), with target names
// stacked underneath it exactly the way Squad Depth stacks depth-chart rows
// (that pattern already proves out at up to 7 stacked rows per slot across
// every formation with zero overlap, so a badge + a couple of target blocks
// + "current squad" carries the same guarantee).
const TARGETS_SHOWN = 2;
const CURRENT_SQUAD_DEPTH = 1; // starter + 1 bench, shown in white under targets
const KTB_FOOT_H = 64, KTB_GAP = 16;

// Big bold caps name in the target's level colour, with one small faint line
// underneath — fee (typed, or the model's xValue if no fee was typed), age,
// club and signing window all folded into that single line rather than a
// second row, which is what keeps a slot's whole stack inside the same
// vertical budget Squad Depth's own depth rows already prove is safe.
function targetFeeDisplay(t) {
  const typed = t.fee != null ? String(t.fee).trim() : '';
  if (typed) {
    const parsed = parseMoney(typed);
    return parsed != null ? formatMoney(parsed) : typed; // e.g. "Loan", "Free" typed verbatim
  }
  if (t.xValue != null) return formatMoney(t.xValue);
  return null;
}
function targetNameRowHtml(t, th, sz = {}) {
  const nameFsz = sz.nameFsz ?? 25, subFsz = sz.subFsz ?? 13, gap = sz.gap ?? 14;
  const color = LEVEL_COLOR[t.level] || LEVEL_COLOR.A;
  const sub = [targetFeeDisplay(t), t.age != null ? `${t.age}y` : null,
               (t.kind === 'player' && t.team) ? t.team : null, t.window ? t.window : null]
    .filter(Boolean).join('  ·  ');
  return `<div style="margin-top:${gap}px;">
      <div style="font-size:${nameFsz}px;font-weight:900;letter-spacing:.01em;line-height:1.1;color:${color};
                  text-transform:uppercase;white-space:nowrap;text-shadow:0 0 6px rgba(0,0,0,0.9);">${esc(t.name)}</div>
      ${sub ? `<div style="font-size:${subFsz}px;font-weight:600;color:${th.textFaint};margin-top:2px;white-space:nowrap;">${esc(sub)}</div>` : ''}
    </div>`;
}
// Current-squad rows (starter + a little depth), plain white, no colour cues
// or contract pills — this is a reference backdrop for the targets, not
// another data layer.
function currentSquadRowsHtml(list, bigFsz, smallFsz) {
  if (!list.length) return '';
  return list.map((p, i) => `<div style="margin-top:${i === 0 ? 14 : 6}px;color:#ffffff;opacity:${i === 0 ? 1 : 0.72};
      font-size:${i === 0 ? bigFsz : smallFsz}px;font-weight:${i === 0 ? 800 : 500};line-height:1.2;
      white-space:nowrap;text-shadow:0 0 6px rgba(0,0,0,0.9);">${esc(p.name)}</div>`).join('');
}

function boardSlotNodeHtml(slot, board, th, squadXi, showCurrentSquad) {
  const { x, y, transform, align } = canvaSlotPx(slot.x, slot.y, slot.id);
  const targets = (board.targets[slot.id] || []).slice(0, TARGETS_SHOWN);
  const rowsHtml = targets.map(t => targetNameRowHtml(t, th)).join('');
  let squadHtml = '';
  if (showCurrentSquad && squadXi && squadXi[slot.id]) {
    const entry = squadXi[slot.id];
    const list = [entry.starter, ...(entry.depth || [])].filter(Boolean).slice(0, 1 + CURRENT_SQUAD_DEPTH);
    squadHtml = currentSquadRowsHtml(list, 19, 14);
  }
  if (!rowsHtml && !squadHtml && board.hideEmpty) return '';
  return `<div style="position:absolute;left:${x}px;top:${y}px;transform:${transform};
              text-align:${align};z-index:10;">${canvaBadgeHtml(slot.label)}<div>${rowsHtml}${squadHtml}</div></div>`;
}

// ─── Needs layout (2026-12-11, new default — matches targets.png) ──────────
// Left: a small portrait mini-pitch (Pitch.js's portraitPitchHtml/
// portraitSlotPct — the same vertical GK-bottom/ST-top pitch Squad Depth's
// PNG export uses) with ONLY the slots that have a flagged need lit in that
// need's importance colour (no numbers on the pitch itself — the numbering
// lives on the need cards to its right); every other slot sits dimmed.
// Right: numbered need cards — title + importance chip, the need's own
// description, age/budget, then each of that slot's target players as a
// boxed profile row (targetProfileRowHtml, shared with Executive Summary).
// Paced like the List layout: real pixel budget, not a hardcoded count, so
// "max 3-4 needs per page" falls out of the actual content rather than a
// magic number, and a page that would overflow auto-paginates instead of
// clipping.
function needEntries(board, slots) {
  const out = [];
  for (const slot of slots) {
    const need = getNeed(board, slot.id);
    if (!need || (!need.title && !need.description && !need.importance)) continue;
    out.push({ slot, need, targets: board.targets[slot.id] || [] });
  }
  const order = { crucial: 0, important: 1, depth: 2 };
  out.sort((a, b) => (order[a.need.importance] ?? 3) - (order[b.need.importance] ?? 3));
  return out;
}
const NEED_GAP = 30;
function needAgeBudget(need) { return [need.ageRange, need.budget].filter(Boolean).join('  ·  '); }
function needCardHeight(entry) {
  let h = 36;
  if (entry.need.description) h += 28;
  if (needAgeBudget(entry.need)) h += 22;
  const n = Math.min(3, entry.targets.length);
  h += n ? 12 + n * 58 + (n - 1) * 10 : 12 + 24;
  return h;
}
export function computeNeedsPages(board, slots, bodyH) {
  const entries = needEntries(board, slots);
  const pages = [];
  let current = [], used = 0;
  for (const entry of entries) {
    const h = needCardHeight(entry) + NEED_GAP;
    if (used + h > bodyH && current.length) { pages.push(current); current = []; used = 0; }
    current.push(entry); used += h;
  }
  pages.push(current);
  return pages;
}
function needCardHtml(n, entry, th) {
  const pr = PRIORITY.find(p => p.key === entry.need.importance);
  const barColor = pr ? pr.color : '#334155';
  const chip = pr ? `<span style="margin-left:10px;padding:3px 11px;border-radius:7px;background:${pr.color};
      color:#1f2937;font-size:15px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;">${esc(pr.label)}</span>` : '';
  const title = entry.need.title || entry.slot.label;
  const ageBudget = needAgeBudget(entry.need);
  const shown = (entry.targets || []).slice(0, 3);
  const playersHtml = shown.length
    ? shown.map(t => `<div style="margin-top:10px;">${targetProfileRowHtml(th, t, { boxed: true, photoSize: 42, nameFsz: 19, metaFsz: 15, statusFsz: 13 })}</div>`).join('')
    : `<div style="margin-top:10px;font-size:14px;color:${th.textFaint};">No targets added yet.</div>`;
  return `<div style="border-left:4px solid ${barColor};padding-left:18px;">
      <div style="display:flex;align-items:center;flex-wrap:wrap;">
        <span style="font-size:19px;font-weight:900;color:#ff66c4;margin-right:8px;">#${n}</span>
        <span style="font-size:22px;font-weight:800;color:${th.text};">${esc(title)}</span>${chip}
      </div>
      ${entry.need.description ? `<div style="margin-top:7px;font-size:16px;color:${th.textDim};line-height:1.35;">${esc(entry.need.description)}</div>` : ''}
      ${ageBudget ? `<div style="margin-top:4px;font-size:14px;color:${th.textFaint};">${esc(ageBudget)}</div>` : ''}
      ${playersHtml}
    </div>`;
}
function needsPageHtml(entries, w, th, offset) {
  let y = 0;
  const html = entries.map((entry, i) => {
    const out = `<div style="position:absolute;left:0;top:${y}px;width:${w}px;">${needCardHtml(offset + i + 1, entry, th)}</div>`;
    y += needCardHeight(entry) + NEED_GAP;
    return out;
  }).join('');
  return `<div style="position:relative;width:${w}px;">${html}</div>`;
}
// Dimmed by default; lit (filled, dark ink, no border) only when that slot
// carries a flagged need, coloured by the need's own importance — a plain
// position label, never a number, per spec ("no numbers on the pitch").
function needsPitchSlotHtml(slot, color) {
  const { leftPct, topPct } = portraitSlotPct(slot.x, slot.y);
  return `<div style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translate(-50%,-50%);
      padding:5px 12px;border-radius:7px;font-size:14px;font-weight:800;letter-spacing:.03em;white-space:nowrap;z-index:5;
      ${color ? `background:${color};color:#0b1220;` : `border:1.5px solid #334155;color:#64748b;background:rgba(15,23,42,0.45);`}">${esc(slot.label)}</div>`;
}
const PORTRAIT_ASPECT = 100 / 142; // width:height, portraitPitchHtml's own viewBox ratio
function needsPitchHtml(w, h, slots, board) {
  let pw = w, ph = pw / PORTRAIT_ASPECT;
  if (ph > h) { ph = h; pw = ph * PORTRAIT_ASPECT; }
  const left = Math.round((w - pw) / 2), top = Math.round((h - ph) / 2);
  const slotsHtml = slots.map(slot => {
    const need = getNeed(board, slot.id);
    const pr = need && need.importance ? PRIORITY.find(p => p.key === need.importance) : null;
    return needsPitchSlotHtml(slot, pr ? pr.color : null);
  }).join('');
  return `<div style="position:absolute;left:${left}px;top:${top}px;width:${pw}px;height:${ph}px;">
      ${portraitPitchHtml()}
      ${slotsHtml}
    </div>`;
}

// ─── List layout (2026-12-10 tidy-up) — the new default: a flat, grouped
// shortlist (GK / Defence / Midfield / Attack, the same 4 recruiter buckets
// Columns already uses) rather than a pitch or formation-slot grid, paced to
// fit ~12-15 targets on one page and auto-paginating past that by real pixel
// budget (not a hardcoded row count), so a page of unusually note-heavy rows
// can never silently clip.
function listTargetsFlat(board, slots) {
  const out = [];
  for (const slot of slots) {
    const group = GROUP_FOR_LABEL[slot.label] || 'Midfield';
    for (const t of (board.targets[slot.id] || [])) out.push({ ...t, position: slot.label, group });
  }
  return out;
}
const LIST_ROW_GAP = 10, LIST_GROUP_HEADER_H = 40;
export function computeListPages(board, slots, bodyH) {
  const flat = listTargetsFlat(board, slots);
  const groups = GROUP_ORDER.map(g => ({ group: g, items: flat.filter(t => t.group === g) })).filter(g => g.items.length);
  const pages = [];
  let current = [], used = 0, openGroup = null;
  const pushRow = (entry, h) => { current.push(entry); used += h; };
  for (const g of groups) {
    openGroup = null;
    for (const item of g.items) {
      const rowH = targetListRowHeight(item) + LIST_ROW_GAP;
      const headerNeeded = openGroup !== g.group;
      const headerH = headerNeeded ? LIST_GROUP_HEADER_H : 0;
      if (used + headerH + rowH > bodyH && current.length) {
        pages.push(current);
        current = []; used = 0; openGroup = null;
      }
      if (openGroup !== g.group) {
        pushRow({ type: 'header', group: g.group }, LIST_GROUP_HEADER_H);
        openGroup = g.group;
      }
      pushRow({ type: 'row', item }, rowH);
    }
  }
  pages.push(current);
  return pages;
}
function rankInfoFor(t, players) {
  if (t.kind !== 'player') return null;
  const p = (players || []).find(x => playerKey(x) === t.key);
  return p ? leagueRankFor(p, t.league, players) : null;
}
function listPageHtml(entries, w, th, scoreMode, statusLabels, players) {
  let y = 0;
  const html = entries.map(e => {
    if (e.type === 'header') {
      const out = `<div style="position:absolute;left:0;top:${y}px;font-size:22px;font-weight:800;letter-spacing:.08em;
          text-transform:uppercase;color:${th.textFaint};">${esc(e.group)}</div>`;
      y += LIST_GROUP_HEADER_H;
      return out;
    }
    const rankInfo = scoreMode === 'rank' ? rankInfoFor(e.item, players) : null;
    const rowHtml = targetListRowHtml(th, e.item, { scoreMode, rankInfo, statusLabels });
    const out = `<div style="position:absolute;left:0;top:${y}px;width:${w}px;">${rowHtml}</div>`;
    y += targetListRowHeight(e.item) + LIST_ROW_GAP;
    return out;
  }).join('');
  return `<div style="position:relative;width:${w}px;">${html}</div>`;
}

// ─── Footer legend bar (pitch/columns only — the list layout's status chips
// are self-explanatory and use a small page indicator instead; see
// buildBoardElement) ─────────────────────────────────────────────────────
function keyTargetsFooterHtml({ words, caption, marginX, th }) {
  const wordsHtml = (words || []).map(w =>
    `<span style="color:${w.color};font-weight:700;">${w.label}</span>`).join('&ensp;&ensp;');
  return `<div style="position:absolute;left:${marginX}px;width:${W - 2 * marginX}px;bottom:18px;height:28px;
              display:flex;justify-content:space-between;align-items:center;z-index:30;
              font-size:18px;color:${th.textFaint};letter-spacing:.02em;
              border-top:1px solid ${th.headerBorder};padding-top:14px;box-sizing:content-box;">
      <span>${wordsHtml}</span>
      <span>${esc(caption)}</span>
    </div>`;
}

export function buildBoardElement(board, opts = {}) {
  const { images = {}, squadXi = null, players = [], page = 0 } = opts;
  setSharedImageMap(images);
  const th = THEMES[board.theme] || THEMES.dark;
  const slots = FORMATIONS[board.formation] || FORMATIONS['4-2-3-1'];
  const isNeeds = board.layout === 'needs';
  const isList = board.layout === 'list';
  const showCurrentSquad = !!board.showCurrentSquad;
  // "No header" removes the whole identity bar, same convention as Squad
  // Depth — the pitch/needs/list area grows to fill the freed space. The
  // header itself is now the shared slim pink-title bar every recruitment
  // export uses (pageHeaderHtml) — "KEY TARGETS", not the board name, is the
  // title; the club (if any) still shows top-right.
  const noHeader = board.headerColor === 'none';
  const headerHtml = noHeader ? '' : pageHeaderHtml(board.club, th, board.headerColor, 'Key Targets');
  const bodyTop = noHeader ? 24 : PAGE_HEADER_H + 28;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';

  if (isList) {
    const bodyBottom = H - 48;
    const bodyH = bodyBottom - bodyTop;
    const innerW = W - 2 * 48;
    const pages = computeListPages(board, slots, bodyH);
    const totalPages = pages.length;
    const pageIdx = Math.min(page, totalPages - 1);
    const pageEntries = pages[pageIdx] || [];
    const pageHtml = pageEntries.length
      ? listPageHtml(pageEntries, innerW, th, board.scoreMode || 'hidden', board.statusLabels, players)
      : `<div style="color:${th.textFaint};font-size:24px;">No targets added yet.</div>`;
    const pageIndicator = totalPages > 1
      ? `<div style="position:absolute;right:48px;bottom:18px;font-size:18px;color:${th.textFaint};">Page ${pageIdx + 1}/${totalPages}</div>`
      : '';
    container.innerHTML = `
      <div id="ktb-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                  background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
        <style>${MONTSERRAT_EMBED_CSS}</style>
        ${headerHtml}
        <div style="position:absolute;left:48px;top:${bodyTop}px;width:${innerW}px;height:${bodyH}px;overflow:hidden;">${pageHtml}</div>
        ${pageIndicator}
      </div>`;
    document.body.appendChild(container);
    return container;
  }

  if (isNeeds) {
    const bodyBottom = H - 48;
    const bodyH = bodyBottom - bodyTop;
    const leftW = 620, gap = 56, marginX = 48;
    const rightW = (W - 2 * marginX) - leftW - gap;
    const pages = computeNeedsPages(board, slots, bodyH);
    const totalPages = pages.length;
    const pageIdx = Math.min(page, totalPages - 1);
    const pageEntries = pages[pageIdx] || [];
    const offset = pages.slice(0, pageIdx).reduce((s, p) => s + p.length, 0);
    const rightHtml = pageEntries.length
      ? needsPageHtml(pageEntries, rightW, th, offset)
      : `<div style="color:${th.textFaint};font-size:24px;">No needs flagged yet.</div>`;
    const leftHtml = needsPitchHtml(leftW, bodyH, slots, board);
    const pageIndicator = totalPages > 1
      ? `<div style="position:absolute;right:${marginX}px;bottom:18px;font-size:18px;color:${th.textFaint};">Page ${pageIdx + 1}/${totalPages}</div>`
      : '';
    container.innerHTML = `
      <div id="ktb-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                  background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
        <style>${MONTSERRAT_EMBED_CSS}</style>
        ${headerHtml}
        <div style="position:absolute;left:${marginX}px;top:${bodyTop}px;width:${leftW}px;height:${bodyH}px;">${leftHtml}</div>
        <div style="position:absolute;left:${marginX + leftW + gap}px;top:${bodyTop}px;width:${rightW}px;height:${bodyH}px;overflow:hidden;">${rightHtml}</div>
        ${pageIndicator}
      </div>`;
    document.body.appendChild(container);
    return container;
  }

  const legendWords = LEVELS.map(l => ({ color: LEVEL_COLOR[l], label: `${l} = ${levelLabel(board, l)}` }));
  if (showCurrentSquad) legendWords.push({ color: '#ffffff', label: 'Current squad' });
  const caption = 'Level = priority  ·  Window = target signing period';
  const pitchTop = bodyTop;

  // Same reclaimed-space trick as Squad Depth's landscape build: the pitch
  // keeps its real 1920x1080 coordinate space (canvaSlotPx/landscapePitchHtml
  // untouched) and is scaled as one unit into the band between header and
  // footer, rather than re-deriving a second, shorter pitch rect.
  const pitchBottom = H - KTB_FOOT_H - KTB_GAP;
  const s = (pitchBottom - pitchTop) / CPH;
  const pitchT = pitchTop - CPY * s;
  const marginX = Math.round((W - W * s) / 2);
  const nodes = slots.map(slot => boardSlotNodeHtml(slot, board, th, squadXi, showCurrentSquad)).join('');

  container.innerHTML = `
    <div id="ktb-root" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
                background:${th.bg};font-family:'Montserrat',sans-serif;color:#fff;">
      <style>${MONTSERRAT_EMBED_CSS}</style>
      ${headerHtml}
      <div style="position:absolute;left:${marginX}px;top:${pitchT}px;width:${W}px;height:${H}px;
                  transform:scale(${s});transform-origin:top left;">
        ${landscapePitchHtml()}
        ${nodes}
      </div>
      ${keyTargetsFooterHtml({ words: legendWords, caption, marginX: 48, th })}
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
  const [boardPage, setBoardPage] = useState(0);
  const [error, setError] = useState('');
  const [clubColorAuto, setClubColorAuto] = useState(null);
  const [clubColorSecondary, setClubColorSecondary] = useState(null);
  useEffect(() => {
    let live = true;
    setClubColorAuto(null); setClubColorSecondary(null);
    if (board.club) extractClubColors(teamCrest(board.club.team)).then(({ primary, secondary }) => {
      if (live) { setClubColorAuto(primary); setClubColorSecondary(secondary); }
    });
    return () => { live = false; };
  }, [board.club]);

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

  // "Show current squad" — the selected club's actual starter/depth per
  // slot, via the same squadFor()+buildXI() engine Squad Depth itself uses
  // (plain team/league match, not the season-aware filter Squad Depth's own
  // auto-fill now applies — this is a lightweight reference backdrop for a
  // recruitment board, not a roster-accuracy feature in its own right).
  const clubSquad = useMemo(() => (board.club ? squadFor(players, board.club) : []), [players, board.club]);
  // Computed whenever a club is set, regardless of the showCurrentSquad
  // toggle or layout — so flipping either back on never has to wait on a
  // recompute, and buildBoardElement/handleDownload can just read it.
  const squadXi = useMemo(() => {
    if (!board.club) return null;
    const xi = buildXI(board.formation, clubSquad, CURRENT_SQUAD_DEPTH, null, null, null, null);
    const map = {};
    xi.forEach(({ slot, starter, depth }) => { map[slot.id] = { starter, depth }; });
    return map;
  }, [clubSquad, board.formation]);

  const isList = (board.layout || 'needs') === 'list';
  const isNeeds = (board.layout || 'needs') === 'needs';
  const isPaginated = isList || isNeeds;
  const noHeader = board.headerColor === 'none';
  const bodyTop = noHeader ? 24 : PAGE_HEADER_H + 28;
  const boardTotalPages = useMemo(() => {
    if (isList) return computeListPages(board, slots, H - 48 - bodyTop).length;
    if (isNeeds) return computeNeedsPages(board, slots, H - 48 - bodyTop).length;
    return 1;
  }, [isList, isNeeds, board, slots, bodyTop]);
  const boardPageClamped = Math.min(boardPage, boardTotalPages - 1);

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
      if (board.showCurrentSquad && squadXi) {
        Object.values(squadXi).forEach(({ starter, depth }) => {
          [starter, ...(depth || [])].filter(Boolean).forEach(p => urls.push(photoUrl(p.name, p.team)));
        });
      }
      const images = await preloadImages(urls.filter(Boolean), (d, t) => setProgress(`Images ${d}/${t}`));
      setProgress('Rendering…');
      const opts = {
        width: W, height: H, pixelRatio: 1, backgroundColor: THEMES[board.theme].bg,
        cacheBust: false, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      };
      // List/Needs layouts can exceed one page. Chrome blocks a same-click
      // loop of several auto-triggered downloads after the first, so pages
      // are downloaded one at a time via the page stepper below, not a loop
      // here.
      const baseName = String(board.name || 'key_targets').replace(/\s+/g, '_');
      const page = isPaginated ? boardPageClamped : 0;
      el = buildBoardElement(board, { images, squadXi, players, page });
      const cardNode = el.querySelector('#ktb-root') || el;
      await toPng(cardNode, opts);
      const dataUrl = await toPng(cardNode, opts);
      const suffix = isPaginated && boardTotalPages > 1 ? `_page${page + 1}of${boardTotalPages}` : '';
      await deliverPng(dataUrl, `${baseName}${suffix}.png`);
      if (el && el.parentNode) el.parentNode.removeChild(el);
      el = null;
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
          <label style={UI.label}>Club (optional, for the header &amp; current squad)</label>
          <ClubPickerInput players={players} value={board.club} onChange={c => setBoard(b => ({ ...b, club: c }))} />
        </div>

        <div style={UI.block}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: board.club ? 'pointer' : 'default' }}>
            <input type="checkbox" checked={!!board.showCurrentSquad} disabled={!board.club}
              onChange={e => setBoard(b => ({ ...b, showCurrentSquad: e.target.checked }))} />
            <span style={{ fontSize: 11.5, color: board.club ? '#e2e8f4' : '#4b5563' }}>
              Show current squad (starter + depth, in white) {board.club ? '' : '— pick a club first'}
            </span>
          </label>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Layout (Needs is the default — mini pitch + numbered needs; Pitch and List stay available)</label>
          <div style={{ display: 'flex', gap: 6 }}>
            {[['needs', 'Needs'], ['pitch', 'Pitch'], ['list', 'List']].map(([v, label]) => (
              <button key={v} onClick={() => setBoard(b => ({ ...b, layout: v }))}
                style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                         border: `1px solid ${(board.layout || 'needs') === v ? '#3b7de8' : '#1e2d45'}`,
                         background: (board.layout || 'needs') === v ? '#0e2040' : 'transparent',
                         color: (board.layout || 'needs') === v ? '#93c5fd' : '#8b98ad' }}>{label}</button>
            ))}
          </div>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Formation (also decides the Needs/List view's slots)</label>
          <select style={UI.select} value={board.formation} onChange={e => setFormation(e.target.value)}>
            {FORMATION_NAMES.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>

        {(board.layout || 'needs') === 'list' && (
          <>
            <div style={UI.block}>
              <label style={UI.label}>Score display (default hidden)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[['hidden', 'Hidden'], ['score', 'Score'], ['rank', 'League rank']].map(([v, label]) => (
                  <button key={v} onClick={() => setBoard(b => ({ ...b, scoreMode: v }))}
                    style={{ flex: 1, padding: '6px 0', borderRadius: 5, cursor: 'pointer', fontSize: 10.5, fontWeight: 700,
                             border: `1px solid ${(board.scoreMode || 'hidden') === v ? '#3b7de8' : '#1e2d45'}`,
                             background: (board.scoreMode || 'hidden') === v ? '#0e2040' : 'transparent',
                             color: (board.scoreMode || 'hidden') === v ? '#93c5fd' : '#8b98ad' }}>{label}</button>
                ))}
              </div>
            </div>
            <div style={{ ...UI.block, border: '1px solid #16233a', borderRadius: 8, padding: 10 }}>
              <label style={UI.label}>Status labels (editable)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {TARGET_STATUS_CHIPS.map(s => (
                  <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 13, height: 13, borderRadius: '50%', flexShrink: 0, background: s.color }} />
                    <input style={{ ...UI.input, flex: 1, padding: '4px 7px', fontSize: 11 }}
                      value={(board.statusLabels && board.statusLabels[s.key]) ?? ''} placeholder={s.label}
                      onChange={e => setBoard(b => ({ ...b, statusLabels: { ...b.statusLabels, [s.key]: e.target.value } }))} />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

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
          <label style={UI.label}>Header colour</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            {[['Theme default', null], ...HEADER_COLOR_PRESETS,
              ...(clubColorAuto ? [['Club primary', clubColorAuto]] : []),
              ...(clubColorSecondary ? [['Club secondary', clubColorSecondary]] : []),
            ].map(([name, hex]) => {
              const on = (board.headerColor || null) === hex;
              return (
                <button key={name} title={name} onClick={() => setBoard(b => ({ ...b, headerColor: hex }))}
                  style={{ width: 26, height: 26, borderRadius: 6, cursor: 'pointer', padding: 0,
                           border: on ? '2px solid #60a5fa' : '1px solid #1e2d45',
                           background: hex || 'linear-gradient(135deg,rgb(23,26,77),rgb(17,22,42))' }} />
              );
            })}
            <input type="color" title="Custom colour" value={(board.headerColor && board.headerColor !== 'none') ? board.headerColor : '#1e3a8a'}
              onChange={e => setBoard(b => ({ ...b, headerColor: e.target.value }))}
              style={{ width: 26, height: 26, borderRadius: 6, border: '1px solid #1e2d45', background: 'none', cursor: 'pointer', padding: 0 }} />
            <button title="No header" onClick={() => setBoard(b => ({ ...b, headerColor: 'none' }))}
              style={{ padding: '0 9px', height: 26, borderRadius: 6, cursor: 'pointer', fontSize: 10, fontWeight: 700,
                       border: board.headerColor === 'none' ? '2px solid #60a5fa' : '1px solid #1e2d45',
                       background: 'transparent', color: board.headerColor === 'none' ? '#93c5fd' : '#8b98ad' }}>None</button>
          </div>
        </div>

        <div style={UI.block}>
          <label style={UI.label}>Level labels</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {LEVELS.map(l => (
              <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 20, height: 20, flexShrink: 0, borderRadius: 4, background: LEVEL_COLOR[l],
                               color: LEVEL_INK, fontSize: 10.5, fontWeight: 800, textAlign: 'center', lineHeight: '20px' }}>{l}</span>
                <input style={{ ...UI.input, flex: 1, padding: '4px 7px', fontSize: 11 }}
                  value={board.levelLabels?.[l] ?? ''} placeholder={DEFAULT_LEVEL_LABELS[l]}
                  onChange={e => setBoard(b => ({ ...b, levelLabels: { ...b.levelLabels, [l]: e.target.value } }))} />
              </div>
            ))}
          </div>
        </div>

        <div style={{ ...UI.block, display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" id="ktb-hide-empty" checked={!!board.hideEmpty}
            onChange={e => setBoard(b => ({ ...b, hideEmpty: e.target.checked }))} />
          <label htmlFor="ktb-hide-empty" style={{ fontSize: 11, color: '#8b98ad', cursor: 'pointer' }}>
            Hide positions with no targets/current-squad entry (otherwise shown as just the badge)
          </label>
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

        {isPaginated && boardTotalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <button onClick={() => setBoardPage(p => Math.max(0, p - 1))} disabled={boardPageClamped === 0}
              style={{ padding: '6px 10px', borderRadius: 5, border: '1px solid #1e2d45', background: 'transparent',
                       color: boardPageClamped === 0 ? '#3a4760' : '#93c5fd', fontSize: 11, fontWeight: 700,
                       cursor: boardPageClamped === 0 ? 'default' : 'pointer' }}>← Prev</button>
            <span style={{ fontSize: 11, color: '#8b98ad', fontWeight: 700 }}>Page {boardPageClamped + 1} of {boardTotalPages} (download one page at a time)</span>
            <button onClick={() => setBoardPage(p => Math.min(boardTotalPages - 1, p + 1))} disabled={boardPageClamped === boardTotalPages - 1}
              style={{ padding: '6px 10px', borderRadius: 5, border: '1px solid #1e2d45', background: 'transparent',
                       color: boardPageClamped === boardTotalPages - 1 ? '#3a4760' : '#93c5fd', fontSize: 11, fontWeight: 700,
                       cursor: boardPageClamped === boardTotalPages - 1 ? 'default' : 'pointer' }}>Next →</button>
          </div>
        )}

        {error && <div style={{ ...UI.note, color: '#f87171' }}>{error}</div>}

        <button onClick={handleDownload} disabled={downloading}
          style={{ width: '100%', padding: '10px 0', borderRadius: 8, border: 'none', cursor: downloading ? 'default' : 'pointer',
                   background: downloading ? '#1e2d45' : '#3b7de8', color: '#fff', fontWeight: 800, fontSize: 12.5 }}>
          {downloading ? (progress || 'Working…') : isPaginated && boardTotalPages > 1 ? `Download page ${boardPageClamped + 1} PNG (1920×1080)` : 'Download PNG (1920×1080)'}
        </button>
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontSize: 12, padding: 20, textAlign: 'center' }}>
        Configure the board on the left, then download — like the rest of this app's export tools, there's
        no live on-canvas preview; the PNG is the preview.
      </div>
    </div>
  );
}
