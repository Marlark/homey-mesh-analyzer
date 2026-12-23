'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { buildSnapshot } = require('../lib/engine/TopologyBuilder');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const { healthMetrics } = AnomalyDetector;
const { watchRadios } = require('../lib/radioWatch');
const { watchNodes } = require('../lib/nodeWatch');
const ZigbeeCollector = require('../lib/collectors/ZigbeeCollector');
const ZwaveCollector = require('../lib/collectors/ZwaveCollector');
const { mapMatter } = require('../lib/collectors/MatterCollector');

const NOW = Date.parse('2026-01-01T12:00:00Z');
const RADIOS = ['zigbee', 'zwave', 'matter'];

/** Every way to have each of the three radios readable or not: 8 combinations. */
const COMBINATIONS = Array.from({ length: 8 }, (_, i) => ({
  zigbee: Boolean(i & 1), zwave: Boolean(i & 2), matter: Boolean(i & 4),
}));
const label = (c) => RADIOS.map((r) => `${r} ${c[r] ? 'on' : 'off'}`).join(', ');

/** A readable radio with a coordinator and one working device, or an unreadable one. */
function radio(protocol, available) {
  if (!available) return { available: false, nodes: [], edges: [] };
  const base = { protocol, name: protocol, zone: null, unreachable: false, sleepy: false, lastSeen: NOW };
  return {
    available: true,
    nodes: [
      { ...base, id: `${protocol}:hub`, role: 'coordinator' },
      { ...base, id: `${protocol}:1`, role: 'router' },
    ],
    edges: [{ source: `${protocol}:1`, target: `${protocol}:hub`, routeKnown: true }],
  };
}

function snapshotOf(combination) {
  return buildSnapshot({
    zigbee: radio('zigbee', combination.zigbee),
    zwave: radio('zwave', combination.zwave),
    matter: radio('matter', combination.matter),
  }, NOW);
}

for (const combination of COMBINATIONS) {
  test(`snapshot and score with ${label(combination)}`, () => {
    const snapshot = snapshotOf(combination);
    assert.deepStrictEqual(snapshot.radios, combination);

    // Only nodes of a readable radio are in the snapshot.
    for (const name of RADIOS) {
      const count = snapshot.nodes.filter((n) => n.protocol === name).length;
      assert.strictEqual(count, combination[name] ? 2 : 0, name);
    }

    const anomalies = new AnomalyDetector().detect(snapshot, []);
    assert.deepStrictEqual(anomalies, [], 'a missing radio is no problem');

    const { score, anomalies: count } = healthMetrics(snapshot, anomalies);
    const anyRadio = RADIOS.some((name) => combination[name]);
    // No radio at all has no score. Any readable radio, with or without the
    // others, is a full score: a radio that is not there costs nothing.
    assert.strictEqual(score, anyRadio ? 100 : null);
    assert.strictEqual(count, 0);
  });
}

test('a problem on one radio does not change with the other radios missing', () => {
  const only = snapshotOf({ zigbee: true, zwave: false, matter: false });
  only.nodes.find((n) => n.id === 'zigbee:1').lastSeen = NOW - 100 * 60 * 60 * 1000;
  const all = snapshotOf({ zigbee: true, zwave: true, matter: true });
  all.nodes.find((n) => n.id === 'zigbee:1').lastSeen = NOW - 100 * 60 * 60 * 1000;
  for (const snapshot of [only, all]) {
    const anomalies = new AnomalyDetector().detect(snapshot, []);
    assert.deepStrictEqual(anomalies.map((a) => `${a.type}|${a.nodeId}`), ['silent_node|zigbee:1']);
    assert.strictEqual(healthMetrics(snapshot, anomalies).score, 95);
  }
});

