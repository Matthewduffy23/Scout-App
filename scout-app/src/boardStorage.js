// boardStorage.js — localStorage persistence for Key Targets boards (Custom
// Scatter "Board" mode), same pattern as coachStorage.js: tied to one
// browser/device, so a backup matters and a quota/private-mode save failure
// has to surface rather than silently vanish.
const KEY = 'scout_target_boards';

export function loadBoards() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(b => b && typeof b === 'object') : [];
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
