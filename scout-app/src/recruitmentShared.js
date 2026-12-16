// recruitmentShared.js — small config/storage shared by ExecutiveSummary.js
// and PositionReview.js (the two "recruitment plan page" exports, Item 1/2):
// a club-keyed localStorage pattern (one saved overlay per club, not a named
// list like boardStorage.js's Key Targets boards — these two tools auto-fill
// from app data every time, so what's actually worth persisting is just the
// user's typed edits/overrides for that club) and the few bits of config both
// screens need identically (priority dots, the 6-group position bucket used
// by Position Review and reused by Executive Summary's needs strip grouping).
import { useState } from 'react';
import { canon, posTok, esc, playerKey, formatMoney } from './TeamReport';
import { CANVA_W, headerInkFor } from './Pitch';
import { teamCrest, leagueFlag, leagueLogo, leagueDisplayName } from './cardAssets';
import { photoUrl } from './photoName';

// Minimal **bold**/*bold* markdown for the typed paragraph fields on these
// export pages — escapes HTML first (untrusted typed text), then turns
// survived literal "**" markers into <b> (checked first so "**x**" isn't
// half-eaten by the single-marker pass), then turns any remaining single
// "*" markers into <b> too, so either convention bolds with no leftover
// literal asterisks in the rendered output. Deliberately just bold: no
// italics/links/lists, there's no editor affordance for anything richer.
export function mdBold(s) {
  return esc(s || '')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<b>$1</b>');
}
// Same **bold** markdown, but the survived marker becomes a coloured
// (pink, by convention) highlight span instead of a plain <b> — Executive
// Summary's typed headline sentence (summary.png) is the one field that
// wants this instead of mdBold's plain white bold.
export function mdPink(s, color = '#ff66c4') {
  return esc(s || '').replace(/\*\*(.+?)\*\*/g, `<span style="color:${color};font-weight:900;">$1</span>`);
}

export const clubKey = (team) => `${String(team && team.team).trim().toLowerCase()}|${String(team && team.league).trim().toLowerCase().replace(/\.$/, '')}`;

// ─── Shared slim page header — "all three pages share one look" (2026-12-10):
// pink caps title top-left, small crest+club+league+season top-right, thin
// divider, no filled colour band by default (headerColor stays an opt-in
// slim accent bar only). Ported from Position Review's original
// reviewHeaderHtml and now the one header every recruitment-plan export
// (Position Review / Executive Summary / Key Targets) renders through, so
// none of the three can silently drift from the others again.
export const PAGE_W = CANVA_W;
export const PAGE_MARGIN_X = 48;
const ACCENT_BAR_H = 6, HDR_H = 118;
export const PAGE_HEADER_H = ACCENT_BAR_H + HDR_H;
export function pageHeaderHtml(team, th, headerColor, titleText) {
  const accentColor = (headerColor && headerColor !== 'none') ? headerColor : th.accent;
  const accentBar = headerColor === 'none' ? '' : `<div style="position:absolute;left:0;top:0;width:${PAGE_W}px;height:${ACCENT_BAR_H}px;background:${accentColor};"></div>`;
  const crestUrl = team ? teamCrest(team.team) : null;
  const logoUrl = team ? leagueLogo(team.league) : null;
  const flagUrl = team ? leagueFlag(team.league) : null;
  const leagueName = team ? esc(leagueDisplayName ? leagueDisplayName(team.league) : team.league) : '';
  const badgeHtml = logoUrl
    ? `<img src="${esc(logoUrl)}" style="width:20px;height:20px;object-fit:contain;flex-shrink:0;" />`
    : (flagUrl ? `<img src="${esc(flagUrl)}" style="width:20px;height:14px;object-fit:cover;border-radius:2px;flex-shrink:0;" />` : '');
  const crestHtml = crestUrl ? `<img src="${esc(crestUrl)}" style="width:52px;height:52px;object-fit:contain;flex-shrink:0;" />` : '';
  const clubBlock = team ? `<div style="position:absolute;right:${PAGE_MARGIN_X}px;top:${ACCENT_BAR_H + 10}px;display:flex;align-items:center;gap:14px;">
        ${crestHtml}
        <div>
          <div style="font-size:28px;font-weight:800;color:${th.text};white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis;">${esc(team.team)}</div>
          <div style="margin-top:4px;display:flex;align-items:center;gap:7px;">
            ${badgeHtml}<span style="font-size:20px;color:${th.textDim};font-weight:600;">${leagueName}${team.season ? ` · ${esc(team.season)}` : ''}</span>
          </div>
        </div>
      </div>` : '';
  return `<div style="position:absolute;top:0;left:0;width:${PAGE_W}px;height:${PAGE_HEADER_H}px;box-sizing:border-box;z-index:30;">
      ${accentBar}
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;top:${ACCENT_BAR_H + 20}px;font-size:58px;font-weight:800;color:${th.accent};
                  text-transform:uppercase;letter-spacing:-.5px;line-height:1;">${esc(titleText)}</div>
      ${clubBlock}
      <div style="position:absolute;left:${PAGE_MARGIN_X}px;right:${PAGE_MARGIN_X}px;bottom:0;height:1px;background:${th.panelBorder};"></div>
    </div>`;
}

