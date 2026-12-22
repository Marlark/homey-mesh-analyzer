'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Config = require('../lib/Config');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const { updateKnown } = require('../lib/changes');

const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const config = () => {
  const data = new Map();
  return new Config({ get: (k) => data.get(k), set: (k, v) => data.set(k, v) });
};

test('nodes are marked as important and not important', () => {
  const c = config();
  assert.deepStrictEqual(c.get().important, []);
  c.setImportant('zigbee:a', true);
  c.setImportant('zigbee:a', true);
  c.setImportant('zwave:3', true);
  assert.deepStrictEqual(c.get().important, ['zigbee:a', 'zwave:3']);
  c.setImportant('zigbee:a', false);
  c.setImportant(5, true);
  assert.deepStrictEqual(c.get().important, ['zwave:3']);
  assert.deepStrictEqual(c.detectorOptions().important, ['zwave:3']);
});

test('an important node is silent after half the time, an own time wins', () => {
  const detector = (extra) => new AnomalyDetector({ silentHours: 24, silentHoursSleepy: 72, ...extra });
  const node = (id, sleepy = false) => ({
    id, name: id, protocol: 'zigbee', role: 'endDevice', sleepy, unreachable: false, lastSeen: 1000 * HOUR - 13 * HOUR,
  });
  const silent = (options, n) => detector(options)
    .detect({ timestamp: 1000 * HOUR, nodes: [n], edges: [], radios: { zigbee: true } }, [])
    .some((a) => a.type === 'silent_node');
  assert.strictEqual(silent({}, node('zigbee:a')), false);
  assert.strictEqual(silent({ important: ['zigbee:a'] }, node('zigbee:a')), true, '13 hours is over 12');
  assert.strictEqual(silent({ important: ['zigbee:a'] }, node('zigbee:b')), false, 'another node');
  assert.strictEqual(silent({ important: ['zigbee:a'], silentHoursByNode: { 'zigbee:a': 48 } }, node('zigbee:a')), false, 'own time');
  assert.strictEqual(silent({ important: ['zigbee:a'] }, node('zigbee:a', true)), false, 'a sleeping node has 36 hours');
});

test('an important node is announced at once, the others wait', () => {
  const problem = (nodeId) => ({ type: 'silent_node', nodeId, nodeName: nodeId });
  const snap = (timestamp) => ({
    timestamp, nodes: [], radios: { zigbee: true, zwave: true }, anomalies: [problem('zigbee:lock'), problem('zigbee:lamp')],
  });
  const options = { confirmMs: 10 * MIN, immediate: ['zigbee:lock'] };
  const first = updateKnown({}, snap(0), options);
  assert.deepStrictEqual(first.appeared.map((a) => a.nodeId), ['zigbee:lock']);
  const later = updateKnown(first.known, snap(10 * MIN), options);
  assert.deepStrictEqual(later.appeared.map((a) => a.nodeId), ['zigbee:lamp']);
});

test('important nodes come first in the priority list', async () => {
  const { priorities } = await import('../lib/priorities.mjs');
  const snapshot = {
    nodes: [],
    anomalies: [
      { type: 'silent_node', severity: 'critical', nodeId: 'a', nodeName: 'A' },
      { type: 'low_battery', severity: 'warning', nodeId: 'lock', nodeName: 'Lock' },
    ],
  };
  assert.deepStrictEqual(priorities(snapshot, new Map()).map((p) => p.nodeId), ['a', 'lock']);
  assert.deepStrictEqual(priorities(snapshot, new Map(), ['lock']).map((p) => p.nodeId), ['lock', 'a']);
});

test('the important nodes are part of the settings file', () => {
  const c = config();
  c.setImportant('zigbee:a', true);
  const copy = config();
  const { skipped } = copy.importAll(JSON.parse(JSON.stringify(c.exportAll())));
  assert.deepStrictEqual(skipped, []);
  assert.deepStrictEqual(copy.get().important, ['zigbee:a']);
  assert.deepStrictEqual(copy.importAll({ app: 'io.github.marlark.mesh.analyzer', config: { important: [1] } }).skipped, ['important']);
});
