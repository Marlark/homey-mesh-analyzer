'use strict';

const test = require('node:test');
const assert = require('node:assert');

const node = (id, extra = {}) => ({
  id, name: 'Hall lamp', zone: 'Hall', deviceId: `d-${id}`, role: 'router', ...extra,
});

test('names that say nothing are found, good names are not', async () => {
  const { isDefaultName } = await import('../lib/naming.mjs');
  const bad = ['Sensor 3', 'Node 12', 'Okänd', '0x1a2b', 'aa:bb:cc:dd:ee', '', 'Plug_2'];
  const good = ['Cafe', 'Hall lamp', 'Sensor in the hall', 'Köksfönster', 'Lamp 3 in the bedroom'];
  assert.deepStrictEqual(bad.filter((name) => !isDefaultName(node('zigbee:a', { name }))), []);
  assert.deepStrictEqual(good.filter((name) => isDefaultName(node('zigbee:a', { name }))), []);
  // A bare word is fine in a zone and says nothing without one.
  assert.strictEqual(isDefaultName(node('zigbee:a', { name: 'Lamp' })), false);
  assert.strictEqual(isDefaultName(node('zigbee:a', { name: 'Lamp', zone: null })), true);
  assert.strictEqual(isDefaultName(node('zigbee:a', { name: 'TRADFRI bulb', model: 'tradfri bulb' })), true);
  assert.strictEqual(isDefaultName(node('zigbee:a', { name: 'Ikea TRADFRI', manufacturer: 'Ikea', model: 'TRADFRI' })), true);
  assert.strictEqual(isDefaultName(node('zwave:7', { name: '7' })), true);
});

test('only devices without a zone or with a default name are listed', async () => {
  const { namingIssues } = await import('../lib/naming.mjs');
  const nodes = [
    node('zigbee:a'),
    node('zigbee:b', { zone: null }),
    node('zigbee:c', { name: 'Sensor 3' }),
    node('zigbee:d', { zone: null, name: 'Sensor 4' }),
    node('zigbee:e', { zone: null, deviceId: null }), // no device, nothing to rename
    node('zigbee:f', { zone: null, role: 'coordinator' }),
    node('zigbee:g', { zone: null }),
  ];
  const result = namingIssues({ nodes, anomalies: [{ nodeId: 'zigbee:g', ignored: true }] });
  assert.deepStrictEqual(result.noZone.map((n) => n.id), ['zigbee:b', 'zigbee:d']);
  assert.deepStrictEqual(result.defaultName.map((n) => n.id), ['zigbee:c', 'zigbee:d']);
  assert.deepStrictEqual(namingIssues({}), { noZone: [], defaultName: [] });
});
