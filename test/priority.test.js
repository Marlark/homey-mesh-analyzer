'use strict';

const test = require('node:test');
const assert = require('node:assert');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const { healthMetrics } = require('../lib/engine/AnomalyDetector');
const Config = require('../lib/Config');
const { watchRadios } = require('../lib/radioWatch');
const { watchHealth, droppedBelow } = require('../lib/healthWatch');

const MIN = 60 * 1000;
const WAIT = 10 * MIN;

const node = (id, battery, extra = {}) => ({
  id, protocol: 'zigbee', name: id, role: 'endDevice', sleepy: true, unreachable: false, lastSeen: null, battery, ...extra,
});
const scan = (nodes) => ({
  timestamp: 1000, radios: { zigbee: true, zwave: true }, nodes, edges: [],
});
const level = (value, alarm = false) => ({ level: value, alarm, updatedAt: 500 });
const low = (found) => found.filter((a) => a.type === 'low_battery').map((a) => a.nodeId);

test('a battery at the limit or with its alarm on is low', () => {
  const found = new AnomalyDetector().detect(scan([
    node('a', level(20)), node('b', level(21)), node('c', level(null, true)), node('d', level(null)),
    node('e', null), node('hub', level(1), { role: 'coordinator' }),
  ]));
  assert.deepStrictEqual(low(found), ['a', 'c']);
  assert.deepStrictEqual(found[0].details, { level: 20, alarm: false, updatedAt: 500 });
  assert.strictEqual(found[0].severity, 'warning');
});

test('the limit is the users, and a low battery must rise 5 points to stop being low', () => {
  const detector = new AnomalyDetector({ batteryPercent: 30 });
  const before = { ...scan([]), anomalies: [{ type: 'low_battery', nodeId: 'a' }] };
  const at = (value, history) => low(detector.detect(scan([node('a', level(value))]), history));
  assert.deepStrictEqual(at(31, []), []);
  assert.deepStrictEqual(at(31, [before]), ['a']);
  assert.deepStrictEqual(at(34, [before]), ['a']);
  assert.deepStrictEqual(at(35, [before]), []);
  const config = new Config({ get: () => ({ batteryPercent: 30 }), set() {} });
  assert.strictEqual(config.detectorOptions().batteryPercent, 30);
});

test('a low battery takes no points from the health', () => {
  const metrics = healthMetrics(scan([node('a', level(5))]), [{ type: 'low_battery', nodeId: 'a' }]);
  assert.strictEqual(metrics.score, 100);
  assert.strictEqual(metrics.anomalies, 1);
});

const radios = (zigbee, zwave = true) => ({ zigbee, zwave });

test('a radio is reported once, only after it has been down for the wait', () => {
  let { state } = watchRadios(null, radios(true), 0, WAIT);
  let out = watchRadios(state, radios(false), 15 * MIN, WAIT);
  assert.deepStrictEqual(out.lost, []);
  out = watchRadios(out.state, radios(false), 25 * MIN, WAIT);
  assert.deepStrictEqual(out.lost, ['zigbee']);
  out = watchRadios(out.state, radios(false), 40 * MIN, WAIT);
  assert.deepStrictEqual(out.lost, []);
  // It comes back, and goes again: a new report.
  ({ state } = watchRadios(out.state, radios(true), 55 * MIN, WAIT));
  out = watchRadios(state, radios(false), 70 * MIN, WAIT);
  out = watchRadios(out.state, radios(false), 85 * MIN, WAIT);
  assert.deepStrictEqual(out.lost, ['zigbee']);
});

test('one scan without the radio, or a radio that was never read, gives no alarm', () => {
  const first = watchRadios(null, radios(true, false), 0, WAIT);
  const down = watchRadios(first.state, radios(false, false), 15 * MIN, WAIT);
  const up = watchRadios(down.state, radios(true, false), 30 * MIN, WAIT);
  assert.deepStrictEqual([down.lost, up.lost], [[], []]);
  assert.deepStrictEqual(watchRadios(up.state, radios(true, false), 90 * MIN, WAIT).lost, []);
});

/** Feeds scores 15 minutes apart and tells which calls crossed the threshold. */
function crossings(scores, threshold = 75) {
  let state = null;
  return scores.map((score, i) => {
    const out = watchHealth(state, score, i * 15 * MIN, WAIT);
    state = { points: out.points, settled: out.settled };
    return droppedBelow(threshold, out);
  });
}

