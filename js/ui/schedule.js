// Schedule: TimeEdit classes and your own events. Day (a big timeline of one day), Week, and List.
import { getState, update } from '../app.js';
import { parseIcs, mergeImported, expandWeekly } from '../lib/ics.js';
import { uid } from '../lib/store.js';
import { localDayKey } from '../lib/gym.js';
import { dayPieces, allDayOn, layoutLanes, hourRange, eventHue, courseKey, COURSE_HUES, nowAndNext } from '../lib/layout.js';
import { h, openSheet, toast, pickFile, fmtTime, fmtDay, fmtDuration, pad } from './dom.js';

let mode = 'day';              // 'day' | 'week' | 'list'
let day = null;                // the day shown in Day view (local midnight)
let weekStart = null;          // Monday (local) of the shown week

const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfWeek = d => addDays(midnight(d), -((d.getDay() + 6) % 7));
const visible = s => s.events.filter(e => !e.hidden);
const tone = e => ({ '--h': String(eventHue(e.title, getState().settings.courseColors || {})) });
const hhmm = min => `${pad(Math.floor(min / 60) % 24)}:${pad(Math.round(min % 60))}`;
const until = ms => fmtDuration(ms).replace(' min', 'm').replace(' h ', 'h ');

// "Today", "Tomorrow", "Yesterday" or the weekday, then the date.
function dayName(d, now = new Date()) {
  const diff = Math.round((+midnight(d) - +midnight(now)) / 864e5);
  const date = d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const rel = { 0: 'Today', 1: 'Tomorrow', [-1]: 'Yesterday' }[diff];
  return rel ? `${rel} · ${d.toLocaleDateString(undefined, { weekday: 'long' })}, ${date}` : `${d.toLocaleDateString(undefined, { weekday: 'long' })}, ${date}`;
}

export function render(root) {
  const s = getState();
  const go = m => { mode = m; if (m === 'week' && day) weekStart = startOfWeek(day); update(x => x); };
  root.append(
    h('div.row.between', {},
      h('h1', {}, 'Schedule'),
      h('button.fab', { onclick: () => editEvent(null, mode === 'day' ? day : null), 'aria-label': 'New event' }, '+')),
    h('div.seg', {}, [['day', 'Day'], ['week', 'Week'], ['list', 'List']].map(([m, t]) =>
      h('button', { className: mode === m ? 'on' : '', onclick: () => go(m) }, t))));
  if (mode === 'day') renderDay(root, s);
  else if (mode === 'week') renderWeek(root, s);
  else renderList(root, s);
  renderImport(root, s);
}

function renderImport(root, s) {
  const n = s.events.filter(e => e.source === 'timeedit' && !e.hidden).length;
  if (!n) {
    root.append(h('div.card.import', {},
      h('strong', {}, 'Add your uni timetable'),
      h('ol.small.muted', {},
        h('li', {}, 'Open TimeEdit and find your schedule.'),
        h('li', {}, 'Download / Subscribe → choose the .ics (iCalendar) file → save it to Files.'),
        h('li', {}, 'Tap the button below and pick that file.')),
      h('p.small.muted', {}, 'Import again any time to update it; your own events and your changes stay.'),
      h('button.btn.primary.block', { onclick: importTimeEdit }, 'Import TimeEdit (.ics)')));
    return;
  }
  const at = s.settings.scheduleImportedAt;
  root.append(h('div.import-line', {},
    h('span.small.muted', {}, `${n} TimeEdit class${n === 1 ? '' : 'es'}${at ? ` · imported ${fmtDay(at)}` : ''}`),
    h('button.link.small', { onclick: importTimeEdit }, 'Update from TimeEdit')));
}

