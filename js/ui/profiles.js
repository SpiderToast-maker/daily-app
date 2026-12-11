// Profile pieces shared by every screen: the coloured avatar, the switcher at the top, and the
// sheets to add a person or pick a colour.
import { getProfiles, changeProfiles, profileState, navigate, SECTIONS } from '../app.js';
import { addProfile, switchProfile, profileColor, initials, PROFILE_COLORS } from '../lib/profiles.js';
import { elapsedMs } from '../lib/gym.js';
import { h, openSheet, toast, fmtClock } from './dom.js';

export function avatar(p, size = '', reg = getProfiles()) {
  return h(`span.avatar${size ? `.${size}` : ''}`, { style: { background: profileColor(reg, p.id) }, 'aria-hidden': 'true' }, initials(p.name));
}

// What a profile is doing right now: [{ kind: 'gym' | 'study', active }].
export function runningOf(st) {
  if (!st) return [];
  const out = [];
  if (st.activeSession) out.push({ kind: 'gym', active: st.activeSession });
  if (st.study?.activeSession) out.push({ kind: 'study', active: st.study.activeSession });
  return out;
}

const runLabel = r => `${r.kind === 'gym' ? 'At the gym' : 'Studying'} · ${fmtClock(elapsedMs(r.active, new Date()))}`;

// The bar at the top of every screen: who is using the app, and who else has a timer running.
export function topbar() {
  const reg = getProfiles();
  const me = reg.list.find(p => p.id === reg.current) ?? reg.list[0];
  const others = reg.list.filter(p => p.id !== me.id)
    .map(p => ({ p, run: runningOf(profileState(p.id)) })).filter(x => x.run.length);
  return h('div.topbar', {},
    h('button.who', { onclick: openSwitcher, 'aria-label': `Profile: ${me.name}. Change profile` },
      avatar(me), h('span.name', {}, me.name), h('span.caret', {}, '▾')),
    others.length ? h('button.live', { onclick: openSwitcher, title: others.map(x => `${x.p.name}: ${runLabel(x.run[0])}`).join('\n') },
      h('span.dot'), h('span.stack', {}, others.slice(0, 3).map(x => avatar(x.p, 'xs', reg))),
      h('span.small', {}, others.length === 1 ? `${others[0].p.name} ${others[0].run[0].kind === 'gym' ? 'at gym' : 'studying'}` : `${others.length} busy`)) : null);
}

export function openSwitcher() {
  openSheet('Who is using Daily?', close => {
    const reg = getProfiles();
    return h('div', {},
      h('div.people', {}, reg.list.map(p => {
        const st = profileState(p.id);
        const run = runningOf(st);
        const on = st ? SECTIONS.filter(([id]) => st.settings.sections[id]).map(([, n]) => n).join(' · ') : '';
        const isMe = p.id === reg.current;
        return h('button', {
          className: `person${isMe ? ' me' : ''}`,
          style: { '--pc': profileColor(reg, p.id) },
          onclick: () => {
            close();
            if (!isMe) { changeProfiles(switchProfile(getProfiles(), p.id)); toast(`Hi, ${p.name}`); }
          },
        },
          avatar(p, 'lg', reg),
          h('span.grow', {},
            h('div.pname', {}, p.name),
            h('div.small.muted', {}, run.length ? h('span.busy', {}, run.map(runLabel).join(' · ')) : on || 'No sections on')),
          isMe ? h('span.check', { 'aria-label': 'Current profile' }, '✓') : null);
      })),
      h('button.btn.block', { onclick: () => { close(); newProfileSheet(); } }, '+ Add a person'),
      h('button.link', { style: { display: 'block', margin: '6px auto 0' }, onclick: () => { close(); navigate('settings'); } }, 'Manage profiles'));
  });
}

// A row of colour dots; `onpick(index)` is called when one is tapped.
export function colorPicker(selected, onpick) {
  const row = h('div.colors', { role: 'radiogroup', 'aria-label': 'Colour' });
  PROFILE_COLORS.forEach((c, i) => row.append(h('button', {
    className: `swatch${i === selected ? ' on' : ''}`, style: { background: c }, role: 'radio', 'aria-checked': String(i === selected), 'aria-label': `Colour ${i + 1}`,
    onclick: e => { for (const b of row.children) { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); } e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); onpick(i); },
  })));
  return row;
}

export function newProfileSheet() {
  const reg = getProfiles();
  const name = h('input', { placeholder: 'Name', maxLength: 30, autocomplete: 'off' });
  // Preselect the colour addProfile would choose, so what you see is what you get.
  let color = addProfile(reg, '').list.at(-1).color;
  const picks = Object.fromEntries(SECTIONS.map(([id]) => [id, h('input', { type: 'checkbox', checked: true, style: { width: 'auto' } })]));
  openSheet('New person', close => h('div', {},
    h('p.small.muted', {}, 'Each person has their own sessions, subjects, schedule, courses and backup. Switch with the name at the top of the screen.'),
    h('label', {}, 'Name'), name,
    h('label', {}, 'Colour'), colorPicker(color, i => { color = i; }),
    h('label', {}, 'Sections'),
    SECTIONS.map(([id, label]) => h('label.row.toggle', {}, h('span.grow', {}, label), picks[id])),
    h('button.btn.primary.block', {
      style: { marginTop: '16px' },
      onclick: () => {
        const n = name.value.trim();
        if (!n) { toast('Give the profile a name'); return; }
        if (getProfiles().list.some(p => p.name.toLowerCase() === n.toLowerCase())) { toast(`There is already a profile called ${n}`); return; }
        close();
        const sections = Object.fromEntries(SECTIONS.map(([id]) => [id, picks[id].checked]));
        changeProfiles(addProfile(getProfiles(), n, color), { sections });
        toast(`Hi, ${n}`);
      },
    }, 'Create')));
  setTimeout(() => name.focus(), 50);
}
