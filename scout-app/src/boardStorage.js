// boardStorage.js — localStorage persistence for Key Targets boards (Custom
// Scatter "Board" mode), same pattern as coachStorage.js: tied to one
// browser/device, so a backup matters and a quota/private-mode save failure
// has to surface rather than silently vanish.
import { migrateTargetStatus } from './recruitmentShared';

const KEY = 'scout_target_boards';

// A board saved before the 2026-12-11 Key Targets status rebuild may still
// carry targets with an old status key (top_target/priority/depth_option/
// unavailable) — remapped on every load so the rest of the app only ever
// sees the current TARGET_STATUS_CHIPS vocab. Returns the same board
// reference when nothing needed changing, so callers that compare by
// identity (none currently do, but cheap to keep safe) aren't surprised.
function migrateBoard(board) {
  if (!board || !board.targets) return board;
  let changed = false;
  const targets = {};
  for (const slotId of Object.keys(board.targets)) {
    targets[slotId] = (board.targets[slotId] || []).map(t => {
      const status = migrateTargetStatus(t.status);
      if (status === t.status) return t;
      changed = true;
      return { ...t, status };
    });
  }
  return changed ? { ...board, targets } : board;
}

export function loadBoards() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const boards = Array.isArray(parsed) ? parsed.filter(b => b && typeof b === 'object') : [];
    return boards.map(migrateBoard);
  } catch {
    return [];
  }
}

export function saveBoards(boards) {
  try {
    localStorage.setItem(KEY, JSON.stringify(boards));
    return true;
  } catch {
    return false;
  }
}

export function upsertBoard(board) {
  const boards = loadBoards();
  if (!board.id) board.id = newBoardId();
  board.savedAt = new Date().toISOString();
  const idx = boards.findIndex(b => b.id === board.id);
  if (idx >= 0) boards[idx] = board;
  else boards.push(board);
  const ok = saveBoards(boards);
  if (!ok) alert('Could not save — browser storage is full or blocked.');
  return boards;
}

export function deleteBoard(id) {
  const boards = loadBoards().filter(b => b.id !== id);
  saveBoards(boards);
  return boards;
}

export function newBoardId() {
  return 'board_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}
