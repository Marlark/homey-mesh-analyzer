'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { repairOrder } = require('../lib/repairOrder');

const zw = (id, extra = {}) => ({ id, name: id, protocol: 'zwave', role: 'router', sleepy: false, ...extra });

test('the worst Z-Wave node comes first, and only nodes that a rebuild can help are listed', () => {
  const snapshot = {
    nodes: [
      zw('a'), zw('b'), zw('c', { sleepy: true }), zw('hub', { role: 'coordinator' }),
      { id: 'z', name: 'z', protocol: 'zigbee', role: 'router' }, zw('quiet'),
    ],
    anomalies: [
      { type: 'route_flapping', nodeId: 'a', details: { changes: 8 } },
      { type: 'tx_failure', nodeId: 'b' },
      { type: 'tx_failure', nodeId: 'c' },
      { type: 'route_flapping', nodeId: 'hub', details: { changes: 9 } },
      { type: 'route_flapping', nodeId: 'z', details: { changes: 9 } },
      { type: 'tx_failure', nodeId: 'quiet', ignored: true },
    ],
  };
  const list = repairOrder(snapshot);
  assert.deepStrictEqual(list.map((x) => x.nodeId), ['a', 'b']);
  assert.deepStrictEqual(list[0].reasons, [{ type: 'route_flapping', changes: 8 }]);
});

test('a slow answer and a silent node give points, and the list has at most 5', () => {
  const series = [50, 55, 50, 52, 48, 51, 300, 320, 310].map((v, i) => [i, v]);
  const snapshot = {
    nodes: [zw('slow'), zw('gone', { unreachable: true }), ...['1', '2', '3', '4', '5'].map((n) => zw(`n${n}`, { unreachable: true }))],
    anomalies: [],
  };
  const list = repairOrder(snapshot, { slow: series });
  assert.strictEqual(list.length, 5);
  assert.deepStrictEqual(list[0].reasons, [{ type: 'slow', recent: 310, base: 52 }]);
  assert.deepStrictEqual(repairOrder({ nodes: [zw('x')], anomalies: [] }, { x: [[1, 50], [2, 60]] }), [], 'too few measurements');
});
