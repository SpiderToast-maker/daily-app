// Profile pieces shared by every screen: the coloured avatar, the name at the top, the lock screen,
// the PIN keypad, and the sheet to add a person. Switching person happens only in Settings
// (and on the lock screen, which has to offer a way out).
import { getProfiles, changeProfiles, unlock, lockNow, SECTIONS } from '../app.js';
import { addProfile, switchProfile, profileColor, initials, hasPin, setProfilePin, PROFILE_COLORS } from '../lib/profiles.js';
import { makePin, checkPin, validPin } from '../lib/pin.js';
import { h, openSheet, toast } from './dom.js';

export function avatar(p, size = '', reg = getProfiles()) {
  return h(`span.avatar${size ? `.${size}` : ''}`, { style: { background: profileColor(reg, p.id) }, 'aria-hidden': 'true' }, initials(p.name));
}

// The top of every screen: whose data this is (not a button), and "Lock" for a profile with a PIN.
export function topbar() {
  const reg = getProfiles();
  const me = reg.list.find(p => p.id === reg.current) ?? reg.list[0];
  return h('div.topbar', {},
    h('div.who', { 'aria-label': `Profile: ${me.name}` }, avatar(me), h('span.name', {}, me.name)),
    hasPin(reg, me.id) ? h('button.lockbtn', { onclick: lockNow, 'aria-label': 'Lock this profile' }, lockIcon(), 'Lock') : null);
}

function lockIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '15'); svg.setAttribute('height', '15'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/>';
  return svg;
}

// A number pad with dots. `len` digits (or "OK" for a new PIN of 4–8) calls `onpin(pin, fail)`;
// fail(message) shakes the dots and clears them.
function keypad({ len = null, onpin }) {
  let pin = '';
  let wait = 0;
  const dots = h('div.pindots', { 'aria-live': 'polite' });
  const msg = h('p.small.muted.pinmsg', {}, ' ');
  const paint = () => {
    const n = len || Math.max(4, pin.length);
    dots.replaceChildren(...Array.from({ length: n }, (_, i) => h('span', { className: i < pin.length ? 'on' : '' })));
  };
  let tries = 0;
  const fail = text => {
    tries++;
    pin = ''; paint();
    dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
    // After 5 wrong tries in a row, wait 30 seconds before the next one.
    if (tries >= 5) { wait = Date.now() + 30e3; tries = 0; msg.textContent = 'Too many tries. Wait 30 seconds.'; } else msg.textContent = text;
  };
  const submit = () => { if (Date.now() < wait) { msg.textContent = 'Wait a moment, then try again.'; pin = ''; paint(); return; } onpin(pin, fail); };
  const press = k => {
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'ok') { if (validPin(pin)) submit(); else msg.textContent = 'Use 4 to 8 digits'; return; }
    else if (pin.length < (len || 8)) pin += k;
    paint();
    if (len && pin.length === len) setTimeout(submit, 80);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', len ? '' : 'ok', '0', 'del'];
  const pad = h('div.keypad', {}, keys.map(k => (k === ''
    ? h('span')
    : h('button', { className: `key${k === 'ok' || k === 'del' ? ' fn' : ''}`, onclick: () => press(k), 'aria-label': k === 'del' ? 'Delete' : k === 'ok' ? 'OK' : k }, k === 'del' ? '⌫' : k === 'ok' ? 'OK' : k))));
  paint();
  return h('div.pinbox', {}, dots, msg, pad);
}

// Shown instead of the app when the current profile has a PIN and is not unlocked.
export function lockScreen() {
  const reg = getProfiles();
  const me = reg.list.find(p => p.id === reg.current) ?? reg.list[0];
  const others = reg.list.filter(p => p.id !== me.id);
  return h('section.lock', { style: { '--pc': profileColor(reg, me.id) } },
    avatar(me, 'xl', reg),
    h('h2', {}, me.name),
    h('p.small.muted', {}, 'Enter PIN'),
    keypad({
      len: me.pin.len,
      onpin: async (pin, fail) => { if (await checkPin(me.pin, pin)) unlock(me.id); else fail('Wrong PIN'); },
    }),
    others.length ? h('div.lock-others', {},
      h('p.small.muted', {}, `Not ${me.name}?`),
      h('div.row.wrap', {}, others.map(p => h('button.chip.person-chip', {
        onclick: () => changeProfiles(switchProfile(getProfiles(), p.id)),
      }, avatar(p, 'sm', reg), p.name)))) : null);
}

// Sheet: type the profile's PIN; calls ok() when it is right.
export function askPin(p, title, ok) {
  openSheet(title, close => h('div.center', {},
    keypad({ len: p.pin.len, onpin: async (pin, fail) => { if (await checkPin(p.pin, pin)) { close(); ok(); } else fail('Wrong PIN'); } })));
}

// Sheet: choose a new PIN, typed twice; calls done(record).
export function choosePin(done) {
  let first = null;
  const { el } = openSheet('Choose a PIN', close => {
    const box = h('div.center', {});
    const step = () => box.replaceChildren(
      h('p.small.muted', {}, first ? 'Type it again' : '4 to 8 digits. There is no way to recover a forgotten PIN, so keep a backup.'),
      keypad({
        len: first ? first.length : null,
        onpin: async (pin, fail) => {
          if (!first) { first = pin; step(); return; }
          if (pin !== first) { first = null; fail('They did not match'); setTimeout(step, 700); return; }
          close(); done(await makePin(pin));
        },
      }));
    step();
    return box;
  });
  return el;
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
  let color = addProfile(reg, '').list.at(-1).color;  // the colour addProfile would choose
  let pin = null;
  const pinState = h('span.small.muted', {}, 'No PIN');
  const picks = Object.fromEntries(SECTIONS.map(([id]) => [id, h('input', { type: 'checkbox', checked: true, style: { width: 'auto' } })]));
  openSheet('New person', close => h('div', {},
    h('p.small.muted', {}, 'Each person has their own sessions, subjects, schedule, courses and backup. Switch person in Settings.'),
    h('label', {}, 'Name'), name,
    h('label', {}, 'Colour'), colorPicker(color, i => { color = i; }),
    h('label', {}, 'PIN (optional)'),
    h('div.row', {}, pinState, h('span.grow'),
      h('button.btn', { onclick: () => choosePin(rec => { pin = rec; pinState.textContent = 'PIN set'; }) }, 'Set PIN')),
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
        let next = addProfile(getProfiles(), n, color);
        if (pin) { next = setProfilePin(next, next.current, pin); unlock(next.current); }
        changeProfiles(next, { sections });
        toast(`Hi, ${n}`);
      },
    }, 'Create')));
  setTimeout(() => name.focus(), 50);
}
