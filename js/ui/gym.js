import { getState, update } from '../app.js';
import {
  startSession, extendSession, stopSession, elapsedMs, isOverdue, sessionsByDay, monthStats, rangeStats,
  shortcutUrl, buildIcs, localDayKey, updateSession, deleteSession, addManualSession,
} from '../lib/gym.js';
import { h, openSheet, toast, fmtTime, fmtDuration, fmtClock, fmtDay, toLocalInput, fromLocalInput } from './dom.js';
import { splitsEditor } from './settings.js';

const DURATIONS = [45, 60, 75, 90];
let view = 'main';              // 'main' | 'calendar'
let shownMonth = null;          // {y, m} of the history calendar (last month of the range)
let range = 1;                  // months shown: 1 | 3 | 6 | 12 (12 = calendar year)
let ticker = null;
let overdueSheet = null;
let dismissedFor = null;        // expectedEnd value the user already answered for

export function render(root) {
  clearInterval(ticker);
  const s = getState();
  if (view === 'calendar') { renderCalendar(root, s); return; }
  const stage = h('div.gym-stage');
  if (s.activeSession) renderRunning(stage, s);
  else renderIdle(stage, s);
  root.append(stage);
}

function renderIdle(stage, s) {
  const now = new Date();
  const stats = monthStats(s.sessions, now.getFullYear(), now.getMonth());
  stage.append(
    h('button.start', { onclick: startFlow }, 'Start'),
    h('p.muted.small', {}, stats.count
      ? `${stats.count} session${stats.count > 1 ? 's' : ''} this month · average ${fmtDuration(stats.avgMinutes * 60e3)}`
      : 'No sessions this month yet'),
    h('button.btn.pill', { onclick: () => { view = 'calendar'; update(x => x); } }, 'Calendar'));
}

