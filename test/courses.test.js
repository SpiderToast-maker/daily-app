import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  weekRange, currentWeekId, pushBack, progress, toggleTask,
  addCourse, addWeek, addTask, editTask, deleteTask, moveTask, setStartDate, nextWeekId,
} from '../js/lib/courses.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const cs = load('cs231n.json');
const ci = load('comm-interfaces.json');
const wk = (c, label) => c.weeks.find(w => w.label === label);

test('weekRange uses start date + offset, multi-week spans', () => {
  assert.deepEqual(weekRange(cs, wk(cs, 'P1')), { start: '2026-11-30', end: '2026-12-06' });
  assert.deepEqual(weekRange(cs, wk(cs, 'W1')), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(weekRange(cs, wk(cs, 'W13–14')), { start: '2027-03-15', end: '2027-03-28' });
});

test('currentWeekId finds the week containing today, null before start and after end', () => {
  assert.equal(currentWeekId(cs, '2026-12-23'), wk(cs, 'W1').id);
  assert.equal(currentWeekId(cs, '2026-12-06'), wk(cs, 'P1').id);
  assert.equal(currentWeekId(cs, '2027-03-27'), wk(cs, 'W13–14').id);
  assert.equal(currentWeekId(cs, '2026-11-29'), null);
  assert.equal(currentWeekId(cs, '2027-04-30'), null);
});

test('pushBack moves the start date by 7 days and keeps done flags', () => {
  const t = toggleTask(cs, wk(cs, 'P1').id, wk(cs, 'P1').tasks[0].id);
  const p = pushBack(t, 1);
  assert.equal(p.startDate, '2026-12-07');
  assert.equal(wk(p, 'P1').tasks[0].done, true);
  assert.deepEqual(weekRange(p, wk(p, 'P1')), { start: '2026-12-07', end: '2026-12-13' });
  assert.equal(cs.startDate, '2026-11-30', 'input not mutated');
});

test('progress counts done/total', () => {
  assert.deepEqual(progress(cs), { done: 0, total: 57 });
  const t = toggleTask(cs, wk(cs, 'W2').id, wk(cs, 'W2').tasks[1].id);
  assert.deepEqual(progress(t), { done: 1, total: 57 });
  assert.deepEqual(progress(toggleTask(t, wk(cs, 'W2').id, wk(cs, 'W2').tasks[1].id)), { done: 0, total: 57 });
});

test('course/week/task CRUD', () => {
  let c = addCourse('Math 1', '2027-02-01');
  assert.equal(c.name, 'Math 1');
  assert.equal(c.weeks.length, 0);
  c = addWeek(c, 'Limits');
  c = addWeek(c, 'Derivatives');
  assert.deepEqual(c.weeks.map(w => [w.label, w.offsetWeeks]), [['W1', 0], ['W2', 1]]);
  const w = c.weeks[0].id;
  c = addTask(c, w, { text: 'Exercises 1-10' });
  c = addTask(c, w, { text: 'Read ch 2', hint: 'skim', ref: 'https://x.y' });
  const [a, b] = c.weeks[0].tasks;
  c = editTask(c, w, b.id, { text: 'Read chapter 2' });
  assert.equal(c.weeks[0].tasks[1].text, 'Read chapter 2');
  c = moveTask(c, w, b.id, -1);
  assert.deepEqual(c.weeks[0].tasks.map(t => t.id), [b.id, a.id]);
  c = deleteTask(c, w, a.id);
  assert.equal(c.weeks[0].tasks.length, 1);
  assert.equal(setStartDate(c, '2027-02-08').startDate, '2027-02-08');
});

test('seed sanity: CS231n 16 weeks, CI 7 weeks, every task has text', () => {
  assert.equal(cs.weeks.length, 16);
  assert.equal(ci.weeks.length, 7);
  assert.equal(ci.startDate, '2026-12-07');
  assert.equal(wk(ci, 'W7–8').spanWeeks, 2);
  for (const c of [cs, ci]) for (const w of c.weeks) {
    assert.ok(w.tasks.length > 0, `${c.id} ${w.label} has tasks`);
    for (const t of w.tasks) assert.ok(t.text && t.id && t.done === false);
  }
  assert.equal(wk(cs, 'P2').warning, 'Math 1 midterm on Dec 9: light week');
});

test('nextWeekId finds the first week that starts after today (gaps and before start), null when finished', () => {
  const c = { startDate: '2026-11-09', weeks: [
    { id: 'a', offsetWeeks: 4, spanWeeks: 1, tasks: [] },
    { id: 'b', offsetWeeks: 8, spanWeeks: 1, tasks: [] },
  ] };
  assert.equal(nextWeekId(c, '2026-12-06'), 'a');
  assert.equal(nextWeekId(c, '2026-12-20'), 'b');
  assert.equal(nextWeekId(c, '2027-01-20'), null);
});

import { weekStatus, tasksBehind, nextTask, weekIndex } from '../js/lib/courses.js';

const plan = () => ({
  id: 'c', name: 'C', startDate: '2026-11-30', weeks: [
    { id: 'a', label: 'W1', offsetWeeks: 0, title: 'A', tasks: [{ id: 'a1', text: 'a1', done: true }, { id: 'a2', text: 'a2', done: false }] },
    { id: 'b', label: 'W2', offsetWeeks: 1, title: 'B', tasks: [{ id: 'b1', text: 'b1', done: true }] },
    { id: 'c', label: 'W3', offsetWeeks: 2, title: 'C', tasks: [{ id: 'c1', text: 'c1', done: false }] },
    { id: 'd', label: 'W4', offsetWeeks: 3, title: 'D', tasks: [{ id: 'd1', text: 'd1', done: false }] },
  ],
});

test('weekStatus: behind, done, now, future', () => {
  const c = plan(), today = '2026-12-16'; // in W3
  assert.deepEqual(c.weeks.map(w => weekStatus(c, w, today)), ['behind', 'done', 'now', 'future']);
});

test('tasksBehind counts open tasks of ended weeks only', () => {
  assert.equal(tasksBehind(plan(), '2026-12-16'), 1);
  assert.equal(tasksBehind(plan(), '2026-11-30'), 0);
});

test('nextTask: this week first, then what is behind, then later', () => {
  const c = plan();
  assert.equal(nextTask(c, '2026-12-16').task.id, 'c1');
  c.weeks[2].tasks[0].done = true;
  assert.equal(nextTask(c, '2026-12-16').task.id, 'a2');
  c.weeks[0].tasks[1].done = true;
  assert.equal(nextTask(c, '2026-12-16').task.id, 'd1');
  c.weeks[3].tasks[0].done = true;
  assert.equal(nextTask(c, '2026-12-16'), null);
});

test('weekIndex follows the plan order', () => {
  assert.equal(weekIndex(plan(), 'c'), 3);
  assert.equal(weekIndex(plan(), 'zz'), 0);
});
