// TU/e rooms as TimeEdit writes them: "Atlas -1.210", "CBL Neuron 0.231-235", "Auditorium 03, Stream".
const BUILDINGS = ['Atlas', 'Auditorium', 'Aurora', 'Alpha', 'Athene', 'Catalyst', 'Ceres', 'Cyclotron', 'De Zwarte Doos', 'Echo',
  'Fenix', 'Flux', 'Gaslab', 'Gemini-Noord', 'Gemini-Zuid', 'Helix', 'Impuls', 'Kennispoort', 'Luna', 'Matrix', 'MetaForum', 'Momentum', 'Neuron',
  'Nexus', 'Qubit', 'Traverse', 'Ventur', 'Vertigo'];

// [{ building, rooms: ['0.124', ...], floors: [0, ...] }], one entry per building, in the order written.
export function parseRooms(location) {
  const out = new Map();
  for (const part of String(location || '').split(',')) {
    for (const building of BUILDINGS) {
      const m = new RegExp(`(?:^|[\\s:])${building}(?![\\w-])\\s*(?:zaal\\s*)?([-\\d.]*\\d)?`, 'i').exec(part);
      if (!m) continue;
      if (!out.has(building)) out.set(building, { building, rooms: [], floors: [] });
      const b = out.get(building);
      if (m[1]) b.rooms.push(m[1]);
      const f = /^(-?\d+)\.\d/.exec(m[1] || '');
      if (f && !b.floors.includes(+f[1])) b.floors.push(+f[1]);
      break;
    }
  }
  return [...out.values()];
}

// "Floor 4 · room 4.215", "Floors 0, 1 · rooms 0.124, 1.241", "Room 03" (halls have no floor in their number).
export function roomLine({ rooms, floors }) {
  const s = n => (n > 1 ? 's' : '');
  const parts = [floors.length ? `floor${s(floors.length)} ${floors.join(', ')}` : '', rooms.length ? `room${s(rooms.length)} ${rooms.join(', ')}` : ''].filter(Boolean).join(' · ');
  return parts.charAt(0).toUpperCase() + parts.slice(1);
}
