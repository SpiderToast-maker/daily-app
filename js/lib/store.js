// All of one profile's state lives in one JSON object under one localStorage key (see profiles.js).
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
    // Study tracker: same shape as the gym part (splits = subjects), so the gym logic works on it.
    study: { splits: [], sessions: [], activeSession: null },
    settings: {
      reminderMethod: 'calendar', shortcutReady: false, shortcutName: 'Gym Timer', lastBackupAt: null,
      sections: { gym: true, study: true, schedule: true, learn: true },
    },
  };
}

function isState(o) {
  return o && typeof o === 'object' && o.version === 1 && Array.isArray(o.splits) && Array.isArray(o.sessions);
}

const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

function normalize(o) {
  const d = defaultState();
  const arr = (v, dv) => (Array.isArray(v) ? v : dv);
  const st = obj(o.study) || {};
  const settings = obj(o.settings) || {};
  // Data saved before sections existed belongs to someone who did not ask for the study part: keep it off.
  const sections = obj(settings.sections) ? { ...d.settings.sections, ...settings.sections } : { ...d.settings.sections, study: false };
  return {
    ...d, ...o,
    splits: arr(o.splits, d.splits), sessions: arr(o.sessions, []), events: arr(o.events, []), courses: arr(o.courses, []),
    activeSession: obj(o.activeSession),
    study: { splits: arr(st.splits, []), sessions: arr(st.sessions, []), activeSession: obj(st.activeSession) },
    settings: { ...d.settings, ...settings, sections },
  };
}

export function loadState(storage = globalThis.localStorage, key = KEY) {
  const raw = storage.getItem(key);
  if (!raw) return defaultState();
  try {
    const o = JSON.parse(raw);
    if (isState(o)) return normalize(o);
  } catch { /* fall through */ }
  // Keep the unreadable copy so it can be recovered by hand; it is never overwritten by saveState.
  try { storage.setItem(key + '.corrupt', raw); } catch { /* storage full */ }
  return defaultState();
}

export function saveState(state, storage = globalThis.localStorage, key = KEY) {
  storage.setItem(key, JSON.stringify(state));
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
