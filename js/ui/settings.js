import { getState, update, loadSeedCourses, getProfiles, changeProfiles, unlock, lockNow, SECTIONS } from '../app.js';
import { exportBackup, importBackup, KEY } from '../lib/store.js';
import { addSplit, renameSplit, moveSplit, deleteSplit, setInRotation } from '../lib/gym.js';
import { renameProfile, recolorProfile, switchProfile, deleteProfile, currentProfile, profileColor, hasPin, setProfilePin, PROFILE_COLORS } from '../lib/profiles.js';
import { avatar, colorPicker, newProfileSheet, askPin, choosePin } from './profiles.js';
import { isNative, expiryNative, expiryLine, setWarningsNative, testNotificationNative } from '../lib/native.js';
import { THEMES, themeOf } from '../lib/themes.js';
import { h, saveFile, pickFile, toast, openSheet } from './dom.js';

const gymApply = fn => update(fn);
const studyApply = fn => update(x => ({ ...x, study: fn(x.study) }));
const GYM_WORDS = { splits: 'Split days', newSplit: 'New split day name', split: 'split day', rotation: true };
const STUDY_WORDS = { splits: 'Subjects', newSplit: 'New subject name', split: 'subject' };

export function render(root) {
  const s = getState();
  const st = s.settings;
  const on = st.sections;
  const reg = getProfiles();

  // h() skips null and flattens arrays; root.append would print them as text.
  root.append(h('div', {},
    h('h1', {}, 'Settings'),

    h('h3', {}, 'Theme'),
    h('div.themes', { role: 'radiogroup', 'aria-label': 'Theme' }, THEMES.map(t => h('button', {
      className: themeOf(s) === t ? 'on' : '', role: 'radio', 'aria-checked': String(themeOf(s) === t),
      onclick: () => update(x => ({ ...x, settings: { ...x.settings, theme: t.id } })),
    }, h('span.tprev', { 'data-theme': t.id }, h('b'), h('i', { style: { '--c': '#f5a94b' } }), h('i', { style: { '--c': '#5fd08a' } })), t.name))),

    isNative() ? [h('h3', {}, 'Reinstall'), reinstallCard()] : null,

    h('h3', {}, 'People on this phone'),
    h('div.card', {},
      reg.list.map(p => h('button', {
        className: `prow${p.id === reg.current ? ' me' : ''}`,
        onclick: () => { if (p.id !== reg.current) { changeProfiles(switchProfile(reg, p.id)); toast(`Hi, ${p.name}`); } },
      }, avatar(p, '', reg), h('span.grow', {}, p.name),
        h('span.small.muted', {}, p.id === reg.current ? 'using now' : hasPin(reg, p.id) ? 'PIN · switch' : 'switch'))),
      h('button.link', { onclick: newProfileSheet }, '+ Add a person')),

    h('h3', {}, `${currentProfile(reg).name}'s profile`),
    h('div.card', {},
      h('label', { style: { marginTop: '2px' } }, 'Name'),
      h('input', {
        value: currentProfile(reg).name, maxLength: 30,
        onchange: e => { const n = e.target.value.trim(); if (n && n !== currentProfile(getProfiles()).name) changeProfiles(renameProfile(getProfiles(), reg.current, n)); },
      }),
      h('label', {}, 'Colour'),
      colorPicker(PROFILE_COLORS.indexOf(profileColor(reg, reg.current)), i => changeProfiles(recolorProfile(getProfiles(), reg.current, i))),
      h('label', {}, 'PIN'),
      hasPin(reg, reg.current)
        ? [h('p.small.muted', { style: { margin: '0 0 8px' } }, 'On. Asked when the app opens, after 5 minutes away, or after Lock now.'),
          h('button.btn.primary.block', { onclick: lockNow }, 'Lock now'),
          h('div.row', {}, h('button.btn.grow', { onclick: changePin }, 'Change PIN'), h('button.btn.grow', { onclick: removePin }, 'Remove PIN'))]
        : [h('p.small.muted', { style: { margin: '0 0 8px' } }, 'Off. Anyone with this phone can open this profile.'),
          h('button.btn.block', { onclick: setPin }, 'Set PIN')],
      reg.list.length > 1 ? h('button.btn.block.danger', { style: { marginTop: '14px' }, onclick: removeProfile }, `Delete ${currentProfile(reg).name} and all their data`) : null),

    h('h3', {}, 'Sections'),
    h('div.card', {},
      SECTIONS.map(([id, name]) => h('label.row.toggle', {},
        h('span.grow', {}, name),
        h('input', {
          type: 'checkbox', checked: on[id], style: { width: 'auto' },
          onchange: e => update(x => ({ ...x, settings: { ...x.settings, sections: { ...x.settings.sections, [id]: e.target.checked } } })),
        })))),

    h('h3', {}, `Backup (${currentProfile(reg).name})`),
    h('div.card', {},
      h('p.small.muted', {}, st.lastBackupAt
        ? `Last backup: ${new Date(st.lastBackupAt).toLocaleString()}`
        : 'No backup yet. iPhone can clear web app data, so save one to Files now and then.'),
      reg.list.length > 1 ? h('p.small.muted', {}, 'A backup holds only this person\'s data. Switch person to back up theirs.') : null,
      h('button.btn.primary.block', { onclick: doExport }, 'Save backup'),
      h('button.btn.block', { onclick: doImport }, 'Restore from backup…')),

    on.gym || on.study ? h('h3', {}, 'Timer') : null,
    on.gym || on.study ? h('div.card', {}, h('p.small.muted', {}, 'Hold Start for 1 second to start one hour right away.'), h('p.small.muted', {}, isNative()
      ? 'When a session reaches its expected end, an alarm rings, also in silent mode. "More time" moves it and "Stop" cancels it.'
      : 'When you start a session the app makes a calendar event with an alarm at your expected end time. Tap "Add to Calendar" when iPhone asks.')) : null,

    on.gym ? [h('h3', {}, 'Split days'), h('div.card', {}, splitsEditor(s, gymApply, GYM_WORDS))] : null,
    on.study ? [h('h3', {}, 'Subjects'), h('div.card', {},
      s.study.splits.length ? null : h('p.small.muted', {}, 'Add the subjects you study. You pick one when you stop a session.'),
      splitsEditor(s.study, studyApply, STUDY_WORDS))] : null,

    on.learn && currentProfile(reg).key === KEY ? [h('h3', {}, 'Courses'), h('div.card', {},
      h('p.small.muted', {}, 'Reload the CS231n and Communication Interfaces plans. Your own courses stay; the two plans lose their checkmarks.'),
      h('button.btn.block.danger', { onclick: resetCourses }, 'Reset course plans'))] : null,

    h('p.small.muted', { style: { textAlign: 'center', marginTop: '24px' } }, 'Ripple · v6'),
  ));
}

