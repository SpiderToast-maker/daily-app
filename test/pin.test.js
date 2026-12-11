import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePin, checkPin, validPin, dropSeedCourses } from '../js/lib/pin.js';
import { addProfile, loadProfiles, setProfilePin, hasPin } from '../js/lib/profiles.js';
import { defaultState } from '../js/lib/store.js';
import { fakeStorage } from './helpers.js';

test('a PIN is stored as a salted hash and checks only with the right digits', async () => {
  const rec = await makePin('4821');
  assert.equal(JSON.stringify(rec).includes('4821'), false);
  assert.equal(rec.len, 4);
  assert.equal(await checkPin(rec, '4821'), true);
  assert.equal(await checkPin(rec, '4822'), false);
  assert.notEqual((await makePin('4821')).hash, rec.hash); // different salt each time
  assert.equal(await checkPin(null, 'x'), true);
});

test('PIN format: 4 to 8 digits', async () => {
  assert.deepEqual(['123', '1234', '12345678', '123456789', '12a4'].map(validPin), [false, true, true, false, false]);
  await assert.rejects(makePin('12'));
});

test('setting and removing a profile PIN', async () => {
  let reg = addProfile(loadProfiles(fakeStorage()), 'Ana');
  const id = reg.current;
  reg = setProfilePin(reg, id, await makePin('0000'));
  assert.equal(hasPin(reg, id), true);
  assert.equal(hasPin(reg, 'p1'), false);
  reg = setProfilePin(reg, id, null);
  assert.equal(hasPin(reg, id), false);
  assert.equal('pin' in reg.list[1], false);
});

test('other profiles lose the two built-in course plans but keep their own', () => {
  const s = { ...defaultState(), courses: [{ id: 'cs231n' }, { id: 'comm-interfaces' }, { id: 'mine', name: 'Bio' }] };
  const out = dropSeedCourses(s);
  assert.deepEqual(out.courses.map(c => c.id), ['mine']);
  assert.equal(out.settings.seedsDropped, true);
});