test('Zigbee and Z-Wave that cannot be read give an unavailable radio, not an error', async () => {
  const failing = { zigbee: { getState: async () => { throw new Error('no radio'); } },
    zwave: { getState: async () => { throw new Error('no radio'); } } };
  const context = { devices: {}, zones: {}, apps: {} };
  const zigbee = await new ZigbeeCollector({ api: failing }).collect(context);
  const zwave = await new ZwaveCollector({ api: failing }).collect(context);
  for (const result of [zigbee, zwave]) {
    assert.strictEqual(result.available, false);
    assert.deepStrictEqual(result.nodes, []);
    assert.deepStrictEqual(result.edges, []);
  }
});

test('Matter is unavailable without a Matter device and without a device list', () => {
  const light = { id: 'a', name: 'Lamp', settings: {}, capabilitiesObj: {} };
  assert.strictEqual(mapMatter({ a: light }).available, false);
  assert.strictEqual(mapMatter({}).available, false);
  const matterDevice = { ...light, settings: { mtr_node_id: 7 } };
  assert.strictEqual(mapMatter({ a: matterDevice }, {}, false).available, false);
  assert.strictEqual(mapMatter({ a: matterDevice }).available, true);
});

for (const combination of COMBINATIONS) {
  test(`a radio that was never read raises no alarm with ${label(combination)}`, () => {
    // Several scans in a row, the same radios each time. Nothing was read before.
    let state = null;
    const alarms = [];
    for (let i = 0; i < 4; i += 1) {
      const result = watchRadios(state, combination, NOW + i * 15 * 60 * 1000, 0, 0);
      state = result.state;
      alarms.push(...result.lost);
    }
    // A radio that is readable all the time, or never, is never lost.
    assert.deepStrictEqual(alarms, []);
  });
}

test('a radio read before and lost later is reported once, and Matter never', () => {
  const up = { zigbee: true, zwave: true, matter: true };
  const down = { zigbee: false, zwave: false, matter: false };
  let { state } = watchRadios(null, up, NOW, 0, 0);
  const first = watchRadios(state, down, NOW + 1000, 0, 0);
  assert.deepStrictEqual(first.lost.sort(), ['zigbee', 'zwave']);
  const second = watchRadios(first.state, down, NOW + 2000, 0, 0);
  assert.deepStrictEqual(second.lost, []);
  ({ state } = second);
  assert.strictEqual(state.matter, undefined);
});

test('a lost radio is reported only after the confirm time', () => {
  const up = { zigbee: true, zwave: false, matter: false };
  const down = { zigbee: false, zwave: false, matter: false };
  const { state } = watchRadios(null, up, NOW, 60 * 1000, 0);
  const soon = watchRadios(state, down, NOW + 1000, 60 * 1000, 0);
  assert.deepStrictEqual(soon.lost, []);
  const later = watchRadios(soon.state, down, NOW + 120 * 1000, 60 * 1000, 0);
  assert.deepStrictEqual(later.lost, ['zigbee']);
});

for (const combination of COMBINATIONS) {
  test(`new and gone devices are told only for readable radios with ${label(combination)}`, () => {
    const snapshot = snapshotOf(combination);
    const first = watchNodes(null, snapshot);
    // The first scan only learns the devices. Nothing is new yet.
    assert.deepStrictEqual(first.added, []);
    assert.deepStrictEqual(first.gone, []);
    const second = watchNodes(first.state, snapshotOf(combination));
    assert.deepStrictEqual(second.added, []);
    assert.deepStrictEqual(second.gone, []);
  });
}

test('healthMetrics gives the silent nodes and the lowest battery of the nodes that report one', () => {
  const { healthMetrics } = require('../lib/engine/AnomalyDetector');
  const node = (id, level) => ({ id, protocol: 'zigbee', role: 'router', battery: level === undefined ? null : { level, alarm: false, updatedAt: 1 } });
  const snapshot = {
    radios: { zigbee: true, zwave: false, matter: false },
    nodes: [node('zigbee:a', 80), node('zigbee:b', 15), node('zigbee:c'), node('zigbee:d', null)],
  };
  const anomalies = [
    { type: 'silent_node', nodeId: 'zigbee:a' },
    { type: 'silent_node', nodeId: 'zigbee:b', ignored: true },
    { type: 'low_battery', nodeId: 'zigbee:b' },
  ];
  const metrics = healthMetrics(snapshot, anomalies);
  assert.deepStrictEqual([metrics.silentNodes, metrics.lowestBattery, metrics.anomalies], [1, 15, 2]);
  assert.strictEqual(healthMetrics({ ...snapshot, nodes: [node('zigbee:c')] }, []).lowestBattery, null);
});

