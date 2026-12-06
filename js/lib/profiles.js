// Several people can use the app on one device. Each profile keeps its whole state under its own
// localStorage key; the first profile keeps the original key, so data saved before profiles still loads.
import { KEY, uid } from './store.js';

export const PROFILES_KEY = 'daily.profiles';

const first = () => ({ list: [{ id: 'p1', name: 'Me', key: KEY }], current: 'p1' });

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

export function addProfile(reg, name) {
  const id = uid();
  return { list: [...reg.list, { id, name, key: `${KEY}.${id}` }], current: id };
}

export const renameProfile = (reg, id, name) => ({ ...reg, list: reg.list.map(p => (p.id === id ? { ...p, name } : p)) });
export const switchProfile = (reg, id) => (reg.list.some(p => p.id === id) ? { ...reg, current: id } : reg);

// Removes the profile from the list; the caller deletes its data key. The last profile cannot be removed.
export function deleteProfile(reg, id) {
  if (reg.list.length < 2) return reg;
  const list = reg.list.filter(p => p.id !== id);
  return { list, current: reg.current === id ? list[0].id : reg.current };
}
