'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const snap = (timestamp, ids, parents = {}) => ({
  timestamp,
  radios: { zigbee: true, zwave: false },
  nodes: ids.map((id) => ({ id, name: id, role: 'router' })),
  edges: ids.map((id) => ({ source: id, target: parents[id] || 'zigbee:hub', routeKnown: true })),
  anomalies: [],
  metrics: { score: 90 },
});

test('the summary counts new nodes, nodes that are gone and changed routes', async () => {
  const { summarize } = await import(pathToFileURL(path.join(__dirname, '../web-ui/src/summary.js')).href);
  const older = snap(1000, ['zigbee:hub', 'zigbee:a', 'zigbee:b', 'zigbee:c'], { 'zigbee:c': 'zigbee:a' });
  const newer = snap(2000, ['zigbee:hub', 'zigbee:a', 'zigbee:c', 'zigbee:d'], { 'zigbee:c': 'zigbee:hub' });
  const result = summarize(older, newer);
  assert.deepStrictEqual([result.added, result.removed, result.routes], [1, 1, 1]);
  assert.deepStrictEqual(summarize(older, older).added, 0);
});