test('healthMetrics gives a score for each radio with the same rules as the whole', () => {
  const { healthMetrics } = require('../lib/engine/AnomalyDetector');
  const node = (id) => ({ id, protocol: id.split(':')[0], role: 'router' });
  const snapshot = {
    radios: { zigbee: true, zwave: true, matter: false },
    nodes: [node('zigbee:a'), node('zigbee:b'), node('zwave:3')],
  };
  const anomalies = [
    { type: 'silent_node', nodeId: 'zigbee:a' }, { type: 'overloaded_router', nodeId: 'zigbee:b' },
    { type: 'route_flapping', nodeId: 'zwave:3' },
  ];
  const { score, radioScores } = healthMetrics(snapshot, anomalies);
  assert.strictEqual(score, 80);
  assert.deepStrictEqual(radioScores, { zigbee: 85, zwave: 95, matter: null });
  // A radio that is not read, or has no nodes, has no score.
  assert.deepStrictEqual(healthMetrics({ ...snapshot, radios: { zigbee: false, zwave: true, matter: false } }, []).radioScores, { zigbee: null, zwave: 100, matter: null });
});

test('firmware is read from the Zigbee node, changes are found, and models with different versions are listed', async () => {
  const { mapZigbee } = require('../lib/collectors/ZigbeeCollector');
  const { compact, nodeHistory } = require('../lib/history');
  const raw = (swBuildId) => ({
    zigbee_ready: true, nodes: { a: { ieeeAddress: 'aa:aa', networkAddress: 5, name: 'Lamp', swBuildId } },
  });
  const firmwareOf = (value) => mapZigbee(raw(value)).nodes.find((n) => n.id === 'zigbee:aa:aa').firmware;
  assert.deepStrictEqual([firmwareOf('1.2.3'), firmwareOf(' 7 '), firmwareOf(42), firmwareOf(''), firmwareOf(undefined), firmwareOf('x'.repeat(100)).length], ['1.2.3', '7', '42', null, null, 40]);
  const scan = (at, firmware) => compact({ timestamp: at, radios: { zigbee: true }, nodes: [{ id: 'zigbee:a', name: 'Lamp', firmware }] });
  const { events } = nodeHistory([scan(1, null), scan(2, '1.0'), scan(3, '1.0'), scan(4, '1.1')], 'zigbee:a');
  assert.deepStrictEqual(events.filter((e) => e.type === 'firmware'), [{ at: 4, type: 'firmware', from: '1.0', to: '1.1' }]);
  const { firmwareMix } = await import('../web-ui/src/firmware.js');
  const nodes = [
    { id: 'a', name: 'A', manufacturer: 'IKEA', model: 'Bulb', firmware: '2.0' },
    { id: 'b', name: 'B', manufacturer: 'IKEA', model: 'Bulb', firmware: '2.0' },
    { id: 'c', name: 'C', manufacturer: 'IKEA', model: 'Bulb', firmware: '1.0' },
    { id: 'd', name: 'D', manufacturer: 'LUMI', model: 'Sensor', firmware: '5' },
    { id: 'e', name: 'E', manufacturer: 'LUMI', model: 'Sensor', firmware: null },
  ];
  const mix = firmwareMix(nodes);
  assert.strictEqual(mix.length, 1);
  assert.deepStrictEqual(mix[0].versions.map((v) => [v.version, v.nodes.map((n) => n.id)]), [['2.0', ['a', 'b']], ['1.0', ['c']]]);
});
