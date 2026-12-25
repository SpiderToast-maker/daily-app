import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { THEMES, themeOf, listHue } from '../js/lib/themes.js';
import { defaultState, exportBackup, importBackup } from '../js/lib/store.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('no or unknown theme gives the first one; a chosen theme survives a backup', () => {
  const s = defaultState();
  assert.equal(themeOf(s).id, 'dark');
  assert.equal(themeOf({ settings: { theme: 'x' } }).id, 'dark');
  const back = importBackup(exportBackup({ ...s, settings: { ...s.settings, theme: 'light' } }));
  assert.equal(themeOf(back).id, 'light');
});

test('every theme has colours in styles.css with the same background', () => {
  const css = read('styles.css');
  for (const t of THEMES) assert.match(css, new RegExp(`\\[data-theme=${t.id}\\][^}]*--bg: ${t.bg};`));
});

test('the first eight courses get different colours', () => {
  assert.equal(new Set([...Array(8)].map((_, i) => listHue(i))).size, 8);
});

test('the offline list in sw.js has every script', () => {
  const sw = read('sw.js');
  for (const dir of ['js/lib', 'js/ui']) for (const f of readdirSync(new URL(`../${dir}`, import.meta.url))) assert.ok(sw.includes(`'${dir}/${f}'`), `${dir}/${f}`);
});
