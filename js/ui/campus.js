// The campus map in an event: outlines from data/campus.json, the event's buildings filled in. Works offline.
import { parseRooms, roomLine } from '../lib/rooms.js';
import { h } from './dom.js';

let data = null;
const load = () => (data ??= fetch('data/campus.json').then(r => r.json()).catch(e => { data = null; throw e; }));
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => { const el = document.createElementNS(NS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); el.append(...kids); return el; };
const d = (pts, close) => `M${pts.map(p => p.join(' ')).join('L')}${close ? 'Z' : ''}`;
const middle = pts => [0, 1].map(i => (Math.min(...pts.map(p => p[i])) + Math.max(...pts.map(p => p[i]))) / 2);

// null when the location names no known building.
export function campusMap(location) {
  const found = parseRooms(location);
  if (!found.length) return null;
  const box = h('div.cmap');
  const links = found.map(f => h('a.maplink', { target: '_blank', rel: 'noopener' }, h('span.grow', {}, h('strong', {}, f.building), h('div.small.muted', {}, roomLine(f))), 'Directions'));
  load().then(c => draw(box, c, found, links)).catch(() => box.replaceChildren(h('p.small.muted', {}, 'Could not load the map.')));
  return h('div', {}, box, links);
}

function draw(box, c, found, links) {
  const names = found.map(f => f.building.toLowerCase());
  const hit = b => names.includes((b.n || '').toLowerCase());
  const g = (cls, kids) => s('g', { class: cls }, ...kids);
  const label = b => { const [x, y] = middle(b.p); return s('text', { x, y: y + 4, class: hit(b) ? 'on' : '' }, b.n); };
  const size = b => { const xs = b.p.map(p => p[0]), ys = b.p.map(p => p[1]); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
  const main = c.buildings.find(b => b.n?.toLowerCase() === names[0]);
  const VW = 360, VH = 260;
  const [mx, my] = main ? middle(main.p) : c.size.map(v => v / 2);
  let x = mx - VW / 2, y = my - VH / 2;
  const svg = s('svg', { role: 'img', 'aria-label': `Campus map: ${found.map(f => f.building).join(', ')}` },
    g('path', c.paths.map(p => s('path', { d: d(p) }))),
    g('river', c.river.map(p => s('path', { d: d(p) }))),
    g('water', c.water.map(p => s('path', { d: d(p, true) }))),
    g('bld', c.buildings.map(b => s('path', { d: d(b.p, true), class: hit(b) ? 'on' : '' }))),
    g('door', c.buildings.filter(hit).flatMap(b => (b.d || []).map(([cx, cy]) => s('circle', { cx, cy, r: 3 })))),
    g('lbl', c.buildings.filter(b => b.n && (hit(b) || size(b) > 1500)).map(label)));
  const move = () => svg.setAttribute('viewBox', `${x} ${y} ${VW} ${VH}`);
  move();
  // Drag to look around.
  let from = null;
  svg.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY, x, y]; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => {
    if (!from) return;
    const k = VW / svg.clientWidth;
    x = Math.min(c.size[0] - VW / 2, Math.max(-VW / 2, from[2] - (e.clientX - from[0]) * k));
    y = Math.min(c.size[1] - VH / 2, Math.max(-VH / 2, from[3] - (e.clientY - from[1]) * k));
    move();
  });
  for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => { from = null; });
  box.replaceChildren(svg, h('span.osm', {}, '© OpenStreetMap contributors'));
  const [lat0, lon0, ky, kx] = c.origin;
  found.forEach((f, i) => {
    const b = c.buildings.find(v => v.n?.toLowerCase() === names[i]);
    if (!b) return;
    if (b.approx) links[i].querySelector('.small').append(' · position is approximate');
    const [bx, by] = middle(b.p);
    links[i].href = `https://maps.apple.com/?daddr=${(lat0 - by / ky).toFixed(5)},${(lon0 + bx / kx).toFixed(5)}&dirflg=w`;
  });
}
