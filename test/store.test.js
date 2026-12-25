import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, loadState, saveState, exportBackup, importBackup, backupOverdue, uid } from '../js/lib/store.js';
import { fakeStorage } from './helpers.js';

test('loadState on empty storage returns the default state with the 4 default splits', () => {
  const s = loadState(fakeStorage());
  assert.deepEqual(s, defaultState());
  assert.deepEqual(s.splits.map(x => x.name), ['Push', 'Pull', 'Legs', 'Abs & Lower Back']);
  assert.equal(s.activeSession, null);
  assert.equal(s.version, 1);
});

test('loadState with corrupt JSON falls back to default instead of throwing', () => {
  const s = loadState(fakeStorage({ 'daily.v1': '{broken' }));
  assert.deepEqual(s, defaultState());
});

test('saveState then loadState round-trips a session', () => {
  const st = fakeStorage();
  const s = defaultState();
  s.sessions.push({ id: 'a', splitId: 's1', splitName: 'Push', start: '2026-12-06T17:00:00.000Z', end: '2026-12-06T18:00:00.000Z', note: 'bench' });
  saveState(s, st);
  assert.deepEqual(loadState(st).sessions, s.sessions);
});

test('importBackup rejects a non-Ripple file', () => {
  assert.throws(() => importBackup('{"version":2}'), /Not a Ripple backup/);
  assert.throws(() => importBackup('nope'), /Not a Ripple backup/);
});

test('exportBackup/importBackup round-trip', () => {
  const s = defaultState();
  assert.deepEqual(importBackup(exportBackup(s)), s);
});

test('backupOverdue: null, 15 days old -> true; 13 days old -> false', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const s = defaultState();
  assert.equal(backupOverdue(s, now), true);
  s.settings.lastBackupAt = new Date(now - 15 * 864e5).toISOString();
  assert.equal(backupOverdue(s, now), true);
  s.settings.lastBackupAt = new Date(now - 13 * 864e5).toISOString();
  assert.equal(backupOverdue(s, now), false);
});

test('uid returns distinct strings', () => {
  assert.notEqual(uid(), uid());
});

test('corrupt saved data is kept aside in daily.v1.corrupt before falling back', () => {
  const st = fakeStorage({ 'daily.v1': '{broken' });
  loadState(st);
  assert.equal(st.getItem('daily.v1.corrupt'), '{broken');
});

test('loadState coerces non-array events/courses so the screens cannot crash', () => {
  const s = defaultState();
  const raw = JSON.stringify({ ...s, events: null, courses: 'x' });
  const out = loadState(fakeStorage({ 'daily.v1': raw }));
  assert.deepEqual(out.events, []);
  assert.deepEqual(out.courses, []);
});
