'use strict';

const test = require('node:test');
const assert = require('node:assert');

const node = (id, extra = {}) => ({
  id, name: id.toUpperCase(), zone: null, protocol: 'zigbee', role: 'endDevice', ...extra,
});

test('the table puts the controller first, then routers, then the rest by name, and shows parent and problems', async () => {
  const { nodeTable } = await import('../lib/graphTable.mjs');
  const snapshot = {
    nodes: [node('zigbee:z'), node('zigbee:a'), node('zigbee:r', { role: 'router' }), node('zigbee:c', { role: 'coordinator' })],
    edges: [
      { source: 'zigbee:a', target: 'zigbee:r', routeKnown: true },
      { source: 'zigbee:z', target: 'zigbee:c', routeKnown: false }, // a placeholder says nothing
    ],
    anomalies: [
      { type: 'silent_node', nodeId: 'zigbee:a' },
      { type: 'tx_failure', nodeId: 'zigbee:a' },
      { type: 'silent_node', nodeId: 'zigbee:z', ignored: true },
    ],
  };
  const rows = nodeTable(snapshot);
  assert.deepStrictEqual(rows.map((r) => r.id), ['zigbee:c', 'zigbee:r', 'zigbee:a', 'zigbee:z']);
  const a = rows.find((r) => r.id === 'zigbee:a');
  assert.strictEqual(a.parentName, 'ZIGBEE:R');
  assert.strictEqual(a.silent, true);
  assert.deepStrictEqual(a.problems, ['silent_node', 'tx_failure']);
  const z = rows.find((r) => r.id === 'zigbee:z');
  assert.strictEqual(z.parentId, null);
  assert.deepStrictEqual(z.problems, []);
});

test('an arrow key goes to the nearest node in that direction and null when there is none', async () => {
  const { nextNode } = await import('../lib/graphTable.mjs');
  const points = [
    { id: 'm', x: 100, y: 100 },
    { id: 'right', x: 160, y: 105 },
    { id: 'farRight', x: 300, y: 100 },
    { id: 'below', x: 100, y: 180 },
    { id: 'up', x: 105, y: 40 },
  ];
  assert.strictEqual(nextNode(points, 'm', 'ArrowRight'), 'right');
  assert.strictEqual(nextNode(points, 'm', 'ArrowDown'), 'below');
  assert.strictEqual(nextNode(points, 'm', 'ArrowUp'), 'up');
  assert.strictEqual(nextNode(points, 'm', 'ArrowLeft'), null);
  assert.strictEqual(nextNode(points, 'right', 'ArrowRight'), 'farRight');
});

test('a node straight ahead wins over a closer node far to the side', async () => {
  const { nextNode } = await import('../lib/graphTable.mjs');
  const points = [
    { id: 'm', x: 0, y: 0 },
    { id: 'side', x: 20, y: 90 },
    { id: 'ahead', x: 80, y: 0 },
  ];
  assert.strictEqual(nextNode(points, 'm', 'ArrowRight'), 'ahead');
});

test('with nothing chosen the arrow key starts at the leftmost node, and an empty graph gives null', async () => {
  const { nextNode } = await import('../lib/graphTable.mjs');
  const points = [{ id: 'b', x: 50, y: 0 }, { id: 'a', x: 10, y: 80 }];
  assert.strictEqual(nextNode(points, null, 'ArrowDown'), 'a');
  assert.strictEqual(nextNode(points, 'gone', 'ArrowRight'), 'a');
  assert.strictEqual(nextNode([], null, 'ArrowRight'), null);
});
