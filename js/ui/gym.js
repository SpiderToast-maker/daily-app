import { getState, update } from '../app.js';
import {
  startSession, extendSession, stopSession, setActiveNote, elapsedMs, isOverdue, sessionsByDay, monthStats,
  shortcutUrl, buildIcs, localDayKey, updateSession, deleteSession, addManualSession,
} from '../lib/gym.js';
import { h, openSheet, toast, fmtTime, fmtDuration, fmtClock, fmtDay, toLocalInput, fromLocalInput } from './dom.js';
import { splitsEditor } from './settings.js';

const DURATIONS = [45, 60, 75, 90];
let shownMonth = null;          // {y, m} of the history calendar
let ticker = null;
let overdueSheet = null;
let dismissedFor = null;        // expectedEnd value the user already answered for

export function render(root) {
  clearInterval(ticker);
  const s = getState();
  root.append(h('h1', {}, 'Gym'));
  if (s.activeSession) renderRunning(root, s);
  else root.append(h('button.btn.primary.block.big', { onclick: startFlow }, 'Start session'));
  renderHistory(root, s);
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

// ---------- start ----------
function startFlow() {
  const s = getState();
  const sheet = openSheet('Which day?', close => {
    const box = h('div');
    const pickSplit = sp => {
      box.replaceChildren(
        h('p.muted', {}, `${sp.name}. How long will you be there?`),
        h('div.chips', {},
          DURATIONS.map(m => h('button.chip', { onclick: () => go(m) }, `${m} min`)),
          h('button.chip', { onclick: () => { const m = askMinutes('How many minutes?', 120); if (m) go(m); } }, 'Other…')));
    };
    const go = minutes => {
      close();
      update(x => startSession(x, sp_.id, minutes, new Date()));
      dismissedFor = null;
      armReminder(getState().activeSession);
    };
    let sp_ = null;
    box.append(h('div.chips', {}, s.splits.map(sp => h('button.chip', { onclick: () => { sp_ = sp; pickSplit(sp); } }, sp.name))));
    if (!s.splits.length) box.append(h('p.muted', {}, 'No split days yet. Add them in Settings.'));
    return box;
  });
  return sheet;
}

function askMinutes(question, dflt) {
  const v = prompt(question, String(dflt));
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n <= 600 ? n : null;
}

// ---------- running ----------
function renderRunning(root, s) {
  const a = s.activeSession;
  const clock = h('div.timer', {}, fmtClock(elapsedMs(a, new Date())));
  const sub = h('p.muted', { style: { textAlign: 'center', margin: '0 0 12px' } });
  const paint = () => {
    const cur = getState().activeSession;
    if (!cur) return;
    const now = new Date();
    clock.textContent = fmtClock(elapsedMs(cur, now));
    const over = isOverdue(cur, now);
    clock.classList.toggle('over', over);
    sub.textContent = `${cur.splitName} · started ${fmtTime(cur.startedAt)} · ${over ? 'expected end was' : 'expected end'} ${fmtTime(cur.expectedEnd)}`;
    if (over && !overdueSheet && dismissedFor !== cur.expectedEnd) showOverdue();
  };
  root.append(h('div.card', {},
    clock, sub,
    h('input', {
      placeholder: 'Short description (optional), e.g. heavy bench, short on time',
      value: a.note, maxLength: 120,
      oninput: e => update(x => setActiveNote(x, e.target.value.trim()), { render: false }),
    }),
    h('div.row', { style: { marginTop: '10px' } },
      h('button.btn.primary.grow', { onclick: () => showStop() }, 'Stop'),
      h('button.btn.grow', { onclick: () => showExtend() }, 'More time')),
    h('button.link', { onclick: () => armReminder(getState().activeSession) }, 'Set the reminder again')));
  paint();
  ticker = setInterval(paint, 1000);
}

function stopWith(mode) {
  update(x => stopSession(x, mode, new Date()));
  dismissedFor = null;
  toast('Session saved');
}

function stopButtons(close) {
  const a = getState().activeSession;
  const at = h('input', { type: 'time', value: fmtTime(a.expectedEnd), style: { width: 'auto' } });
  return [
    h('button.btn.primary.block', { onclick: () => { close(); stopWith('now'); } }, `Done, stop now (${fmtTime(new Date())})`),
    isOverdue(a, new Date()) ? h('button.btn.block', { onclick: () => { close(); stopWith('expected'); } }, `I left at ${fmtTime(a.expectedEnd)}`) : null,
    h('div.row', {}, h('span.grow', {}, 'I left at'), at,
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

// ---------- history ----------
function renderHistory(root, s) {
  const now = new Date();
  if (!shownMonth) shownMonth = { y: now.getFullYear(), m: now.getMonth() };
  const { y, m } = shownMonth;
  const stats = monthStats(s.sessions, y, m);
  const byDay = sessionsByDay(s.sessions);
  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(y, m + 1, 0).getDate();
  const todayKey = localDayKey(now);

  const cells = [];
  for (const d of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) cells.push(h('div.dow', {}, d));
  for (let i = 0; i < lead; i++) cells.push(h('div.day.empty'));
  for (let d = 1; d <= days; d++) {
    const key = localDayKey(new Date(y, m, d));
    const list = byDay.get(key) || [];
    cells.push(h('button.day', {
      className: `day${list.length ? ' went' : ''}${key === todayKey ? ' today' : ''}`,
      onclick: () => showDay(key),
    }, String(d), list.length ? h('span.dot') : null, list.length ? h('span.tag', {}, list.map(x => x.splitName).join(' + ')) : null));
  }

  root.append(
    h('div.row.between', { style: { marginTop: '18px' } },
      h('button.icon', { onclick: () => { shownMonth = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }; rerender(); }, 'aria-label': 'Previous month' }, '‹'),
      h('h2', {}, first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
      h('button.icon', { onclick: () => { shownMonth = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }; rerender(); }, 'aria-label': 'Next month' }, '›')),
    h('p.muted.small', { style: { textAlign: 'center', margin: '2px 0 8px' } },
      stats.count ? `${stats.count} session${stats.count > 1 ? 's' : ''} · average ${fmtDuration(stats.avgMinutes * 60e3)}` : 'No sessions this month'),
    h('div.cal', {}, cells),
    h('button.link', { style: { marginTop: '14px' }, onclick: () => openSheet('Split days', splitsEditor(getState())) }, 'Edit split days'));
}

const rerender = () => update(x => x);

function showDay(key) {
  const [Y, M, D] = key.split('-').map(Number);
  openSheet(fmtDay(new Date(Y, M - 1, D)), close => {
    const list = sessionsByDay(getState().sessions).get(key) || [];
    return h('div', {},
      list.length ? list.map(x => h('div.card', {},
        h('div.row.between', {}, h('strong', {}, x.splitName || '—'), h('span.muted', {}, fmtDuration(+new Date(x.end) - +new Date(x.start)))),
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
  const split = h('select', {}, s.splits.map(sp => h('option', { value: sp.id, selected: sess?.splitId === sp.id }, sp.name)));
  if (sess && !s.splits.some(sp => sp.id === sess.splitId)) split.prepend(h('option', { value: '', selected: true }, `${sess.splitName} (deleted)`));
  const a = h('input', { type: 'datetime-local', value: toLocalInput(start) });
  const b = h('input', { type: 'datetime-local', value: toLocalInput(end) });
  const note = h('input', { value: sess?.note || '', maxLength: 120, placeholder: 'Short description' });
  openSheet(sess ? 'Edit session' : 'Add session', close => h('div', {},
    h('label', {}, 'Split day'), split,
    h('label', {}, 'Start'), a,
    h('label', {}, 'End'), b,
    h('label', {}, 'Description'), note,
    h('button.btn.primary.block', {
      style: { marginTop: '14px' },
      onclick: () => {
        if (!a.value || !b.value || new Date(b.value) <= new Date(a.value)) { toast('End must be after start'); return; }
        const patch = { start: fromLocalInput(a.value), end: fromLocalInput(b.value), note: note.value.trim() };
        close();
        if (sess) update(x => updateSession(x, sess.id, { ...patch, ...(split.value ? { splitId: split.value } : {}) }));
        else update(x => addManualSession(x, { ...patch, splitId: split.value }));
      },
    }, 'Save')));
}