// Ordinal formatter for league-rank display (Position Review's "4th of 24
// CBs" / Key Targets' optional rank column) — one small shared helper rather
// than reimplementing 1st/2nd/3rd/4th twice.
export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function loadStore(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
  } catch { return {}; }
}
function saveStore(key, store) {
  try { localStorage.setItem(key, JSON.stringify(store)); return true; } catch { return false; }
}
// Factory for a "one saved object per club" localStorage store — same load/
// save/clear shape for both tools' overlays. Exported so the Team Performance /
// Position Needs / Target Role plan pages (planpages/planStore.js) share the
// exact same persistence rather than a second copy of loadStore/saveStore.
export function makeClubStore(storageKey) {
  return {
    load(team) {
      const store = loadStore(storageKey);
      return store[clubKey(team)] || null;
    },
    save(team, data) {
      const store = loadStore(storageKey);
      store[clubKey(team)] = data;
      const ok = saveStore(storageKey, store);
      if (!ok) alert('Could not save — browser storage is full or blocked.');
      return ok;
    },
    clear(team) {
      const store = loadStore(storageKey);
      delete store[clubKey(team)];
      saveStore(storageKey, store);
    },
  };
}
export const execSummaryStore = makeClubStore('scout_exec_summary_v1');
export const positionReviewStore = makeClubStore('scout_position_review_v1');

// ─── Per-player manual overrides (Contract year / Height / Foot) ──────────
// A GLOBAL store, keyed by playerKey only — not club-scoped like the two
// stores above, since a typed-in height or contract year is a fact about the
// player, not about any one club's plan. Position Review's editor is the
// only place these are typed (item 2); every tool that reads `players`
// merges this store in via withPlayerOverrides so the value reads the same
// way on Position Review, Squad Depth, Executive Summary and Key Targets.
const PLAYER_OVERRIDES_KEY = 'scout_player_manual_overrides_v1';
export function usePlayerOverrides() {
  const [store, setStore] = useState(() => loadStore(PLAYER_OVERRIDES_KEY));
  const patch = (key, fields) => setStore(prev => {
    const merged = { ...(prev[key] || {}), ...fields };
    Object.keys(merged).forEach(k => { if (merged[k] == null || merged[k] === '') delete merged[k]; });
    const next = { ...prev };
    if (Object.keys(merged).length) next[key] = merged; else delete next[key];
    saveStore(PLAYER_OVERRIDES_KEY, next);
    return next;
  });
  return [store, patch];
}
export function withPlayerOverrides(players, store) {
  if (!store || !Object.keys(store).length) return players || [];
  return (players || []).map(p => {
    const o = store[playerKey(p)];
    return o ? { ...p, ...o } : p;
  });
}

