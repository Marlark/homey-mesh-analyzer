'use strict';

const test = require('node:test');
const assert = require('node:assert');

const node = (id, extra = {}) => ({
  id, name: id.toUpperCase(), zone: null, role: 'router', sleepy: false, ...extra,
});
const silent = (nodeId, extra = {}) => ({ type: 'silent_node', nodeId, details: { hoursSilent: 30 }, ...extra });

test('a silent router is listed with the nodes behind it, the most first', async () => {
  const { offRouters } = await import('../lib/offRouters.mjs');
  const snapshot = {
    nodes: [node('zigbee:a'), node('zigbee:b'), node('zigbee:c', { role: 'endDevice' }), node('zigbee:d', { role: 'endDevice' })],
    anomalies: [silent('zigbee:a'), silent('zigbee:b')],
  };
  const dependents = new Map([['zigbee:b', ['zigbee:c', 'zigbee:d']]]);
  const list = offRouters(snapshot, dependents);
  assert.deepStrictEqual(list.map((r) => r.id), ['zigbee:b', 'zigbee:a']);
  assert.deepStrictEqual(list[0].behind.map((n) => n.name), ['ZIGBEE:C', 'ZIGBEE:D']);
  assert.deepStrictEqual(list[1].behind, []);
  assert.strictEqual(list[1].hoursSilent, 30);
});

test('end devices, sleeping nodes, ignored nodes and other problems are not listed', async () => {
  const { offRouters } = await import('../lib/offRouters.mjs');
  const snapshot = {
    nodes: [node('zigbee:a', { role: 'endDevice' }), node('zigbee:b', { sleepy: true }), node('zigbee:c'), node('zigbee:d')],
    anomalies: [silent('zigbee:a'), silent('zigbee:b'), silent('zigbee:c', { ignored: true }),
      { type: 'tx_failure', nodeId: 'zigbee:d' }, silent('zigbee:gone')],
  };
  assert.deepStrictEqual(offRouters(snapshot, new Map()), []);
  assert.deepStrictEqual(offRouters({ nodes: [] }, new Map()), []);
});

test('where the routes are not known, the nodes behind are not told', async () => {
  const { offRouters } = await import('../lib/offRouters.mjs');
  const nodes = [node('zwave:5'), node('matter:x')];
  const anomalies = [silent('zwave:5'), silent('matter:x')];
  assert.deepStrictEqual(offRouters({ nodes, anomalies }, new Map()).map((r) => r.behind), [null, null]);
  assert.deepStrictEqual(offRouters({ nodes, anomalies, zwaveRoutes: true }, new Map()).map((r) => r.behind), [null, []]);
});
