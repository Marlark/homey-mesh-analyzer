'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const MeshService = require('../lib/MeshService');
const RouteAccess = require('../lib/RouteAccess');
const StorageManager = require('../lib/engine/StorageManager');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const { addRecentStats } = require('../lib/engine/recentStats');
const { mapZigbee } = require('../lib/collectors/ZigbeeCollector');
const ZwaveCollector = require('../lib/collectors/ZwaveCollector');

const { mapZwave } = ZwaveCollector;

const HOUR = 60 * 60 * 1000;

/** A synthetic Zigbee state: one router with `children` end devices. */
function zigbeeState(children = 13) {
  const node = (ieee, address, extra) => ({
    ieeeAddress: ieee, networkAddress: address, lastSeen: Date.now(), ...extra,
  });
  const nodes = {
    c: node('c', 0, { type: 'coordinator' }),
    r: node('r', 100, { type: 'router', receiveWhenIdle: true }),
  };
  const routes = { 100: [] };
  for (let i = 1; i <= children; i++) {
    nodes[`e${i}`] = node(`e${i}`, 100 + i, { type: 'enddevice', receiveWhenIdle: false });
    routes[100 + i] = [100];
  }
  return {
    zigbee_ready: true,
    availability: { zigbee: 'available' },
    controllerState: { networkKey: 'SECRET-ZIGBEE', routes },
    nodes,
  };
}

const zwaveState = {
  zw_ready: true,
  availability: { zwave: 'available' },
  zw_state: {
    nodeId: 1,
    nodes: [1, 2, 3],
    noAckNodes: [3],
    nodeSettings: {},
    stats: {},
    networkKeys: { S0: 'SECRET-ZWAVE' },
  },
};

const devices = {
  a: {
    id: 'a', name: 'Lamp', zone: 'z', settings: { zb_ieee_address: 'e1' },
  },
  b: {
    id: 'b', name: 'Plug', zone: 'z', settings: { zw_node_id: '2', zw_s2_dsk: 'SECRET-DSK' },
  },
};
const zones = { z: { name: 'Kitchen' } };

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('collectors map names, zones and routes', () => {
  const zigbee = mapZigbee(zigbeeState(), devices, zones);
  const lamp = zigbee.nodes.find((n) => n.id === 'zigbee:e1');
  assert.deepStrictEqual([lamp.name, lamp.zone, lamp.role], ['Lamp', 'Kitchen', 'endDevice']);
  assert.ok(zigbee.edges.some((e) => e.source === 'zigbee:e1' && e.target === 'zigbee:r'));

  const zwave = mapZwave(zwaveState, devices, zones);
  assert.strictEqual(zwave.nodes.find((n) => n.id === 'zwave:2').name, 'Plug');
  assert.ok(zwave.edges.every((e) => !e.routeKnown));
});

test('a radio that is missing or off gives an unavailable result', () => {
  assert.strictEqual(mapZigbee(undefined).available, false);
  assert.strictEqual(mapZwave({ zw_ready: false }).available, false);
});

test('a full scan finds anomalies and stores no secrets', async (t) => {
  const dir = await tempDir(t);
  const api = {
    zigbee: { getState: async () => zigbeeState() },
    zwave: { getState: async () => zwaveState },
    devices: { getDevices: async () => devices },
    zones: { getZones: async () => zones },
  };
  const storage = new StorageManager({ dir });
  const snapshot = await new MeshService({ api, storage }).scan();

  assert.deepStrictEqual(snapshot.anomalies.map((a) => a.type).sort(), ['overloaded_router', 'silent_node']);
  assert.deepStrictEqual(snapshot.metrics, {
    score: 85, zigbeeNodes: 14, zwaveNodes: 2, matterNodes: 0, anomalies: 2, meshProblems: 2, silentNodes: 1, lowestBattery: null, radioScores: { zigbee: 90, zwave: 95, matter: null },
  });
  const [file] = await fs.readdir(dir);
  assert.doesNotMatch(await fs.readFile(path.join(dir, file), 'utf8'), /SECRET/);
});

test('a scan works when both radios throw', async (t) => {
  const fail = async () => {
    throw new Error('no radio');
  };
  const api = {
    zigbee: { getState: fail },
    zwave: { getState: fail },
    devices: { getDevices: fail },
    zones: { getZones: fail },
  };
  const storage = new StorageManager({ dir: await tempDir(t) });
  const snapshot = await new MeshService({ api, storage }).scan();
  assert.deepStrictEqual(snapshot.radios, { zigbee: false, zwave: false, matter: false });
  assert.strictEqual(snapshot.metrics.score, null);
});

test('12 children is allowed, 13 is overloaded', () => {
  const run = (n) => {
    const { nodes, edges } = mapZigbee(zigbeeState(n));
    return new AnomalyDetector().detect({ timestamp: Date.now(), nodes, edges });
  };
  assert.strictEqual(run(12).length, 0);
  assert.strictEqual(run(13).length, 1);
});

