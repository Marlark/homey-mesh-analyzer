'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const Config = require('../lib/Config');
const MeshService = require('../lib/MeshService');
const StorageManager = require('../lib/engine/StorageManager');
const { updateKnown, knownFrom } = require('../lib/changes');

const memory = () => {
  const data = new Map();
  return { get: (k) => data.get(k), set: (k, v) => data.set(k, v) };
};

const node = (id, extra = {}) => ({
  id, name: id, protocol: id.split(':')[0], role: 'unknown', zone: null, address: 1, ...extra,
});
const edge = (source, target, routeKnown = true) => ({ source, target, routeKnown });
const anomaly = (type, nodeId, extra = {}) => ({
  type, nodeId, nodeName: nodeId, details: {}, ...extra,
});
const snap = (extra = {}) => ({
  timestamp: 1,
  radios: { zigbee: true, zwave: true },
  zwaveRoutes: true,
  nodes: [node('zigbee:a'), node('zwave:b')],
  edges: [],
  anomalies: [],
  ...extra,
});

test('impossible settings give the defaults, and percent becomes a share', () => {
  const config = new Config(memory());
  config.set({
    maxChildren: 0, silentHours: 'x', flapChanges: 2.5, txErrorPercent: 70, notify: false, ignored: ['z'],
  });
  assert.deepStrictEqual(config.get(), {
    maxChildren: 12,
    silentHours: 24,
    silentHoursSleepy: 72,
    flapChanges: 2,
    txErrorPercent: 70,
    notify: false,
    weeklyReport: true,
    ignored: [],
  });
  assert.strictEqual(config.detectorOptions().maxTxErrorRate, 0.7);
  config.setIgnored('zigbee:a', true);
  config.set({ maxChildren: 3 });
  assert.deepStrictEqual(config.get().ignored, ['zigbee:a']);
  assert.deepStrictEqual(config.setIgnored('zigbee:a', false).ignored, []);
});

test('thresholds reach the detector, and ignored nodes do not count', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const api = {
    zigbee: {
      getState: async () => ({
        zigbee_ready: true,
        nodes: { a: { ieeeAddress: 'a', networkAddress: 5, lastSeen: Date.now() - 3 * 60 * 60 * 1000 } },
      }),
    },
    zwave: { getState: async () => null },
    devices: { getDevices: async () => ({}) },
    zones: { getZones: async () => ({}) },
  };
  const config = new Config(memory());
  const service = new MeshService({ api, config, storage: new StorageManager({ dir }) });
  assert.strictEqual((await service.scan()).anomalies.length, 0);

  config.set({ silentHours: 2 });
  const silent = await service.scanFresh();
  assert.deepStrictEqual([silent.metrics.anomalies, silent.metrics.score], [1, 95]);

  config.setIgnored('zigbee:a', true);
  const ignored = await service.scanFresh();
  assert.strictEqual(ignored.anomalies[0].ignored, true);
  assert.deepStrictEqual([ignored.metrics.anomalies, ignored.metrics.score], [0, 100]);
});

test('a problem is new once, and ignoring or un-ignoring it is not news', () => {
  const silent = (extra) => snap({ anomalies: [anomaly('silent_node', 'zigbee:a', extra)] });
  const first = updateKnown({}, silent());
  assert.strictEqual(first.appeared.length, 1);
  assert.strictEqual(updateKnown(first.known, silent()).appeared.length, 0);
  const ignored = updateKnown(first.known, silent({ ignored: true }));
  assert.deepStrictEqual([ignored.appeared.length, ignored.recovered.length], [0, 0]);
  assert.strictEqual(updateKnown(ignored.known, silent()).appeared.length, 0);
  assert.strictEqual(updateKnown({}, silent({ ignored: true })).appeared.length, 0);
});

test('a node that answers again is reported once', () => {
  const known = knownFrom([anomaly('silent_node', 'zigbee:a'), anomaly('tx_failure', 'zwave:b')]);
  const result = updateKnown(known, snap());
  assert.deepStrictEqual(result.recovered.map((n) => n.id), ['zigbee:a']);
  assert.strictEqual(updateKnown(result.known, snap()).recovered.length, 0);
  assert.strictEqual(updateKnown(known, snap({ nodes: [] })).recovered.length, 0);
});

test('a radio or routes that were not read change nothing', () => {
  const known = knownFrom([anomaly('silent_node', 'zigbee:a'), anomaly('overloaded_router', 'zwave:b')]);
  const blind = updateKnown(known, snap({ radios: { zigbee: false, zwave: true }, zwaveRoutes: false, nodes: [] }));
  assert.deepStrictEqual([blind.appeared.length, blind.recovered.length], [0, 0]);
  assert.deepStrictEqual(Object.keys(blind.known).sort(), Object.keys(known).sort());
});

