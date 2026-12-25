import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/lib/store.js';
import {
  startSession, extendSession, stopSession, elapsedMs, isOverdue, sessionsByDay, monthStats, rangeStats,
  buildIcs, nextSplit, setInRotation, addSplit, renameSplit, moveSplit, deleteSplit, updateSession, deleteSession, addManualSession,
} from '../js/lib/gym.js';

const T0 = new Date('2026-12-06T17:00:00Z');
const pick = ({ count, avgMinutes }) => ({ count, avgMinutes });
const min = m => m * 60e3;

test('timer survives a long close: elapsed is computed from startedAt and it is overdue', () => {
  const s = startSession(defaultState(), 's1', 60, T0);
  const later = new Date(+T0 + 5 * 3600e3);
  assert.equal(elapsedMs(s.activeSession, later), 5 * 3600e3);
  assert.equal(isOverdue(s.activeSession, later), true);
  assert.equal(isOverdue(s.activeSession, new Date(+T0 + min(30))), false);
  assert.equal(s.activeSession.splitName, 'Push');
});

test('stop with "expected" uses expectedEnd (forgotten stop), "now" uses now, a Date uses that date', () => {
  const s = startSession(defaultState(), 's1', 60, T0);
  const now = new Date(+T0 + 5 * 3600e3);
  const a = stopSession(s, 'expected', now);
  assert.equal(a.sessions[0].end, new Date(+T0 + min(60)).toISOString());
  assert.equal(a.activeSession, null);
  const b = stopSession(s, 'now', now);
  assert.equal(b.sessions[0].end, now.toISOString());
  const at = new Date(+T0 + min(80));
  assert.equal(stopSession(s, at, now).sessions[0].end, at.toISOString());
  assert.equal(s.activeSession !== null, true, 'input state not mutated');
});

test('extending while overdue counts from now and bumps seq', () => {
  const s = startSession(defaultState(), 's1', 60, T0);
  const now = new Date(+T0 + min(90));
  const e = extendSession(s, 15, now);
  assert.equal(e.activeSession.expectedEnd, new Date(+now + min(15)).toISOString());
  assert.equal(e.activeSession.seq, 1);
  const e2 = extendSession(e, 30, now);
  assert.equal(e2.activeSession.expectedEnd, new Date(+now + min(45)).toISOString());
});

test('starting while a session is active throws', () => {
  const s = startSession(defaultState(), 's1', 60, T0);
  assert.throws(() => startSession(s, 's2', 60, T0));
});

test('buildIcs has alarm, title, sequence and CRLF lines', () => {
  const s = startSession(defaultState(), 's1', 60, T0);
  const ics = buildIcs(s.activeSession);
  assert.match(ics, /TRIGGER:PT0M/);
  assert.match(ics, /SUMMARY:Stop gym timer/);
  assert.match(ics, /SEQUENCE:0/);
  assert.match(ics, /DTSTART:20261206T180000Z/);
  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'every newline is CRLF');
});

test('deleting a split keeps the old session readable', () => {
  let s = startSession(defaultState(), 's1', 60, T0);
  s = stopSession(s, 'now', new Date(+T0 + min(60)));
  s = deleteSplit(s, 's1');
  assert.equal(s.splits.length, 3);
  assert.equal(s.sessions[0].splitName, 'Push');
});

test('split add/rename/move', () => {
  let s = addSplit(defaultState(), 'Arms');
  assert.equal(s.splits.at(-1).name, 'Arms');
  s = renameSplit(s, 's2', 'Back');
  assert.equal(s.splits[1].name, 'Back');
  s = moveSplit(s, 's2', -1);
  assert.deepEqual(s.splits.slice(0, 2).map(x => x.id), ['s2', 's1']);
});

test('monthStats averages durations in the month', () => {
  let s = defaultState();
  s = addManualSession(s, { splitId: 's1', start: '2026-12-01T17:00:00Z', end: '2026-12-01T18:00:00Z', note: '' });
  s = addManualSession(s, { splitId: 's3', start: '2026-12-03T17:00:00Z', end: '2026-12-03T18:30:00Z', note: 'legs' });
  s = addManualSession(s, { splitId: 's3', start: '2026-11-03T17:00:00Z', end: '2026-11-03T18:30:00Z', note: '' });
  assert.deepEqual(pick(monthStats(s.sessions, 2026, 11)), { count: 2, avgMinutes: 75 });
  assert.equal(s.sessions[1].splitName, 'Legs');
});

