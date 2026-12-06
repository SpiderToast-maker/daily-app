import { getState, update } from '../app.js';
import { parseIcs, mergeImported, expandWeekly } from '../lib/ics.js';
import { uid } from '../lib/store.js';
import { localDayKey } from '../lib/gym.js';
import { h, openSheet, toast, pickFile, fmtTime, fmtDay, pad } from './dom.js';

let mode = 'agenda';           // 'agenda' | 'week'
let weekStart = null;          // Monday (local) of the shown week

const startOfWeek = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const visible = s => s.events.filter(e => !e.hidden);

export function render(root) {
  const s = getState();
  root.append(
    h('h1', {}, 'Schedule'),
    h('div.row', {},
      h('button.btn.grow', { onclick: importTimeEdit }, 'Import TimeEdit (.ics)'),
      h('button.btn.primary', { onclick: () => editEvent(null) }, '+ Event')),
    h('div.seg', {},
      h('button', { className: mode === 'agenda' ? 'on' : '', onclick: () => { mode = 'agenda'; update(x => x); } }, 'List'),
      h('button', { className: mode === 'week' ? 'on' : '', onclick: () => { mode = 'week'; update(x => x); } }, 'Week')));
  if (mode === 'agenda') renderAgenda(root, s); else renderWeek(root, s);
  if (!s.events.some(e => e.source === 'timeedit')) {
    root.append(h('p.small.muted', {},
      'To get your uni timetable: open TimeEdit → find your schedule → Download / Subscribe → choose the .ics (iCalendar) file → save it to Files. Then tap "Import TimeEdit". Import again any time to update it; your own events stay.'));
  }
}

async function importTimeEdit() {
  const text = await pickFile('.ics,text/calendar');
  if (!text) return;
  const parsed = parseIcs(text);
  if (!parsed.length) { toast('No events found in that file'); return; }
  const sorted = parsed.map(e => e.start).sort();
  update(x => ({ ...x, events: mergeImported(x.events, parsed) }));
  toast(`${parsed.length} events imported, ${fmtDay(sorted[0])} – ${fmtDay(sorted.at(-1))}`, 4000);
}

function eventRow(e) {
  return h('button', {
    className: `event ${e.source}`, onclick: () => showEvent(e),
  },
    h('span.time', {}, e.allDay ? 'All day' : `${fmtTime(e.start)}–${fmtTime(e.end)}`),
    h('span.grow', {}, h('div', {}, e.title), e.location ? h('div.small.muted', {}, e.location) : null));
}

