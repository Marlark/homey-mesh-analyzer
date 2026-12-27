'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Config = require('../lib/Config');

const setup = () => {
  const store = new Map();
  return new Config({ get: (k) => store.get(k), set: (k, v) => store.set(k, v) });
};

test('choices move to the new node, and what the target has is kept', () => {
  const config = setup();
  config.setImportant('zwave:3', true);
  config.setNote('zwave:3', 'old');
  config.setNote('zwave:9', 'new');
  config.setIgnoredType('zwave:3', 'low_battery', true);
  config.setSilentHours('zwave:3', 10);
  const { moved, kept } = config.moveChoices('zwave:3', 'zwave:9');
  assert.deepStrictEqual(moved, ['important', 'ignoredTypes']);
  assert.deepStrictEqual(kept, ['nodeNotes']);
  assert.deepStrictEqual(config.get().important, ['zwave:9']);
  assert.deepStrictEqual(config.get().nodeNotes, { 'zwave:3': 'old', 'zwave:9': 'new' });
  assert.deepStrictEqual(config.get().silentHoursByNode, { 'zwave:3': 10 }, 'silent time is only for Zigbee');
  assert.deepStrictEqual(config.moveChoices('zwave:3', 'zwave:3'), { moved: [], kept: [] });
});

test('the guide for a silent node names the silent parent and the zone, and judges an answer', async () => {
  const { troubleshootSteps, answered } = await import('../lib/troubleshoot.mjs');
  const snapshot = {
    nodes: [
      { id: 'a', name: 'A', zone: 'Hall', sleepy: true, battery: { level: 40 } },
      { id: 'p', name: 'P', zone: 'Hall', sleepy: false },
    ],
    edges: [{ source: 'a', target: 'p', routeKnown: true }],
    anomalies: [{ type: 'silent_node', nodeId: 'a' }, { type: 'silent_node', nodeId: 'p' }],
  };
  assert.deepStrictEqual(troubleshootSteps(snapshot, 'a').map((s) => s.key), ['batteryLevel', 'parent', 'zone', 'wake', 'scan', 'last']);
  assert.deepStrictEqual(troubleshootSteps(snapshot, 'nope'), []);
  assert.strictEqual(answered({ lastSeen: 5 }, { lastSeen: 5 }), false);
  assert.strictEqual(answered({ lastSeen: 5 }, { lastSeen: 6 }), true);
  assert.strictEqual(answered({ unreachable: true }, { unreachable: false }), true);
});
