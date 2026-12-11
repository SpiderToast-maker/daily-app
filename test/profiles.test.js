import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfiles, saveProfiles, addProfile, renameProfile, switchProfile, deleteProfile, currentProfile } from '../js/lib/profiles.js';
import { defaultState, loadState, saveState } from '../js/lib/store.js';
import { startSession, stopSession, rangeStats, weekBlocks, addSplit } from '../js/lib/gym.js';
import { fakeStorage } from './helpers.js';

test('no profile list yet: one profile that keeps the original data key', () => {
  const reg = loadProfiles(fakeStorage());
  assert.equal(reg.list.length, 1);
  assert.equal(currentProfile(reg).key, 'daily.v1');
});

test('profiles keep their data apart and survive a save/load', () => {
  const st = fakeStorage();
  let reg = addProfile(loadProfiles(st), 'Ana');
  assert.equal(currentProfile(reg).name, 'Ana');
  assert.notEqual(currentProfile(reg).key, 'daily.v1');
  saveProfiles(reg, st);
  const a = defaultState(); a.sessions.push({ id: 'x', start: '2026-12-01T10:00:00Z', end: '2026-12-01T11:00:00Z' });
  saveState(a, st, 'daily.v1');
  assert.equal(loadState(st, currentProfile(reg).key).sessions.length, 0);
  reg = switchProfile(loadProfiles(st), 'p1');
  assert.equal(loadState(st, currentProfile(reg).key).sessions.length, 1);
  assert.equal(renameProfile(reg, 'p1', 'Cristi').list[0].name, 'Cristi');
});

test('deleting a profile moves to another; the last one stays', () => {
  const reg = addProfile(loadProfiles(fakeStorage()), 'Ana');
  const after = deleteProfile(reg, reg.current);
  assert.equal(after.list.length, 1);
  assert.equal(after.current, 'p1');
  assert.equal(deleteProfile(after, 'p1'), after);
});

test('data saved before sections existed: study section off, gym on, study slice added', () => {
  const old = defaultState(); delete old.study; delete old.settings.sections;
  const s = loadState(fakeStorage({ 'daily.v1': JSON.stringify(old) }));
  assert.equal(s.settings.sections.study, false);
  assert.equal(s.settings.sections.gym, true);
  assert.deepEqual(s.study, { splits: [], sessions: [], activeSession: null });
});

test('the gym logic runs on the study slice (subjects instead of splits)', () => {
  let study = addSplit(defaultState().study, 'Etimologie');
  const T0 = new Date('2026-12-07T09:00:00');
  study = startSession(study, study.splits[0].id, 50, T0);
  study = stopSession(study, 'expected', new Date(+T0 + 3 * 3600e3));
  assert.equal(study.sessions[0].splitName, 'Etimologie');
  assert.equal(rangeStats(study.sessions, 2026, 11, 1).totalMinutes, 50);
});

test('weekBlocks splits a session that runs past midnight into two days', () => {
  const mon = new Date(2026, 11, 7);
  const s = { id: 'a', start: new Date(2026, 11, 8, 23, 0).toISOString(), end: new Date(2026, 11, 9, 1, 30).toISOString() };
  const out = weekBlocks([s, { id: 'b', start: new Date(2026, 11, 20, 10).toISOString(), end: new Date(2026, 11, 20, 11).toISOString() }], mon);
  assert.deepEqual(out.map(b => [b.day, b.startMin, b.endMin]), [[1, 23 * 60, 24 * 60], [2, 0, 90]]);
});

import { profileColor, initials, recolorProfile, PROFILE_COLORS } from '../js/lib/profiles.js';

test('new profiles get a colour nobody else uses; old profiles get one from their place', () => {
  let reg = loadProfiles(fakeStorage());
  reg = { ...reg, list: reg.list.map(({ color, ...p }) => p) }; // saved before colours existed
  assert.equal(profileColor(reg, 'p1'), PROFILE_COLORS[0]);
  reg = addProfile(reg, 'Ana');
  reg = addProfile(reg, 'Mihai');
  const colours = reg.list.map(p => profileColor(reg, p.id));
  assert.equal(new Set(colours).size, 3);
  reg = recolorProfile(reg, 'p1', 5);
  assert.equal(profileColor(reg, 'p1'), PROFILE_COLORS[5]);
  assert.equal(profileColor({ list: [{ id: 'x', color: 99 }] }, 'x'), PROFILE_COLORS[0]);
});

test('initials', () => {
  assert.equal(initials('Ana Maria Pop'), 'AM');
  assert.equal(initials('  cristi '), 'C');
  assert.equal(initials(''), '?');
});

test('a group session keeps its group id and companions after stop', () => {
  const T0 = new Date('2026-12-07T09:00:00Z');
  let s = startSession(defaultState(), null, 60, T0, { groupId: 'g1', with: ['Ana'] });
  assert.equal(s.activeSession.groupId, 'g1');
  s = stopSession(s, 'now', new Date(+T0 + 3600e3));
  assert.deepEqual([s.sessions[0].groupId, s.sessions[0].with], ['g1', ['Ana']]);
  const solo = stopSession(startSession(defaultState(), null, 60, T0), 'now', new Date(+T0 + 60e3));
  assert.equal('groupId' in solo.sessions[0], false);
});
