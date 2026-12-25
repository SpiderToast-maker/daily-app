import test from 'node:test';
import assert from 'node:assert/strict';
import { remindersFor, syncReminders, isNative, expiryLine } from '../js/lib/native.js';
import { defaultState } from '../js/lib/store.js';
import { startSession, extendSession, stopSession } from '../js/lib/gym.js';

const T0 = new Date('2026-12-25T10:00:00Z');
const one = state => [{ key: 'daily.v1', name: 'Me', state }];

test('a running session has one reminder at its expected end; extending moves it, stopping removes it', () => {
  let s = startSession(defaultState(), null, 60, T0);
  assert.deepEqual(remindersFor(one(s), T0).map(r => [r.id, r.at]), [['daily.v1:gym', +T0 + 3600e3]]);
  s = extendSession(s, 30, T0);
  assert.equal(remindersFor(one(s), T0)[0].at, +new Date(s.activeSession.expectedEnd));
  s = stopSession(s, 'now', new Date(+T0 + 600e3));
  assert.deepEqual(remindersFor(one(s), T0), []);
});

test('no reminder once the end has passed', () => {
  const s = startSession(defaultState(), null, 60, T0);
  assert.deepEqual(remindersFor(one(s), new Date(+T0 + 3600e3)), []);
});

test('gym and study in several profiles each keep their own reminder', () => {
  const a = startSession(defaultState(), null, 60, T0);
  const b = { ...defaultState(), study: startSession(defaultState().study, null, 25, T0) };
  const r = remindersFor([{ key: 'k1', name: 'Ann', state: a }, { key: 'k2', name: 'Bob', state: b }], T0);
  assert.deepEqual(r.map(x => x.id), ['k1:gym', 'k2:study']);
  assert.match(r[1].body, /^Bob: /);
});

test('syncReminders sends to the app only when the list changed', async () => {
  assert.equal(isNative(), false);
  const sent = [];
  globalThis.webkit = { messageHandlers: { daily: { postMessage: async m => { sent.push(m); return true; } } } };
  try {
    await syncReminders([]); await syncReminders([]); await syncReminders([{ id: 'x' }]);
    assert.equal(sent.length, 2);
  } finally { delete globalThis.webkit; }
});

test('one timer for several people rings once', () => {
  const g = { groupId: 'g1' };
  const a = startSession(defaultState(), null, 60, T0, { ...g, with: ['Bob'] });
  const b = startSession(defaultState(), null, 60, T0, { ...g, with: ['Ann'] });
  const states = [{ key: 'k1', name: 'Ann', state: a }, { key: 'k2', name: 'Bob', state: b }];
  const r = remindersFor(states, T0);
  assert.equal(r.length, 1);
  assert.match(r[0].body, /^Ann, Bob: /);
  states[1].state = extendSession(b, 30, T0);
  assert.equal(remindersFor(states, T0).length, 2, 'one of them stays longer');
});

test('expiryLine says when the app stops and whether the warnings are set', () => {
  const end = +new Date(2027, 0, 1, 22, 14);
  assert.match(expiryLine({ end, allowed: true, waiting: 4 }), /^Works until .*22:14.*4 warnings set/);
  assert.match(expiryLine({ end, allowed: false, waiting: 0 }), /OFF/);
  assert.match(expiryLine({ end, allowed: true, waiting: 0 }), /No warnings set/);
  assert.match(expiryLine({ end: 0, allowed: true, waiting: 0 }), /Could not read/);
});
