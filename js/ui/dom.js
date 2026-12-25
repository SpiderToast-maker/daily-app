// Tiny DOM helpers shared by all screens.
import { isNative, saveFileNative } from '../lib/native.js';

// h('button.primary', { onclick }, 'Start') → element. Children may be strings, nodes, arrays, null.
export function h(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    }
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// Bottom sheet. Returns { close }. Content is a node or a function(close) → node.
export function openSheet(title, content) {
  const backdrop = h('div.sheet-backdrop');
  const close = () => backdrop.remove();
  const body = typeof content === 'function' ? content(close) : content;
  const sheet = h('div.sheet', { role: 'dialog', 'aria-label': title },
    h('div.sheet-head', {}, h('h2', {}, title), h('button.icon', { onclick: close, 'aria-label': 'Close' }, '✕')),
    h('div.sheet-body', {}, body));
  backdrop.append(sheet);
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  document.body.append(backdrop);
  return { close, el: backdrop };
}

// A column of numbers 0–max that scrolls and snaps, like the iPhone timer. value() is the one in the middle.
export function wheel(max, start, unit) {
  const ROW = 44; // same as .wheel button in styles.css
  const list = h('div.wheel', { role: 'group', 'aria-label': unit }, [...Array(max + 1)].map((_, i) =>
    h('button', { onclick: () => list.scrollTo({ top: i * ROW, behavior: 'smooth' }) }, String(i))));
  requestAnimationFrame(() => { list.scrollTop = start * ROW; });
  return { el: h('div.wheelbox', {}, list, h('span', {}, unit)), value: () => Math.min(max, Math.max(0, Math.round(list.scrollTop / ROW))) };
}

export function toast(msg, ms = 2600) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = h('div.toast', {}, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

export const pad = n => String(n).padStart(2, '0');
export const fmtTime = d => { const x = new Date(d); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
export const fmtDuration = ms => {
  const m = Math.max(0, Math.round(ms / 60e3));
  return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} min` : `${m} min`;
};
export const fmtClock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};
export const fmtDay = d => new Date(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

// 'YYYY-MM-DDTHH:MM' for <input type="datetime-local"> in local time, and back.
export const toLocalInput = d => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`; };
export const fromLocalInput = s => new Date(s).toISOString();

// Save a text file: share sheet on iPhone when available, else a download link.
// Returns false when the user cancelled the share sheet.
export async function saveFile(name, text, type) {
  if (isNative()) return saveFileNative(name, text);
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  return true;
}

export function pickFile(accept) {
  return new Promise(resolve => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const f = input.files[0]; input.remove();
      resolve(f ? await f.text() : null);
    });
    document.body.append(input);
    input.click();
  });
}
