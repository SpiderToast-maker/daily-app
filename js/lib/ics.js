// Minimal iCalendar (.ics) reader for TimeEdit exports.
import { uid } from './store.js';

const unescape = s => s.replace(/\\([\\,;nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

// "20261207T074500Z" → UTC; "20261208T134500" (TZID or floating) → device-local wall clock; "20261224" → local midnight.
function parseDate(value, params) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  const allDay = params.VALUE === 'DATE' || h === undefined;
  if (allDay) return { date: new Date(+y, +mo - 1, +d), allDay: true };
  const date = z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s || 0))) : new Date(+y, +mo - 1, +d, +h, +mi, +(s || 0));
  return { date, allDay: false };
}

function addWeeksLocal(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + 7 * n); // local-date arithmetic keeps the wall-clock time across DST
  return d;
}

export function parseIcs(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) out.push(...finish(cur)); cur = null; continue; }
    if (!cur) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const [name, ...paramParts] = line.slice(0, colon).split(';');
    const params = Object.fromEntries(paramParts.map(p => p.split('=')));
    const value = line.slice(colon + 1);
    switch (name.toUpperCase()) {
      case 'UID': cur.uid = value; break;
      case 'SUMMARY': cur.title = unescape(value); break;
      case 'LOCATION': cur.location = unescape(value); break;
      case 'DESCRIPTION': cur.notes = unescape(value); break;
      case 'DTSTART': cur.start = parseDate(value, params); break;
      case 'DTEND': cur.end = parseDate(value, params); break;
      case 'RRULE': cur.rrule = Object.fromEntries(value.split(';').map(p => p.split('='))); break;
    }
  }
  return out;
}

// Split into trimmed lines and drop TimeEdit's link and ID footer lines.
function cleanLines(s) {
  return (s || '').split('\n').map(l => l.trim()).filter(l => l && !/^View this schedule:/i.test(l) && !/^ID \d+$/.test(l));
}

function finish(v) {
  if (!v.start) return [];
  const start = v.start.date;
  const end = v.end ? v.end.date : new Date(+start + (v.start.allDay ? 864e5 : 3600e3));
  const base = {
    uid: v.uid || '', title: cleanLines(v.title).join(' ') || '(no title)', location: cleanLines(v.location).join(', '), notes: cleanLines(v.notes).join('\n'),
    allDay: v.start.allDay, start: start.toISOString(), end: end.toISOString(),
  };
  const r = v.rrule;
  if (!r || r.FREQ !== 'WEEKLY') return [base];
  const count = r.COUNT ? +r.COUNT : Infinity;
  const until = r.UNTIL ? parseDate(r.UNTIL, {}).date : null;
  const dur = +end - +start;
  const occ = [];
  for (let i = 0; i < Math.min(count, 200); i++) {
    const s = addWeeksLocal(start, i);
    if (until && s > until) break;
    if (!until && count === Infinity && i >= 52) break;
    occ.push({ ...base, start: s.toISOString(), end: new Date(+s + dur).toISOString() });
  }
  return occ;
}

// Replace TimeEdit events with a fresh import. Events you edited stay, and their fresh copy is skipped.
const occKey = e => `${e.uid}|${e.origStart || e.start}`;
export function mergeImported(events, imported) {
  const kept = events.filter(e => e.source !== 'timeedit' || e.edited);
  const editedKeys = new Set(kept.filter(e => e.edited).map(occKey));
  return [
    ...kept,
    ...imported.filter(e => !editedKeys.has(occKey(e)))
      .map(e => ({ ...e, id: uid(), source: 'timeedit', hidden: false, origStart: e.start })),
  ];
}

// Repeat an event every week up to and including the local date untilISO ("YYYY-MM-DD").
export function expandWeekly(event, untilISO) {
  const [y, m, d] = untilISO.split('-').map(Number);
  const limit = new Date(y, m - 1, d, 23, 59, 59);
  const start = new Date(event.start);
  const dur = +new Date(event.end) - +start;
  const out = [];
  for (let i = 0; i < 200; i++) {
    const s = addWeeksLocal(start, i);
    if (s > limit) break;
    out.push({ ...event, start: s.toISOString(), end: new Date(+s + dur).toISOString() });
  }
  return out;
}