test('route flapping needs two parent changes', () => {
  const snapshot = (target) => ({
    timestamp: Date.now(),
    nodes: [{ id: 'x', name: 'x', role: 'endDevice' }],
    edges: [{ source: 'x', target, routeKnown: true }],
  });
  const detector = new AnomalyDetector();
  assert.strictEqual(detector.detect(snapshot('b'), [snapshot('a')]).length, 0);
  const found = detector.detect(snapshot('a'), [snapshot('a'), snapshot('b')]);
  assert.strictEqual(found[0].type, 'route_flapping');
});

test('a Zigbee node that is not seen for 24 h is silent', () => {
  const now = Date.now();
  const node = {
    id: 'x', name: 'x', protocol: 'zigbee', role: 'endDevice', lastSeen: now - 25 * HOUR,
  };
  const [anomaly] = new AnomalyDetector().detect({ timestamp: now, nodes: [node], edges: [] });
  assert.deepStrictEqual(anomaly.details, { reason: 'not_seen', hoursSilent: 25 });
});

test('prune removes snapshots older than 7 days', async (t) => {
  const storage = new StorageManager({ dir: await tempDir(t) });
  const now = Date.now();
  await storage.save({ timestamp: now - 8 * 24 * HOUR });
  await storage.save({ timestamp: now });
  assert.strictEqual(await storage.prune(now), 1);
  assert.deepStrictEqual(await storage.list(), [now]);
});

test('a high share of failed sends gives a warning, few sends do not', () => {
  const node = (id, tx, txError) => ({
    id, name: id, protocol: 'zwave', role: 'unknown', recent: { tx, txError, since: 1 },
  });
  const nodes = [node('bad', 426, 404), node('few', 5, 5), node('half', 100, 50)];
  const found = new AnomalyDetector().detect({ timestamp: Date.now(), nodes, edges: [] });
  assert.deepStrictEqual(found.map((a) => [a.type, a.nodeId]), [['tx_failure', 'bad']]);
});

test('failed sends lower the score by at most 15', () => {
  const anomalies = Array.from({ length: 9 }, () => ({ type: 'tx_failure' }));
  const snapshot = { radios: { zigbee: true }, nodes: [] };
  assert.strictEqual(AnomalyDetector.healthMetrics(snapshot, anomalies).score, 85);
});

test('node details and nodes without a device', async () => {
  const { nodeDetails, nodesWithoutDevice } = await import('../web-ui/src/nodeInfo.js');
  const { nodes, edges } = mapZigbee(zigbeeState(2), devices, zones);
  const snapshot = { nodes, edges };
  assert.strictEqual(nodeDetails(snapshot, 'zigbee:e1').parent.id, 'zigbee:r');
  assert.strictEqual(nodeDetails(snapshot, 'zigbee:r').children, 2);
  assert.strictEqual(nodeDetails(snapshot, 'missing'), null);
  assert.deepStrictEqual(nodesWithoutDevice(snapshot).map((n) => n.id), ['zigbee:r', 'zigbee:e2']);
  assert.deepStrictEqual(nodesWithoutDevice({ ...snapshot, devicesKnown: false }), []);
});

const counters = (timestamp, tx, txError) => ({
  timestamp,
  nodes: [{
    id: 'x', name: 'x', role: 'unknown', stats: tx === null ? null : { tx, txError },
  }],
  edges: [],
});
const recentAfter = (baseline, tx, txError) => {
  const current = addRecentStats(counters(2, tx, txError), baseline);
  return { node: current.nodes[0], found: new AnomalyDetector().detect(current) };
};

test('old failures do not warn when the recent sends work', () => {
  const { node, found } = recentAfter(counters(1, 1000, 900), 1100, 902);
  assert.deepStrictEqual(node.recent, { tx: 100, txError: 2, since: 1 });
  assert.strictEqual(found.length, 0);
});

test('recent failures warn, also after a counter reset or without old counters', () => {
  assert.strictEqual(recentAfter(counters(1, 1000, 10), 1040, 40).found.length, 1);
  const reset = recentAfter(counters(1, 1000, 900), 30, 25);
  assert.deepStrictEqual(reset.node.recent, { tx: 30, txError: 25, since: 1 });
  assert.strictEqual(reset.found.length, 1);
  assert.strictEqual(recentAfter(counters(1, null), 30, 25).found.length, 1);
});

test('no earlier snapshot gives no warning about failed sends', () => {
  const { node, found } = recentAfter(null, 1000, 900);
  assert.strictEqual(node.recent, null);
  assert.strictEqual(found.length, 0);
});

test('a scan compares with the oldest snapshot inside 24 hours', async (t) => {
  const storage = new StorageManager({ dir: await tempDir(t) });
  const now = Date.now();
  for (const age of [30, 20, 1]) await storage.save({ timestamp: now - age * HOUR, nodes: [] });
  const service = new MeshService({ api: {}, storage });
  assert.strictEqual((await service.loadBaseline(now)).timestamp, now - 20 * HOUR);
});