// iOS app only: when it has to be installed again, and which warnings come before that.
const WARN = [[1440, '24 h'], [720, '12 h'], [360, '6 h'], [180, '3 h'], [120, '2 h'], [60, '1 h'], [30, '30 min'], [5, '5 min']];
function reinstallCard() {
  const line = h('p.small', { style: { marginTop: 0 } }, 'Checking…');
  const chips = h('div.chips.warn', {});
  const show = x => {
    line.textContent = expiryLine(x);
    chips.replaceChildren(...WARN.map(([m, t]) => {
      const on = x.minutes.includes(m);
      return h('button', {
        className: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on),
        onclick: () => setWarningsNative(on ? x.minutes.filter(v => v !== m) : [...x.minutes, m]).then(show, failed),
      }, t);
    }));
  };
  const failed = () => { line.textContent = 'Could not check.'; };
  expiryNative().then(show, failed);
  return h('div.card', {}, line,
    h('label', {}, 'Warn me before'), chips,
    h('p.small.muted', {}, 'Set again by itself after every reinstall, when you open Ripple.'),
    h('button.btn.block', {
      onclick: async () => {
        const ok = await testNotificationNative().catch(() => false);
        toast(ok ? 'Coming in 5 seconds' : 'Notifications are off: iPhone Settings → Notifications → Ripple', 4500);
      },
    }, 'Send a test notification'));
}

// Edits a list of splits (gym split days or study subjects). `apply(fn)` runs fn on the part of the
// state that holds `splits`; `w` holds the words.
export function splitsEditor(s, apply, w) {
  return h('div', {},
    w.rotation ? h('p.small.muted', { style: { marginTop: 0 } }, 'Ticked days take turns, in this order. The next one is chosen when you start.') : null,
    s.splits.map((sp, i) => h('div.row', { style: { margin: '6px 0' } },
      w.rotation ? h('input.tick', { type: 'checkbox', checked: !sp.off, 'aria-label': `${sp.name} in the rotation`, onchange: e => apply(x => setInRotation(x, sp.id, e.target.checked)) }) : null,
      h('input.grow', { value: sp.name, onchange: e => { const v = e.target.value.trim(); if (v) apply(x => renameSplit(x, sp.id, v)); } }),
      h('button.icon', { disabled: i === 0, onclick: () => apply(x => moveSplit(x, sp.id, -1)), 'aria-label': 'Move up' }, '↑'),
      h('button.icon', { disabled: i === s.splits.length - 1, onclick: () => apply(x => moveSplit(x, sp.id, 1)), 'aria-label': 'Move down' }, '↓'),
      h('button.icon', { onclick: () => { if (confirm(`Delete "${sp.name}"? Past sessions keep their name.`)) apply(x => deleteSplit(x, sp.id)); }, 'aria-label': 'Delete' }, '✕'))),
    h('button.link', { onclick: () => { const n = prompt(w.newSplit); if (n?.trim()) apply(x => addSplit(x, n.trim())); } }, `+ Add ${w.split}`));
}

function setPin() {
  choosePin(rec => {
    const reg = getProfiles();
    unlock(reg.current);
    changeProfiles(setProfilePin(reg, reg.current, rec));
    toast('PIN set');
  });
}

function changePin() {
  const p = currentProfile(getProfiles());
  askPin(p, 'Current PIN', () => setPin());
}

function removePin() {
  const p = currentProfile(getProfiles());
  askPin(p, 'Current PIN', () => { changeProfiles(setProfilePin(getProfiles(), p.id, null)); toast('PIN removed'); });
}

function removeProfile() {
  const p = currentProfile(getProfiles());
  if (p.pin) askPin(p, `PIN to delete ${p.name}`, reallyRemove); else reallyRemove();
}

function reallyRemove() {
  const reg = getProfiles();
  const p = currentProfile(reg);
  if (!confirm(`Delete the profile "${p.name}" and ALL its data? Save a backup first if you may want it back.`)) return;
  changeProfiles(deleteProfile(reg, p.id), { drop: p.key });
  toast('Profile deleted');
}

async function doExport() {
  const now = new Date();
  const who = currentProfile(getProfiles()).name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'profile';
  const name = `ripple-backup-${who}-${now.toISOString().slice(0, 10)}.json`;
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
  if (!confirm(`Replace ALL of ${currentProfile(getProfiles()).name}'s data with this backup? Other people are not changed.`)) return;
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
