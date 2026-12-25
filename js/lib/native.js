// Bridge to the iOS app (ios/). In a normal browser every function here does nothing.
// The app answers with a promise: { action: 'reminders' | 'saveFile', ... }.
const port = () => globalThis.webkit?.messageHandlers?.daily;
export const isNative = () => !!port();

const TITLES = { gym: 'Gym time is up', study: 'Study time is up' };

// The notifications that should be waiting, for every profile: one per running session that has not
// reached its expected end. `states` is [{ key, name, state }].
export function remindersFor(states, now = new Date()) {
  const out = [];
  for (const { key, name, state } of states) {
    for (const [kind, a] of [['gym', state.activeSession], ['study', state.study?.activeSession]]) {
      const at = a ? +new Date(a.expectedEnd) : NaN;
      if (!(at > +now)) continue;
      out.push({ id: `${key}:${kind}`, at, title: TITLES[kind], body: `${states.length > 1 ? `${name}: ` : ''}Stop the session or add more time.` });
    }
  }
  return out;
}

// Replaces all waiting notifications in the app with this list; skips the call when nothing changed.
let last = null;
export async function syncReminders(list) {
  const json = JSON.stringify(list);
  if (!isNative() || json === last) return true;
  last = json;
  try { return await port().postMessage({ action: 'reminders', list }); } catch { last = null; return false; }
}

// Opens the share sheet for a text file. Resolves to false when it was cancelled.
export const saveFileNative = (name, text) => port().postMessage({ action: 'saveFile', name, text });
