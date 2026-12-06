// App entry: holds state, saves it, renders the current tab.
import { loadState, saveState, backupOverdue } from './lib/store.js';
import { h } from './ui/dom.js';
import * as gym from './ui/gym.js';
import * as schedule from './ui/schedule.js';
import * as learn from './ui/learn.js';
import * as settings from './ui/settings.js';

const screens = { gym, schedule, learn, settings };
let state;
let tab = localStorage.getItem('daily.tab') || 'gym';
const view = document.getElementById('view');

export const getState = () => state;

export function update(fn, { render: rerender = true } = {}) {
  state = fn(state);
  saveState(state);
  if (rerender) render();
}

export function navigate(next) {
  tab = next;
  localStorage.setItem('daily.tab', tab);
  render();
  window.scrollTo(0, 0);
}

export async function loadSeedCourses() {
  const files = ['data/cs231n.json', 'data/comm-interfaces.json'];
  return Promise.all(files.map(f => fetch(f).then(r => r.json())));
}

export function render() {
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('active', b.dataset.tab === tab);
  view.replaceChildren();
  if (backupOverdue(state) && (state.sessions.length || state.events.length)) {
    view.append(h('button.banner', { onclick: () => navigate('settings') }, 'Back up your data: last backup was over 2 weeks ago (or never). Tap here.'));
  }
  const root = h('section.screen');
  view.append(root);
  screens[tab].render(root);
}

async function start() {
  state = loadState();
  // Seed the two course plans until it has worked once (first run offline, or data was unreadable).
  if (!state.settings.seeded && !state.courses.length) {
    try { state = { ...state, courses: await loadSeedCourses(), settings: { ...state.settings, seeded: true } }; } catch { /* retry next launch */ }
    saveState(state);
  } else if (!state.settings.seeded) {
    state = { ...state, settings: { ...state.settings, seeded: true } };
    saveState(state);
  }
  document.querySelector('nav').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (b) navigate(b.dataset.tab);
  });
  // Re-render when the app comes back to the foreground (overdue check, current week, today).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    state = loadState(); render();
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); // pick up a new version on resume
  });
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
