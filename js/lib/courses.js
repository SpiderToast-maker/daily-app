// Course plans: weeks are dated from the course start date + offsetWeeks.
// Dates are plain 'YYYY-MM-DD' strings; arithmetic is done in UTC so DST never shifts a day.
import { uid } from './store.js';

const DAY = 864e5;
const toUTC = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = t => new Date(t).toISOString().slice(0, 10);
export const addDays = (s, n) => fromUTC(toUTC(s) + n * DAY);

export function todayLocal(now = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function weekRange(course, week) {
  const start = addDays(course.startDate, 7 * week.offsetWeeks);
  return { start, end: addDays(start, 7 * (week.spanWeeks || 1) - 1) };
}

export function currentWeekId(course, today = todayLocal()) {
  for (const w of course.weeks) {
    const r = weekRange(course, w);
    if (today >= r.start && today <= r.end) return w.id;
  }
  return null;
}

export function nextWeekId(course, today = todayLocal()) {
  let best = null;
  for (const w of course.weeks) {
    const r = weekRange(course, w);
    if (r.start > today && (!best || r.start < best.start)) best = { id: w.id, start: r.start };
  }
  return best ? best.id : null;
}

export const setStartDate = (course, startDate) => ({ ...course, startDate });
export const pushBack = (course, weeks = 1) => setStartDate(course, addDays(course.startDate, 7 * weeks));

export function progress(course) {
  let done = 0, total = 0;
  for (const w of course.weeks) for (const t of w.tasks) { total++; if (t.done) done++; }
  return { done, total };
}

const mapWeek = (course, weekId, fn) => ({ ...course, weeks: course.weeks.map(w => (w.id === weekId ? fn(w) : w)) });
const mapTasks = (course, weekId, fn) => mapWeek(course, weekId, w => ({ ...w, tasks: fn(w.tasks) }));

export const toggleTask = (course, weekId, taskId) =>
  mapTasks(course, weekId, ts => ts.map(t => (t.id === taskId ? { ...t, done: !t.done } : t)));

export const addCourse = (name, startDate) => ({ id: uid(), name, startDate, notes: '', weeks: [] });

export function addWeek(course, title) {
  const next = course.weeks.reduce((m, w) => Math.max(m, w.offsetWeeks + (w.spanWeeks || 1)), 0);
  return {
    ...course,
    weeks: [...course.weeks, { id: uid(), label: `W${course.weeks.length + 1}`, offsetWeeks: next, spanWeeks: 1, title, tasks: [] }],
  };
}

export const editWeek = (course, weekId, patch) => mapWeek(course, weekId, w => ({ ...w, ...patch }));
export const deleteWeek = (course, weekId) => ({ ...course, weeks: course.weeks.filter(w => w.id !== weekId) });

export const addTask = (course, weekId, { text, hint, ref }) =>
  mapTasks(course, weekId, ts => [...ts, { id: uid(), text, ...(hint ? { hint } : {}), ...(ref ? { ref } : {}), done: false }]);

export const editTask = (course, weekId, taskId, patch) =>
  mapTasks(course, weekId, ts => ts.map(t => (t.id === taskId ? { ...t, ...patch } : t)));

export const deleteTask = (course, weekId, taskId) => mapTasks(course, weekId, ts => ts.filter(t => t.id !== taskId));

export function moveTask(course, weekId, taskId, delta) {
  return mapTasks(course, weekId, ts => {
    const list = [...ts];
    const i = list.findIndex(t => t.id === taskId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return ts;
    [list[i], list[j]] = [list[j], list[i]];
    return list;
  });
}
