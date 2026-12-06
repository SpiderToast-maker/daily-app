import { getState, update, loadSeedCourses, getProfiles, changeProfiles, SECTIONS } from '../app.js';
import { exportBackup, importBackup } from '../lib/store.js';
import { addSplit, renameSplit, moveSplit, deleteSplit } from '../lib/gym.js';
import { addProfile, renameProfile, switchProfile, deleteProfile, currentProfile } from '../lib/profiles.js';
import { h, saveFile, pickFile, toast, openSheet } from './dom.js';

const gymApply = fn => update(fn);
const studyApply = fn => update(x => ({ ...x, study: fn(x.study) }));
const GYM_WORDS = { splits: 'Split days', newSplit: 'New split day name', split: 'split day' };
const STUDY_WORDS = { splits: 'Subjects', newSplit: 'New subject name', split: 'subject' };

export function render(root) {
  const s = getState();
  const st = s.settings;
  const on = st.sections;
  const reg = getProfiles();

  // h() skips null and flattens arrays; root.append would print them as text.
  root.append(h('div', {},
    h('h1', {}, 'Settings'),

    h('h3', {}, 'Profile'),
    h('div.card', {},
      h('div.seg', {}, reg.list.map(p => h('button', {
        className: p.id === reg.current ? 'on' : '',
        onclick: () => { if (p.id !== reg.current) { changeProfiles(switchProfile(reg, p.id)); toast(`Profile: ${p.name}`); } },
      }, p.name))),
      h('div.row', {},
        h('button.link', { onclick: newProfile }, '+ New profile'),
        h('span.grow'),
        h('button.link', { onclick: () => { const n = prompt('Profile name', currentProfile(reg).name)?.trim(); if (n) changeProfiles(renameProfile(reg, reg.current, n)); } }, 'Rename'),
        reg.list.length > 1 ? h('button.link', { style: { marginLeft: '14px' }, onclick: removeProfile }, 'Delete') : null)),

    h('h3', {}, 'Sections'),
    h('div.card', {},
      SECTIONS.map(([id, name]) => h('label.row.toggle', {},
        h('span.grow', {}, name),
        h('input', {
          type: 'checkbox', checked: on[id], style: { width: 'auto' },
          onchange: e => update(x => ({ ...x, settings: { ...x.settings, sections: { ...x.settings.sections, [id]: e.target.checked } } })),
        })))),

    h('h3', {}, 'Backup'),
    h('div.card', {},
      h('p.small.muted', {}, st.lastBackupAt
        ? `Last backup: ${new Date(st.lastBackupAt).toLocaleString()}`
        : 'No backup yet. iPhone can clear web app data, so save one to Files now and then.'),
      h('button.btn.primary.block', { onclick: doExport }, 'Save backup'),
      h('button.btn.block', { onclick: doImport }, 'Restore from backup…')),

    on.gym || on.study ? h('h3', {}, 'Timer reminder') : null,
    on.gym || on.study ? h('div.card', {},
      h('div.seg', {},
        ['shortcut', 'calendar'].map(m => h('button', {
          className: st.reminderMethod === m ? 'on' : '',
          onclick: () => update(x => ({ ...x, settings: { ...x.settings, reminderMethod: m } })),
        }, m === 'shortcut' ? 'Shortcut timer' : 'Calendar alarm'))),
      st.reminderMethod === 'shortcut' ? shortcutHelp(st) : h('p.small.muted', {},
        'When you start a session the app makes a calendar event with an alarm at your expected end time. Tap "Add to Calendar" when iPhone asks.')) : null,

    on.gym ? [h('h3', {}, 'Split days'), h('div.card', {}, splitsEditor(s, gymApply, GYM_WORDS))] : null,
    on.study ? [h('h3', {}, 'Subjects'), h('div.card', {},
      s.study.splits.length ? null : h('p.small.muted', {}, 'Add the subjects you study. You pick one when you stop a session.'),
      splitsEditor(s.study, studyApply, STUDY_WORDS))] : null,

    on.learn ? [h('h3', {}, 'Courses'), h('div.card', {},
      h('p.small.muted', {}, 'Reload the CS231n and Communication Interfaces plans. Your own courses stay; the two plans lose their checkmarks.'),
      h('button.btn.block.danger', { onclick: resetCourses }, 'Reset course plans'))] : null,

    h('p.small.muted', { style: { textAlign: 'center', marginTop: '24px' } }, 'Daily · v2'),
  ));
}

