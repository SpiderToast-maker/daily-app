// All app state lives in one JSON object under one localStorage key.
export const KEY = 'daily.v1';
const DAY = 864e5;

export function uid() {
  return globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function defaultState() {
  return {
    version: 1,
    splits: [
      { id: 's1', name: 'Push' },
      { id: 's2', name: 'Pull' },
      { id: 's3', name: 'Legs' },
      { id: 's4', name: 'Abs & Lower Back' },
    ],
    sessions: [],
    activeSession: null,
    events: [],
    courses: [],
    settings: { reminderMethod: 'calendar', shortcutReady: false, lastBackupAt: null },
  };
}

function isState(o) {
  return o && typeof o === 'object' && o.version === 1 && Array.isArray(o.splits) && Array.isArray(o.sessions);
}

function normalize(o) {
  const d = defaultState();
  const arr = (v, dv) => (Array.isArray(v) ? v : dv);
  return {
    ...d, ...o,
    splits: arr(o.splits, d.splits), sessions: arr(o.sessions, []), events: arr(o.events, []), courses: arr(o.courses, []),
    activeSession: o.activeSession && typeof o.activeSession === 'object' ? o.activeSession : null,
    settings: { ...d.settings, ...(o.settings && typeof o.settings === 'object' ? o.settings : {}) },
  };
}

export function loadState(storage = globalThis.localStorage) {
  const raw = storage.getItem(KEY);
  if (!raw) return defaultState();
  try {
    const o = JSON.parse(raw);
    if (isState(o)) return normalize(o);
  } catch { /* fall through */ }
  // Keep the unreadable copy so it can be recovered by hand; it is never overwritten by saveState.
  try { storage.setItem(KEY + '.corrupt', raw); } catch { /* storage full */ }
  return defaultState();
}

export function saveState(state, storage = globalThis.localStorage) {
  storage.setItem(KEY, JSON.stringify(state));
}

export function exportBackup(state) {
  return JSON.stringify(state, null, 2);
}

export function importBackup(text) {
  let o;
  try { o = JSON.parse(text); } catch { throw new Error('Not a Daily backup'); }
  if (!isState(o)) throw new Error('Not a Daily backup');
  return normalize(o);
}

export function backupOverdue(state, now = new Date()) {
  const t = state.settings?.lastBackupAt;
  if (!t) return true;
  return now - new Date(t) > 14 * DAY;
}