async function importTimeEdit() {
  const text = await pickFile('.ics,text/calendar');
  if (!text) return;
  const parsed = parseIcs(text);
  if (!parsed.length) { toast('No events found in that file'); return; }
  const sorted = parsed.map(e => e.start).sort();
  update(x => ({ ...x, events: mergeImported(x.events, parsed), settings: { ...x.settings, scheduleImportedAt: new Date().toISOString() } }));
  toast(`${parsed.length} events imported, ${fmtDay(sorted[0])} – ${fmtDay(sorted.at(-1))}`, 4000);
}

// Swipe left/right on `el` to call back(-1) or back(+1).
function swipe(el, back) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', e => { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) back(dx < 0 ? 1 : -1);
  }, { passive: true });
}

// ---------- Day ----------
function renderDay(root, s) {
  const now = new Date();
  if (!day) day = midnight(now);
  const ev = visible(s);
  const mon = startOfWeek(day);
  const pick = d => { day = midnight(d); update(x => x); };
  const todayKey = localDayKey(now);

  const strip = h('div.daystrip', {},
    h('button.icon', { onclick: () => pick(addDays(day, -7)), 'aria-label': 'Previous week' }, '‹'),
    [...Array(7)].map((_, i) => {
      const d = addDays(mon, i);
      const key = localDayKey(d);
      const busy = dayPieces(ev, d).length + allDayOn(ev, d).length;
      return h('button', {
        className: `dchip${key === localDayKey(day) ? ' sel' : ''}${key === todayKey ? ' today' : ''}`,
        onclick: () => pick(d), 'aria-label': `${fmtDay(d)}${busy ? `, ${busy} event${busy > 1 ? 's' : ''}` : ''}`,
      },
        h('span.wd', {}, d.toLocaleDateString(undefined, { weekday: 'narrow' })),
        h('span.num', {}, String(d.getDate())),
        h('span', { className: `dots${busy ? ' on' : ''}` }));
    }),
    h('button.icon', { onclick: () => pick(addDays(day, 7)), 'aria-label': 'Next week' }, '›'));

  const isToday = localDayKey(day) === todayKey;
  const body = h('div.daybody');
  swipe(body, n => pick(addDays(day, n)));
  root.append(strip,
    h('div.row.between.dayhead', {},
      h('h2', {}, dayName(day, now)),
      isToday ? null : h('button.link.small', { onclick: () => pick(now) }, 'Today')),
    body);

  if (isToday) { const c = nowCard(ev, now); if (c) body.append(c); }
  const allDay = allDayOn(ev, day);
  if (allDay.length) body.append(h('div.allday', {}, allDay.map(e => h('button.pill-ev', { style: tone(e), onclick: () => showEvent(e) }, e.title))));

  const pieces = layoutLanes(dayPieces(ev, day));
  if (!pieces.length) {
    body.append(h('div.empty-day', {}, h('div.big', {}, 'Nothing planned'), h('div.small.muted', {}, 'Swipe for other days, or tap + to add an event.')));
    return;
  }
  const [h0, h1] = hourRange(pieces, 8, 18);
  const PX = 64;
  const tl = h('div.timeline', { style: { height: `${(h1 - h0) * PX}px` } });
  for (let hr = h0; hr <= h1; hr++) tl.append(h('div.hline', { style: { top: `${(hr - h0) * PX}px` } }, h('span', {}, `${pad(hr)}:00`)));
  const lane = h('div.tl-lane');
  tl.append(lane);
  for (const p of pieces) {
    const e = p.event;
    const top = (p.startMin - h0 * 60) / 60 * PX;
    const ht = Math.max(26, (p.endMin - p.startMin) / 60 * PX - 3);
    const past = +new Date(e.end) <= +now;
    const live = +new Date(e.start) <= +now && !past;
    const compact = ht < 52;
    lane.append(h('button', {
      className: `tblk ${e.source}${past ? ' past' : ''}${live ? ' live' : ''}${compact ? ' compact' : ''}`,
      style: { ...tone(e), top: `${top}px`, height: `${ht}px`, left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`, width: `calc(${100 / p.lanes}% - 4px)` },
      onclick: () => showEvent(e),
    },
      h('span.t', {}, e.title),
      compact ? null : h('span.m', {}, `${hhmm(p.startMin)}–${hhmm(p.endMin)}`),
      e.location && (!compact || p.lanes === 1) ? h('span.m.loc', {}, e.location) : null));
  }
  if (isToday) {
    const m = now.getHours() * 60 + now.getMinutes();
    if (m >= h0 * 60 && m <= h1 * 60) tl.append(h('div.nowline', { style: { top: `${(m - h0 * 60) / 60 * PX}px` } }, h('span', {}, fmtTime(now))));
  }
  body.append(tl);
}

// "Now" and "Next" at the top of today.
function nowCard(ev, now) {
  const { current, next } = nowAndNext(ev, now);
  const nextToday = next && localDayKey(next.start) === localDayKey(now);
  if (!current.length && !next) return null;
  const line = (label, e, sub) => h('button.nowrow', { style: tone(e), onclick: () => showEvent(e) },
    h('span.tag', {}, label), h('span.grow', {}, h('div.t', {}, e.title), h('div.small.muted', {}, sub)));
  return h('div.nowcard', {},
    current.map(e => line('Now', e, [e.location, `until ${fmtTime(e.end)}`, `${until(+new Date(e.end) - +now)} left`].filter(Boolean).join(' · '))),
    next ? line(nextToday ? 'Next' : 'Later', next, nextToday
      ? [`${fmtTime(next.start)}–${fmtTime(next.end)}`, next.location, `in ${until(+new Date(next.start) - +now)}`].filter(Boolean).join(' · ')
      : `${current.length ? '' : 'Nothing more today. '}${fmtDay(next.start)} · ${fmtTime(next.start)}${next.location ? ` · ${next.location}` : ''}`) : null);
}

// ---------- Week ----------
function renderWeek(root, s) {
  const now = new Date();
  if (!weekStart) weekStart = startOfWeek(day || now);
  const ev = visible(s);
  const all = [...Array(7)].map((_, i) => addDays(weekStart, i));
  // Weekend columns only when something happens then, so weekdays get the room.
  const days = all.filter((d, i) => i < 5 || dayPieces(ev, d).length || allDayOn(ev, d).length);
  const perDay = days.map(d => layoutLanes(dayPieces(ev, d)));
  const [h0, h1] = hourRange(perDay.flat(), 8, 18);
  const PX = 46;
  const todayKey = localDayKey(now);
  const shift = n => { weekStart = addDays(weekStart, 7 * n); update(x => x); };
  const count = perDay.reduce((t, l) => t + l.length, 0);

  const grid = h('div.wk7', { style: { gridTemplateColumns: `34px repeat(${days.length}, 1fr)` } });
  grid.append(h('div'));
  for (const d of days) {
    const key = localDayKey(d);
    grid.append(h('button', {
      className: `wkhead${key === todayKey ? ' today' : ''}`,
      onclick: () => { day = midnight(d); mode = 'day'; update(x => x); },
      'aria-label': `Open ${fmtDay(d)}`,
    }, h('span.wd', {}, d.toLocaleDateString(undefined, { weekday: 'short' })), h('span.num', {}, String(d.getDate()))));
  }
  const height = `${(h1 - h0) * PX}px`;
  const gutter = h('div.wkgutter', { style: { height } });
  for (let hr = h0; hr < h1; hr++) gutter.append(h('span', { style: { top: `${(hr - h0) * PX}px` } }, pad(hr)));
  grid.append(gutter);
  days.forEach((d, i) => {
    const key = localDayKey(d);
    const col = h('div', { className: `wkcol${key === todayKey ? ' today' : ''}`, style: { height, backgroundSize: `100% ${PX}px` } });
    for (const p of perDay[i]) {
      const e = p.event;
      const top = (p.startMin - h0 * 60) / 60 * PX;
      const ht = Math.max(18, (p.endMin - p.startMin) / 60 * PX - 2);
      const past = +new Date(e.end) <= +now;
      col.append(h('button', {
        className: `wblk2 ${e.source}${past ? ' past' : ''}`,
        style: { ...tone(e), top: `${top}px`, height: `${ht}px`, left: `calc(${(p.lane / p.lanes) * 100}% + 1px)`, width: `calc(${100 / p.lanes}% - 2px)` },
        onclick: () => showEvent(e), title: `${e.title} ${fmtTime(e.start)}–${fmtTime(e.end)}${e.location ? ` · ${e.location}` : ''}`,
      }, ht >= 36 ? h('span.m', {}, hhmm(p.startMin)) : null, h('span.t', {}, e.title)));
    }
    if (key === todayKey) {
      const m = now.getHours() * 60 + now.getMinutes();
      if (m >= h0 * 60 && m <= h1 * 60) col.append(h('div.nowline', { style: { top: `${(m - h0 * 60) / 60 * PX}px` } }));
    }
    grid.append(col);
  });
  swipe(grid, shift);

  const sun = addDays(weekStart, 6);
  const title = `${weekStart.toLocaleDateString(undefined, { day: 'numeric', ...(weekStart.getMonth() !== sun.getMonth() ? { month: 'short' } : {}) })} – ${sun.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  const thisWeek = +weekStart === +startOfWeek(now);
  root.append(
    h('div.row.between', {},
      h('button.icon', { onclick: () => shift(-1), 'aria-label': 'Previous week' }, '‹'),
      h('button.link', { onclick: () => { weekStart = startOfWeek(new Date()); update(x => x); } },
        h('h2', {}, title), h('div.small.muted', { style: { textAlign: 'center' } }, `${thisWeek ? 'This week · ' : ''}${count ? `${count} event${count > 1 ? 's' : ''}` : 'Nothing planned'}`)),
      h('button.icon', { onclick: () => shift(1), 'aria-label': 'Next week' }, '›')),
    grid);
  const allDay = ev.filter(e => e.allDay && all.some(d => allDayOn([e], d).length));
  if (allDay.length) root.append(h('h3', {}, 'All day'), ...allDay.map(e => eventRow(e)));
}

// ---------- List ----------
function eventRow(e, now = new Date()) {
  const past = +new Date(e.end) <= +now, live = !past && +new Date(e.start) <= +now;
  return h('button', { className: `event ${e.source}${past ? ' past' : ''}${live ? ' live' : ''}`, style: tone(e), onclick: () => showEvent(e) },
    h('span.time', {}, e.allDay ? 'All day' : [h('div', {}, fmtTime(e.start)), h('div.small.muted', {}, fmtTime(e.end))]),
    h('span.grow', {}, h('div.t', {}, e.title, live ? h('span.badge', {}, 'now') : null), e.location ? h('div.small.muted', {}, e.location) : null));
}

function renderList(root, s) {
  const now = new Date();
  const todayKey = localDayKey(now);
  const groups = new Map();
  for (const e of visible(s).sort((a, b) => a.start.localeCompare(b.start))) {
    const k = localDayKey(e.start);
    if (k < todayKey && localDayKey(e.end) < todayKey) continue;
    const key = k < todayKey ? todayKey : k;   // still running from an earlier day: list it today
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  if (!groups.has(todayKey)) groups.set(todayKey, []);
  const keys = [...groups.keys()].sort().slice(0, 60);
  for (const k of keys) {
    const [y, m, d] = k.split('-').map(Number);
    root.append(h('h3', { className: k === todayKey ? 'today-h' : '' }, dayName(new Date(y, m - 1, d), now)));
    const list = groups.get(k);
    root.append(...(list.length ? list.map(e => eventRow(e, now)) : [h('p.muted.small', {}, 'Nothing planned.')]));
  }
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

function editEvent(e, onDay = null) {
  const now = new Date();
  const base = onDay && localDayKey(onDay) !== localDayKey(now) ? new Date(onDay.getFullYear(), onDay.getMonth(), onDay.getDate(), 9) : null;
  const start = e ? new Date(e.start) : base || new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
  const end = e ? new Date(e.end) : new Date(+start + 3600e3);
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const title = h('input', { value: e?.title || '', placeholder: 'Title' });
  const date = h('input', { type: 'date', value: ymd(start) });
  const t1 = h('input', { type: 'time', value: fmtTime(start) });
  const t2 = h('input', { type: 'time', value: fmtTime(end) });
  const loc = h('input', { value: e?.location || '', placeholder: 'Location (optional)' });
  const notes = h('textarea', { value: e?.notes || '', placeholder: 'Notes (optional)' });
  const until = h('input', { type: 'date' });
  // Colour: for every event with this title (the whole course). null = automatic.
  const colors = getState().settings.courseColors || {};
  let hue = e && Number.isFinite(colors[courseKey(e.title)]) ? colors[courseKey(e.title)] : null;
  const swatches = h('div.colors.hues', { role: 'radiogroup', 'aria-label': 'Colour' });
  const paintSwatches = () => swatches.replaceChildren(
    h('button', { className: `swatch auto${hue == null ? ' on' : ''}`, 'aria-label': 'Automatic colour', role: 'radio', 'aria-checked': String(hue == null), onclick: () => { hue = null; paintSwatches(); } }, 'A'),
    ...COURSE_HUES.map(x => h('button', {
      className: `swatch${hue === x ? ' on' : ''}`, style: { background: `hsl(${x} 70% 62%)` }, role: 'radio', 'aria-checked': String(hue === x), 'aria-label': `Colour ${x}`,
      onclick: () => { hue = x; paintSwatches(); },
    })));
  paintSwatches();
  openSheet(e ? 'Edit event' : 'New event', close => h('div', {},
    title,
    h('label', {}, 'Date'), date,
    e?.allDay ? null : h('div.row', {}, h('div.grow', {}, h('label', {}, 'Start'), t1), h('div.grow', {}, h('label', {}, 'End'), t2)),
    h('label', {}, 'Location'), loc,
    h('label', {}, 'Notes'), notes,
    h('label', {}, 'Colour (every event with this title)'), swatches,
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
        const key = courseKey(title.value);
        const setColor = x => {
          const cc = { ...(x.settings.courseColors || {}) };
          if (hue == null) delete cc[key]; else cc[key] = hue;
          return { ...x, settings: { ...x.settings, courseColors: cc } };
        };
        const base = { title: title.value.trim(), location: loc.value.trim(), notes: notes.value.trim(), allDay: !!e?.allDay, start: s0.toISOString(), end: s1.toISOString() };
        close();
        if (e) {
          // A TimeEdit class you changed is marked edited, so a later import keeps your version.
          const mark = v => (v.source === 'timeedit' ? { edited: true, origStart: v.origStart || v.start } : {});
          // Only the colour changed: leave the event alone, so a TimeEdit class still updates on re-import.
          const same = ['title', 'location', 'notes', 'start', 'end'].every(k => (base[k] || '') === (e[k] || ''));
          if (same) { update(setColor); return; }
          update(x => setColor({ ...x, events: x.events.map(v => (v.id === e.id ? { ...v, ...base, ...mark(v) } : v)) }));
          return;
        }
        const seriesId = until.value ? uid() : undefined;
        const list = until.value ? expandWeekly(base, until.value) : [base];
        update(x => setColor({ ...x, events: [...x.events, ...list.map(v => ({ ...v, id: uid(), source: 'me', hidden: false, ...(seriesId ? { seriesId } : {}) }))] }));
      },
    }, 'Save')));
}
