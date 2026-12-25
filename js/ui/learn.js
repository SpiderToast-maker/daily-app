import { getState, update } from '../app.js';
import {
  weekRange, currentWeekId, pushBack, progress, toggleTask, addCourse, addWeek, editWeek, deleteWeek,
  addTask, editTask, deleteTask, moveTask, setStartDate, todayLocal, nextWeekId,
  weekStatus, tasksBehind, nextTask, weekIndex,
} from '../lib/courses.js';
import { courseHue } from '../lib/layout.js';
import { h, openSheet, toast } from './dom.js';

let openCourseId = null;
let openWeeks = null;      // Set of week ids the user has open on this course page
let scrollPending = false; // scroll to the current week once, when the course is entered

const fmtRange = r => {
  const f = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
  return `${f(r.start)} – ${f(r.end)}`;
};
const updateCourse = (id, fn) => update(s => ({ ...s, courses: s.courses.map(c => (c.id === id ? fn(c) : c)) }));

const tone = c => ({ '--h': String(courseHue(c.name)) });
const pct = p => (p.total ? Math.round((100 * p.done) / p.total) : 0);
const openCourse = id => { openCourseId = id; openWeeks = null; scrollPending = true; update(x => x); window.scrollTo(0, 0); };

// A progress ring with the percentage in the middle.
function ring(value, size = 56) {
  const NS = 'http://www.w3.org/2000/svg';
  const r = 22, len = 2 * Math.PI * r;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 56 56'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<circle cx="28" cy="28" r="${r}" fill="none" stroke="rgba(245,245,245,.12)" stroke-width="5"/>`
    + `<circle cx="28" cy="28" r="${r}" fill="none" stroke="hsl(var(--h) 75% 66%)" stroke-width="5" stroke-linecap="round"`
    + ` stroke-dasharray="${(len * value) / 100} ${len}" transform="rotate(-90 28 28)"/>`;
  return h('div.ring', { style: { width: `${size}px`, height: `${size}px` } }, svg, h('span', {}, `${value}%`));
}

export function render(root) {
  const s = getState();
  const course = s.courses.find(c => c.id === openCourseId);
  if (course) renderCourse(root, course); else renderList(root, s);
}

function renderList(root, s) {
  const today = todayLocal();
  let leftThisWeek = 0;
  for (const c of s.courses) { const w = c.weeks.find(x => x.id === currentWeekId(c, today)); if (w) leftThisWeek += w.tasks.filter(t => !t.done).length; }
  root.append(h('h1', {}, 'Learn'));
  if (s.courses.length) root.append(h('p.muted.small.learn-sum', {}, leftThisWeek ? `${leftThisWeek} task${leftThisWeek > 1 ? 's' : ''} left this week` : 'Nothing left this week'));

  for (const c of s.courses) {
    const p = progress(c);
    const cw = c.weeks.find(w => w.id === currentWeekId(c, today));
    const nw = cw ? null : c.weeks.find(w => w.id === nextWeekId(c, today));
    const behind = tasksBehind(c, today);
    const nx = nextTask(c, today);
    const wkDone = cw ? cw.tasks.filter(t => t.done).length : 0;
    const card = h('div.ccard', { style: tone(c) },
      h('button.ccard-main', { onclick: () => openCourse(c.id) },
        ring(pct(p)),
        h('div.grow', {},
          h('div.cname', {}, c.name),
          h('div.small.muted', {}, cw ? `${cw.label} · ${cw.title}` : nw ? `Starts ${fmtRange(weekRange(c, nw)).split(' – ')[0]} · ${nw.title}` : p.total && p.done === p.total ? 'Plan finished' : 'Between weeks'),
          h('div.cmeta', {},
            cw ? h('span.pill-s', {}, `This week ${wkDone}/${cw.tasks.length}`) : null,
            behind ? h('span.pill-s.warnp', {}, `${behind} behind`) : null,
            h('span.small.muted', {}, `${p.done}/${p.total} tasks`))),
        h('span.chev', {}, '›')),
      // Tick the next task without opening the course.
      nx ? h('div.upnext', {},
        h('input', {
          type: 'checkbox', 'aria-label': `Done: ${nx.task.text}`,
          onchange: () => { updateCourse(c.id, x => toggleTask(x, nx.week.id, nx.task.id)); toast('Nice, done'); },
        }),
        h('div.grow', {}, h('div.small.muted', {}, `Up next · ${nx.week.label}`), h('div.txt', {}, nx.task.text))) : null);
    root.append(card);
  }
  if (!s.courses.length) root.append(h('div.empty-day', {}, h('div.big', {}, 'No courses yet'), h('div.small.muted', {}, 'Add a course and plan it week by week.')));
  root.append(h('button.btn.block', {
    onclick: () => {
      const name = prompt('Course name');
      if (!name?.trim()) return;
      const c = addCourse(name.trim(), todayLocal());
      update(x => ({ ...x, courses: [...x.courses, c] }));
    },
  }, '+ Course'));
}

function courseMenu(c) {
  openSheet(c.name, close => {
    const start = h('input', { type: 'date', value: c.startDate });
    return h('div', {},
      h('label', {}, 'Plan starts on'), start,
      h('button.btn.primary.block', { style: { marginTop: '10px' }, onclick: () => { if (start.value) { close(); updateCourse(c.id, x => setStartDate(x, start.value)); toast('Start date saved'); } } }, 'Save start date'),
      h('button.btn.block', { onclick: () => { if (confirm('Move the whole plan one week later?')) { close(); updateCourse(c.id, x => pushBack(x, 1)); toast('Plan moved one week later'); } } }, 'Push the plan back a week'),
      h('button.btn.block', { onclick: () => { close(); editNotes(c); } }, c.notes ? 'Edit notes & rules' : 'Add notes & rules'),
      h('button.btn.block', { onclick: () => { const t = prompt('Week title'); if (t?.trim()) { close(); updateCourse(c.id, x => addWeek(x, t.trim())); } } }, '+ Add a week'),
      h('button.btn.block.danger', {
        onclick: () => {
          if (!confirm(`Delete the whole course "${c.name}"?`)) return;
          close(); openCourseId = null;
          update(s => ({ ...s, courses: s.courses.filter(x => x.id !== c.id) }));
        },
      }, 'Delete course'));
  });
}