// ─── Priority dots (Executive Summary's needs strip AND Position Review's
// per-group priority) — a deliberately different 3-tier colour scheme from
// Key Targets' A/B/C (green/orange/yellow "best bet" ranking): this is an
// urgency scale (red = crucial), the one KeyTargetsBoard's own comments say
// it moved away from for TARGET level, but it's exactly right for "how much
// does this position need fixing".
export const PRIORITY = [
  { key: 'crucial', label: 'Crucial', color: '#ef4444' },
  { key: 'important', label: 'Important', color: '#f97316' },
  { key: 'depth', label: 'Depth', color: '#eab308' },
];
export const priorityColor = (key) => (PRIORITY.find(p => p.key === key) || {}).color || '#475569';

// ─── Position Review's 6 position groups ───────────────────────────────────
// Coarser than Pitch.js/FORMATIONS' own per-slot labels (GK/CB/LB/RB/DM/CM/
// AM/LW/RW/ST/LWB/RWB) — folds full-backs+wing-backs into one FB bucket, DM
// into CM, and AM/LW/RW into one AM/W bucket, matching the classic recruiter
// "position group" split Matty's own plans use rather than every XI slot.
export const GROUP_ORDER = ['GK', 'CB', 'FB', 'CM', 'AM/W', 'ST'];
export const GROUP_LABELS = { GK: 'Goalkeeper', CB: 'Centre Back', FB: 'Full Back', CM: 'Central Midfield', 'AM/W': 'Attacking Mid / Wide', ST: 'Striker' };
// Big plural page-title form for Position Review's pink header (e.g. "CENTRE
// BACKS"), distinct from GROUP_LABELS' singular short chip form used elsewhere.
export const GROUP_TITLES = { GK: 'Goalkeepers', CB: 'Centre Backs', FB: 'Full Backs', CM: 'Central Midfielders', 'AM/W': 'Attacking Mid / Wide', ST: 'Strikers' };
const CANON_TO_GROUP = {
  GK: 'GK', CB: 'CB', LCB: 'CB', RCB: 'CB',
  LB: 'FB', LWB: 'FB', RB: 'FB', RWB: 'FB',
  DM: 'CM', CM: 'CM',
  AM: 'AM/W', LW: 'AM/W', RW: 'AM/W',
  ST: 'ST',
};
// A player's PRIMARY group — same primary-position convention buildXI uses
// (first token of the raw position string), never the multi-position list.
export function groupFor(p) {
  return CANON_TO_GROUP[canon(posTok(p))] || 'CM';
}

// League strings need trim/period/case normalisation before comparing —
// TeamReport.js's own squad-match helper does the same (e.g. "Spain 1."
// vs "Spain 1" are the same league); raw string equality silently drops
// real matches.
const normLeague = (l) => String(l || '').trim().replace(/\.$/, '').toLowerCase();

// Rank of a player's careerScore among every OTHER player sharing his league
// + position group — the alternative to showing a raw score, e.g. "4th of
// 24 CBs" (Position Review) or "12th of 40 STs" (Key Targets/Executive
// Summary target rows). Shared so all three tools compute it identically.
export function leagueRankFor(p, league, players) {
  if (!league) return null;
  const want = normLeague(league);
  const group = groupFor(p);
  const peers = (players || []).filter(x => x && normLeague(x.league) === want && groupFor(x) === group && typeof x.careerScore === 'number');
  if (!peers.length) return null;
  const sorted = peers.slice().sort((a, b) => b.careerScore - a.careerScore);
  const idx = sorted.findIndex(x => playerKey(x) === playerKey(p));
  if (idx < 0) return null;
  return { rank: idx + 1, total: sorted.length, group };
}

