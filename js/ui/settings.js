import { getState, update, loadSeedCourses } from '../app.js';
import { exportBackup, importBackup } from '../lib/store.js';
import { addSplit, renameSplit, moveSplit, deleteSplit } from '../lib/gym.js';
import { h, saveFile, pickFile, toast } from './dom.js';

export function render(root) {
  const s = getState();
  const st = s.settings;

  root.append(
    h('h1', {}, 'Settings'),

    h('h3', {}, 'Backup'),
    h('div.card', {},
      h('p.small.muted', {}, st.lastBackupAt
        ? `Last backup: ${new Date(st.lastBackupAt).toLocaleString()}`
        : 'No backup yet. iPhone can clear web app data, so save one to Files now and then.'),
      h('button.btn.primary.block', { onclick: doExport }, 'Save backup'),
      h('button.btn.block', { onclick: doImport }, 'Restore from backup…')),

    h('h3', {}, 'Gym reminder'),
    h('div.card', {},
      h('div.seg', {},
        ['shortcut', 'calendar'].map(m => h('button', {
          className: st.reminderMethod === m ? 'on' : '',
          onclick: () => update(x => ({ ...x, settings: { ...x.settings, reminderMethod: m } })),
        }, m === 'shortcut' ? 'Shortcut timer' : 'Calendar alarm'))),
      st.reminderMethod === 'shortcut' ? shortcutHelp(st) : h('p.small.muted', {},
        'When you start a session the app makes a calendar event with an alarm at your expected end time. Tap "Add to Calendar" when iPhone asks.')),

    h('h3', {}, 'Split days'),
    h('div.card', {}, splitsEditor(s)),

    h('h3', {}, 'Courses'),
    h('div.card', {},
      h('p.small.muted', {}, 'Reload the CS231n and Communication Interfaces plans. Your own courses stay; the two plans lose their checkmarks.'),
      h('button.btn.block.danger', { onclick: resetCourses }, 'Reset course plans')),

    h('p.small.muted', { style: { textAlign: 'center', marginTop: '24px' } }, 'Daily · v1'),
  );
}

function shortcutHelp(st) {
  return h('div', {},
    h('ol.small', {},
      h('li', {}, 'Open the Shortcuts app → + (new shortcut).'),
      h('li', {}, 'Add the action "Start Timer".'),
      h('li', {}, 'Tap its duration, choose "Shortcut Input", and set the unit to minutes.'),
      h('li', {}, 'Name the shortcut exactly: Gym Timer'),
      h('li', {}, 'Come back here and switch on the toggle below.')),
    h('label.row', {},
      h('input', {
        type: 'checkbox', checked: st.shortcutReady, style: { width: 'auto' },
        onchange: e => update(x => ({ ...x, settings: { ...x.settings, shortcutReady: e.target.checked } })),
      }),
      h('span', {}, 'I\'ve set up "Gym Timer"')),
    h('button.btn.block', { onclick: () => { location.href = 'shortcuts://run-shortcut?name=Gym%20Timer&input=text&text=1'; } }, 'Test it (1 minute timer)'));
}

export function splitsEditor(s) {
  return h('div', {},
    s.splits.map((sp, i) => h('div.row', { style: { margin: '6px 0' } },
      h('input.grow', { value: sp.name, onchange: e => { const v = e.target.value.trim(); if (v) update(x => renameSplit(x, sp.id, v)); } }),
      h('button.icon', { disabled: i === 0, onclick: () => update(x => moveSplit(x, sp.id, -1)), 'aria-label': 'Move up' }, '↑'),
      h('button.icon', { disabled: i === s.splits.length - 1, onclick: () => update(x => moveSplit(x, sp.id, 1)), 'aria-label': 'Move down' }, '↓'),
      h('button.icon', { onclick: () => { if (confirm(`Delete "${sp.name}"? Past sessions keep their name.`)) update(x => deleteSplit(x, sp.id)); }, 'aria-label': 'Delete' }, '✕'))),
    h('button.link', { onclick: () => { const n = prompt('New split day name'); if (n?.trim()) update(x => addSplit(x, n.trim())); } }, '+ Add split day'));
}

async function doExport() {
  const now = new Date();
  const name = `daily-backup-${now.toISOString().slice(0, 10)}.json`;
  const snapshot = { ...getState(), settings: { ...getState().settings, lastBackupAt: now.toISOString() } };
  if (!(await saveFile(name, exportBackup(snapshot), 'application/json'))) return;
  update(x => ({ ...x, settings: { ...x.settings, lastBackupAt: now.toISOString() } }));
  toast('Backup saved');
}

async function doImport() {
  const text = await pickFile('application/json,.json');
  if (!text) return;
  let next;
  try { next = importBackup(text); } catch (e) { toast(e.message); return; }
  if (!confirm('Replace ALL data in the app with this backup?')) return;
  update(() => next);
  toast('Backup restored');
}

async function resetCourses() {
  if (!confirm('Reload the CS231n and Communication Interfaces plans? Their checkmarks will be cleared.')) return;
  try {
    const seeds = await loadSeedCourses();
    const ids = new Set(seeds.map(c => c.id));
    update(x => ({ ...x, courses: [...seeds, ...x.courses.filter(c => !ids.has(c.id))] }));
    toast('Course plans reloaded');
  } catch { toast('Could not load the plans (offline?)'); }
}
