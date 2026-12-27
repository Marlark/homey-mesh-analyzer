'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

// The `homey` module exists only on a Homey.
const load = Module._load;
Module._load = function stub(request, ...rest) {
  if (request === 'homey') return { Device: class {} };
  return load.call(this, request, ...rest);
};
const MeshMonitorDevice = require('../drivers/mesh-monitor/device');

Module._load = load;

async function update(radios, metrics) {
  const device = new MeshMonitorDevice();
  const seen = { values: {}, available: null };
  device.setCapabilityValue = async (capability, value) => { seen.values[capability] = value; };
  device.setAvailable = async () => { seen.available = true; };
  device.setUnavailable = async () => { seen.available = false; };
  await device.update({ radios, metrics });
  return seen;
}

test('a home with only Matter keeps the device available and counts the nodes', async () => {
  const seen = await update({ zigbee: false, zwave: false, matter: true }, { score: 100, anomalies: 0, matterNodes: 3 });
  assert.strictEqual(seen.available, true);
  assert.strictEqual(seen.values.measure_matter_nodes, 3);
  assert.strictEqual(seen.values.measure_zigbee_nodes, null);
});

test('no readable radio makes the device unavailable, with no Matter count', async () => {
  const seen = await update({ zigbee: false, zwave: false, matter: false }, { score: null, anomalies: 0, matterNodes: 0 });
  assert.strictEqual(seen.available, false);
  assert.strictEqual(seen.values.measure_matter_nodes, null);
});

test('each radio gets its own health, and none when it has no score', async () => {
  const seen = await update(
    { zigbee: true, zwave: true, matter: false },
    { score: 90, anomalies: 1, radioScores: { zigbee: 95, zwave: 0, matter: null } },
  );
  assert.deepStrictEqual(
    ['zigbee', 'zwave', 'matter'].map((radio) => seen.values[`measure_health_${radio}`]),
    [95, 0, null],
  );
});

function deviceWith(capabilities, store = {}) {
  const device = new MeshMonitorDevice();
  const list = [...capabilities];
  const removed = [];
  device.getCapabilities = () => [...list];
  device.hasCapability = (c) => list.includes(c);
  device.addCapability = async (c) => { list.push(c); };
  device.removeCapability = async (c) => { removed.push(c); list.splice(list.indexOf(c), 1); };
  device.getStoreValue = (key) => store[key] ?? null;
  device.setStoreValue = async (key, value) => { store[key] = value; };
  return { device, list, removed, store };
}

const ORDER = require('../drivers/mesh-monitor/driver.compose.json').capabilities;
const OLD = ['measure_health_score', 'measure_zigbee_nodes', 'measure_zwave_nodes', 'measure_anomalies'];

test('an old device gets the order of the driver and keeps the overall health', async () => {
  const { device, list, removed } = deviceWith(OLD);
  await device.arrangeCapabilities();
  assert.deepStrictEqual(list, ORDER);
  assert.ok(!removed.includes('measure_health_score'));
});

test('the values are only moved once', async () => {
  const { device, removed } = deviceWith([...ORDER].reverse(), { order: 1 });
  await device.arrangeCapabilities();
  assert.deepStrictEqual(removed, []);
});

test('a new device loses nothing', async () => {
  const { device, removed, store } = deviceWith(ORDER);
  await device.arrangeCapabilities();
  assert.deepStrictEqual(removed, []);
  assert.strictEqual(store.order, 1);
});