// ─── Position Review: status chip vocab ────────────────────────────────────
// Fixed keys/colours, per Matty's 2026-12-11 tidy-up spec — a squad-planning
// decision per player, not a starter/rotation/backup depth ranking (that
// distinction is still visible in the row order + minutes bar itself).
// "Sell" and "Release" are now two separate statuses (the old single 'sell'
// key covered both as "Sell or Release"); "Loaned Out" and the catch-all
// "Out" are gone. Several share a colour deliberately (Unclear/Loan Out both
// yellow, Upgradable/On Loan both orange) — the spec gives colours by family,
// not one unique hue per status. Labels are editable per club (see
// resolveStatusLabel) — these are only the defaults shown until the user
// types a replacement.
export const STATUS_CHIPS = [
  { key: 'keep', label: 'Keep', color: '#15803d' },
  { key: 'new_contract', label: 'New Contract', color: '#4ade80' },
  { key: 'sell', label: 'Sell', color: '#ef4444' },
  { key: 'release', label: 'Release', color: '#ef4444' },
  { key: 'unclear', label: 'Unclear', color: '#eab308' },
  { key: 'upgradable', label: 'Upgradable', color: '#f97316' },
  { key: 'loan_out', label: 'Loan Out', color: '#eab308' },
  { key: 'on_loan', label: 'On Loan', color: '#f97316' },
];
export const statusColor = (key) => (STATUS_CHIPS.find(s => s.key === key) || {}).color || '#94a3b8';
export const statusLabel = (key) => (STATUS_CHIPS.find(s => s.key === key) || {}).label || '—';
// Per-club editable override of a status's display label (colour/key stay
// fixed) — `labels` is overlay.statusLabels, a plain {key: text} map.
export const resolveStatusLabel = (key, labels) => (labels && labels[key]) || statusLabel(key);

// 2026-12-11 rebuild (review.png): per-group shapes for the "<next season>
// DEPTH" mini-pitch slice — up to 4 slots across, matching Matty's spec per
// position group exactly. First entry in each array is the default shape.
// The two whole-back-line shapes (back4wide/wb3) mix in positions outside
// the group's own roster (e.g. LB/RB on the CB page) — pick them via "…or
// type any name" on those slots since the starter dropdown only lists this
// group's own players.
export const DEPTH_SHAPES = {
  GK: [{ key: 'gk', label: 'GK', slots: ['GK'] }],
  CB: [
    { key: 'back4', label: 'Back 4', slots: ['LCB', 'RCB'] },
    { key: 'back3', label: 'Back 3', slots: ['LCB', 'CB', 'RCB'] },
    { key: 'back4wide', label: 'LB/LCB/RCB/RB', slots: ['LB', 'LCB', 'RCB', 'RB'] },
    { key: 'wb3', label: 'LWB/CB/CB/RWB', slots: ['LWB', 'CB', 'CB', 'RWB'] },
  ],
  FB: [
    { key: 'fb', label: 'FB', slots: ['LB', 'RB'] },
    { key: 'wb', label: 'WB', slots: ['LWB', 'RWB'] },
    { key: 'back4wide', label: 'LB/LCB/RCB/RB', slots: ['LB', 'LCB', 'RCB', 'RB'] },
    { key: 'wb3', label: 'LWB/CB/CB/RWB', slots: ['LWB', 'CB', 'CB', 'RWB'] },
  ],
  CM: [
    { key: 'cmdmam', label: 'CM/DM/AM', slots: ['CM', 'DM', 'AM'] },
    { key: 'cmdmcm', label: 'CM/DM/CM', slots: ['CM', 'DM', 'CM'] },
    { key: 'dmcm', label: 'DM/CM', slots: ['DM', 'CM'] },
    { key: 'dmdm', label: 'DM/DM', slots: ['DM', 'DM'] },
  ],
  'AM/W': [
    { key: 'lwamrw', label: 'LW/AM/RW', slots: ['LW', 'AM', 'RW'] },
    { key: 'lwstrw', label: 'LW/ST/RW', slots: ['LW', 'ST', 'RW'] },
    { key: 'lwrw', label: 'LW/RW', slots: ['LW', 'RW'] },
  ],
  ST: [
    { key: 'st1', label: 'ST', slots: ['ST'] },
    { key: 'st2', label: 'ST/ST', slots: ['ST', 'ST'] },
  ],
};

