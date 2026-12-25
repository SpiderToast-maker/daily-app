// App entry: holds the current profile's state, saves it, renders the current tab.
import { loadState, saveState } from './lib/store.js';
import { loadProfiles, saveProfiles, currentProfile } from './lib/profiles.js';
import { isNative, remindersFor, syncReminders } from './lib/native.js';
import { h, toast } from './ui/dom.js';
import * as gym from './ui/gym.js';
import * as study from './ui/study.js';
import * as schedule from './ui/schedule.js';
import * as learn from './ui/learn.js';
import * as settings from './ui/settings.js';

// Sections a profile can switch on or off. Settings is always there.
export const SECTIONS = [['gym', 'Gym'], ['study', 'Study'], ['schedule', 'Schedule'], ['learn', 'Learn']];
const screens = { gym, study, schedule, learn, settings };
let profiles = loadProfiles();
let key = currentProfile(profiles).key;
let state;
let tab;
const view = document.getElementById('view');
const tabKey = () => `daily.tab.${profiles.current}`;

export const getState = () => state;
export const getProfiles = () => profiles;

// iOS app only: keep the waiting notifications equal to the running sessions of all profiles.
async function syncNative() {
  if (!isNative()) return;
  const states = profiles.list.map(p => ({ key: p.key, name: p.name, state: p.key === key ? state : loadState(localStorage, p.key) }));
  const list = remindersFor(states);
  if (!(await syncReminders(list)) && list.length) toast('Notifications are off: allow them in iPhone Settings → Daily', 5000);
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
  // Seed the two course plans until it has worked once (first run offline, or data was unreadable).
  if (!state.settings.seeded && !state.courses.length) {
    try { state = { ...state, courses: await loadSeedCourses(), settings: { ...state.settings, seeded: true } }; } catch { /* retry next launch */ }
    saveState(state, localStorage, key);
  } else if (!state.settings.seeded) {
    state = { ...state, settings: { ...state.settings, seeded: true } };
    saveState(state, localStorage, key);
  }
}

export function render() {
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
    if (document.hidden) return;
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
