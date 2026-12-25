// App entry: holds the current profile's state, saves it, renders the current tab.
import { loadState, saveState, KEY } from './lib/store.js';
import { dropSeedCourses } from './lib/pin.js';
import { loadProfiles, saveProfiles, currentProfile, profileColor, hasPin, PROFILE_COLORS } from './lib/profiles.js';
import { isNative, remindersFor, syncReminders, themeNative } from './lib/native.js';
import { themeOf } from './lib/themes.js';
import { h, toast } from './ui/dom.js';
import * as gym from './ui/gym.js';
import * as study from './ui/study.js';
import * as schedule from './ui/schedule.js';
import * as learn from './ui/learn.js';
import * as settings from './ui/settings.js';
import { lockScreen } from './ui/profiles.js';

// Sections a profile can switch on or off. Settings is always there.
export const SECTIONS = [['gym', 'Gym'], ['study', 'Study'], ['schedule', 'Schedule'], ['learn', 'Learn']];
const screens = { gym, study, schedule, learn, settings };
let profiles = loadProfiles();
let key = currentProfile(profiles).key;
let state;
let tab;
const view = document.getElementById('view');
const tabKey = () => `daily.tab.${profiles.current}`;

// Profiles with a PIN open only after it is typed. Unlocked ones stay open until the app is
// started again, has been in the background for 5 minutes, or "Lock" is tapped.
const unlocked = new Set();
const RELOCK_MS = 5 * 60e3;
let hiddenAt = null;
export const isLocked = () => hasPin(profiles, profiles.current) && !unlocked.has(profiles.current);
export function unlock(pid) { unlocked.add(pid); render(); }
export function lockNow() { unlocked.clear(); document.querySelectorAll('.sheet-backdrop').forEach(x => x.remove()); render(); window.scrollTo(0, 0); }

export const getState = () => state;
export const getProfiles = () => profiles;

// Another person's state, read from storage (the current person's comes from memory). null if unknown.
export function profileState(pid) {
  if (pid === profiles.current) return state;
  const p = profiles.list.find(x => x.id === pid);
  return p ? loadState(localStorage, p.key) : null;
}

// Change any person's state: used when one timer is started or stopped for several people.
export function updateProfile(pid, fn, { render: rerender = true } = {}) {
  if (pid === profiles.current) { update(fn, { render: rerender }); return; }
  const p = profiles.list.find(x => x.id === pid);
  if (!p) return;
  saveState(fn(loadState(localStorage, p.key)), localStorage, p.key);
  syncNative();
  if (rerender) render();
}

// iOS app only: keep the waiting alarms equal to the running sessions of all profiles.
async function syncNative() {
  if (!isNative()) return;
  const list = remindersFor(profiles.list.map(p => ({ key: p.key, name: p.name, state: profileState(p.id) })));
  if (!(await syncReminders(list)) && list.length) toast('Alarms are off: allow them in iPhone Settings → Ripple', 5000);
}

export function update(fn, { render: rerender = true } = {}) {
  state = fn(state);
  saveState(state, localStorage, key);
  syncNative();
  if (rerender) render();
}

export function navigate(next) {
  tab = next;
  localStorage.setItem(tabKey(), tab);
  render();
  window.scrollTo(0, 0);
}

export async function loadSeedCourses() {
  const files = ['data/cs231n.json', 'data/comm-interfaces.json'];
  return Promise.all(files.map(f => fetch(f).then(r => r.json())));
}

// Save a changed profile list and open its current profile. `sections` sets a new profile's sections;
// `drop` is the storage key of a deleted profile, removed after the list is saved.
export async function changeProfiles(next, { sections, drop } = {}) {
  profiles = next;
  saveProfiles(profiles);
  if (drop) localStorage.removeItem(drop);
  await openProfile();
  if (sections) update(x => ({ ...x, settings: { ...x.settings, sections: { ...x.settings.sections, ...sections } } }), { render: false });
  syncNative();
  render();
  window.scrollTo(0, 0);
}

async function openProfile() {
  key = currentProfile(profiles).key;
  state = loadState(localStorage, key);
  tab = localStorage.getItem(tabKey()) || (profiles.current === 'p1' ? localStorage.getItem('daily.tab') : null) || 'gym';
  // The two built-in course plans belong to the first profile only; other people start without them.
  const owner = currentProfile(profiles).key === KEY;
  if (!owner) {
    if (!state.settings.seedsDropped) { state = dropSeedCourses(state); saveState(state, localStorage, key); }
    return;
  }
  // Seed the two course plans until it has worked once (first run offline, or data was unreadable).
  if (!state.settings.seeded && !state.courses.length) {
    try { state = { ...state, courses: await loadSeedCourses(), settings: { ...state.settings, seeded: true } }; } catch { /* retry next launch */ }
    saveState(state, localStorage, key);
  } else if (!state.settings.seeded) {
    state = { ...state, settings: { ...state.settings, seeded: true } };
    saveState(state, localStorage, key);
  }
}

// The person's theme. Their profile colour replaces the theme's accent, unless it is the default one.
function applyTheme() {
  const t = themeOf(state), el = document.documentElement;
  const accent = profileColor(profiles, profiles.current);
  el.dataset.theme = t.id;
  try { localStorage.setItem('daily.theme', t.id); } catch { /* storage full */ }
  el.toggleAttribute('data-own', accent !== PROFILE_COLORS[0]);
  el.style.setProperty('--own', accent);
  document.querySelector('meta[name=theme-color]').content = t.bg;
  themeNative(t);
}

export function render() {
  applyTheme();
  const nav = document.querySelector('nav');
  if (isLocked()) {
    nav.hidden = true;
    view.replaceChildren(lockScreen());
    return;
  }
  nav.hidden = false;
  const on = state.settings.sections;
  const shown = [...SECTIONS.filter(([id]) => on[id]).map(([id]) => id), 'settings'];
  if (!shown.includes(tab)) tab = shown[0];
  for (const b of document.querySelectorAll('nav button')) {
    b.hidden = !shown.includes(b.dataset.tab);
    b.classList.toggle('active', b.dataset.tab === tab);
  }
  view.replaceChildren();
  const root = h('section.screen');
  view.append(root);
  screens[tab].render(root);
}

async function start() {
  await openProfile();
  document.querySelector('nav').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (b) navigate(b.dataset.tab);
  });
  // Re-render when the app comes back to the foreground (overdue check, current week, today).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > RELOCK_MS) { unlocked.clear(); document.querySelectorAll('.sheet-backdrop').forEach(x => x.remove()); }
    hiddenAt = null;
    state = loadState(localStorage, key); syncNative(); render();
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); // pick up a new version on resume
  });
  syncNative();
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Old versions served from cache: when a new worker takes over, reload once to show the new version.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  }
}

start();