test('scans saved by an earlier version still give readable text', async () => {
  const { default: describe } = await import('../web-ui/src/describe.js');
  const { nodeDetails } = await import('../web-ui/src/nodeInfo.js');
  const t = (key, tokens) => `${key} ${JSON.stringify(tokens)}`;
  const old = describe({ type: 'tx_failure', details: { failed: 9, sent: 10 } }, t);
  assert.strictEqual(old, 'ui.tx_failure {"failed":9,"sent":10}');
  assert.strictEqual(nodeDetails(counters(1, 10, 9), 'x').recentRate, null);
});

const routed = (route, priority = 'lwr') => ({ props: { route, priority, neighbors: [1, 2] } });
const meshState = (nodes) => ({ ...zwaveState, zw_state: { ...zwaveState.zw_state, nodes } });
const parents = (result) => Object.fromEntries(result.edges
  .map((e) => [e.source.slice(6), e.routeKnown ? Number(e.target.slice(6)) : null]));

test('Z-Wave routes: the parent is the last repeater on the route', () => {
  const topology = {
    1: { base: true, ...routed([3, 2, 0, 0]) },
    2: routed([0, 0, 0, 0]),
    3: routed([2, 0, 0, 0], 'nlwr'),
    4: routed([2, 3, 0, 0]),
    5: routed([0, 0, 0, 0], false),
    7: routed([99, 0, 0, 0]),
  };
  const result = mapZwave(meshState([1, 2, 3, 4, 5, 6, 7]), {}, {}, topology);
  assert.deepStrictEqual(parents(result), {
    2: 1, 3: 2, 4: 3, 5: null, 6: null, 7: null,
  });
  const byId = new Map(result.nodes.map((n) => [n.address, n]));
  assert.deepStrictEqual([byId.get(2).role, byId.get(3).role, byId.get(4).role], ['router', 'router', 'unknown']);
  assert.deepStrictEqual([byId.get(2).neighbors, byId.get(6).neighbors], [2, null]);
});

/** RouteAccess with fake settings. `answer` decides what each key gets. */
function routeAccess(answer) {
  const stored = new Map();
  const sent = [];
  const access = new RouteAccess({
    settings: { get: (k) => stored.get(k), set: (k, v) => stored.set(k, v), unset: (k) => stored.delete(k) },
    getAddress: async () => 'http://homey',
    createApi: async ({ token }) => ({
      zwave: {
        runCommand: async ({ command }) => {
          sent.push([token, command]);
          return answer(token);
        },
      },
    }),
  });
  return { access, sent, stored };
}
const denied = () => {
  throw new Error('Missing Scopes');
};

test('without a key no command is sent, and every Z-Wave route is unknown', async () => {
  const { access, sent } = routeAccess(() => ({}));
  const api = { zwave: { getState: async () => zwaveState } };
  const result = await new ZwaveCollector({ api, routes: access }).collect({ devices, zones });
  assert.strictEqual(sent.length, 0);
  assert.strictEqual(result.routesRead, false);
  assert.ok(result.edges.every((e) => !e.routeKnown));
});

test('a saved key sends only the topology command and is never returned', async () => {
  const { access, sent } = routeAccess(() => ({ 2: { ...routed([0, 0, 0, 0]), name: 'x' } }));
  const status = await access.save(' SECRET-KEY ');
  assert.deepStrictEqual(status, { saved: true, state: 'ok' });
  const api = { zwave: { getState: async () => zwaveState } };
  const result = await new ZwaveCollector({ api, routes: access }).collect({ devices, zones });
  assert.deepStrictEqual(sent.at(-1), ['SECRET-KEY', 'getNetworkTopology']);
  assert.ok(result.edges.some((e) => e.routeKnown));
  assert.doesNotMatch(JSON.stringify([result, access.status()]), /SECRET-KEY/);
  assert.deepStrictEqual(access.remove(), { saved: false, state: 'no_token' });
});

test('a refused key is not stored, and a new key is tried', async () => {
  const { access, stored } = routeAccess((token) => (token === 'weak' ? denied() : {}));
  assert.deepStrictEqual(await access.save('weak'), { saved: false, state: 'missing_scope' });
  assert.strictEqual(stored.size, 0);
  assert.strictEqual((await access.save('full')).state, 'ok');
});

test('a refused stored key is not used again, but a network error is retried', async () => {
  let failure = null;
  const { access, sent } = routeAccess(() => {
    if (failure) throw new Error(failure);
    return {};
  });
  await access.save('key');
  failure = 'timeout';
  await access.read();
  await access.read();
  assert.strictEqual(sent.length, 3);
  failure = 'Missing Scopes';
  await access.read();
  await access.read();
  assert.strictEqual(sent.length, 4);
});

test('a refused stored key is read again after six hours', async () => {
  let failure = null;
  const { access, sent } = routeAccess(() => {
    if (failure) throw new Error(failure);
    return {};
  });
  await access.save('key');
  failure = 'Missing Scopes';
  await access.read();
  const before = sent.length;
  await access.read();
  assert.strictEqual(sent.length, before); // too soon
  access.refusedAt = Date.now() - 7 * 60 * 60 * 1000;
  failure = null;
  await access.read();
  assert.strictEqual(sent.length, before + 1);
  assert.strictEqual(access.status().state, 'ok');
});
