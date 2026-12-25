// Pure helpers for drawing the schedule: which events fall on a day, where they sit side by side when
// they overlap, and a stable colour per course.

const MIN = 60e3;

// Timed events that touch the local day starting at `day` (any time that day), clipped to that day.
// Each piece: { event, startMin, endMin } in minutes after local midnight, sorted by start then length.
export function dayPieces(events, day) {
  const d0 = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const d1 = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const out = [];
  for (const e of events) {
    if (e.allDay) continue;
    const a = Math.max(+new Date(e.start), +d0), b = Math.min(+new Date(e.end), +d1);
    if (b > a) out.push({ event: e, startMin: (a - +d0) / MIN, endMin: (b - +d0) / MIN });
  }
  return out.sort((x, y) => x.startMin - y.startMin || y.endMin - x.endMin);
}

// All-day events that cover the local day `day`. An all-day event ends at midnight after its last day.
export function allDayOn(events, day) {
  const d0 = +new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const d1 = +new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return events.filter(e => e.allDay && +new Date(e.start) < d1 && +new Date(e.end) > d0);
}

// Overlapping pieces go side by side. Adds `lane` (0-based column) and `lanes` (columns in its cluster
// of overlapping events) to each piece. Pieces must be sorted as dayPieces sorts them.
export function layoutLanes(pieces) {
  const out = pieces.map(p => ({ ...p, lane: 0, lanes: 1 }));
  let cluster = [], laneEnds = [], clusterEnd = -Infinity;
  const close = () => { for (const p of cluster) p.lanes = laneEnds.length; cluster = []; laneEnds = []; };
  for (const p of out) {
    if (p.startMin >= clusterEnd) { close(); clusterEnd = -Infinity; }
    let lane = laneEnds.findIndex(end => end <= p.startMin);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(p.endMin); } else laneEnds[lane] = p.endMin;
    p.lane = lane;
    cluster.push(p);
    clusterEnd = Math.max(clusterEnd, p.endMin);
  }
  close();
  return out;
}

// Hours to draw: at least `minFrom`–`minTo`, widened to fit every piece.
export function hourRange(pieces, minFrom = 8, minTo = 18) {
  let h0 = minFrom, h1 = minTo;
  for (const p of pieces) { h0 = Math.min(h0, Math.floor(p.startMin / 60)); h1 = Math.max(h1, Math.ceil(p.endMin / 60)); }
  return [Math.max(0, h0), Math.min(24, h1)];
}

// TimeEdit titles look like "Math 1. 5EZA0, Lecture": { name: 'Math 1', code: '5EZA0', kind: 'Lecture' }.
// Any other title is all name.
export function splitTitle(title) {
  const m = /^(.+?)\.?\s+(\d[A-Z][A-Z0-9]{3})(?:,\s*(.*))?$/s.exec(String(title || '').trim());
  return m ? { name: m[1], code: m[2], kind: m[3] || '' } : { name: String(title || ''), code: '', kind: '' };
}

// The same course whatever its case or spacing.
export const courseKey = title => String(title || '').toLowerCase().replace(/\s+/g, ' ').trim();

// Hues offered in the colour picker (red, orange, yellow, green, teal, blue, indigo, purple, pink).
export const COURSE_HUES = [0, 28, 48, 130, 175, 205, 230, 270, 320];

// The colour chosen for this course in `colors` ({ courseKey: hue }), else the automatic one.
export function eventHue(title, colors = {}) {
  const c = colors[courseKey(title)];
  return Number.isFinite(c) ? c : courseHue(title);
}

// A hue (0–359) that stays the same for the same course title.
export function courseHue(title) {
  const t = courseKey(title);
  let x = 2166136261;
  for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619); }
  return (x >>> 0) % 360;
}

// The event happening at `now`, and the next one to start after it (today or later).
export function nowAndNext(events, now = new Date()) {
  const timed = events.filter(e => !e.allDay).sort((a, b) => a.start.localeCompare(b.start));
  const t = +now;
  const current = timed.filter(e => +new Date(e.start) <= t && +new Date(e.end) > t);
  const next = timed.find(e => +new Date(e.start) > t) || null;
  return { current, next };
}
