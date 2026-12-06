import { getState, update } from '../app.js';
import {
  weekRange, currentWeekId, pushBack, progress, toggleTask, addCourse, addWeek, editWeek, deleteWeek,
  addTask, editTask, deleteTask, moveTask, setStartDate, todayLocal, nextWeekId,
} from '../lib/courses.js';
import { h, openSheet, toast } from './dom.js';

let openCourseId = null;
let openWeeks = null;      // Set of week ids the user has open on this course page
let scrollPending = false; // scroll to the current week once, when the course is entered

const fmtRange = r => {
  const f = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
  return `${f(r.start)} – ${f(r.end)}`;
};
const updateCourse = (id, fn) => update(s => ({ ...s, courses: s.courses.map(c => (c.id === id ? fn(c) : c)) }));

export function render(root) {
  const s = getState();
  const course = s.courses.find(c => c.id === openCourseId);
  if (course) renderCourse(root, course); else renderList(root, s);
}

function renderList(root, s) {
  root.append(h('h1', {}, 'Learn'));
  for (const c of s.courses) {
    const p = progress(c);
    const cw = c.weeks.find(w => w.id === currentWeekId(c, todayLocal()));
    const nw = cw ? null : c.weeks.find(w => w.id === nextWeekId(c, todayLocal()));
    root.append(h('button.card', { style: { display: 'block', width: '100%', textAlign: 'left' }, onclick: () => { openCourseId = c.id; openWeeks = null; scrollPending = true; update(x => x); window.scrollTo(0, 0); } },
      h('div.row.between', {}, h('strong', {}, c.name), h('span.muted.small', {}, `${p.done}/${p.total}`)),
      h('div.small.muted', {}, cw ? `Now: ${cw.label} · ${cw.title}` : nw ? `Next: ${nw.label} · ${nw.title}, from ${fmtRange(weekRange(c, nw)).split(' – ')[0]}` : 'Plan finished'),
      h('div.progress', {}, h('div', { style: { width: `${p.total ? (100 * p.done) / p.total : 0}%` } }))));
  }
  if (!s.courses.length) root.append(h('p.muted', {}, 'No courses yet.'));
  root.append(h('button.btn.block', {
    onclick: () => {
      const name = prompt('Course name');
      if (!name?.trim()) return;
      const c = addCourse(name.trim(), todayLocal());
      update(x => ({ ...x, courses: [...x.courses, c] }));
    },
  }, '+ Course'));
}

function renderCourse(root, c) {
  const cur = currentWeekId(c, todayLocal());
  if (!openWeeks) openWeeks = new Set(cur ? [cur] : []);
  const start = h('input', { type: 'date', value: c.startDate, style: { width: 'auto' }, onchange: e => e.target.value && updateCourse(c.id, x => setStartDate(x, e.target.value)) });
  root.append(
    h('button.link', { onclick: () => { openCourseId = null; update(x => x); } }, '‹ Courses'),
    h('h1', {}, c.name),
    h('div.row', { style: { flexWrap: 'wrap' } },
      h('span.muted.small', {}, 'Starts'), start,
      h('button.btn', { onclick: () => { if (confirm('Move the whole plan one week later?')) { updateCourse(c.id, x => pushBack(x, 1)); toast('Plan moved one week later'); } } }, 'Push back a week')),
    ...(c.notes ? [h('details.card', {}, h('summary', {}, 'Notes & rules'), h('p.notes', {}, c.notes))] : []));

  let phase = null;
  for (const w of c.weeks) {
    if (w.phase && w.phase !== phase) { phase = w.phase; root.append(h('div.phase', {}, phase)); }
    const done = w.tasks.filter(t => t.done).length;
    const det = h('details', { className: `wk${w.id === cur ? ' now' : ''}`, open: openWeeks.has(w.id), ontoggle: e => { if (e.target.open) openWeeks.add(w.id); else openWeeks.delete(w.id); } },
      h('summary', {},
        h('span.lbl', {}, w.label),
        h('span.grow', {}, h('div', {}, w.title), h('div.small.muted', {}, fmtRange(weekRange(c, w)), w.id === cur ? ' · this week' : '')),
        h('span.small.muted', {}, `${done}/${w.tasks.length}`)),
      w.warning ? h('div.warn', {}, w.warning) : null,
      w.tasks.map((t, i) => taskRow(c, w, t, i)),
      h('div.row', { style: { padding: '6px 14px 10px' } },
        h('button.link', { onclick: () => editTaskSheet(c, w, null) }, '+ Task'),
        h('span.grow'),
        h('button.link', { onclick: () => editWeekSheet(c, w) }, 'Edit week')));
    root.append(det);
    if (w.id === cur && scrollPending) { scrollPending = false; requestAnimationFrame(() => det.scrollIntoView({ block: 'start' })); }
  }
  root.append(h('button.btn.block', { onclick: () => { const t = prompt('Week title'); if (t?.trim()) updateCourse(c.id, x => addWeek(x, t.trim())); } }, '+ Week'),
    h('button.btn.block', { onclick: () => editNotes(c) }, 'Edit notes'));
}

