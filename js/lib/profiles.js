// Several people can use the app on one device. Each profile keeps its whole state under its own
// localStorage key; the first profile keeps the original key, so data saved before profiles still loads.
import { KEY, uid } from './store.js';

export const PROFILES_KEY = 'daily.profiles';

// Light colours: dark text stays readable on all of them. A profile stores the index.
export const PROFILE_COLORS = ['#8ab4ff', '#ffb86b', '#7ee0a8', '#ff8fa3', '#c9a7ff', '#ffd966', '#6fe0e0', '#f5f5f5'];

const first = () => ({ list: [{ id: 'p1', name: 'Me', key: KEY, color: 0 }], current: 'p1' });

export function loadProfiles(storage = globalThis.localStorage) {
  try {
    const o = JSON.parse(storage.getItem(PROFILES_KEY));
    if (o && Array.isArray(o.list) && o.list.length && o.list.every(p => p && p.id && p.key)) {
      return { list: o.list, current: o.list.some(p => p.id === o.current) ? o.current : o.list[0].id };
    }
  } catch { /* fall through */ }
  return first();
}

export const saveProfiles = (reg, storage = globalThis.localStorage) => storage.setItem(PROFILES_KEY, JSON.stringify(reg));
export const currentProfile = reg => reg.list.find(p => p.id === reg.current) ?? reg.list[0];

// The profile's colour; profiles made before colours existed get one from their place in the list.
export function profileColor(reg, id) {
  const i = reg.list.findIndex(p => p.id === id);
  if (i < 0) return PROFILE_COLORS[0];
  const c = reg.list[i].color;
  return PROFILE_COLORS[Number.isInteger(c) && c >= 0 && c < PROFILE_COLORS.length ? c : i % PROFILE_COLORS.length];
}

// First letters of up to two words: "Ana Maria" → "AM", "cristi" → "C".
export const initials = name => (String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0].toUpperCase()).join('') || '?');

// The first colour no other profile uses (or the next one round, when all are taken).
function freeColor(reg) {
  const used = new Set(reg.list.map(p => profileColor(reg, p.id)));
  const i = PROFILE_COLORS.findIndex(c => !used.has(c));
  return i >= 0 ? i : reg.list.length % PROFILE_COLORS.length;
}

export function addProfile(reg, name, color) {
  const id = uid();
  const c = Number.isInteger(color) ? color : freeColor(reg);
  return { list: [...reg.list, { id, name, key: `${KEY}.${id}`, color: c }], current: id };
}

export const renameProfile = (reg, id, name) => ({ ...reg, list: reg.list.map(p => (p.id === id ? { ...p, name } : p)) });
export const recolorProfile = (reg, id, color) => ({ ...reg, list: reg.list.map(p => (p.id === id ? { ...p, color } : p)) });
export const switchProfile = (reg, id) => (reg.list.some(p => p.id === id) ? { ...reg, current: id } : reg);

// Removes the profile from the list; the caller deletes its data key. The last profile cannot be removed.
export function deleteProfile(reg, id) {
  if (reg.list.length < 2) return reg;
  const list = reg.list.filter(p => p.id !== id);
  return { list, current: reg.current === id ? list[0].id : reg.current };
}

// `pin` is a record from pin.js makePin(), or null to remove it.
export const setProfilePin = (reg, id, pin) => ({
  ...reg, list: reg.list.map(p => { if (p.id !== id) return p; const { pin: _old, ...rest } = p; return pin ? { ...rest, pin } : rest; }),
});
export const hasPin = (reg, id) => !!reg.list.find(p => p.id === id)?.pin;