test('dependents follow the whole route and survive a loop', async () => {
  const { dependents } = await import('../web-ui/src/graphFilter.js');
  const nodes = [node('zigbee:c', { role: 'coordinator' }), node('zigbee:r'), node('zigbee:s'), node('zigbee:e')];
  const chain = [edge('zigbee:r', 'zigbee:c'), edge('zigbee:s', 'zigbee:r'), edge('zigbee:e', 'zigbee:s')];
  assert.deepStrictEqual(Object.fromEntries(dependents({ nodes, edges: chain })), {
    'zigbee:r': ['zigbee:s', 'zigbee:e'], 'zigbee:s': ['zigbee:e'],
  });
  const loop = [edge('zigbee:r', 'zigbee:s'), edge('zigbee:s', 'zigbee:r')];
  assert.strictEqual(dependents({ nodes, edges: loop }).size, 2);
});

test('the filter keeps the route to the controller and no loose edges', async () => {
  const { filterSnapshot, searchNodes } = await import('../web-ui/src/graphFilter.js');
  const full = snap({
    nodes: [
      node('zigbee:c', { role: 'coordinator' }), node('zigbee:r'),
      node('zigbee:e', { zone: 'Kök', name: 'Lampa' }), node('zigbee:x'),
    ],
    edges: [edge('zigbee:r', 'zigbee:c'), edge('zigbee:e', 'zigbee:r'), edge('zigbee:x', 'zigbee:c')],
    anomalies: [anomaly('silent_node', 'zigbee:e'), anomaly('silent_node', 'zigbee:x', { ignored: true })],
  });
  const ids = (filter) => filterSnapshot(full, {
    radio: 'all', zone: 'all', problemsOnly: false, ...filter,
  });
  for (const filter of [{ problemsOnly: true }, { zone: 'Kök' }]) {
    const view = ids(filter);
    assert.deepStrictEqual(view.nodes.map((n) => n.id), ['zigbee:c', 'zigbee:r', 'zigbee:e']);
    assert.strictEqual(view.edges.length, 2);
  }
  assert.strictEqual(ids({ radio: 'zwave' }).nodes.length, 0);
  assert.deepStrictEqual(searchNodes(full.nodes, 'KÖK').map((n) => n.id), ['zigbee:e']);
  assert.strictEqual(searchNodes(full.nodes, '  ').length, 0);
});

test('comparison reports real changes only', async () => {
  const { diffSnapshots } = await import('../lib/compare.mjs');
  const older = snap({
    edges: [edge('zigbee:a', 'zigbee:p'), edge('zwave:b', 'zwave:c')],
    anomalies: [anomaly('silent_node', 'zigbee:a')],
  });
  const newer = snap({
    timestamp: 2,
    nodes: [node('zigbee:a'), node('zwave:b'), node('zigbee:n')],
    edges: [edge('zigbee:a', 'zigbee:q'), edge('zwave:b', 'zwave:d', false)],
  });
  const diff = diffSnapshots(newer, older);
  assert.deepStrictEqual(diff.routes.map((r) => [r.id, r.from, r.to]), [['zigbee:a', 'zigbee:p', 'zigbee:q']]);
  assert.deepStrictEqual(diff.added.map((n) => n.id), ['zigbee:n']);
  assert.strictEqual(diff.cleared.length, 1);

  const blind = diffSnapshots(older, snap({ timestamp: 2, radios: { zigbee: true, zwave: false }, nodes: [node('zigbee:a')] }));
  assert.deepStrictEqual([blind.skipped, blind.removed.length], [['zwave'], 0]);
});

test('an ignored node that answers again gives no news', () => {
  const known = knownFrom([anomaly('silent_node', 'zigbee:a', { ignored: true })]);
  assert.strictEqual(updateKnown(known, snap()).recovered.length, 0);
});

test('Z-Wave route problems are not compared without routes in both scans', async () => {
  const { diffSnapshots } = await import('../lib/compare.mjs');
  const older = snap({ zwaveRoutes: false });
  const newer = snap({
    timestamp: 2,
    anomalies: [anomaly('overloaded_router', 'zwave:b'), anomaly('silent_node', 'zwave:b')],
  });
  const diff = diffSnapshots(older, newer);
  assert.strictEqual(diff.routesSkipped, true);
  assert.deepStrictEqual(diff.appeared.map((a) => a.type), ['silent_node']);
});
