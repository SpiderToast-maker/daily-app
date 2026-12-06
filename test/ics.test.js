import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIcs, mergeImported, expandWeekly } from '../js/lib/ics.js';

const fixture = readFileSync(new URL('./fixtures/timeedit-sample.ics', import.meta.url), 'utf8');

test('parses a TimeEdit export: 1 + 1 + 3 weekly occurrences', () => {
  const ev = parseIcs(fixture);
  assert.equal(ev.length, 5);
  assert.equal(ev[0].title, '5ESF0 Lecture, room change');
  assert.equal(ev[0].notes, 'Signals and systems lecture with a long description that gets folded onto the next line');
  assert.equal(ev[0].start, '2026-12-07T07:45:00.000Z');
  assert.equal(ev[0].location, 'Auditorium 1');
  assert.equal(ev[0].allDay, false);
});

test('TZID times are taken as local wall-clock time', () => {
  const ev = parseIcs(fixture).find(e => e.title === 'Math 1 instruction');
  const d = new Date(ev.start);
  assert.equal(d.getHours(), 13);
  assert.equal(d.getMinutes(), 45);
  assert.equal(d.getDate(), 8);
});

test('weekly RRULE with COUNT expands 7 days apart', () => {
  const labs = parseIcs(fixture).filter(e => e.title === 'Lab');
  assert.deepEqual(labs.map(e => e.start.slice(0, 10)), ['2026-12-09', '2026-12-16', '2026-12-23']);
});

test('date-only events are all-day', () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20261225\nSUMMARY:Holiday\nEND:VEVENT\nEND:VCALENDAR\n';
  const [e] = parseIcs(ics);
  assert.equal(e.allDay, true);
  assert.equal(new Date(e.start).getDate(), 24);
});

test('re-import replaces TimeEdit events and keeps personal ones', () => {
  const existing = [{ id: 'm', source: 'me', title: 'Dentist' }, { id: 'old', source: 'timeedit', title: 'Old' }];
  const once = mergeImported(existing, parseIcs(fixture));
  const twice = mergeImported(once, parseIcs(fixture));
  assert.equal(twice.filter(e => e.source === 'me').length, 1);
  assert.equal(twice.filter(e => e.source === 'timeedit').length, 5);
  assert.ok(!twice.some(e => e.title === 'Old'));
});

test('expandWeekly repeats until the date inclusive', () => {
  const e = { title: 'Run', start: new Date(2026, 11, 1, 18).toISOString(), end: new Date(2026, 11, 1, 19).toISOString() };
  const out = expandWeekly(e, '2026-12-15');
  assert.equal(out.length, 3);
  assert.equal(new Date(out[2].start).getDate(), 15);
  assert.equal(new Date(out[2].start).getHours(), 18);
});

test('TimeEdit noise is cleaned: "View this schedule" and "ID" lines removed, multi-line location joined', () => {
  const ics = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART:20261207T074500Z', 'DTEND:20261207T094500Z',
    'SUMMARY:Summer holiday \\nView this schedule: https://cloud.timeedit.net/x.html',
    'LOCATION:Auditorium 06 \\nStream',
    'DESCRIPTION:Docent: Das \\nStudentset: BC \\nView this schedule: https://cloud.timeedit.net/y.html\\nID 584387',
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const [e] = parseIcs(ics);
  assert.equal(e.title, 'Summer holiday');
  assert.equal(e.location, 'Auditorium 06, Stream');
  assert.equal(e.notes, 'Docent: Das\nStudentset: BC');
});

test('re-import keeps TimeEdit events you edited and skips their fresh copy', () => {
  const imported = [
    { uid: 'U1', title: 'Lecture', start: '2026-12-07T07:45:00.000Z', end: '2026-12-07T09:30:00.000Z' },
    { uid: 'U1', title: 'Lecture', start: '2026-12-14T07:45:00.000Z', end: '2026-12-14T09:30:00.000Z' },
  ];
  const first = mergeImported([], imported);
  assert.equal(first[0].origStart, '2026-12-07T07:45:00.000Z');
  const edited = first.map((e, i) => (i === 0 ? { ...e, title: 'Lecture (moved)', start: '2026-12-07T10:00:00.000Z', edited: true } : e));
  const again = mergeImported(edited, imported);
  assert.equal(again.length, 2);
  assert.ok(again.some(e => e.title === 'Lecture (moved)'));
  assert.equal(again.filter(e => e.title === 'Lecture').length, 1);
});