test('the health trigger starts when the score goes below the value and stays there', () => {
  // The drop is confirmed by the next scan, like the other alarms.
  assert.deepStrictEqual(crossings([80, 80, 70, 70, 70]), [false, false, false, true, false]);
  assert.deepStrictEqual(crossings([70, 70, 60]), [false, false, false]);
  assert.deepStrictEqual(crossings([75, 75, 74, 74]), [false, false, false, true]);
  assert.deepStrictEqual(crossings([75, 75, 75]), [false, false, false]);
  assert.deepStrictEqual(crossings([null, 70, 70]), [false, false, false]);
});

test('a short dip in health does not count', () => {
  let state = null;
  const feed = (score, at) => {
    const out = watchHealth(state, score, at, WAIT);
    state = { points: out.points, settled: out.settled };
    return droppedBelow(75, out);
  };
  assert.deepStrictEqual([
    feed(80, 0), feed(80, 15 * MIN), feed(60, 16 * MIN), feed(80, 18 * MIN), feed(80, 33 * MIN),
  ], [false, false, false, false, false]);
});

test('the battery list is sorted with the lowest first', async () => {
  const { batteryNodes } = await import('../web-ui/src/batteries.js');
  const list = batteryNodes([
    node('full', level(100)), node('alarm', level(null, true)), node('none', null),
    node('low', level(12)), node('unknown', level(null)),
  ]);
  assert.deepStrictEqual(list.map((n) => n.id), ['alarm', 'low', 'full', 'unknown']);
});

test('the summary leaves out ignored problems in both scans', async () => {
  const { summarize } = await import('../web-ui/src/summary.js');
  const problem = (nodeId, extra = {}) => ({ type: 'silent_node', nodeId, nodeName: nodeId, ...extra });
  const snapshot = (timestamp, score, anomalies) => ({
    timestamp, radios: { zigbee: true, zwave: true }, nodes: [], edges: [], anomalies, metrics: { score },
  });
  const result = summarize(
    snapshot(1, 90, [problem('zigbee:gone'), problem('zigbee:skip')]),
    snapshot(2, 80, [problem('zigbee:new'), problem('zigbee:flag', { ignored: true })]),
    ['zigbee:skip'],
  );
  assert.deepStrictEqual(result.appeared.map((a) => a.nodeId), ['zigbee:new']);
  assert.deepStrictEqual(result.cleared.map((a) => a.nodeId), ['zigbee:gone']);
  assert.deepStrictEqual([result.since, result.from, result.to, result.routes], [1, 90, 80, 0]);
});

test('through the real scan path, 20 % and then 22 % is still low', async (t) => {
  const fs = require('fs/promises');
  const os = require('os');
  const path = require('path');
  const MeshService = require('../lib/MeshService');
  const StorageManager = require('../lib/engine/StorageManager');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  let percent = 20;
  const api = {
    zigbee: {
      getState: async () => ({
        zigbee_ready: true, nodes: { a: { ieeeAddress: 'a', networkAddress: 5, receiveWhenIdle: false } },
      }),
    },
    zwave: { getState: async () => null },
    devices: {
      getDevices: async () => ({
        d: {
          id: 'd', name: 'Sensor', settings: { zb_ieee_address: 'a' }, capabilitiesObj: { measure_battery: { value: percent } },
        },
      }),
    },
    zones: { getZones: async () => ({}) },
  };
  const storage = new StorageManager({ dir, log: () => {} });
  storage.dir = dir;
  const config = new Config({ get: () => undefined, set() {} });
  const service = new MeshService({
    api, storage, config, log: () => {},
  });
  assert.deepStrictEqual(low((await service.scan()).anomalies), ['zigbee:a']);
  await new Promise((r) => setTimeout(r, 5));
  percent = 22;
  assert.deepStrictEqual(low((await service.scan()).anomalies), ['zigbee:a']);
  await new Promise((r) => setTimeout(r, 5));
  percent = 25;
  assert.deepStrictEqual(low((await service.scan()).anomalies), []);
});

test('a low battery gives no router suggestion', async () => {
  const { placementSuggestions } = await import('../web-ui/src/placement.js');
  const nodes = ['a', 'b', 'c'].map((id) => node(id, level(5), { zone: 'Attic' }));
  const anomalies = nodes.map((n) => ({ type: 'low_battery', nodeId: n.id, details: {} }));
  assert.deepStrictEqual(placementSuggestions({ nodes, edges: [], anomalies }), []);
});
