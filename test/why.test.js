'use strict';

const test = require('node:test');
const assert = require('node:assert');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const Config = require('../lib/Config');

const load = () => import('../lib/why.mjs');
const node = { id: 'zigbee:a', protocol: 'zigbee', role: 'end_device', name: 'a' };

test('the limits are those of a new install', async () => {
  const { LIMITS } = await load();
  const config = new Config({ get: () => undefined, set: () => {} }).get();
  for (const name of ['maxChildren', 'flapChanges', 'silentHours', 'silentHoursSleepy', 'txErrorPercent', 'batteryPercent']) {
    assert.strictEqual(LIMITS[name], config[name], name);
  }
  assert.strictEqual(LIMITS.minTx, AnomalyDetector.MIN_TX);
});

test('the silent time of the node: its own, sleeping, or halved for an important one', async () => {
  const { silentLimit } = await load();
  assert.strictEqual(silentLimit(node, {}), 24);
  assert.strictEqual(silentLimit({ ...node, sleepy: true }, {}), 72);
  assert.strictEqual(silentLimit(node, { important: ['zigbee:a'] }), 12);
  assert.strictEqual(silentLimit(node, { important: ['zigbee:a'], silentHoursByNode: { 'zigbee:a': 5 } }), 5);
});

test('the battery level that ends the problem is the one that the detector uses', async () => {
  const { default: why } = await load();
  const at = (level) => new AnomalyDetector({ batteryPercent: 20 })
    .detect({ timestamp: 1, nodes: [{ ...node, battery: { level } }], edges: [] }, [{ edges: [], anomalies: [{ type: 'low_battery', nodeId: 'zigbee:a' }] }])
    .length;
  const { percent } = why({ type: 'low_battery', details: { level: 10 } }, node, { batteryPercent: 20 }).off[1];
  assert.deepStrictEqual([at(percent - 1), at(percent)], [1, 0]);
});

test('each kind of problem has its reason, and every text exists', async () => {
  const { default: why } = await load();
  const texts = require('../locales/en.json').ui.why;
  const cases = [
    ['overloaded_router', { children: 14 }], ['route_flapping', { changes: 3 }], ['tx_failure', { failed: 30, sent: 40 }],
    ['low_battery', { level: 10 }], ['low_battery', { level: null, alarm: true }], ['silent_node', { reason: 'no_ack' }],
    ['silent_node', { reason: 'not_seen' }],
  ];
  for (const [type, details] of cases) {
    for (const config of [{}, { plannedSilence: { 'zigbee:a': { from: 1, to: 2 } } }]) {
      const found = why({ type, details }, node, config);
      for (const [key] of [found.why, found.off]) assert.ok(texts[key], key);
    }
  }
  assert.strictEqual(why({ type: 'tx_failure', details: { failed: 30, sent: 40 } }, node).why[1].share, 75);
});