function renderAgenda(root, s) {
  const todayKey = localDayKey(new Date());
  const groups = new Map();
  for (const e of visible(s).sort((a, b) => a.start.localeCompare(b.start))) {
    const k = localDayKey(e.start);
    if (k < todayKey && localDayKey(e.end) < todayKey) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  if (!groups.has(todayKey)) groups.set(todayKey, []);
  const keys = [...groups.keys()].sort().slice(0, 60);
  for (const k of keys) {
    const [y, m, d] = k.split('-').map(Number);
    root.append(h('h3', {}, k === todayKey ? `Today · ${fmtDay(new Date(y, m - 1, d))}` : fmtDay(new Date(y, m - 1, d))));
    const list = groups.get(k);
    root.append(...(list.length ? list.map(eventRow) : [h('p.muted.small', {}, 'Nothing planned.')]));
  }
}

function renderWeek(root, s) {
  if (!weekStart) weekStart = startOfWeek(new Date());
  const days = [...Array(7)].map((_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d; });
  const H0 = 8, H1 = 22, PX = 40;
  const todayKey = localDayKey(new Date());
  const grid = h('div.week');
  grid.append(h('div'));
  for (const d of days) grid.append(h('div.head', { className: `head${localDayKey(d) === todayKey ? ' today' : ''}` },
    d.toLocaleDateString(undefined, { weekday: 'narrow' }), h('br'), d.getDate()));
  const hours = h('div');
  for (let hr = H0; hr < H1; hr++) hours.append(h('div.hour', {}, `${hr}`));
  grid.append(hours);
  for (const d of days) {
    const col = h('div.col');
    for (let hr = H0; hr < H1; hr++) col.append(h('div.hour'));
    const key = localDayKey(d);
    for (const e of visible(s).filter(e => !e.allDay && localDayKey(e.start) === key)) {
      const st = new Date(e.start), en = new Date(e.end);
      const top = Math.max(0, (st.getHours() + st.getMinutes() / 60 - H0) * PX);
      const bottom = Math.min((H1 - H0) * PX, (en.getHours() + en.getMinutes() / 60 - H0) * PX);
      col.append(h('button', {
        className: `blk ${e.source}`, style: { top: `${top}px`, height: `${Math.max(16, bottom - top)}px` },
        onclick: () => showEvent(e),
      }, e.title));
    }
    grid.append(col);
  }
  const shift = n => { weekStart = new Date(weekStart); weekStart.setDate(weekStart.getDate() + 7 * n); update(x => x); };
  root.append(
    h('div.row.between', {},
      h('button.icon', { onclick: () => shift(-1), 'aria-label': 'Previous week' }, '‹'),
      h('button.link', { onclick: () => { weekStart = startOfWeek(new Date()); update(x => x); } },
        `${fmtDay(days[0])} – ${fmtDay(days[6])}`),
      h('button.icon', { onclick: () => shift(1), 'aria-label': 'Next week' }, '›')),
    grid);
  const allDay = visible(s).filter(e => e.allDay && days.some(d => localDayKey(d) === localDayKey(e.start)));
  if (allDay.length) root.append(h('h3', {}, 'All day'), ...allDay.map(eventRow));
}

function showEvent(e) {
  openSheet(e.title, close => h('div', {},
    h('p', {}, fmtDay(e.start), ' · ', e.allDay ? 'All day' : `${fmtTime(e.start)}–${fmtTime(e.end)}`),
    e.location ? h('p', {}, e.location) : null,
    e.notes ? h('p.notes.muted', {}, e.notes) : null,
    h('p.small.muted', {}, e.source === 'timeedit' ? (e.edited ? 'From TimeEdit, changed by you' : 'From TimeEdit') : 'Your event'),
    h('button.btn.block', { onclick: () => { close(); editEvent(e); } }, 'Edit'),
    h('button.btn.block.danger', {
      onclick: () => {
        if (e.source === 'timeedit') {
          if (!confirm('Delete this class from your schedule?')) return;
          close();
          // Kept as a hidden edit so the next TimeEdit import doesn't bring it back.
          update(x => ({ ...x, events: x.events.map(v => (v.id === e.id ? { ...v, hidden: true, edited: true, origStart: v.origStart || v.start } : v)) }));
          return;
        }
        const series = e.seriesId && getState().events.filter(v => v.seriesId === e.seriesId).length > 1;
        const all = series && confirm('Delete every week of this repeating event? (Cancel = only this one)');
        if (!series && !confirm('Delete this event?')) return;
        close();
        update(x => ({ ...x, events: x.events.filter(v => (all ? v.seriesId !== e.seriesId : v.id !== e.id)) }));
      },
    }, 'Delete')));
}

function editEvent(e) {
  const now = new Date();
  const start = e ? new Date(e.start) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
  const end = e ? new Date(e.end) : new Date(+start + 3600e3);
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const title = h('input', { value: e?.title || '', placeholder: 'Title' });
  const date = h('input', { type: 'date', value: ymd(start) });
  const t1 = h('input', { type: 'time', value: fmtTime(start) });
  const t2 = h('input', { type: 'time', value: fmtTime(end) });
  const loc = h('input', { value: e?.location || '', placeholder: 'Location (optional)' });
  const notes = h('textarea', { value: e?.notes || '', placeholder: 'Notes (optional)' });
  const until = h('input', { type: 'date' });
  openSheet(e ? 'Edit event' : 'New event', close => h('div', {},
    title,
    h('label', {}, 'Date'), date,
    e?.allDay ? null : h('div.row', {}, h('div.grow', {}, h('label', {}, 'Start'), t1), h('div.grow', {}, h('label', {}, 'End'), t2)),
    h('label', {}, 'Location'), loc,
    h('label', {}, 'Notes'), notes,
    e ? null : [h('label', {}, 'Repeat every week until (optional)'), until],
    h('button.btn.primary.block', {
      style: { marginTop: '14px' },
      onclick: () => {
        if (!title.value.trim() || !date.value || !t1.value || !t2.value) { toast('Fill in title, date and times'); return; }
        const [y, m, d] = date.value.split('-').map(Number);
        const at = t => { const [hh, mm] = t.split(':').map(Number); return new Date(y, m - 1, d, hh, mm); };
        const s0 = e?.allDay ? new Date(y, m - 1, d) : at(t1.value);
        const s1 = e?.allDay ? new Date(+s0 + (+end - +start)) : at(t2.value);
        if (s1 <= s0) { toast('End must be after start'); return; }
        const base = { title: title.value.trim(), location: loc.value.trim(), notes: notes.value.trim(), allDay: !!e?.allDay, start: s0.toISOString(), end: s1.toISOString() };
        close();
        if (e) {
          // A TimeEdit class you changed is marked edited, so a later import keeps your version.
          const mark = v => (v.source === 'timeedit' ? { edited: true, origStart: v.origStart || v.start } : {});
          update(x => ({ ...x, events: x.events.map(v => (v.id === e.id ? { ...v, ...base, ...mark(v) } : v)) }));
          return;
        }
        const seriesId = until.value ? uid() : undefined;
        const list = until.value ? expandWeekly(base, until.value) : [base];
        update(x => ({ ...x, events: [...x.events, ...list.map(v => ({ ...v, id: uid(), source: 'me', hidden: false, ...(seriesId ? { seriesId } : {}) }))] }));
      },
    }, 'Save')));
}
