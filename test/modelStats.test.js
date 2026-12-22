'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { compact, modelStats } = require('../lib/history');

const MIN = 60 * 1000;
const models = new Map([
  ['zigbee:a', { manufacturer: 'LUMI', model: 'sensor' }],
  ['zigbee:b', { manufacturer: 'LUMI', model: 'sensor' }],
  ['zigbee:c', { manufacturer: 'IKEA', model: 'bulb' }],
  ['zigbee:ign', { manufacturer: 'IKEA', model: 'bulb' }],
]);

/** A scan every 15 minutes. `silent` and `stats` say how each node was. */
function scan(at, silent, stats = {}) {
  return compact({
    timestamp: at,
    radios: { zigbee: true },
    nodes: ['a', 'b', 'c', 'ign', 'x'].map((n) => ({ id: `zigbee:${n}`, name: n, stats: stats[n] ?? null })),
    anomalies: silent.map((n) => ({ type: 'silent_node', nodeId: `zigbee:${n}` })),
  });
}

test('the silent share and the failed sends are counted per model', () => {
  const states = [
    scan(0, [], { a: { tx: 0, txError: 0 }, c: { tx: 0, txError: 0 } }),
    scan(15 * MIN, ['a'], { a: { tx: 50, txError: 25 }, c: { tx: 100, txError: 1 } }),
    scan(30 * MIN, ['a', 'ign'], { a: { tx: 100, txError: 50 }, c: { tx: 200, txError: 2 } }),
    scan(45 * MIN, [], { a: { tx: 100, txError: 50 }, c: { tx: 300, txError: 3 } }),
  ];
  const { since, models: list } = modelStats(states, models, ['zigbee:ign']);
  assert.strictEqual(since, 0);
  assert.deepStrictEqual(list.map((m) => [m.manufacturer, m.model]), [['LUMI', 'sensor'], ['IKEA', 'bulb']]);
  const [lumi, ikea] = list;
  // Three intervals, two nodes (a and b): 6 node scans, 2 of them silent.
  assert.deepStrictEqual([lumi.nodes, lumi.scans, lumi.silentShare], [2, 6, 33.3]);
  assert.deepStrictEqual([lumi.tx, lumi.failed, lumi.failedShare], [100, 50, 50]);
  assert.deepStrictEqual([ikea.nodes, ikea.scans, ikea.silentShare], [1, 3, 0]);
  assert.deepStrictEqual([ikea.tx, ikea.failed, ikea.failedShare], [300, 3, 1]);
});

test('few sends give no share, a node without a model is left out, no data gives nothing', () => {
  const states = [scan(0, []), scan(15 * MIN, [], { c: { tx: 5, txError: 5 } })];
  const { models: list } = modelStats(states, models, []);
  assert.strictEqual(list.find((m) => m.model === 'bulb').failedShare, null);
  assert.ok(!list.some((m) => m.model === undefined));
  assert.deepStrictEqual(modelStats([], models), { since: null, models: [] });
  assert.deepStrictEqual(modelStats(states, new Map()).models, []);
});

test('after a long pause between scans nothing is counted for the gap', () => {
  const states = [scan(0, ['a']), scan(5 * 60 * MIN, ['a'])];
  assert.deepStrictEqual(modelStats(states, models).models, []);
});