function renderCourse(root, c) {
  const today = todayLocal();
  const cur = currentWeekId(c, today);
  if (!openWeeks) openWeeks = new Set(cur ? [cur] : []);
  const p = progress(c);
  const behind = tasksBehind(c, today);
  const sorted = [...c.weeks].sort((a, b) => a.offsetWeeks - b.offsetWeeks);
  const curW = c.weeks.find(w => w.id === cur);
  const nw = curW ? null : c.weeks.find(w => w.id === nextWeekId(c, today));
  const dets = new Map();
  const jump = id => { openWeeks.add(id); const d = dets.get(id); if (d) { d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' }); } };

  root.append(h('div.course', { style: tone(c) },
    h('div.row.between', {},
      h('button.link', { onclick: () => { openCourseId = null; update(x => x); } }, '‹ Courses'),
      h('button.icon.more', { onclick: () => courseMenu(c), 'aria-label': 'Course options' }, '⋯')),
    h('div.chead', {},
      ring(pct(p), 72),
      h('div.grow', {},
        h('h1', {}, c.name),
        h('div.small.muted', {},
          curW ? `Week ${weekIndex(c, cur)} of ${sorted.length} · ${fmtRange(weekRange(c, curW))}`
            : nw ? `Starts ${fmtRange(weekRange(c, nw)).split(' – ')[0]}` : `${sorted.length} weeks · ${p.done}/${p.total} tasks`))),
    behind ? h('button.behind', { onclick: () => { const w = sorted.find(x => weekStatus(c, x, today) === 'behind'); if (w) jump(w.id); } },
      h('strong', {}, `${behind} task${behind > 1 ? 's' : ''} left from earlier weeks`),
      h('span.small', {}, 'Catch up, or push the plan back a week from ⋯')) : null,
    // Every week as a small tile: tap to jump to it.
    h('div.wstrip', {}, sorted.map(w => h('button', {
      className: `wtile ${weekStatus(c, w, today)}${w.id === cur ? ' cur' : ''}`, onclick: () => jump(w.id), 'aria-label': `${w.label}: ${w.title}`,
    }, w.label))),
    c.notes ? h('details.card.rules', {}, h('summary', {}, 'Notes & rules'), h('p.notes', {}, c.notes)) : null));

  let phase = null;
  for (const w of c.weeks) {
    if (w.phase && w.phase !== phase) { phase = w.phase; root.append(h('div.phase', {}, phase)); }
    const done = w.tasks.filter(t => t.done).length;
    const st = weekStatus(c, w, today);
    const det = h('details', { className: `wk ${st}${w.id === cur ? ' now' : ''}`, style: tone(c), open: openWeeks.has(w.id), ontoggle: e => { if (e.target.open) openWeeks.add(w.id); else openWeeks.delete(w.id); } },
      h('summary', {},
        h('span.lbl', {}, st === 'done' && w.id !== cur ? '✓' : w.label),
        h('span.grow', {},
          h('div.wtitle', {}, w.title),
          h('div.small.muted', {}, fmtRange(weekRange(c, w)), w.id === cur ? ' · this week' : st === 'behind' ? ' · behind' : ''),
          w.tasks.length ? h('div.wbar', {}, h('div', { style: { width: `${(100 * done) / w.tasks.length}%` } })) : null),
        h('span.small.muted', {}, `${done}/${w.tasks.length}`)),
      w.warning ? h('div.warn', {}, w.warning) : null,
      w.tasks.map((t, i) => taskRow(c, w, t, i)),
      h('div.row', { style: { padding: '6px 16px 12px' } },
        h('button.link.small', { onclick: () => editTaskSheet(c, w, null) }, '+ Task'),
        h('span.grow'),
        h('button.link.small', { onclick: () => editWeekSheet(c, w) }, 'Edit week')));
    dets.set(w.id, det);
    root.append(det);
    if (w.id === cur && scrollPending) { scrollPending = false; requestAnimationFrame(() => det.scrollIntoView({ block: 'start' })); }
  }
  root.append(h('button.btn.block', { style: { marginTop: '14px' }, onclick: () => { const t = prompt('Week title'); if (t?.trim()) updateCourse(c.id, x => addWeek(x, t.trim())); } }, '+ Week'));
}

function taskRow(c, w, t) {
  const ref = t.ref
    ? (/^https?:\/\//.test(t.ref) ? h('a.small.ref', { href: t.ref, target: '_blank', rel: 'noopener' }, t.ref.replace(/^https?:\/\//, '')) : h('div.mono.muted.ref', {}, t.ref))
    : null;
  return h('div', { className: `task${t.done ? ' done' : ''}` },
    h('input', { type: 'checkbox', checked: t.done, 'aria-label': t.text, onchange: () => updateCourse(c.id, x => toggleTask(x, w.id, t.id)) }),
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
  ));
}

function editNotes(c) {
  const ta = h('textarea', { value: c.notes || '', style: { minHeight: '260px' } });
  openSheet('Course notes', close => h('div', {}, ta,
    h('button.btn.primary.block', { style: { marginTop: '10px' }, onclick: () => { close(); updateCourse(c.id, x => ({ ...x, notes: ta.value })); } }, 'Save')));
}
