'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { watchNodes } = require('../lib/nodeWatch');

const node = (id, extra = {}) => ({
  id, name: id.toUpperCase(), role: 'router', unreachable: false, neighbors: null, ...extra,
});
const edge = (source, target, routeKnown = true) => ({ source, target, routeKnown });
const snapshot = (nodes, edges, anomalies = [], extra = {}) => ({
  nodes: [node('zigbee:0', { role: 'coordinator' }), ...nodes], edges, anomalies, ...extra,
});

test('a node close to Homey with no problems is well placed', async () => {
  const { checkPlacement } = await import('../lib/newDevice.mjs');
  const direct = checkPlacement(snapshot([node('zigbee:a')], [edge('zigbee:a', 'zigbee:0')]), 'zigbee:a');
  assert.deepStrictEqual([direct.verdict, direct.hops, direct.parent], ['good', 1, null]);
  const two = checkPlacement(snapshot([node('zigbee:a'), node('zigbee:b')], [edge('zigbee:a', 'zigbee:0'), edge('zigbee:b', 'zigbee:a')]), 'zigbee:b');
  assert.deepStrictEqual([two.verdict, two.hops, two.parent], ['good', 2, { id: 'zigbee:a', name: 'ZIGBEE:A' }]);
});

test('a long route, send failures, few neighbours and a busy router make it weak', async () => {
  const { checkPlacement } = await import('../lib/newDevice.mjs');
  const chain = snapshot(
    ['a', 'b', 'c'].map((n) => node(`zigbee:${n}`)),
    [edge('zigbee:a', 'zigbee:0'), edge('zigbee:b', 'zigbee:a'), edge('zigbee:c', 'zigbee:b')],
    [{ type: 'tx_failure', nodeId: 'zigbee:c' }, { type: 'overloaded_router', nodeId: 'zigbee:b' }],
  );
  const result = checkPlacement(chain, 'zigbee:c');
  assert.strictEqual(result.verdict, 'weak');
  assert.deepStrictEqual(result.reasons, ['longRoute', 'sendFailures', 'busyParent']);
  const zwave = snapshot([node('zwave:4', { neighbors: 1 })], [edge('zwave:4', 'zigbee:0')]);
  assert.deepStrictEqual(checkPlacement(zwave, 'zwave:4').reasons, ['fewNeighbors']);
  const ignored = snapshot([node('zigbee:a')], [edge('zigbee:a', 'zigbee:0')], [{ type: 'tx_failure', nodeId: 'zigbee:a', ignored: true }]);
  assert.strictEqual(checkPlacement(ignored, 'zigbee:a').verdict, 'good');
});

test('a node that does not answer, an unknown route, the controller and a missing node', async () => {
  const { checkPlacement } = await import('../lib/newDevice.mjs');
  const away = snapshot([node('zigbee:a', { unreachable: true })], [edge('zigbee:a', 'zigbee:0')]);
  assert.strictEqual(checkPlacement(away, 'zigbee:a').verdict, 'noAnswer');
  const silent = snapshot([node('zigbee:a')], [edge('zigbee:a', 'zigbee:0')], [{ type: 'silent_node', nodeId: 'zigbee:a' }]);
  assert.strictEqual(checkPlacement(silent, 'zigbee:a').verdict, 'noAnswer');
  const unknown = snapshot([node('matter:x')], []);
  assert.strictEqual(checkPlacement(unknown, 'matter:x').verdict, 'unknown');
  const placeholder = snapshot([node('zwave:5')], [edge('zwave:5', 'zigbee:0', false)]);
  assert.strictEqual(checkPlacement(placeholder, 'zwave:5').verdict, 'unknown');
  assert.strictEqual(checkPlacement(unknown, 'zigbee:0'), null);
  assert.strictEqual(checkPlacement(unknown, 'zigbee:nope'), null);
});

test('the words for a check give one sentence, and nothing for no check', async () => {
  const { default: placementText } = await import('../web-ui/src/placementText.js');
  const t = (key, args = {}) => `${key}${args.name ? ` ${args.name}` : ''}`;
  assert.strictEqual(placementText(null, t), null);
  const text = placementText({ verdict: 'weak', reasons: ['longRoute'], hops: 3, parent: { name: 'R' }, neighbors: 1 }, t);
  assert.strictEqual(text, 'ui.check.weak ui.check.reason.longRoute ui.check.via R, ui.check.neighbors');
});

test('the scan remembers when a node was announced as new', () => {
  const MIN = 60 * 1000;
  const at = (t, ids) => ({
    timestamp: t, radios: { zigbee: true }, nodes: ids.map((id) => ({ id, protocol: 'zigbee', name: id, role: 'router' })),
  });
  let { state } = watchNodes(undefined, at(0, ['zigbee:a']), { confirmMs: 10 * MIN });
  const first = watchNodes(state, at(MIN, ['zigbee:a', 'zigbee:b']), { confirmMs: 10 * MIN });
  assert.strictEqual(first.state.nodes['zigbee:b'].addedAt, undefined, 'not announced yet');
  const second = watchNodes(first.state, at(11 * MIN, ['zigbee:a', 'zigbee:b']), { confirmMs: 10 * MIN });
  assert.deepStrictEqual(second.added.map((n) => n.id), ['zigbee:b']);
  assert.strictEqual(second.state.nodes['zigbee:b'].addedAt, 11 * MIN);
  const third = watchNodes(second.state, at(30 * MIN, ['zigbee:a', 'zigbee:b']), { confirmMs: 10 * MIN });
  assert.strictEqual(third.state.nodes['zigbee:b'].addedAt, 11 * MIN, 'kept');
  assert.strictEqual(third.state.nodes['zigbee:a'].addedAt, undefined);
  ({ state } = third);
});
