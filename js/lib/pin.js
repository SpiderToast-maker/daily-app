// Profile PINs. Only a salted SHA-256 hash is stored, never the PIN. This keeps people out of each
// other's profile inside the app; it is not encryption: the data itself stays readable on the device.
import { isNative, sha256Native } from './native.js';

export const SEED_COURSE_IDS = ['cs231n', 'comm-interfaces'];

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export const validPin = pin => /^\d{4,8}$/.test(String(pin));

export async function hashPin(pin, salt) {
  const text = `${salt}:${pin}`;
  if (!globalThis.crypto.subtle && isNative()) return sha256Native(text);
  const data = new TextEncoder().encode(text);
  return hex(await globalThis.crypto.subtle.digest('SHA-256', data));
}

// { salt, hash, len } for a new PIN. `len` lets the keypad check as soon as enough digits are typed.
export async function makePin(pin) {
  if (!validPin(pin)) throw new Error('A PIN is 4 to 8 digits');
  const salt = hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hashPin(pin, salt), len: String(pin).length };
}

export async function checkPin(rec, pin) {
  if (!rec) return true;
  return (await hashPin(pin, rec.salt)) === rec.hash;
}

// Courses: the two built-in plans belong to the first profile only; other profiles lose them.
export const dropSeedCourses = state => ({
  ...state,
  courses: state.courses.filter(c => !SEED_COURSE_IDS.includes(c.id)),
  settings: { ...state.settings, seeded: true, seedsDropped: true },
});
