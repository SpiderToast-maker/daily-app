import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayPieces, allDayOn, layoutLanes, hourRange, courseHue, nowAndNext, splitTitle } from '../js/lib/layout.js';

const ev = (id, d, h1, m1, h2, m2, extra = {}) => ({
  id, title: id, start: new Date(2026, 11, d, h1, m1).toISOString(), end: new Date(2026, 11, d, h2, m2).toISOString(), ...extra,
});

test('dayPieces keeps the day\'s timed events, clipped at midnight, sorted', () => {
  const late = { id: 'late', start: new Date(2026, 11, 7, 23).toISOString(), end: new Date(2026, 11, 8, 1).toISOString() };
  const all = { id: 'all', allDay: true, start: new Date(2026, 11, 8).toISOString(), end: new Date(2026, 11, 9).toISOString() };
  const out = dayPieces([ev('b', 8, 10, 0, 11, 0), late, ev('a', 8, 8, 45, 10, 30), ev('other', 9, 9, 0, 10, 0), all], new Date(2026, 11, 8, 15));
  assert.deepEqual(out.map(p => [p.event.id, p.startMin, p.endMin]), [['late', 0, 60], ['a', 525, 630], ['b', 600, 660]]);
});

test('allDayOn finds an all-day event on each day it covers, not after', () => {
  const e = { id: 'x', allDay: true, start: new Date(2026, 11, 8).toISOString(), end: new Date(2026, 11, 10).toISOString() };
  assert.equal(allDayOn([e], new Date(2026, 11, 8)).length, 1);
  assert.equal(allDayOn([e], new Date(2026, 11, 9, 12)).length, 1);
  assert.equal(allDayOn([e], new Date(2026, 11, 10)).length, 0);
});

test('layoutLanes puts overlapping events side by side and lone ones full width', () => {
  const pieces = dayPieces([ev('a', 8, 9, 0, 11, 0), ev('b', 8, 10, 0, 12, 0), ev('c', 8, 11, 0, 12, 0), ev('d', 8, 13, 0, 14, 0)], new Date(2026, 11, 8));
  const out = Object.fromEntries(layoutLanes(pieces).map(p => [p.event.id, [p.lane, p.lanes]]));
  assert.deepEqual(out, { a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
});

test('layoutLanes: three at once get three lanes', () => {
  const pieces = dayPieces([ev('a', 8, 9, 0, 10, 0), ev('b', 8, 9, 0, 10, 0), ev('c', 8, 9, 30, 10, 0)], new Date(2026, 11, 8));
  assert.deepEqual(layoutLanes(pieces).map(p => [p.lane, p.lanes]), [[0, 3], [1, 3], [2, 3]]);
});

test('hourRange widens 8–18 to fit early and late events', () => {
  assert.deepEqual(hourRange([]), [8, 18]);
  assert.deepEqual(hourRange([{ startMin: 7 * 60 + 30, endMin: 19 * 60 + 15 }]), [7, 20]);
  assert.deepEqual(hourRange([{ startMin: 0, endMin: 1440 }]), [0, 24]);
});

test('courseHue is stable and ignores case and spacing', () => {
  assert.equal(courseHue('Signals  and Systems'), courseHue('signals and systems'));
  assert.ok(courseHue('A') >= 0 && courseHue('A') < 360);
  assert.notEqual(courseHue('Signals'), courseHue('Calculus'));
});

test('nowAndNext finds the running event and the next one', () => {
  const list = [ev('a', 8, 9, 0, 10, 0), ev('b', 8, 11, 0, 12, 0), ev('c', 9, 9, 0, 10, 0)];
  let r = nowAndNext(list, new Date(2026, 11, 8, 9, 30));
  assert.deepEqual([r.current.map(e => e.id), r.next.id], [['a'], 'b']);
  r = nowAndNext(list, new Date(2026, 11, 8, 12, 30));
  assert.deepEqual([r.current.length, r.next.id], [0, 'c']);
  assert.equal(nowAndNext(list, new Date(2026, 11, 10)).next, null);
});

import { eventHue, courseKey } from '../js/lib/layout.js';

test('a chosen course colour wins for every event with that title; unknown titles stay automatic', () => {
  const colors = { [courseKey('Signals and Systems')]: 205 };
  assert.equal(eventHue('signals  AND systems', colors), 205);
  assert.equal(eventHue('Calculus', colors), courseHue('Calculus'));
  assert.equal(eventHue('Calculus'), courseHue('Calculus'));
});

test('splitTitle takes a TimeEdit title apart and leaves other titles whole', () => {
  assert.deepEqual(splitTitle('Math 1. 5EZA0, Lecture'), { name: 'Math 1', code: '5EZA0', kind: 'Lecture' });
  assert.deepEqual(splitTitle('Programming and engineering challenge. 5EWC0, CBL group meeting'), { name: 'Programming and engineering challenge', code: '5EWC0', kind: 'CBL group meeting' });
  assert.deepEqual(splitTitle('Dentist, 10 am'), { name: 'Dentist, 10 am', code: '', kind: '' });
});
