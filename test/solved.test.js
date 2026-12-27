'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { updateKnown } = require('../lib/changes');

const ID = 'zigbee:a';
const scan = ({ node = {}, anomalies = [], ...rest } = {}) => ({
  timestamp: 1000000,
  radios: { zigbee: true, zwave: true, matter: false },
  zwaveRoutes: true,
  devicesKnown: true,
  nodes: node ? [{ id: ID, protocol: 'zigbee', name: 'Lamp', ...node }] : [],
  anomalies,
  ...rest,
});
const known = (type, extra = {}) => ({ [`${type}|${ID}`]: { type, nodeId: ID, ...extra } });
const solved = (previous, snapshot, options) => updateKnown(previous, snapshot, options).solved.map((s) => s.type);

test('an announced problem that is gone is solved, once', () => {
  const first = updateKnown(known('overloaded_router'), scan());
  assert.deepStrictEqual(first.solved.map((s) => [s.type, s.node.name]), [['overloaded_router', 'Lamp']]);
  assert.deepStrictEqual(solved(first.known, scan()), []);
});

test('a problem that was never announced, or is ignored, is not solved', () => {
  assert.deepStrictEqual(solved(known('overloaded_router', { confirmed: false }), scan()), []);
  assert.deepStrictEqual(solved(known('overloaded_router', { ignored: true }), scan()), []);
});

test('a node that is gone, or a radio that is not read, solves nothing', () => {
  assert.deepStrictEqual(solved(known('overloaded_router'), scan({ node: null })), []);
  assert.deepStrictEqual(solved(known('overloaded_router'), scan({ radios: { zigbee: false } })), []);
});

test('a silent node is solved only when it has answered', () => {
  const before = known('silent_node', { reason: 'not_seen', lastSeen: 500 });
  assert.deepStrictEqual(solved(before, scan({ node: { lastSeen: 500 } })), []);
  assert.deepStrictEqual(solved(before, scan({ node: { lastSeen: 900 } })), ['silent_node']);
});

test('missing data does not solve a low battery or failed sends', () => {
  assert.deepStrictEqual(solved(known('low_battery'), scan({ node: { battery: null } })), []);
  assert.deepStrictEqual(solved(known('low_battery'), scan({ node: { battery: { level: 100 } } })), ['low_battery']);
  assert.deepStrictEqual(solved(known('tx_failure'), scan()), []);
  assert.deepStrictEqual(solved(known('tx_failure'), scan({ node: { recent: { tx: 5, txError: 0 } } })), []);
  assert.deepStrictEqual(solved(known('tx_failure'), scan({ node: { recent: { tx: 50, txError: 0 } } })), ['tx_failure']);
});

test('nothing is solved in the time after a start, but a node that answers is still told', () => {
  const result = updateKnown(known('silent_node'), scan(), { settling: true });
  assert.deepStrictEqual(result.solved, []);
  assert.strictEqual(result.recovered.length, 1);
});