// ─── Key Targets list / Executive Summary "Lead Targets": a different,
// recruitment-stage status vocab from Position Review's own (these describe
// how badly a transfer target is wanted, not what to do with an existing
// squad player) — editable labels, same convention as STATUS_CHIPS.
// 2026-12-11: replaced the old 5-status (Top Target/Priority/Monitor/Depth
// Option/Unavailable) scale with a 4-status one, all shades of green except
// Monitor — see migrateTargetStatus for how a saved target's old key becomes
// one of these on load.
export const TARGET_STATUS_CHIPS = [
  { key: 'key_target', label: 'Key Target', color: '#16a34a' },
  { key: 'longlist', label: 'Longlist', color: '#4ade80' },
  { key: 'enquire_situation', label: 'Enquire Situation', color: '#a7f3d0' },
  { key: 'monitor', label: 'Monitor', color: '#60a5fa' },
];
export const targetStatusColor = (key) => (TARGET_STATUS_CHIPS.find(s => s.key === key) || {}).color || '#94a3b8';
export const targetStatusLabel = (key) => (TARGET_STATUS_CHIPS.find(s => s.key === key) || {}).label || '—';
export const resolveTargetStatusLabel = (key, labels) => (labels && labels[key]) || targetStatusLabel(key);
// Maps a target's OLD status key (from a board/overlay saved before the
// 2026-12-11 rebuild) onto the new 4-status vocab above, so existing saved
// targets keep a sensible status instead of silently falling back to the
// "—"/grey unknown-key display. Any key already in the new vocab (or null)
// passes through unchanged.
const TARGET_STATUS_MIGRATE = {
  top_target: 'key_target',
  priority: 'longlist',
  depth_option: 'monitor',
  unavailable: 'monitor',
};
export function migrateTargetStatus(status) {
  if (!status) return status;
  return TARGET_STATUS_MIGRATE[status] || status;
}

// ─── Shared "player profile" row — photo, name, club · age · fee, status —
// used by Executive Summary's "Who We Want", Key Targets' Needs layout and
// Key Targets' Pitch layout (2026-12-11 rebuild) so the three can never
// visually drift. Deliberately plain by default (no border box) — the
// caller wraps it in its own card when the mockup wants one (Needs/Pitch
// both box each player row; Executive Summary's Who We Want does not).
export function targetProfileRowHtml(th, t, opts = {}) {
  const { photoSize = 50, nameFsz = 24, metaFsz = 19, statusFsz = 18, boxed = false, showPosition = false, photoOverrides = {} } = opts;
  const img = t.kind === 'player' ? (photoOverrides[playerKey(t)] || photoUrl(t.name, t.team)) : null;
  const feeOrX = (t.fee && String(t.fee).trim()) || (t.xValue != null ? formatMoney(t.xValue) : null);
  const metaBits = [t.kind === 'player' ? t.team : null, t.age != null ? `${t.age}y` : null, feeOrX].filter(Boolean);
  const statusHtml = t.status ? `<span style="flex-shrink:0;font-size:${statusFsz}px;font-weight:800;text-transform:uppercase;
      color:${targetStatusColor(t.status)};white-space:nowrap;">${esc(resolveTargetStatusLabel(t.status))}</span>` : '';
  // Executive Summary's Key Targets column flattens targets from every
  // position, so unlike the per-slot-grouped Needs/Pitch layouts (where the
  // slot heading already says the position) it needs its own badge.
  const positionHtml = (showPosition && t.position) ? `<span style="flex-shrink:0;padding:3px 9px;border-radius:6px;background:${th.panelBorder};
      color:${th.textDim};font-size:${Math.round(statusFsz * 0.78)}px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;">${esc(t.position)}</span>` : '';
  return `<div style="display:flex;align-items:center;gap:14px;box-sizing:border-box;
              ${boxed ? `border:1px solid ${th.panelBorder};border-radius:9px;padding:9px 14px;background:${th.panelBg};` : ''}">
      ${positionHtml}
      <div style="width:${photoSize}px;height:${photoSize}px;border-radius:50%;flex-shrink:0;background-color:#1a2233;
                  background-image:url('${img || ''}');background-size:cover;background-position:center top;"></div>
      <div style="min-width:0;flex:1;">
        <div style="font-size:${nameFsz}px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</div>
        <div style="margin-top:2px;font-size:${metaFsz}px;color:${th.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(metaBits.join(' · '))}</div>
      </div>
      ${statusHtml}
    </div>`;
}

