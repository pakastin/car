// From the game directory: node --experimental-vm-modules --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// A single phone seat. Never load the hosted module in tests.
const driver = { id: 'one', name: 'Test', connected: true, input: { axes: [-.5, -1], buttons: [1] } };
const players = new Map([[driver.id, driver]]);
players.online = true;
players.close = () => {};
export const movement = input => input.axes;
let view;
export const createRoom = () => ({ on() {}, view(id, pad) { view = pad; }, close() {} });
export function trackPlayers(room, { changed, joined }) {
  joined(driver);
  changed(players);
  return players;
}

test('phone holds, local priority and release', async () => {
  const events = {}, elements = {};
  const window = { addEventListener(type, fn) { events[type] = fn; } };
  const document = {
    querySelector(key) {
      if (key !== '.name') return elements[key] ||= { ...document, ...window, removeAttribute() {} };
    }
  };
  let loads = 0;
  for (const file of ['car-controls.js', 'phone.js']) {
    runInNewContext(readFileSync(file, 'utf8'), {
      window, document, AbortController, setTimeout() {}, clearTimeout() {}
    }, { importModuleDynamically() { loads++; return import(import.meta.url); } });
  }

  elements['.phone'].onclick();
  assert.equal(loads, 0);
  await elements['.connect'].onclick();
  assert.equal(loads, 1);
  assert.equal(view.move, 'stick');
  assert.equal(view.buttons[0].id, 'face.south');
  const read = () => ({ ...window.getControls() });
  const held = { up: 1, down: 0, left: .5, right: 0, shoot: true };
  assert.deepEqual(read(), held);
  events.keydown({ which: 68 });
  assert.equal(read().right, true);
  assert.equal(read().shoot, false);
  events.keyup({ which: 68 });
  assert.deepEqual(read(), held);
  driver.connected = false;
  assert.equal(read().up, false);
  driver.connected = true;
  players.online = false;
  assert.equal(read().shoot, false);
  players.online = true;
  elements['.end'].onclick();
  assert.equal(read().left, false);
});
