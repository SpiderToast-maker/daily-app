// Bridge to the iOS app (ios/). In a normal browser every function here does nothing.
// The app answers with a promise: { action: 'reminders' | 'saveFile' | 'sha256' | 'theme' | 'expiry' | 'setWarnings' | 'testNotification', ... }.
const port = () => globalThis.webkit?.messageHandlers?.daily;
export const isNative = () => !!port();

const TITLES = { gym: 'Gym time is up', study: 'Study time is up' };

// The notifications that should be waiting, for every profile: one per running session that has not
// reached its expected end; people who share a timer share one. `states` is [{ key, name, state }].
export function remindersFor(states, now = new Date()) {
  const out = [];
  const shared = new Set();
  for (const { key, name, state } of states) {
    for (const [kind, a] of [['gym', state.activeSession], ['study', state.study?.activeSession]]) {
      const at = a ? +new Date(a.expectedEnd) : NaN;
      if (!(at > +now)) continue;
      const twin = a.groupId && `${kind}:${a.groupId}:${at}`;
      if (shared.has(twin)) continue;
      if (twin) shared.add(twin);
      const who = [name, ...(twin ? a.with || [] : [])].join(', ');
      out.push({ id: `${key}:${kind}`, at, title: TITLES[kind], body: `${states.length > 1 ? `${who}: ` : ''}Stop the session or add more time.` });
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

// SHA-256 as hex. The app's daily:// address may not count as secure, and then crypto.subtle is missing.
export const sha256Native = text => port().postMessage({ action: 'sha256', text });

// When the app's 7 day signature ends: { end (ms, 0 = unknown), allowed, waiting (warnings set), minutes }.
export const expiryNative = () => port().postMessage({ action: 'expiry' });
// Chooses the warnings (minutes before the end); they are set again after every reinstall. Same reply as expiryNative.
export const setWarningsNative = minutes => port().postMessage({ action: 'setWarnings', minutes });
export const testNotificationNative = () => port().postMessage({ action: 'testNotification' });

export function expiryLine({ end, allowed, waiting }) {
  if (!end) return 'Could not read when the app stops working.';
  const until = `Works until ${new Date(end).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`;
  if (!allowed) return `${until} Notifications are OFF: allow them in iPhone Settings → Notifications → Ripple.`;
  return waiting ? `${until} ${waiting} warning${waiting === 1 ? '' : 's'} set before that.` : `${until} No warnings set.`;
}

// Status bar text and the colour behind the page follow the theme.
let shown = null;
export function themeNative({ id, bg, light }) {
  if (!isNative() || id === shown) return;
  shown = id;
  port().postMessage({ action: 'theme', bg, light }).catch(() => { shown = null; });
}

// Opens the share sheet for a text file. Resolves to false when it was cancelled.
export const saveFileNative = (name, text) => port().postMessage({ action: 'saveFile', name, text });
