// Pure gym logic. Every function returns a new state; inputs are never mutated.
import { uid } from './store.js';

const MIN = 60e3;
const iso = d => new Date(d).toISOString();
const pad = n => String(n).padStart(2, '0');

export function localDayKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

const splitName = (state, id) => state.splits.find(s => s.id === id)?.name ?? '';

// A session can be several split days at once (e.g. Push + Legs): ids in `splitIds`, names joined in
// `splitName`. Older sessions only have `splitId`.
export const sessionSplitIds = s => (Array.isArray(s.splitIds) ? s.splitIds : s.splitId ? [s.splitId] : []);
const joinNames = (state, ids) => ids.map(id => splitName(state, id)).filter(Boolean).join(' + ');

// The fields for a session made of `ids`. A split day deleted since keeps its old name when the
// choice did not change.
function splitFields(state, ids, old = null) {
  const uniq = [...new Set(ids.filter(Boolean))];
  const unchanged = old && JSON.stringify(uniq) === JSON.stringify(sessionSplitIds(old));
  const known = uniq.every(id => state.splits.some(s => s.id === id));
  return { splitIds: uniq, splitId: uniq[0] ?? null, splitName: unchanged && !known ? old.splitName : joinNames(state, uniq) || (unchanged ? old.splitName : '') };
}

// `group` joins sessions started together for several people: { groupId, with: [other people's names] }.
export function startSession(state, splitId, minutes, now = new Date(), group = null) {
  if (state.activeSession) throw new Error('A session is already running');
  return {
    ...state,
    activeSession: {
      id: uid(), splitId, splitName: splitName(state, splitId),
      startedAt: iso(now), expectedEnd: iso(+now + minutes * MIN), note: '', seq: 0,
      ...(group?.groupId ? { groupId: group.groupId, with: [...(group.with || [])] } : {}),
    },
  };
}

export function extendSession(state, minutes, now = new Date()) {
  const a = state.activeSession;
  if (!a) return state;
  const base = Math.max(+new Date(a.expectedEnd), +now);
  return { ...state, activeSession: { ...a, expectedEnd: iso(base + minutes * MIN), seq: a.seq + 1 } };
}

export function setActiveNote(state, note) {
  return state.activeSession ? { ...state, activeSession: { ...state.activeSession, note } } : state;
}

export function stopSession(state, mode, now = new Date()) {
  const a = state.activeSession;
  if (!a) return state;
  const end = mode === 'now' ? now : mode === 'expected' ? new Date(Math.min(+new Date(a.expectedEnd), +now)) : new Date(mode);
  const session = {
    id: a.id, splitId: a.splitId, splitName: a.splitName, start: a.startedAt, end: iso(end), note: a.note,
    ...(a.groupId ? { groupId: a.groupId, with: a.with || [] } : {}),
  };
  return { ...state, activeSession: null, sessions: [...state.sessions, session] };
}

export const elapsedMs = (active, now = new Date()) => +now - +new Date(active.startedAt);
export const isOverdue = (active, now = new Date()) => !!active && +now > +new Date(active.expectedEnd);

export function sessionsByDay(sessions) {
  const m = new Map();
  for (const s of sessions) {
    const k = localDayKey(s.start);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(s);
  }
  for (const list of m.values()) list.sort((a, b) => a.start.localeCompare(b.start));
  return m;
}

// Count and average length of sessions in `months` months starting at (year, month).
export function rangeStats(sessions, year, month, months = 1) {
  const from = new Date(year, month, 1), to = new Date(year, month + months, 1);
  const inRange = sessions.filter(s => { const d = new Date(s.start); return d >= from && d < to; });
  const total = inRange.reduce((t, s) => t + (+new Date(s.end) - +new Date(s.start)), 0);
  return { count: inRange.length, avgMinutes: inRange.length ? Math.round(total / inRange.length / MIN) : 0, totalMinutes: Math.round(total / MIN) };
}

export const monthStats = (sessions, year, month) => rangeStats(sessions, year, month, 1);

const icsDate = d => {
  const x = new Date(d);
  return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}T${pad(x.getUTCHours())}${pad(x.getUTCMinutes())}${pad(x.getUTCSeconds())}Z`;
};

export function buildIcs(active, now = new Date(), summary = 'Stop gym timer') {
  const end = icsDate(active.expectedEnd);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daily//Gym//EN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${active.id}@daily`, `SEQUENCE:${active.seq}`, `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${end}`, `DTEND:${end}`, `SUMMARY:${summary}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${summary}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n') + '\r\n';
}

// Splits
export const addSplit = (state, name) => ({ ...state, splits: [...state.splits, { id: uid(), name }] });
export const renameSplit = (state, id, name) => ({ ...state, splits: state.splits.map(s => (s.id === id ? { ...s, name } : s)) });
export const setInRotation = (state, id, on) => ({ ...state, splits: state.splits.map(s => (s.id === id ? { ...s, off: !on } : s)) });

// The split day whose turn it is: the one after the last trained, in the order of the list. Days taken
// out of the rotation (`off`) are skipped, also when they were the last thing trained.
export function nextSplit(state) {
  const turn = state.splits.filter(s => !s.off);
  if (!turn.length) return null;
  for (const s of [...state.sessions].sort((a, b) => b.start.localeCompare(a.start))) {
    const at = Math.max(...sessionSplitIds(s).map(id => turn.findIndex(t => t.id === id)));
    if (at >= 0) return turn[(at + 1) % turn.length];
  }
  return turn[0];
}

export const deleteSplit = (state, id) => ({ ...state, splits: state.splits.filter(s => s.id !== id) });
export function moveSplit(state, id, delta) {
  const list = [...state.splits];
  const i = list.findIndex(s => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return state;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...state, splits: list };
}

// Pieces of each session inside the week starting `monday` (local midnight): one piece per day it touches.
// day 0 = Monday; startMin/endMin are minutes after that day's midnight.
export function weekBlocks(sessions, monday) {
  const out = [];
  for (let d = 0; d < 7; d++) {
    const dayStart = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + d);
    const dayEnd = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + d + 1);
    for (const s of sessions) {
      const a = Math.max(+new Date(s.start), +dayStart), b = Math.min(+new Date(s.end), +dayEnd);
      if (b > a) out.push({ session: s, day: d, startMin: (a - +dayStart) / MIN, endMin: (b - +dayStart) / MIN });
    }
  }
  return out;
}

// Past sessions
export const updateSession = (state, id, patch) => ({
  ...state,
  sessions: state.sessions.map(s => {
    if (s.id !== id) return s;
    const next = { ...s, ...patch };
    if (patch.splitIds) Object.assign(next, splitFields(state, patch.splitIds, s));
    else if (patch.splitId) Object.assign(next, splitFields(state, [patch.splitId], s));
    return next;
  }),
});
export const deleteSession = (state, id) => ({ ...state, sessions: state.sessions.filter(s => s.id !== id) });
export const addManualSession = (state, { splitId, splitIds, start, end, note = '' }) => ({
  ...state,
  sessions: [...state.sessions, { id: uid(), ...splitFields(state, splitIds || (splitId ? [splitId] : [])), start: iso(start), end: iso(end), note }],
});