// ---------- reminder ----------
function armReminder(active) {
  const st = getState().settings;
  const minutes = Math.max(1, Math.round((+new Date(active.expectedEnd) - Date.now()) / 60e3));
  if (st.reminderMethod === 'shortcut' && st.shortcutReady) {
    location.href = shortcutUrl(minutes);
  } else {
    const url = URL.createObjectURL(new Blob([buildIcs(active)], { type: 'text/calendar' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
    toast(`Tap "Add" so your phone reminds you at ${fmtTime(active.expectedEnd)}`, 4000);
  }
}

// ---------- start: only ask how long ----------
function startFlow() {
  openSheet('How long will you be there?', close => {
    const go = minutes => {
      close();
      update(x => startSession(x, null, minutes, new Date()));
      dismissedFor = null;
      armReminder(getState().activeSession);
    };
    return h('div.chips', {},
      DURATIONS.map(m => h('button.chip', { onclick: () => go(m) }, `${m} min`)),
      h('button.chip', { onclick: () => { const m = askMinutes('How many minutes?', 120); if (m) go(m); } }, 'Other…'));
  });
}

function askMinutes(question, dflt) {
  const v = prompt(question, String(dflt));
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n <= 600 ? n : null;
}

// ---------- running ----------
function renderRunning(stage, s) {
  const a = s.activeSession;
  const clock = h('div.timer', {}, fmtClock(elapsedMs(a, new Date())));
  const sub = h('p.muted.small');
  const paint = () => {
    const cur = getState().activeSession;
    if (!cur) return;
    const now = new Date();
    clock.textContent = fmtClock(elapsedMs(cur, now));
    const over = isOverdue(cur, now);
    clock.classList.toggle('over', over);
    sub.textContent = `Started ${fmtTime(cur.startedAt)} · ${over ? 'expected end was' : 'expected end'} ${fmtTime(cur.expectedEnd)}`;
    if (over && !overdueSheet && dismissedFor !== cur.expectedEnd) showOverdue();
  };
  stage.append(
    clock, sub,
    h('button.start.stop', { onclick: () => showStop() }, 'Stop'),
    h('div.row', {},
      h('button.btn.pill', { onclick: () => showExtend() }, 'More time'),
      h('button.btn.pill', { onclick: () => armReminder(getState().activeSession) }, 'Reminder again')));
  paint();
  ticker = setInterval(paint, 1000);
}

// Stop saves the time right away, then asks what the workout was.
function stopWith(mode) {
  update(x => stopSession(x, mode, new Date()));
  dismissedFor = null;
  askWorkout(getState().sessions.at(-1));
}

function askWorkout(sess) {
  const s = getState();
  let splitId = sess.splitId;
  const note = h('input', { placeholder: 'Short description (optional)', maxLength: 120, value: sess.note || '' });
  openSheet('What did you train?', close => {
    const chips = h('div.chips', {}, s.splits.map(sp => h('button.chip', {
      className: `chip${sp.id === splitId ? ' on' : ''}`,
      onclick: e => { splitId = sp.id; for (const c of chips.children) c.classList.remove('on'); e.currentTarget.classList.add('on'); },
    }, sp.name)));
    return h('div', {},
      h('p.muted.small', {}, `${fmtTime(sess.start)}–${fmtTime(sess.end)} · ${fmtDuration(+new Date(sess.end) - +new Date(sess.start))}`),
      chips,
      h('label', {}, 'Description'), note,
      h('button.btn.primary.block', {
        style: { marginTop: '16px' },
        onclick: () => {
          close();
          update(x => updateSession(x, sess.id, { ...(splitId ? { splitId } : {}), note: note.value.trim() }));
          toast('Session saved');
        },
      }, 'Save'));
  });
  setTimeout(() => note.blur(), 0);
}

function stopButtons(close) {
  const a = getState().activeSession;
  const at = h('input', { type: 'time', value: fmtTime(isOverdue(a, new Date()) ? a.expectedEnd : new Date()), style: { width: 'auto' } });
  return [
    h('button.btn.primary.block', { onclick: () => { close(); stopWith('now'); } }, `Done, stop now (${fmtTime(new Date())})`),
    isOverdue(a, new Date()) ? h('button.btn.block', { onclick: () => { close(); stopWith('expected'); } }, `I left at ${fmtTime(a.expectedEnd)}`) : null,
    h('div.row', { style: { marginTop: '6px' } }, h('span.grow', {}, 'I left at'), at,
      h('button.btn', {
        onclick: () => {
          const [hh, mm] = at.value.split(':').map(Number);
          const d = new Date(a.startedAt); d.setHours(hh, mm, 0, 0);
          if (d < new Date(a.startedAt)) d.setDate(d.getDate() + 1);
          close(); stopWith(d);
        },
      }, 'Save')),
  ];
}

function extendButtons(close) {
  const ext = minutes => {
    close();
    update(x => extendSession(x, minutes, new Date()));
    dismissedFor = null;
    armReminder(getState().activeSession);
  };
  return h('div.chips', {},
    h('button.chip', { onclick: () => ext(15) }, '+15 min'),
    h('button.chip', { onclick: () => ext(30) }, '+30 min'),
    h('button.chip', { onclick: () => { const m = askMinutes('How many more minutes?', 20); if (m) ext(m); } }, 'Other…'));
}

function showStop() { openSheet('Stop session', close => h('div', {}, stopButtons(close))); }
function showExtend() { openSheet('How much longer?', close => extendButtons(close)); }

function showOverdue() {
  const a = getState().activeSession;
  overdueSheet = openSheet('Still at the gym?', close => {
    const done = () => { overdueSheet = null; dismissedFor = a.expectedEnd; close(); };
    return h('div', {},
      h('p.muted', {}, `You expected to be done at ${fmtTime(a.expectedEnd)}.`),
      h('h3', {}, 'Not done yet'), extendButtons(done),
      h('h3', {}, 'Done'), stopButtons(done));
  });
  // Closing with ✕ or a backdrop tap also counts as answered for this expected end.
  const obs = new MutationObserver(() => {
    if (!overdueSheet?.el.isConnected) { obs.disconnect(); if (overdueSheet) { dismissedFor = a.expectedEnd; overdueSheet = null; } }
  });
  obs.observe(document.body, { childList: true });
}

// ---------- calendar ----------
function renderCalendar(root, s) {
  if (s.activeSession) { // keep the overdue check alive while browsing the calendar
    ticker = setInterval(() => {
      const cur = getState().activeSession;
      if (cur && isOverdue(cur, new Date()) && !overdueSheet && dismissedFor !== cur.expectedEnd) showOverdue();
    }, 1000);
  }
  const now = new Date();
  if (!shownMonth) shownMonth = { y: now.getFullYear(), m: now.getMonth() };
  const { y, m } = shownMonth;
  const go = (yy, mm) => { const d = new Date(yy, mm, 1); shownMonth = { y: d.getFullYear(), m: d.getMonth() }; update(x => x); };
  const setRange = r => { range = r; update(x => x); };
  // First month of the range: the year's January, or (range - 1) months before the shown month.
  const from = range === 12 ? new Date(y, 0, 1) : new Date(y, m - range + 1, 1);
  const to = new Date(from.getFullYear(), from.getMonth() + range - 1, 1);
  const stats = rangeStats(s.sessions, from.getFullYear(), from.getMonth(), range);
  const byDay = sessionsByDay(s.sessions);
  const todayKey = localDayKey(now);
  const step = range === 12 ? 12 : range;
  const title = range === 1 ? from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : range === 12 ? String(from.getFullYear())
    : `${from.toLocaleDateString(undefined, { month: 'short', ...(from.getFullYear() !== to.getFullYear() ? { year: 'numeric' } : {}) })} – ${to.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
  const label = range === 1 ? 'this month' : range === 12 ? 'this year' : 'in these months';

  root.append(
    h('button.link', { onclick: () => { view = 'main'; update(x => x); } }, '‹ Gym'),
    h('div.seg', {}, [[1, 'Month'], [3, '3 months'], [6, '6 months'], [12, 'Year']].map(([r, t]) =>
      h('button', { className: range === r ? 'on' : '', onclick: () => setRange(r) }, t))),
    h('div.row.between', {},
      h('button.icon', { onclick: () => go(y, m - step), 'aria-label': 'Earlier' }, '‹'),
      h('button.link', { onclick: () => go(now.getFullYear(), now.getMonth()) }, h('h2', {}, title)),
      h('button.icon', { onclick: () => go(y, m + step), 'aria-label': 'Later' }, '›')),
    h('p.muted.small', { style: { textAlign: 'center', margin: '2px 0 12px' } },
      stats.count ? `${stats.count} session${stats.count > 1 ? 's' : ''} ${label} · average ${fmtDuration(stats.avgMinutes * 60e3)}` : `No sessions ${label}`),
    range === 1 ? monthGrid(y, m, byDay, todayKey) : streamGrid(from, new Date(to.getFullYear(), to.getMonth() + 1, 0), byDay, todayKey, range),
    h('button.link', { style: { marginTop: '18px' }, onclick: () => openSheet('Split days', splitsEditor(getState())) }, 'Edit split days'));
}

function monthGrid(y, m, byDay, todayKey) {
  const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(y, m + 1, 0).getDate();
  const cells = [];
  for (const d of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) cells.push(h('div.dow', {}, d));
  for (let i = 0; i < lead; i++) cells.push(h('div.day.empty'));
  for (let d = 1; d <= days; d++) {
    const key = localDayKey(new Date(y, m, d));
    const went = byDay.has(key);
    cells.push(h('button', {
      className: `day${went ? ' went' : ''}${key === todayKey ? ' today' : ''}`,
      onclick: () => showDay(key),
      'aria-label': went ? `${d}: gym` : String(d),
    }, String(d)));
  }
  return h('div.cal', {}, cells);
}

// 3 / 6 / 12 month views: one continuous grid, a row per week (Mon–Sun), days running on
// across month ends. The month's short name sits beside the week where it starts.
function streamGrid(from, last, byDay, todayKey, range) {
  const cur = new Date(from); cur.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));
  const cells = [h('div'), ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => h('div.dow', {}, d))];
  while (cur <= last) {
    let label = '';
    const row = [];
    for (let i = 0; i < 7; i++) {
      const inRange = cur >= from && cur <= last;
      if (inRange && (cur.getDate() === 1 || +cur === +from)) label = cur.toLocaleDateString(undefined, { month: 'short' });
      if (!inRange) row.push(h('span.d.empty'));
      else {
        const key = localDayKey(cur);
        const went = byDay.has(key);
        row.push(h('button', {
          className: `d${went ? ' went' : ''}${key === todayKey ? ' today' : ''}`,
          onclick: () => showDay(key), 'aria-label': `${cur.getDate()}${went ? ': gym' : ''}`,
        }));
      }
      cur.setDate(cur.getDate() + 1);
    }
    cells.push(h('div.mlabel', {}, label), ...row);
  }
  return h(`div.stream.r${range}`, {}, cells);
}

function showDay(key) {
  const [Y, M, D] = key.split('-').map(Number);
  openSheet(fmtDay(new Date(Y, M - 1, D)), close => {
    const list = sessionsByDay(getState().sessions).get(key) || [];
    return h('div', {},
      list.length ? list.map(x => h('div.card', {},
        h('div.row.between', {}, h('strong', {}, x.splitName || 'Workout'), h('span.muted', {}, fmtDuration(+new Date(x.end) - +new Date(x.start)))),
        h('div.muted.small', {}, `${fmtTime(x.start)}–${fmtTime(x.end)}`),
        x.note ? h('div', { style: { marginTop: '4px' } }, x.note) : null,
        h('div.row', { style: { marginTop: '6px' } },
          h('button.link', { onclick: () => { close(); editSession(x); } }, 'Edit'),
          h('button.link', { onclick: () => { if (confirm('Delete this session?')) { close(); update(s => deleteSession(s, x.id)); } } }, 'Delete'))))
        : h('p.muted', {}, 'No gym this day.'),
      h('button.btn.block', { onclick: () => { close(); editSession(null, new Date(Y, M - 1, D, 18)); } }, '+ Add a session for this day'));
  });
}

function editSession(sess, day) {
  const s = getState();
  const start = sess ? new Date(sess.start) : day;
  const end = sess ? new Date(sess.end) : new Date(+day + 60 * 60e3);
  const split = h('select', {},
    h('option', { value: '', selected: !sess?.splitId }, sess?.splitName && !s.splits.some(sp => sp.id === sess.splitId) ? `${sess.splitName} (deleted)` : '—'),
    s.splits.map(sp => h('option', { value: sp.id, selected: sess?.splitId === sp.id }, sp.name)));
  const a = h('input', { type: 'datetime-local', value: toLocalInput(start) });
  const b = h('input', { type: 'datetime-local', value: toLocalInput(end) });
  const note = h('input', { value: sess?.note || '', maxLength: 120, placeholder: 'Short description' });
  openSheet(sess ? 'Edit session' : 'Add session', close => h('div', {},
    h('label', {}, 'Split day'), split,
    h('label', {}, 'Start'), a,
    h('label', {}, 'End'), b,
    h('label', {}, 'Description'), note,
    h('button.btn.primary.block', {
      style: { marginTop: '16px' },
      onclick: () => {
        if (!a.value || !b.value || new Date(b.value) <= new Date(a.value)) { toast('End must be after start'); return; }
        const patch = { start: fromLocalInput(a.value), end: fromLocalInput(b.value), note: note.value.trim() };
        close();
        if (sess) update(x => updateSession(x, sess.id, { ...patch, ...(split.value ? { splitId: split.value } : {}) }));
        else update(x => addManualSession(x, { ...patch, splitId: split.value || null }));
      },
    }, 'Save')));
}
