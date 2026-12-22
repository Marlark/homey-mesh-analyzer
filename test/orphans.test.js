'use strict';

const test = require('node:test');
const assert = require('node:assert');

const node = (id, extra = {}) => ({
  id, name: id.toUpperCase(), zone: null, role: 'router', sleepy: false, ...extra,
});
const edge = (source, target, routeKnown = true) => ({ source, target, routeKnown });
const silent = (nodeId, extra = {}) => ({ type: 'silent_node', nodeId, details: { hoursSilent: 30 }, ...extra });

test('a node behind a silent parent or a parent that is gone is listed, silent ones first', async () => {
  const { orphans } = await import('../lib/orphans.mjs');
  const snapshot = {
    nodes: [node('zigbee:hub', { role: 'coordinator' }), node('zigbee:p'), node('zigbee:a', { role: 'endDevice' }),
      node('zigbee:b', { role: 'endDevice' }), node('zigbee:c', { role: 'endDevice' }), node('zigbee:ok', { role: 'endDevice' })],
    edges: [edge('zigbee:p', 'zigbee:hub'), edge('zigbee:a', 'zigbee:p'), edge('zigbee:b', 'zigbee:p'),
      edge('zigbee:c', 'zigbee:lost'), edge('zigbee:ok', 'zigbee:hub')],
    anomalies: [silent('zigbee:p'), silent('zigbee:b')],
  };
  const list = await orphans(snapshot);
  assert.deepStrictEqual(list.map((o) => [o.id, o.reason, o.selfSilent]), [
    ['zigbee:b', 'silent', true], ['zigbee:a', 'silent', false], ['zigbee:c', 'gone', false],
  ]);
  assert.strictEqual(list[0].hoursSilent, 30);
  assert.strictEqual(list[2].parentName, 'zigbee:lost');
});

test('unknown routes, ignored problems, the controller and healthy parents are not listed', async () => {
  const { orphans } = await import('../lib/orphans.mjs');
  const snapshot = {
    nodes: [node('zwave:1', { role: 'coordinator' }), node('zwave:p'), node('zwave:a', { role: 'endDevice' }), node('zwave:b', { role: 'endDevice' })],
    edges: [edge('zwave:a', 'zwave:p', false), edge('zwave:b', 'zwave:p'), edge('zwave:p', 'zwave:1'), edge('zwave:1', 'zwave:gone')],
    anomalies: [silent('zwave:p', { ignored: true })],
  };
  assert.deepStrictEqual(await orphans(snapshot), []);
  assert.deepStrictEqual(await orphans({ nodes: [], edges: [] }), []);
  assert.deepStrictEqual(await orphans({ nodes: [node('a')] }), []);
});