function taskRow(c, w, t) {
  const ref = t.ref
    ? (/^https?:\/\//.test(t.ref) ? h('a.small', { href: t.ref, target: '_blank', rel: 'noopener' }, t.ref.replace(/^https?:\/\//, '')) : h('div.mono.muted', {}, t.ref))
    : null;
  return h('div', { className: `task${t.done ? ' done' : ''}` },
    h('input', { type: 'checkbox', checked: t.done, onchange: () => updateCourse(c.id, x => toggleTask(x, w.id, t.id)) }),
    h('div.grow', {},
      h('div.txt', {}, t.text),
      t.hint ? h('div.small.muted', {}, t.hint) : null,
      ref),
    h('button.icon', { onclick: () => editTaskSheet(c, w, t), 'aria-label': 'Edit task' }, '✎'));
}

function editTaskSheet(c, w, t) {
  const text = h('input', { value: t?.text || '', placeholder: 'Task' });
  const hint = h('input', { value: t?.hint || '', placeholder: 'Hint (optional)' });
  const ref = h('input', { value: t?.ref || '', placeholder: 'Link or file (optional)' });
  openSheet(t ? 'Edit task' : 'New task', close => h('div', {},
    text, h('label', {}, 'Hint'), hint, h('label', {}, 'Link or file'), ref,
    h('button.btn.primary.block', {
      style: { marginTop: '14px' },
      onclick: () => {
        if (!text.value.trim()) return;
        const v = { text: text.value.trim(), hint: hint.value.trim() || undefined, ref: ref.value.trim() || undefined };
        close();
        updateCourse(c.id, x => (t ? editTask(x, w.id, t.id, v) : addTask(x, w.id, v)));
      },
    }, 'Save'),
    t ? h('div.row', {},
      h('button.btn.grow', { onclick: () => { close(); updateCourse(c.id, x => moveTask(x, w.id, t.id, -1)); } }, '↑ Up'),
      h('button.btn.grow', { onclick: () => { close(); updateCourse(c.id, x => moveTask(x, w.id, t.id, 1)); } }, '↓ Down'),
      h('button.btn.grow.danger', { onclick: () => { if (confirm('Delete this task?')) { close(); updateCourse(c.id, x => deleteTask(x, w.id, t.id)); } } }, 'Delete')) : null));
}

function editWeekSheet(c, w) {
  const title = h('input', { value: w.title });
  const warning = h('input', { value: w.warning || '', placeholder: 'Warning note (optional)' });
  openSheet(`Edit ${w.label}`, close => h('div', {},
    h('label', {}, 'Title'), title, h('label', {}, 'Warning'), warning,
    h('button.btn.primary.block', { style: { marginTop: '14px' }, onclick: () => { close(); updateCourse(c.id, x => editWeek(x, w.id, { title: title.value.trim() || w.title, warning: warning.value.trim() || undefined })); } }, 'Save'),
    h('button.btn.block.danger', { onclick: () => { if (confirm(`Delete ${w.label} and its tasks?`)) { close(); updateCourse(c.id, x => deleteWeek(x, w.id)); } } }, 'Delete week'),
    h('button.btn.block.danger', {
      onclick: () => {
        if (!confirm(`Delete the whole course "${c.name}"?`)) return;
        close(); openCourseId = null;
        update(s => ({ ...s, courses: s.courses.filter(x => x.id !== c.id) }));
      },
    }, 'Delete course')));
}

function editNotes(c) {
  const ta = h('textarea', { value: c.notes || '', style: { minHeight: '260px' } });
  openSheet('Course notes', close => h('div', {}, ta,
    h('button.btn.primary.block', { style: { marginTop: '10px' }, onclick: () => { close(); updateCourse(c.id, x => ({ ...x, notes: ta.value })); } }, 'Save')));
}