test('sessionsByDay groups by local date; update and delete session', () => {
  let s = addManualSession(defaultState(), { splitId: 's1', start: new Date(2026, 11, 4, 18).toISOString(), end: new Date(2026, 11, 4, 19).toISOString(), note: '' });
  const m = sessionsByDay(s.sessions);
  assert.equal(m.get('2026-12-04').length, 1);
  const id = s.sessions[0].id;
  s = updateSession(s, id, { note: 'chest' });
  assert.equal(s.sessions[0].note, 'chest');
  s = deleteSession(s, id);
  assert.equal(s.sessions.length, 0);
});

test('stopping early with "expected" never saves an end time in the future', () => {
  const s = startSession(defaultState(), 's1', 60, T0);
  const early = new Date(+T0 + min(30));
  assert.equal(stopSession(s, 'expected', early).sessions[0].end, early.toISOString());
});

test('rangeStats covers several months, crossing a year', () => {
  let s = defaultState();
  s = addManualSession(s, { splitId: 's1', start: new Date(2026, 10, 3, 18).toISOString(), end: new Date(2026, 10, 3, 19).toISOString(), note: '' });
  s = addManualSession(s, { splitId: 's1', start: new Date(2026, 11, 3, 18).toISOString(), end: new Date(2026, 11, 3, 20).toISOString(), note: '' });
  s = addManualSession(s, { splitId: 's1', start: new Date(2027, 0, 5, 18).toISOString(), end: new Date(2027, 0, 5, 19).toISOString(), note: '' });
  s = addManualSession(s, { splitId: 's1', start: new Date(2027, 1, 5, 18).toISOString(), end: new Date(2027, 1, 5, 19).toISOString(), note: '' });
  assert.deepEqual(pick(rangeStats(s.sessions, 2026, 10, 3)), { count: 3, avgMinutes: 80 });
  assert.deepEqual(rangeStats(s.sessions, 2026, 11, 1), monthStats(s.sessions, 2026, 11));
});

import { sessionSplitIds } from '../js/lib/gym.js';

test('a session can be two split days at once, and back to one', () => {
  let s = addManualSession(defaultState(), { splitIds: ['s1', 's3'], start: new Date('2026-12-07T17:00:00Z'), end: new Date('2026-12-07T18:30:00Z') });
  const x = s.sessions[0];
  assert.deepEqual([x.splitIds, x.splitId, x.splitName], [['s1', 's3'], 's1', 'Push + Legs']);
  s = updateSession(s, x.id, { splitIds: ['s2'] });
  assert.deepEqual([s.sessions[0].splitIds, s.sessions[0].splitName], [['s2'], 'Pull']);
  s = updateSession(s, x.id, { splitIds: [] });
  assert.deepEqual([s.sessions[0].splitId, s.sessions[0].splitName], [null, '']);
});

test('old one-split sessions read as a list; a deleted split day keeps its name if unchanged', () => {
  assert.deepEqual(sessionSplitIds({ splitId: 's1' }), ['s1']);
  assert.deepEqual(sessionSplitIds({ splitId: null }), []);
  let s = addManualSession(defaultState(), { splitIds: ['s1', 's2'], start: new Date('2026-12-07T17:00:00Z'), end: new Date('2026-12-07T18:00:00Z') });
  s = { ...s, splits: s.splits.filter(sp => sp.id !== 's2') };
  s = updateSession(s, s.sessions[0].id, { splitIds: ['s1', 's2'], note: 'x' });
  assert.equal(s.sessions[0].splitName, 'Push + Pull');
});

test('nextSplit follows the list, wraps round, and skips days out of the rotation', () => {
  const did = (s, id, day) => addManualSession(s, { splitId: id, start: new Date(2026, 11, day, 10), end: new Date(2026, 11, day, 11) });
  let s = defaultState();
  assert.equal(nextSplit(s).id, 's1');
  s = did(s, 's1', 1);
  assert.equal(nextSplit(s).id, 's2');
  assert.equal(nextSplit(setInRotation(s, 's2', false)).id, 's3');
  assert.equal(nextSplit(did(s, 's4', 2)).id, 's1');
  // Training a day that is out of the rotation does not move the turn.
  assert.equal(nextSplit(did(setInRotation(s, 's4', false), 's4', 2)).id, 's2');
  assert.equal(nextSplit(moveSplit(s, 's3', -1)).id, 's3');
  assert.equal(nextSplit({ ...s, splits: s.splits.map(x => ({ ...x, off: true })) }), null);
  assert.equal(nextSplit(setInRotation(setInRotation(s, 's2', false), 's2', true)).id, 's2');
});
