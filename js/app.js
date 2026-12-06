// App entry: holds state, saves it, renders the current tab.
import { loadState, saveState, backupOverdue, KEY } from './lib/store.js';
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
  const firstRun = !localStorage.getItem(KEY);
  state = loadState();
  if (firstRun) {
    try { state = { ...state, courses: await loadSeedCourses() }; } catch { /* offline first run: courses stay empty */ }
    saveState(state);
  }
  document.querySelector('nav').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (b) navigate(b.dataset.tab);
  });
  // Re-render when the app comes back to the foreground (overdue check, current week, today).
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { state = loadState(); render(); } });
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
}

start();
