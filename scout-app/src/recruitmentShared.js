// recruitmentShared.js — small config/storage shared by ExecutiveSummary.js
// and PositionReview.js (the two "recruitment plan page" exports, Item 1/2):
// a club-keyed localStorage pattern (one saved overlay per club, not a named
// list like boardStorage.js's Key Targets boards — these two tools auto-fill
// from app data every time, so what's actually worth persisting is just the
// user's typed edits/overrides for that club) and the few bits of config both
// screens need identically (priority dots, the 6-group position bucket used
// by Position Review and reused by Executive Summary's needs strip grouping).
import { canon, posTok } from './TeamReport';

export const clubKey = (team) => `${String(team && team.team).trim().toLowerCase()}|${String(team && team.league).trim().toLowerCase().replace(/\.$/, '')}`;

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
// save/clear shape for both tools' overlays.
function makeClubStore(storageKey) {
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

// ─── Position Review: status chip + verdict chip vocab ─────────────────────
export const STATUS_CHIPS = [
  { key: 'starter', label: 'Starter', color: '#22c55e' },
  { key: 'rotation', label: 'Rotation', color: '#38bdf8' },
  { key: 'backup', label: 'Backup', color: '#94a3b8' },
  { key: 'loaned', label: 'Loaned out', color: '#14b8a6' },
  { key: 'expiring', label: 'Expiring', color: '#f59e0b' },
  { key: 'sell', label: 'Sell', color: '#ef4444' },
];
export const statusColor = (key) => (STATUS_CHIPS.find(s => s.key === key) || {}).color || '#94a3b8';
export const statusLabel = (key) => (STATUS_CHIPS.find(s => s.key === key) || {}).label || '—';

export const VERDICTS = [
  { key: 'none', label: 'No action', color: '#64748b' },
  { key: 'depth', label: 'Add depth', color: '#38bdf8' },
  { key: 'upgrade', label: 'Upgrade starter', color: '#3b82f6' },
  { key: 'replace', label: 'Replace', color: '#f97316' },
  { key: 'sell', label: 'Sell to free slot', color: '#ef4444' },
];
export const verdictColor = (key) => (VERDICTS.find(v => v.key === key) || {}).color || '#64748b';
export const verdictLabel = (key) => (VERDICTS.find(v => v.key === key) || {}).label || 'No action';

// Auto status guess, same spirit as Pitch.js's depthPlayerColor priority
// order — a starting point the user overrides per player, not a verdict.
// `rankInGroup` is the player's 0-based minutes rank within their position
// group this season (0 = most minutes). `yearsLeft` is contractLeft's own
// cy-minus-seasonEndYear number (the caller already has season/contractYear
// in scope for the contract pill it renders next to the name, so it's
// cheaper to pass the number through than re-derive it here).
export function autoStatus(p, rankInGroup, yearsLeft) {
  if (p.onLoan) return 'loaned';
  if (yearsLeft != null && yearsLeft <= 0) return 'expiring';
  if (rankInGroup === 0) return 'starter';
  if (rankInGroup === 1) return 'rotation';
  return 'backup';
}
