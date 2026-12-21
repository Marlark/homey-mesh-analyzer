'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { healthMetrics } = require('../lib/engine/AnomalyDetector');
const { isQuiet, holdProblems, stillThere } = require('../lib/quietHours');
const { productOf } = require('../lib/collectors/common');

const node = (id, extra = {}) => ({
  id, name: id, role: 'unknown', zone: null, protocol: id.split(':')[0], ...extra,
});
const problem = (type, nodeId, extra = {}) => ({
  type, nodeId, nodeName: nodeId, severity: 'warning', details: {}, ...extra,
});

test('the points of the priority list are those of the health score', async () => {
  const { POINTS } = await import('../lib/priorities.mjs');
  for (const [type, points] of Object.entries(POINTS)) {
    const { score } = healthMetrics({ radios: { zigbee: true }, nodes: [] }, [problem(type, 'zigbee:a')]);
    assert.strictEqual(100 - score, points, type);
  }
});

test('priority: points, then nodes behind, ignored left out, unknown routes', async () => {
  const { priorities } = await import('../lib/priorities.mjs');
  const list = priorities({
    zwaveRoutes: false,
    anomalies: [
      problem('low_battery', 'zigbee:battery'),
      problem('silent_node', 'zwave:far'),
      problem('silent_node', 'zigbee:hub'),
      problem('overloaded_router', 'zigbee:busy'),
      problem('tx_failure', 'zigbee:hidden', { ignored: true }),
    ],
  }, new Map([['zigbee:hub', ['a', 'b']]]));
  assert.deepStrictEqual(list.map((p) => [p.nodeId, p.points, p.dependents]), [
    ['zigbee:busy', 10, 0],
    ['zigbee:hub', 5, 2],
    ['zwave:far', 5, null],
    ['zigbee:battery', 0, 0],
  ]);
});

test('zones: worst first, without coordinators, ignored nodes and battery warnings', async () => {
  const { zoneHealth } = await import('../lib/zones.mjs');
  const zones = zoneHealth({
    nodes: [
      node('zigbee:hub', { role: 'coordinator' }),
      node('zigbee:a', { zone: 'Hall' }),
      node('zigbee:b', { zone: 'Hall' }),
      node('zigbee:c', { zone: 'Attic' }),
      node('zigbee:d'),
      node('zigbee:e', { zone: 'Hall' }),
    ],
    anomalies: [
      problem('silent_node', 'zigbee:a'),
      problem('low_battery', 'zigbee:c'),
      problem('silent_node', 'zigbee:e', { ignored: true }),
    ],
  });
  assert.deepStrictEqual(zones.map((z) => [z.zone, z.ok, z.nodes, z.share]), [
    ['Hall', 1, 2, 50], ['Attic', 1, 1, 100], [null, 1, 1, 100],
  ]);
});

test('quiet hours, also over midnight', () => {
  const quiet = (from, to) => [...Array(24).keys()].filter((h) => isQuiet(h, from, to));
  assert.deepStrictEqual(quiet(0, 0), []);
  assert.deepStrictEqual(quiet(1, 4), [1, 2, 3]);
  assert.deepStrictEqual(quiet(22, 7), [0, 1, 2, 3, 4, 5, 6, 22, 23]);
});

test('held problems wait once, and only those still there are sent', () => {
  const held = holdProblems(
    holdProblems([], [problem('silent_node', 'a'), problem('tx_failure', 'b')]),
    [problem('silent_node', 'a'), problem('silent_node', 'c')],
  );
  assert.strictEqual(held.length, 3);
  const left = stillThere(held, { 'silent_node|a': { ignored: false }, 'silent_node|c': { ignored: true } });
  assert.deepStrictEqual(left.map((p) => p.nodeId), ['a']);
});

test('manufacturer, model and app come from a few named fields only', () => {
  const zwave = {
    settings: { zw_manufacturer_id: '271', password: 'x' },
    ownerUri: 'homey:app:com.fibaro',
    driverId: 'homey:app:com.fibaro:FGWPx-102-PLUS',
  };
  assert.deepStrictEqual(productOf(zwave, { 'com.fibaro': { name: 'Fibaro' } }), {
    manufacturer: null, model: 'FGWPx-102-PLUS', app: 'Fibaro',
  });
  const zigbee = { settings: { zb_manufacturer_name: 'LUMI', zb_product_id: 'lumi.x' } };
  assert.deepStrictEqual(productOf(zigbee), { manufacturer: 'LUMI', model: 'lumi.x', app: null });
  assert.deepStrictEqual(productOf(undefined), { manufacturer: null, model: null, app: null });
});