function shortcutHelp(st) {
  const name = st.shortcutName || 'Gym Timer';
  return h('div', {},
    h('ol.small', {},
      h('li', {}, 'Open the Shortcuts app → + (new shortcut).'),
      h('li', {}, 'Add the action "Start Timer".'),
      h('li', {}, 'Tap its duration, choose "Shortcut Input", and set the unit to minutes.'),
      h('li', {}, `Name the shortcut exactly: ${name} (or type its name below)`)),
    h('input', {
      value: name, placeholder: 'Shortcut name',
      onchange: e => { const v = e.target.value.trim(); if (v) update(x => ({ ...x, settings: { ...x.settings, shortcutName: v } })); },
    }),
    h('ol.small', { start: 5 },
      h('li', {}, 'Come back here and switch on the toggle below.')),
    h('label.row', {},
      h('input', {
        type: 'checkbox', checked: st.shortcutReady, style: { width: 'auto' },
        onchange: e => update(x => ({ ...x, settings: { ...x.settings, shortcutReady: e.target.checked } })),
      }),
      h('span', {}, `I've set up "${name}"`)),
    h('button.btn.block', { onclick: () => { location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=1`; } }, 'Test it (1 minute timer)'));
}

// Edits a list of splits (gym split days or study subjects). `apply(fn)` runs fn on the part of the
// state that holds `splits`; `w` holds the words.
export function splitsEditor(s, apply, w) {
  return h('div', {},
    s.splits.map((sp, i) => h('div.row', { style: { margin: '6px 0' } },
      h('input.grow', { value: sp.name, onchange: e => { const v = e.target.value.trim(); if (v) apply(x => renameSplit(x, sp.id, v)); } }),
      h('button.icon', { disabled: i === 0, onclick: () => apply(x => moveSplit(x, sp.id, -1)), 'aria-label': 'Move up' }, '↑'),
      h('button.icon', { disabled: i === s.splits.length - 1, onclick: () => apply(x => moveSplit(x, sp.id, 1)), 'aria-label': 'Move down' }, '↓'),
      h('button.icon', { onclick: () => { if (confirm(`Delete "${sp.name}"? Past sessions keep their name.`)) apply(x => deleteSplit(x, sp.id)); }, 'aria-label': 'Delete' }, '✕'))),
    h('button.link', { onclick: () => { const n = prompt(w.newSplit); if (n?.trim()) apply(x => addSplit(x, n.trim())); } }, `+ Add ${w.split}`));
}

function newProfile() {
  const name = h('input', { placeholder: 'Name', maxLength: 30 });
  const picks = Object.fromEntries(SECTIONS.map(([id]) => [id, h('input', { type: 'checkbox', checked: true, style: { width: 'auto' } })]));
  openSheet('New profile', close => h('div', {},
    h('p.small.muted', {}, 'A profile has its own sessions, subjects, schedule and settings. Switch between profiles here in Settings.'),
    h('label', {}, 'Name'), name,
    h('label', {}, 'Sections'),
    SECTIONS.map(([id, label]) => h('label.row.toggle', {}, h('span.grow', {}, label), picks[id])),
    h('button.btn.primary.block', {
      style: { marginTop: '16px' },
      onclick: () => {
        const n = name.value.trim();
        if (!n) { toast('Give the profile a name'); return; }
        close();
        const sections = Object.fromEntries(SECTIONS.map(([id]) => [id, picks[id].checked]));
        changeProfiles(addProfile(getProfiles(), n), { sections });
        toast(`Profile: ${n}`);
      },
    }, 'Create')));
  setTimeout(() => name.focus(), 50);
}

function removeProfile() {
  const reg = getProfiles();
  const p = currentProfile(reg);
  if (!confirm(`Delete the profile "${p.name}" and ALL its data? Save a backup first if you may want it back.`)) return;
  changeProfiles(deleteProfile(reg, p.id), { drop: p.key });
  toast('Profile deleted');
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
