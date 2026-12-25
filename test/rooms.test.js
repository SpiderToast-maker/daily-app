import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRooms, roomLine } from '../js/lib/rooms.js';

test('parseRooms reads the ways TimeEdit writes rooms', () => {
  const one = l => parseRooms(l)[0];
  assert.deepEqual(one('Atlas -1.210'), { building: 'Atlas', rooms: ['-1.210'], floors: [-1] });
  assert.deepEqual(one('Auditorium 03, Stream'), { building: 'Auditorium', rooms: ['03'], floors: [] });
  assert.deepEqual(one('Metaforum zaal 07-08'), { building: 'MetaForum', rooms: ['07-08'], floors: [] });
  assert.deepEqual(one('Gemini-Noord 1.610'), { building: 'Gemini-Noord', rooms: ['1.610'], floors: [1] });
  assert.deepEqual(parseRooms('CBL Neuron 0.124, CBL Neuron 1.241-242, CBL Traverse 1.14'), [
    { building: 'Neuron', rooms: ['0.124', '1.241-242'], floors: [0, 1] }, { building: 'Traverse', rooms: ['1.14'], floors: [1] }]);
  assert.equal(one('Opmerking: Location: Nexus. See Canvas.').building, 'Nexus');
  for (const l of ['Stream', 'to be assigned', '', undefined, 'Fluxus 3']) assert.deepEqual(parseRooms(l), []);
});

test('roomLine', () => {
  assert.equal(roomLine(parseRooms('Atlas 4.215')[0]), 'Floor 4 · room 4.215');
  assert.equal(roomLine(parseRooms('Auditorium 03')[0]), 'Room 03');
  assert.equal(roomLine(parseRooms('Nexus')[0]), '');
});

test('every building parseRooms knows is on the map', () => {
  const map = JSON.parse(readFileSync(new URL('../data/campus.json', import.meta.url), 'utf8'));
  const names = new Set(map.buildings.map(b => b.n?.toLowerCase()));
  const src = readFileSync(new URL('../js/lib/rooms.js', import.meta.url), 'utf8');
  const list = [...src.slice(src.indexOf('['), src.indexOf('];')).matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(list.length > 20);
  for (const n of list) assert.ok(names.has(n.toLowerCase()), n);
});
