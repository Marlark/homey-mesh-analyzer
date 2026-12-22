'use strict';

const test = require('node:test');
const assert = require('node:assert');
const RouteAccess = require('../lib/RouteAccess');

test('the route answer leaves only the names of its fields, never a value or a node number', async () => {
  const data = new Map([['routesToken', 'secret-key']]);
  const access = new RouteAccess({
    settings: { get: (k) => data.get(k), set: (k, v) => data.set(k, v), unset: (k) => data.delete(k) },
    getAddress: async () => 'http://homey',
    createApi: async () => ({
      zwave: { runCommand: async () => ({ 5: { props: { route: [1], neighbors: [2], rssi: -70 }, base: { x: 1 } }, 6: { props: { priority: 'lwr' } } }) },
    }),
  });
  await access.read();
  assert.deepStrictEqual(access.fieldNames, { entry: ['base', 'props'], props: ['neighbors', 'priority', 'route', 'rssi'], base: ['x'] });
  assert.ok(!JSON.stringify(access.fieldNames).includes('secret-key'));
});

test('the Zigbee state leaves only the names of the fields of a node and its statistics', async () => {
  const ZigbeeCollector = require('../lib/collectors/ZigbeeCollector');
  const collector = new ZigbeeCollector({
    api: { zigbee: { getState: async () => ({ nodes: { aa: { ieeeAddress: 'aa:bb', name: 'Lamp', stats: { tx: 4, rx: 3 } }, bb: { lqi: 100 } } }) } },
  });
  await collector.collect({});
  assert.deepStrictEqual(collector.fieldNames, { node: ['ieeeAddress', 'lqi', 'name', 'stats'], stats: ['rx', 'tx'] });
  assert.ok(!JSON.stringify(collector.fieldNames).includes('aa:bb'));
});