// ─── Shared target row — one row look for both the Key Targets list and
// Executive Summary's "Lead Targets" (spec: "max 3 rows in the exact same
// row style as the Target List"), so the two can never visually drift.
// `t` is a board target object ({kind, name, team, league, age, score,
// xValue, fee, position, status, note, contractYear?}) or a typed
// placeholder (kind:'text'). `opts.scoreMode` is 'hidden'|'score'|'rank'.
// Deliberately compact — the Key Targets list needs ~12-15 of these to a
// single 1920x1080 page, so this trades the bigger type scale used
// elsewhere on these pages for density; still legible at the page's real
// (not thumbnail) resolution.
export function targetListRowHtml(th, t, opts = {}) {
  const { scoreMode = 'hidden', rankInfo = null, statusLabels = null, photoOverrides = {} } = opts;
  const img = t.kind === 'player' ? (photoOverrides[playerKey(t)] || photoUrl(t.name, t.team)) : null;
  const crestUrl = t.kind === 'player' && t.team ? teamCrest(t.team) : null;
  const feeOrX = (t.fee && String(t.fee).trim()) || (t.xValue != null ? formatMoney(t.xValue) : null);
  const scoreText = scoreMode === 'score' && t.score != null ? `Score ${Math.round(t.score)}`
    : (scoreMode === 'rank' && rankInfo ? `${ordinal(rankInfo.rank)} of ${rankInfo.total} ${rankInfo.group}s` : null);
  const metaBits = [t.kind === 'player' ? t.team : null, t.age != null ? `${t.age}y` : null,
    t.contractYear ? `Contract ${t.contractYear}` : null, feeOrX, scoreText].filter(Boolean);
  const statusChip = t.status ? `<span style="flex-shrink:0;padding:4px 12px;border-radius:7px;
      background:${targetStatusColor(t.status)}26;color:${targetStatusColor(t.status)};
      border:1.5px solid ${targetStatusColor(t.status)};font-size:17px;font-weight:800;white-space:nowrap;">${esc(resolveTargetStatusLabel(t.status, statusLabels))}</span>` : '';
  const note = (t.note || '').trim();
  return `<div style="border:1px solid ${th.panelBorder};border-radius:9px;padding:8px 14px;
              display:flex;align-items:center;gap:12px;background:${th.panelBg};box-sizing:border-box;">
      <div style="width:44px;height:44px;border-radius:50%;flex-shrink:0;background-color:#1a2233;
                  background-image:url('${img || ''}');background-size:cover;background-position:center top;"></div>
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:baseline;gap:8px;">
          <span style="font-size:23px;font-weight:800;color:${th.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</span>
          ${t.position ? `<span style="flex-shrink:0;font-size:14px;font-weight:700;color:${th.textFaint};text-transform:uppercase;letter-spacing:.03em;">${esc(t.position)}</span>` : ''}
        </div>
        <div style="margin-top:2px;display:flex;align-items:center;gap:6px;font-size:17px;color:${th.textDim};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${crestUrl ? `<img src="${esc(crestUrl)}" style="width:16px;height:16px;object-fit:contain;flex-shrink:0;" />` : ''}
          <span style="overflow:hidden;text-overflow:ellipsis;">${esc(metaBits.join(' · '))}</span>
        </div>
        ${note ? `<div style="margin-top:2px;font-size:16px;font-style:italic;color:${th.textFaint};line-height:1.25;
            display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(note)}</div>` : ''}
      </div>
      ${statusChip}
    </div>`;
}
// Static per-row height estimate matching the CSS above — used to paginate
// by real pixel budget rather than a fixed row count, so a page of
// unusually note-heavy rows can never silently clip.
export function targetListRowHeight(t) {
  return (t && (t.note || '').trim()) ? 118 : 78;
}

