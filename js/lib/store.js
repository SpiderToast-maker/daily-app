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

export function loadState(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return defaultState();
    const o = JSON.parse(raw);
    if (!isState(o)) return defaultState();
    const d = defaultState();
    return { ...d, ...o, settings: { ...d.settings, ...o.settings } };
  } catch {
    return defaultState();
  }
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
  const d = defaultState();
  return { ...d, ...o, settings: { ...d.settings, ...o.settings } };
}

export function backupOverdue(state, now = new Date()) {
  const t = state.settings?.lastBackupAt;
  if (!t) return true;
  return now - new Date(t) > 14 * DAY;
}
