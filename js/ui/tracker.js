// A timed-session tracker screen: start, timer, reminder, stop, then pick what it was; calendar of past
// sessions. Gym and Study are two of these; `cfg` holds where the data lives and the words used.
import { getState, update, getProfiles, profileState, updateProfile, isLocked } from '../app.js';
import { hasPin } from '../lib/profiles.js';
import { uid } from '../lib/store.js';
import { avatar } from './profiles.js';
import {
  startSession, extendSession, stopSession, elapsedMs, isOverdue, sessionsByDay, monthStats, rangeStats,
  buildIcs, localDayKey, updateSession, deleteSession, addManualSession, addSplit, weekBlocks, sessionSplitIds, nextSplit,
} from '../lib/gym.js';
import { isNative } from '../lib/native.js';
import { h, wheel, openSheet, toast, fmtTime, fmtDuration, fmtClock, fmtDay, toLocalInput, fromLocalInput } from './dom.js';
import { splitsEditor } from './settings.js';

// Like el.append, but skips null/false (el.append would print them as text).
const appendAll = (el, ...xs) => el.append(...xs.flat().filter(x => x != null && x !== false));

export function makeTracker(cfg) {
  const T = cfg.text;
  const slice = () => cfg.slice(getState());           // { splits, sessions, activeSession }
  const apply = fn => update(x => cfg.put(x, fn(cfg.slice(x))));
  // Other people on this device: one timer can run for several of them at once (a "group").
  const me = () => getProfiles().current;
  const sliceOf = pid => { const st = profileState(pid); return st ? cfg.slice(st) : null; };
  const applyTo = (pid, fn) => updateProfile(pid, x => cfg.put(x, fn(cfg.slice(x))), { render: false });
  const personOf = pid => getProfiles().list.find(p => p.id === pid);
  // People whose timer still runs in the same group as `a` (not counting the current person).
  const mates = a => (a?.groupId ? getProfiles().list.filter(p => p.id !== me() && sliceOf(p.id)?.activeSession?.groupId === a.groupId) : []);
  let view = 'main';              // 'main' | 'calendar'
  let shownMonth = null;          // {y, m} of the history calendar (last month of the range)
  let range = cfg.week ? 'w' : 1; // 'w' (week) | months shown: 1 | 3 | 6 | 12 (12 = calendar year)
  let shownWeek = null;           // Monday (local midnight) of the week view
  let ticker = null;
  let overdueSheet = null;
  let dismissedFor = null;        // expectedEnd value the user already answered for

  // Split day chips where several can be on (e.g. Push + Legs on the same day). `ids` is a Set that
  // the chips change; `splits` are the person's split days; "+ New" adds one to `pid` and selects it.
  function splitChips(pid, ids) {
    const chip = sp => h('button.chip', {
      className: `chip${ids.has(sp.id) ? ' on' : ''}`, 'aria-pressed': String(ids.has(sp.id)),
      onclick: e => {
        if (ids.has(sp.id)) ids.delete(sp.id); else ids.add(sp.id);
        e.currentTarget.classList.toggle('on', ids.has(sp.id));
        e.currentTarget.setAttribute('aria-pressed', String(ids.has(sp.id)));
      },
    }, sp.name);
    const addNew = h('button.chip', {
      onclick: () => {
        const n = prompt(T.newSplit)?.trim();
        if (!n) return;
        applyTo(pid, x => addSplit(x, n));
        const sp = sliceOf(pid).splits.at(-1);
        ids.add(sp.id);
        chips.insertBefore(chip(sp), addNew);
      },
    }, '+ New');
    const chips = h('div.chips', {}, (sliceOf(pid)?.splits || []).map(chip), addNew);
    return chips;
  }

  // The chosen ids in the person's split-day order (so "Push + Legs", not "Legs + Push"). Ids of
  // deleted split days are kept only when the choice did not change, so their old name stays.
  function orderedIds(pid, ids, before) {
    const list = sliceOf(pid)?.splits || [];
    const known = list.map(sp => sp.id).filter(id => ids.has(id));
    const same = before.length === ids.size && before.every(id => ids.has(id));
    return same ? before : known;
  }

  const statLine = (st, label) => st.count
    ? `${st.count} session${st.count > 1 ? 's' : ''} ${label} · ${cfg.showTotal ? `total ${fmtDuration(st.totalMinutes * 60e3)}` : `average ${fmtDuration(st.avgMinutes * 60e3)}`}`
    : `No sessions ${label}`;

  function render(root) {
    clearInterval(ticker);
    const s = slice();
    if (view === 'calendar') { renderCalendar(root, s); return; }
    const stage = h('div.gym-stage');
    if (s.activeSession) renderRunning(stage, s);
    else renderIdle(stage, s);
    root.append(h('h1', {}, cfg.title), stage);
  }

  function renderIdle(stage, s) {
    const now = new Date();
    const stats = monthStats(s.sessions, now.getFullYear(), now.getMonth());
    // Sessions someone else stopped for this person (a group with a PIN profile): pick what it was.
    const pending = s.sessions.filter(x => x.needsPick);
    appendAll(stage,
      pending.length ? h('button.card.pending', { onclick: () => askWorkout([{ pid: me(), sess: pending[0] }]) },
        h('strong', {}, T.what),
        h('div.small.muted', {}, `${fmtDay(pending[0].start)} · ${fmtTime(pending[0].start)}–${fmtTime(pending[0].end)}${pending[0].with?.length ? ` · with ${pending[0].with.join(', ')}` : ''}${pending.length > 1 ? ` · +${pending.length - 1} more` : ''}`)) : null,
      startButton(s),
      h('button.under', { onclick: () => { view = 'calendar'; update(x => x); } },
        h('strong', {}, statLine(stats, 'this month')), h('span.muted', {}, 'Open calendar')));
  }

  // ---------- reminder ----------
  // In the iOS app the alarm follows the session by itself (see syncNative in app.js).
  function armReminder(active) {
    if (isNative()) return;
    const url = URL.createObjectURL(new Blob([buildIcs(active, new Date(), T.ics)], { type: 'text/calendar' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
    toast(`Tap "Add" so your phone reminds you at ${fmtTime(active.expectedEnd)}`, 4000);
  }

  // Starts the timer for this person and `others` (ids). In the gym each gets their own next split day.
  function startNow(minutes, others = []) {
    const now = new Date();
    const ids = [me(), ...others.filter(id => !sliceOf(id)?.activeSession)];
    const groupId = ids.length > 1 ? uid() : null;
    const group = id => (groupId ? { groupId, with: ids.filter(i => i !== id).map(i => personOf(i)?.name || '') } : null);
    const begin = id => x => (x.activeSession ? x : startSession(x, cfg.rotation ? nextSplit(x)?.id ?? null : null, minutes, now, group(id)));
    for (const id of ids.slice(1)) applyTo(id, begin(id));
    apply(begin(me()));
    dismissedFor = null;
    if (groupId) toast(`Timer started for ${ids.length} people`);
    armReminder(slice().activeSession);
  }

  // Start: tap to choose how long, hold for HOLD_MS to start one hour right away (a ring fills meanwhile).
  const HOLD_MS = 1000;
  function startButton(s) {
    const next = cfg.rotation ? nextSplit(s) : null;
    let timer = null, held = false;
    const b = h('button.start.hold', { 'aria-label': `Start${next ? ` ${next.name}` : ''}. Hold for one hour.` }, 'Start', next ? h('small', {}, next.name) : null);
    const cancel = () => { clearTimeout(timer); timer = null; b.classList.remove('holding'); };
    b.addEventListener('pointerdown', e => {
      if (e.button) return;
      held = false;
      b.classList.add('holding');
      timer = setTimeout(() => { cancel(); held = true; if (b.isConnected) startNow(60); }, HOLD_MS);
    });
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, cancel);
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('click', () => { if (!held) startFlow(); });
    return b;
  }

  // ---------- start: who (when there are other people) and how long ----------
  function startFlow() {
    const reg = getProfiles();
    // Others who use this section; someone whose timer already runs cannot join.
    const others = reg.list.filter(p => p.id !== reg.current)
      .map(p => ({ p, st: profileState(p.id) }))
      .filter(x => x.st?.settings.sections[cfg.section]);
    const chosen = new Set();
    openSheet(others.length ? T.who : T.howLong, close => {
      const go = minutes => { close(); startNow(minutes, [...chosen]); };
      const meP = personOf(reg.current);
      const people = others.length ? h('div.chips.people-chips', {},
        h('button.chip.person-chip.on', { disabled: true, 'aria-pressed': 'true' }, avatar(meP, 'sm'), meP.name),
        others.map(({ p }) => {
          const busy = !!sliceOf(p.id)?.activeSession;
          return h('button.chip.person-chip', {
            disabled: busy, 'aria-pressed': 'false',
            onclick: e => {
              const b = e.currentTarget;
              if (chosen.has(p.id)) chosen.delete(p.id); else chosen.add(p.id);
              b.classList.toggle('on', chosen.has(p.id));
              b.setAttribute('aria-pressed', String(chosen.has(p.id)));
            },
          }, avatar(p, 'sm'), p.name, busy ? h('span.small.muted', {}, ' · running') : null);
        })) : null;
      return h('div', {},
        people,
        others.length ? h('label', {}, T.howLong) : null,
        h('div.chips', {},
          cfg.durations.map(m => h('button.chip.go', { onclick: () => go(m) }, `${m} min`)),
          h('button.chip.go', { onclick: () => askMinutes('How long?', 60, 'Start', go) }, 'Other…')));
    });
  }

  // A sheet with an hours and a minutes wheel; calls done(minutes) on the button.
  function askMinutes(title, dflt, button, done) {
    openSheet(title, close => {
      const hours = wheel(10, Math.floor(dflt / 60), 'hours'), mins = wheel(59, dflt % 60, 'min');
      return h('div', {},
        h('div.wheels', {}, hours.el, mins.el),
        h('button.btn.primary.block', {
          onclick: () => { const m = hours.value() * 60 + mins.value(); if (!m) { toast('Choose at least 1 minute'); return; } close(); done(m); },
        }, button));
    });
  }

  // ---------- running ----------
  function renderRunning(stage, s) {
    const a = s.activeSession;
    const clock = h('div.timer', {}, fmtClock(elapsedMs(a, new Date())));
    const sub = h('p.muted.small');
    const paint = () => {
      const cur = slice().activeSession;
      if (!cur || isLocked() || !clock.isConnected) return;
      const now = new Date();
      clock.textContent = fmtClock(elapsedMs(cur, now));
      const over = isOverdue(cur, now);
      clock.classList.toggle('over', over);
      sub.textContent = `Started ${fmtTime(cur.startedAt)} · ${over ? 'expected end was' : 'expected end'} ${fmtTime(cur.expectedEnd)}`;
      if (over && !overdueSheet && dismissedFor !== cur.expectedEnd) showOverdue();
    };
    const crew = mates(a);
    appendAll(stage,
      clock, sub,
      crew.length ? h('div.crew', {}, h('span.stack', {}, crew.map(p => avatar(p, 'sm'))),
        h('span.small', {}, `with ${crew.map(p => p.name).join(', ')}`)) : null,
      h('button.start.stop', { onclick: () => showStop() }, 'Stop'),
      h('div.row', {},
        h('button.btn.pill', { onclick: () => showExtend() }, 'More time'),
        isNative() ? null : h('button.btn.pill', { onclick: () => armReminder(slice().activeSession) }, 'Reminder again')));
    paint();
    ticker = setInterval(paint, 1000);
  }

  // Stop saves the time right away (for the whole group when `all`), then asks what each person did.
  function stopWith(mode, all = false) {
    const ids = all ? mates(slice().activeSession).map(p => p.id) : [];
    const now = new Date();
    for (const id of ids) applyTo(id, x => stopSession(x, mode, now));
    apply(x => stopSession(x, mode, now));
    dismissedFor = null;
    // People with a PIN choose their own workout later, in their profile, so their lists stay private.
    const reg = getProfiles();
    const later = ids.filter(id => hasPin(reg, id));
    for (const id of later) applyTo(id, x => updateSession(x, x.sessions.at(-1).id, { needsPick: true }));
    const now2 = ids.filter(id => !later.includes(id));
    askWorkout([{ pid: me(), sess: slice().sessions.at(-1) }, ...now2.map(id => ({ pid: id, sess: sliceOf(id).sessions.at(-1) }))],
      later.map(id => personOf(id)?.name).filter(Boolean));
  }

  // One block per person: their own split days / subjects to pick from and a short description.
  function askWorkout(list, later = []) {
    const multi = list.length > 1;
    const picks = list.map(({ pid, sess }) => ({
      pid, sess, before: sessionSplitIds(sess), ids: new Set(sessionSplitIds(sess)),
      note: h('input', { placeholder: multi ? `${personOf(pid)?.name}: short description (optional)` : 'Short description (optional)', maxLength: 120, value: sess.note || '' }),
    }));
    const first = list[0].sess;
    openSheet(multi ? T.whatAll : T.what, close => {
      const block = pk => {
        const p = personOf(pk.pid);
        return h('div.who-block', {},
          multi && p ? h('div.who-head', {}, avatar(p, 'sm'), h('strong', {}, p.name)) : null,
          splitChips(pk.pid, pk.ids),
          multi ? null : h('label', {}, 'Description'), pk.note);
      };
      return h('div', {},
        h('p.muted.small', {}, `${fmtTime(first.start)}–${fmtTime(first.end)} · ${fmtDuration(+new Date(first.end) - +new Date(first.start))} · tap one or more`),
        picks.map(block),
        later.length ? h('p.small.muted', { style: { marginTop: '10px' } }, `${later.join(', ')} will pick theirs in their own profile.`) : null,
        h('button.btn.primary.block', {
          style: { marginTop: '16px' },
          onclick: () => {
            close();
            for (const pk of picks) applyTo(pk.pid, x => updateSession(x, pk.sess.id, { splitIds: orderedIds(pk.pid, pk.ids, pk.before), note: pk.note.value.trim(), needsPick: false }));
            update(x => x);
            toast(multi ? `Saved for ${picks.length} people` : 'Session saved');
          },
        }, 'Save'));
    });
    setTimeout(() => document.activeElement?.blur?.(), 0);
  }

  function stopButtons(close) {
    const a = slice().activeSession;
    const crew = mates(a);
    let all = crew.length > 0;     // with a group, stop everyone unless "Only me" is picked
    const scope = crew.length ? h('div.seg', {},
      [[true, `Everyone (${crew.length + 1})`], [false, 'Only me']].map(([v, t]) => h('button', {
        className: v === all ? 'on' : '',
        onclick: e => { all = v; for (const b of e.currentTarget.parentNode.children) b.classList.remove('on'); e.currentTarget.classList.add('on'); },
      }, t))) : null;
    const at = h('input', { type: 'time', value: fmtTime(isOverdue(a, new Date()) ? a.expectedEnd : new Date()), style: { width: 'auto' } });
    return [
      scope,
      h('button.btn.primary.block', { onclick: () => { close(); stopWith('now', all); } }, `Done, stop now (${fmtTime(new Date())})`),
      isOverdue(a, new Date()) ? h('button.btn.block', { onclick: () => { close(); stopWith('expected', all); } }, `${crew.length ? 'We' : 'I'} left at ${fmtTime(a.expectedEnd)}`) : null,
      h('div.row', { style: { marginTop: '6px' } }, h('span.grow', {}, 'Left at'), at,
        h('button.btn', {
          onclick: () => {
            const [hh, mm] = at.value.split(':').map(Number);
            const d = new Date(a.startedAt); d.setHours(hh, mm, 0, 0);
            if (d < new Date(a.startedAt)) d.setDate(d.getDate() + 1);
            close(); stopWith(d, all);
          },
        }, 'Save')),
    ];
  }

  function extendButtons(close) {
    const ext = minutes => {
      close();
      const now = new Date();
      for (const p of mates(slice().activeSession)) applyTo(p.id, x => extendSession(x, minutes, now));
      apply(x => extendSession(x, minutes, now));
      dismissedFor = null;
      armReminder(slice().activeSession);
    };
    return h('div.chips', {},
      h('button.chip.go', { onclick: () => ext(15) }, '+15 min'),
      h('button.chip.go', { onclick: () => ext(30) }, '+30 min'),
      h('button.chip.go', { onclick: () => askMinutes('How much longer?', 20, 'Add time', ext) }, 'Other…'));
  }

  function showStop() { openSheet('Stop session', close => h('div', {}, stopButtons(close))); }
  function showExtend() { openSheet('How much longer?', close => extendButtons(close)); }

  function showOverdue() {
    const a = slice().activeSession;
    overdueSheet = openSheet(T.still, close => {
      const done = () => { overdueSheet = null; dismissedFor = a.expectedEnd; close(); };
      return h('div', {},
        h('p.muted', {}, `You expected to be done at ${fmtTime(a.expectedEnd)}.`),
        h('h3', {}, 'Not done yet'), extendButtons(done),
        h('h3', {}, 'Done'), stopButtons(done));
    });
    // Closing with ✕ or a backdrop tap also counts as answered for this expected end.
    const obs = new MutationObserver(() => {
      if (!overdueSheet?.el.isConnected) { obs.disconnect(); if (overdueSheet) { dismissedFor = a.expectedEnd; overdueSheet = null; } }
    });
    obs.observe(document.body, { childList: true });
  }

  // ---------- calendar ----------
  function renderCalendar(root, s) {
    if (s.activeSession) { // keep the overdue check alive while browsing the calendar
      ticker = setInterval(() => {
        const cur = slice().activeSession;
        if (cur && !isLocked() && isOverdue(cur, new Date()) && !overdueSheet && dismissedFor !== cur.expectedEnd) showOverdue();
      }, 1000);
    }
    if (range === 'w') { renderWeek(root, s); return; }
    const now = new Date();
    if (!shownMonth) shownMonth = { y: now.getFullYear(), m: now.getMonth() };
    const { y, m } = shownMonth;
    const go = (yy, mm) => { const d = new Date(yy, mm, 1); shownMonth = { y: d.getFullYear(), m: d.getMonth() }; update(x => x); };
    // First month of the range: the year's January, or (range - 1) months before the shown month.
    const from = range === 12 ? new Date(y, 0, 1) : new Date(y, m - range + 1, 1);
    const to = new Date(from.getFullYear(), from.getMonth() + range - 1, 1);
    const stats = rangeStats(s.sessions, from.getFullYear(), from.getMonth(), range);
    const byDay = sessionsByDay(s.sessions);
    const todayKey = localDayKey(now);
    const step = range === 12 ? 12 : range;
    const title = range === 1 ? from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : range === 12 ? String(from.getFullYear())
      : `${from.toLocaleDateString(undefined, { month: 'short', ...(from.getFullYear() !== to.getFullYear() ? { year: 'numeric' } : {}) })} – ${to.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
    const label = range === 1 ? 'this month' : range === 12 ? 'this year' : 'in these months';

    root.append(
      ...calendarHead(),
      h('div.row.between', {},
        h('button.icon', { onclick: () => go(y, m - step), 'aria-label': 'Earlier' }, '‹'),
        h('button.link', { onclick: () => go(now.getFullYear(), now.getMonth()) }, h('h2', {}, title)),
        h('button.icon', { onclick: () => go(y, m + step), 'aria-label': 'Later' }, '›')),
      h('p.muted.small', { style: { textAlign: 'center', margin: '2px 0 12px' } }, statLine(stats, label)),
      range === 1 ? monthGrid(y, m, byDay, todayKey) : streamGrid(from, new Date(to.getFullYear(), to.getMonth() + 1, 0), byDay, todayKey, range),
      editSplitsLink());
  }

  const editSplitsLink = () => h('button.link', { style: { marginTop: '18px' }, onclick: () => openSheet(T.splits, splitsEditor(slice(), apply, T)) }, `Edit ${T.splits.toLowerCase()}`);

  function calendarHead() {
    const opts = [...(cfg.week ? [['w', 'Week']] : []), [1, 'Month'], [3, cfg.week ? '3 mo' : '3 months'], [6, cfg.week ? '6 mo' : '6 months'], [12, 'Year']];
    return [
      h('button.link', { onclick: () => { view = 'main'; update(x => x); } }, `‹ ${cfg.title}`),
      h('div.seg', {}, opts.map(([r, t]) => h('button', { className: range === r ? 'on' : '', onclick: () => { range = r; update(x => x); } }, t))),
    ];
  }

  // ---------- week: a column per day, sessions drawn at the hours they happened ----------
  const HOUR_PX = 34;
  const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

  function renderWeek(root, s) {
    const now = new Date();
    if (!shownWeek) shownWeek = mondayOf(now);
    const mon = shownWeek;
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    const go = days => { shownWeek = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + days); update(x => x); };
    const blocks = weekBlocks(s.sessions, mon);
    // Hours shown: 08–22, widened to fit every session of the week.
    let h0 = 8, h1 = 22;
    for (const b of blocks) { h0 = Math.min(h0, Math.floor(b.startMin / 60)); h1 = Math.max(h1, Math.ceil(b.endMin / 60)); }
    const totalMin = blocks.reduce((t, b) => t + b.endMin - b.startMin, 0);
    const bySplit = new Map();
    for (const b of blocks) { const n = b.session.splitName || '—'; bySplit.set(n, (bySplit.get(n) || 0) + b.endMin - b.startMin); }
    const title = `${mon.toLocaleDateString(undefined, { day: 'numeric', ...(mon.getMonth() !== sun.getMonth() ? { month: 'short' } : {}) })} – ${sun.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const todayKey = localDayKey(now);

    const gutter = h('div.wcol.gutter', { style: { height: `${(h1 - h0) * HOUR_PX}px` } },
      Array.from({ length: h1 - h0 }, (_, i) => h('span.hr', { style: { top: `${i * HOUR_PX}px` } }, `${String(h0 + i).padStart(2, '0')}`)));
    const heads = [h('div')], cols = [gutter];
    for (let d = 0; d < 7; d++) {
      const day = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + d);
      const key = localDayKey(day);
      heads.push(h('div', { className: `whead${key === todayKey ? ' today' : ''}` },
        h('div', {}, day.toLocaleDateString(undefined, { weekday: 'narrow' })), h('div.num', {}, String(day.getDate()))));
      const col = h('div.wcol', {
        style: { height: `${(h1 - h0) * HOUR_PX}px`, backgroundSize: `100% ${HOUR_PX}px` },
        onclick: e => { if (e.target === col) showDay(key); },
      });
      if (key === todayKey) {
        const m = now.getHours() * 60 + now.getMinutes();
        if (m >= h0 * 60 && m <= h1 * 60) col.append(h('div.nowline', { style: { top: `${(m - h0 * 60) / 60 * HOUR_PX}px` } }));
      }
      for (const b of blocks.filter(x => x.day === d)) {
        const top = (b.startMin - h0 * 60) / 60 * HOUR_PX, ht = Math.max(16, (b.endMin - b.startMin) / 60 * HOUR_PX);
        const x = b.session;
        col.append(h('button.wblk', {
          style: { top: `${top}px`, height: `${ht}px` },
          title: `${x.splitName || ''} ${fmtTime(x.start)}–${fmtTime(x.end)}`,
          onclick: () => showDay(key),
        }, h('strong', {}, x.splitName || '—'), ht >= 34 ? h('span', {}, `${fmtTime(x.start)}–${fmtTime(x.end)}`) : null));
      }
      cols.push(col);
    }

    root.append(h('div', {},
      ...calendarHead(),
      h('div.row.between', {},
        h('button.icon', { onclick: () => go(-7), 'aria-label': 'Earlier' }, '‹'),
        h('button.link', { onclick: () => { shownWeek = mondayOf(new Date()); update(x => x); } }, h('h2', {}, title)),
        h('button.icon', { onclick: () => go(7), 'aria-label': 'Later' }, '›')),
      h('p.muted.small', { style: { textAlign: 'center', margin: '2px 0 4px' } },
        totalMin ? `${fmtDuration(totalMin * 60e3)} this week` : 'Nothing this week'),
      bySplit.size ? h('p.muted.small', { style: { textAlign: 'center', margin: '0 0 12px' } },
        [...bySplit].sort((a, b) => b[1] - a[1]).map(([n, m]) => `${n} ${fmtDuration(m * 60e3)}`).join(' · ')) : null,
      h('div.wgrid', {}, heads, cols),
      editSplitsLink()));
  }

  function monthGrid(y, m, byDay, todayKey) {
    const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
    const days = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (const d of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) cells.push(h('div.dow', {}, d));
    for (let i = 0; i < lead; i++) cells.push(h('div.day.empty'));
    for (let d = 1; d <= days; d++) {
      const key = localDayKey(new Date(y, m, d));
      const went = byDay.has(key);
      cells.push(h('button', {
        className: `day${went ? ' went' : ''}${key === todayKey ? ' today' : ''}`,
        onclick: () => showDay(key),
        'aria-label': went ? `${d}: ${cfg.noun}` : String(d),
      }, String(d)));
    }
    return h('div.cal', {}, cells);
  }

  // 3 / 6 / 12 month views: one continuous grid, a row per week (Mon–Sun), days running on
  // across month ends. The month's short name sits beside the week where it starts.
  function streamGrid(from, last, byDay, todayKey, range) {
    const cur = new Date(from); cur.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));
    const cells = [h('div'), ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => h('div.dow', {}, d))];
    while (cur <= last) {
      let label = '';
      const row = [];
      for (let i = 0; i < 7; i++) {
        const inRange = cur >= from && cur <= last;
        if (inRange && (cur.getDate() === 1 || +cur === +from)) label = cur.toLocaleDateString(undefined, { month: 'short' });
        if (!inRange) row.push(h('span.d.empty'));
        else {
          const key = localDayKey(cur);
          const went = byDay.has(key);
          row.push(h('button', {
            className: `d${went ? ' went' : ''}${key === todayKey ? ' today' : ''}`,
            onclick: () => showDay(key), 'aria-label': `${cur.getDate()}${went ? `: ${cfg.noun}` : ''}`,
          }));
        }
        cur.setDate(cur.getDate() + 1);
      }
      cells.push(h('div.mlabel', {}, label), ...row);
    }
    return h(`div.stream.r${range}`, {}, cells);
  }

  function showDay(key) {
    const [Y, M, D] = key.split('-').map(Number);
    openSheet(fmtDay(new Date(Y, M - 1, D)), close => {
      const list = sessionsByDay(slice().sessions).get(key) || [];
      return h('div', {},
        list.length ? list.map(x => h('div.card', {},
          h('div.row.between', {}, h('strong', {}, x.splitName || T.unnamed), h('span.muted', {}, fmtDuration(+new Date(x.end) - +new Date(x.start)))),
          h('div.muted.small', {}, `${fmtTime(x.start)}–${fmtTime(x.end)}`, x.with?.length ? ` · with ${x.with.join(', ')}` : ''),
          x.note ? h('div', { style: { marginTop: '4px' } }, x.note) : null,
          h('div.row', { style: { marginTop: '6px' } },
            h('button.link', { onclick: () => { close(); editSession(x); } }, 'Edit'),
            h('button.link', { onclick: () => { if (confirm('Delete this session?')) { close(); apply(s => deleteSession(s, x.id)); } } }, 'Delete'))))
          : h('p.muted', {}, T.noneDay),
        h('button.btn.block', { onclick: () => { close(); editSession(null, new Date(Y, M - 1, D, 18)); } }, '+ Add a session for this day'));
    });
  }

  function editSession(sess, day) {
    const s = slice();
    const start = sess ? new Date(sess.start) : day;
    const end = sess ? new Date(sess.end) : new Date(+day + 60 * 60e3);
    const before = sess ? sessionSplitIds(sess) : [];
    const ids = new Set(before);
    const gone = sess && before.some(id => !s.splits.some(sp => sp.id === id));
    const a = h('input', { type: 'datetime-local', value: toLocalInput(start) });
    const b = h('input', { type: 'datetime-local', value: toLocalInput(end) });
    const note = h('input', { value: sess?.note || '', maxLength: 120, placeholder: 'Short description' });
    openSheet(sess ? 'Edit session' : 'Add session', close => h('div', {},
      h('label', {}, `${T.splits} (one or more)`), splitChips(me(), ids),
      gone ? h('p.small.muted', {}, `Was: ${sess.splitName}. Its split day was deleted; it keeps that name unless you change the choice.`) : null,
      h('label', {}, 'Start'), a,
      h('label', {}, 'End'), b,
      h('label', {}, 'Description'), note,
      h('button.btn.primary.block', {
        style: { marginTop: '16px' },
        onclick: () => {
          if (!a.value || !b.value || new Date(b.value) <= new Date(a.value)) { toast('End must be after start'); return; }
          const patch = { start: fromLocalInput(a.value), end: fromLocalInput(b.value), note: note.value.trim() };
          close();
          const splitIds = orderedIds(me(), ids, before);
          if (sess) apply(x => updateSession(x, sess.id, { ...patch, splitIds }));
          else apply(x => addManualSession(x, { ...patch, splitIds }));
        },
      }, 'Save')));
  }

  return { render };
}