// Auto status guess — a starting point the user overrides per player.
// `yearsLeft` is contractLeft's own cy-minus-seasonEndYear number (the caller
// already has season/contractYear in scope for the contract pill it renders
// next to the name, so it's cheaper to pass the number through than
// re-derive it here).
export function autoStatus(p, yearsLeft) {
  if (p.onLoan) return 'on_loan';
  if (yearsLeft != null && yearsLeft <= 0) return 'unclear';
  return 'keep';
}

// ─── Key Targets "need" — a richer per-slot object (2026-12-11 rebuild:
// targets.png/pitchboard.png both show a title + importance + a profile
// description + age/budget per flagged position, not just the old free-text
// "team need" note that used to be invisible on every export). A board's
// `needs[slotId]` predates this shape (a plain string, Matty's existing
// saved boards) — getNeed() reads either, every new write goes through a
// spread of this shape, so storage upgrades itself per slot the first time
// it's edited rather than needing a one-off migration.
export function emptyNeed() { return { title: '', importance: null, description: '', ageRange: '', budget: '' }; }
export function getNeed(board, slotId) {
  const raw = board && board.needs && board.needs[slotId];
  if (!raw) return null;
  if (typeof raw === 'string') return raw.trim() ? { ...emptyNeed(), description: raw } : null;
  return (raw.title || raw.description) ? { ...emptyNeed(), ...raw } : null;
}

// ─── Team-level rank helpers — Executive Summary's performance tiles
// (Attack/Defence/Goals Conceded ranked among the same league+season, since
// a team's own attack/defence/goalsAgainst are raw scores, not ranks).
// Position/xPosition use the data's own precomputed pointsRank/xPointsRank
// instead (TeamReport.js's pointsRank convention) — not rebuilt here.
function teamPeers(team, allTeams, key) {
  return (allTeams || []).filter(t => String(t.league) === String(team.league) && String(t.season) === String(team.season) && typeof t[key] === 'number');
}
// desc: higher raw value ranks better (Attack, Defence). asc: lower ranks better (Goals Conceded).
export function teamStatRank(team, allTeams, key, direction = 'desc') {
  const peers = teamPeers(team, allTeams, key);
  if (peers.length < 2) return null;
  const sorted = peers.slice().sort((a, b) => direction === 'asc' ? a[key] - b[key] : b[key] - a[key]);
  const idx = sorted.findIndex(t => String(t.team).toLowerCase() === String(team.team).toLowerCase());
  return idx < 0 ? null : { rank: idx + 1, size: sorted.length };
}
// Quartile colour for a rank/size pair — top quarter green, upper-mid
// yellow, lower-mid orange, bottom quarter red (summary.png's performance
// tiles), never a continuous gradeColor scale.
export function quartileColor(rankInfo) {
  if (!rankInfo || !rankInfo.rank || !rankInfo.size) return '#64748b';
  const frac = (rankInfo.rank - 1) / rankInfo.size;
  if (frac < 0.25) return '#22c55e';
  if (frac < 0.5) return '#eab308';
  if (frac < 0.75) return '#f97316';
  return '#ef4444';
}
