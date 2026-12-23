'use strict';

const test = require('node:test');
const assert = require('node:assert');

/** A small stand-in for localStorage. */
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

/** Storage that is blocked, as in some web views. */
const blockedStorage = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
  removeItem() { throw new Error('blocked'); },
};

test('demo mode is off until it is chosen', async () => {
  const { readDemo } = await import('../web-ui/src/demo.js');
  assert.strictEqual(readDemo(memoryStorage()), false);
});

test('the choice is saved and can be taken back', async () => {
  const { readDemo, writeDemo } = await import('../web-ui/src/demo.js');
  const storage = memoryStorage();
  assert.strictEqual(writeDemo(true, storage), true);
  assert.strictEqual(readDemo(storage), true);
  assert.strictEqual(writeDemo(false, storage), true);
  assert.strictEqual(readDemo(storage), false);
});

test('blocked storage keeps demo mode off and says that nothing was saved', async () => {
  const { readDemo, writeDemo } = await import('../web-ui/src/demo.js');
  assert.strictEqual(readDemo(blockedStorage), false);
  assert.strictEqual(writeDemo(true, blockedStorage), false);
});

test('the demo data has several zones', async () => {
  const { createMockApi } = await import('../web-ui/src/mockData.js');
  const api = createMockApi();
  const latest = await api('GET', '/latest');
  const zones = latest.nodes.filter((n) => n.role !== 'coordinator').map((n) => n.zone);
  assert.ok(zones.filter(Boolean).length >= 5, 'the demo needs several zones');
  assert.ok(!JSON.stringify(latest).includes('Outside'), 'old placeholder zone is gone');
});

test('demo mode writes nothing to a real Homey: changes stay in the demo data', async () => {
  const { createMockApi } = await import('../web-ui/src/mockData.js');
  const first = createMockApi();
  const second = createMockApi();
  await first('PUT', '/config', { maxChildren: 3 });
  const changed = await first('GET', '/config');
  const untouched = await second('GET', '/config');
  assert.strictEqual(changed.maxChildren, 3);
  assert.notStrictEqual(untouched.maxChildren, 3);
});

test('a sandboxed page, where reading localStorage throws, has demo mode off', async () => {
  const { readDemo, writeDemo } = await import('../web-ui/src/demo.js');
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error("Failed to read the 'localStorage' property from 'Window'"); },
  });
  try {
    assert.strictEqual(readDemo(), false);
    assert.strictEqual(writeDemo(true), false);
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else delete globalThis.localStorage;
  }
});
