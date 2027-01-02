'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const Config = require('../lib/Config');
const Marks = require('../lib/Marks');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const MeshService = require('../lib/MeshService');
const StorageManager = require('../lib/engine/StorageManager');
const { updateKnown, knownFrom } = require('../lib/changes');
const { compact, nodeHistory } = require('../lib/history');
const { batteryOf } = require('../lib/collectors/common');
const { mapZigbee } = require('../lib/collectors/ZigbeeCollector');
const { mapMatter } = require('../lib/collectors/MatterCollector');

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
    batteryPercent: 20,
    quietFrom: 0,
    quietTo: 0,
    startupGraceMinutes: 30,
    outageNodes: 5, zoneOutageNodes: 3,
    slowAnswerMs: 0,
    staleReportDays: 3,
    reminderDays: 3,
    wifiChannel: 0,
    wifiChannels: [],
    plannedSilence: {}, plannedPeriods: {},
    notify: false,
    weeklyReport: true,
    monthlyReport: false,
    timeline: true,
    dailySummary: false,
    ignored: [], ignoredTypes: {},
    important: [],
    latencyNodes: [],
    nodeNotes: {},
    mutedTypes: [],
    silentHoursByNode: {},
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

test('an alarm waits until the problem is still there later', () => {
  const TEN = 10 * 60 * 1000;
  const silent = (at) => snap({ timestamp: at, anomalies: [anomaly('silent_node', 'zigbee:a')] });
  const options = { confirmMs: TEN };
  const first = updateKnown({}, silent(0), options);
  const soon = updateKnown(first.known, silent(1000), options);
  const later = updateKnown(soon.known, silent(TEN), options);
  assert.deepStrictEqual([first, soon, later].map((r) => r.appeared.length), [0, 0, 1]);
  assert.strictEqual(updateKnown(later.known, silent(2 * TEN), options).appeared.length, 0);
  // A problem that was never announced ends without a message.
  assert.strictEqual(updateKnown(first.known, snap(), options).recovered.length, 0);
  assert.strictEqual(updateKnown(later.known, snap(), options).recovered.length, 1);
  // Entries from an earlier version are not announced again.
  assert.strictEqual(updateKnown(knownFrom(silent(0).anomalies), silent(1), options).appeared.length, 0);
});

test('node history holds silent periods and route changes only', () => {
  const state = (at, { silent = false, parent = null, radio = true } = {}) => compact({
    timestamp: at,
    radios: { zigbee: radio },
    nodes: ['a', 'b', 'c'].map((n) => ({ id: `zigbee:${n}`, name: n.toUpperCase() })),
    edges: parent ? [{ source: 'zigbee:a', target: parent, routeKnown: true }] : [],
    anomalies: silent ? [{ type: 'silent_node', nodeId: 'zigbee:a' }] : [],
  });
  const result = nodeHistory([
    state(1, { parent: 'zigbee:b' }),
    state(2, { silent: true }), // no route known: no change
    state(3, { radio: false }), // radio not read: still silent
    state(4, { parent: 'zigbee:c' }),
  ], 'zigbee:a');
  assert.deepStrictEqual([result.since, result.scans], [1, 3]);
  assert.deepStrictEqual(result.events.map((e) => [e.at, e.type, e.to]), [
    [4, 'route', 'C'], [4, 'answers', undefined], [2, 'silent', undefined],
  ]);
});

test('battery reading and advice', async () => {
  const mapped = mapZigbee(
    { zigbee_ready: true, nodes: { a: { ieeeAddress: 'a', networkAddress: 5 } } },
    { d: { settings: { zb_ieee_address: 'a' }, capabilitiesObj: { measure_battery: { value: 50 } } } },
  );
  assert.strictEqual(mapped.nodes[0].battery.level, 50);
  const battery = batteryOf({ capabilitiesObj: { measure_battery: { value: 79.6, lastUpdated: 5 } } });
  assert.deepStrictEqual(battery, { level: 80, alarm: false, updatedAt: 5, types: [] });
  const withTypes = batteryOf({
    energy: { batteries: ['AAA', 'AAA', 'bad type', 5, null, 'CR2032'] },
    capabilitiesObj: { measure_battery: { value: 50, lastUpdated: 5 } },
  });
  assert.deepStrictEqual(withTypes.types, ['AAA', 'AAA', 'CR2032']);
  assert.strictEqual(batteryOf({ capabilitiesObj: {} }), null);
  const { adviceKey } = await import('../lib/advice.mjs');
  assert.strictEqual(adviceKey({ type: 'silent_node' }, { sleepy: true }), 'battery');
  assert.strictEqual(adviceKey({ type: 'silent_node' }, { sleepy: false }), 'power');
});

test('a node can have its own silent time, and saving settings keeps it', () => {
  const config = new Config(memory());
  config.setSilentHours('zigbee:a', 200);
  config.setSilentHours('zigbee:b', 0); // impossible
  config.setSilentHours('zigbee:c', 5.5); // impossible
  config.set({ silentHours: 30 });
  config.setIgnored('zigbee:a', true);
  assert.deepStrictEqual(config.get().silentHoursByNode, { 'zigbee:a': 200 });
  assert.deepStrictEqual(config.setSilentHours('zigbee:a', null).silentHoursByNode, {});
  config.setSilentHours('zigbee:a', 200);
  const detector = new AnomalyDetector(config.detectorOptions());
  const HOUR = 60 * 60 * 1000;
  const current = snap({
    timestamp: 100 * HOUR,
    nodes: [node('zigbee:a', { lastSeen: 1 }), node('zigbee:b', { lastSeen: 1 })],
  });
  assert.deepStrictEqual(detector.detect(current).map((a) => a.nodeId), ['zigbee:b']);
});

test('a longer silent time is not "answers again"', () => {
  const lastSeen = 5;
  const silent = (extra = {}) => anomaly('silent_node', 'zigbee:a', { details: { reason: 'not_seen' }, ...extra });
  const withNode = (extra, anomalies) => snap({ nodes: [node('zigbee:a', { lastSeen, ...extra })], anomalies });
  const first = updateKnown({}, withNode({}, [silent()]));
  // The user raised the limit: the node is not silent now, but it has not answered.
  const raised = updateKnown(first.known, withNode({}, []));
  assert.strictEqual(raised.recovered.length, 0);
  // The node reported: lastSeen moved forward.
  const answered = updateKnown(first.known, withNode({ lastSeen: lastSeen + 1000 }, []));
  assert.deepStrictEqual(answered.recovered.map((n) => n.id), ['zigbee:a']);
  // No answer to a send, then an answer.
  const noAck = { details: { reason: 'no_ack' } };
  const first2 = updateKnown({}, withNode({ unreachable: true }, [silent(noAck)]));
  assert.strictEqual(updateKnown(first2.known, withNode({ unreachable: true }, [])).recovered.length, 0);
  assert.strictEqual(updateKnown(first2.known, withNode({ unreachable: false }, [])).recovered.length, 1);
});

test('before and after a mark', async () => {
  const { compareWindows } = await import('../lib/beforeAfter.mjs');
  const HOUR = 60 * 60 * 1000;
  const point = (h, score, anomalies) => ({ timestamp: h * HOUR, score, anomalies });
  const points = [point(-30, 50, 9), point(-2, 80, 2), point(-1, null, null), point(1, 100, 0), point(30, 10, 9)];
  const result = compareWindows(points, 0, 5 * HOUR);
  assert.deepStrictEqual(result.before, { scans: 2, score: 80, anomalies: 2 });
  assert.deepStrictEqual(result.after, { scans: 1, score: 100, anomalies: 0 });
  assert.deepStrictEqual([result.afterHours, result.complete], [5, false]);
  assert.strictEqual(compareWindows(points, 0, 30 * HOUR).complete, true);
});

test('marks are kept newest first, trimmed and limited', () => {
  const marks = new Marks(memory());
  const now = 10 * 24 * 60 * 60 * 1000;
  marks.add('  ', now);
  assert.deepStrictEqual(marks.list(now), []);
  for (let i = 0; i < 25; i++) marks.add(`mark ${i}`, now + i);
  const list = marks.list(now + 25);
  assert.strictEqual(list.length, 20);
  assert.strictEqual(list[0].note, 'mark 24');
  assert.strictEqual(marks.add('x'.repeat(500), now + 30)[0].note.length, 200);
  assert.strictEqual(marks.remove(list[0].at, now + 31).some((m) => m.at === list[0].at), false);
  assert.deepStrictEqual(marks.list(now + 8 * 24 * 60 * 60 * 1000), []); // older than the stored scans
});

test('the widget status holds the essentials and no snapshot', () => {
  const { widgetStatus, nodeChoices } = require('../lib/widgetStatus');
  const DAY = 24 * 60 * 60 * 1000;
  const latest = snap({
    timestamp: 10 * DAY,
    metrics: { score: 80, anomalies: 5 },
    nodes: [node('zigbee:a', { name: 'A', zone: 'Hall', lastSeen: 7, battery: { level: 50, alarm: false, updatedAt: 3 } }), node('zigbee:h', { role: 'coordinator' })],
    anomalies: [
      anomaly('tx_failure', 'zigbee:a', { nodeName: 'W1', severity: 'warning' }),
      anomaly('silent_node', 'zigbee:a', { nodeName: 'S1', severity: 'critical' }),
      anomaly('silent_node', 'zigbee:b', { nodeName: 'Ign', severity: 'critical', ignored: true }),
      anomaly('route_flapping', 'zigbee:a', { nodeName: 'W2', severity: 'warning' }),
      anomaly('overloaded_router', 'zigbee:a', { nodeName: 'W3', severity: 'warning' }),
    ],
  });
  const text = (type) => `t:${type}`;
  const points = [{ timestamp: 9 * DAY, score: 70 }, { timestamp: 9.5 * DAY, score: null }, { timestamp: 10 * DAY, score: 80 }];
  const status = widgetStatus({ latest, points, nodeId: 'zigbee:a', text });
  assert.deepStrictEqual(status.problems.map((p) => p.name), ['S1', 'W1', 'W2']);
  assert.strictEqual(status.problems[0].type, 't:silent_node');
  assert.deepStrictEqual([status.level, status.trend, status.points.length], ['warn', 10, 3]);
  assert.deepStrictEqual([status.node.name, status.node.silent, status.node.battery.level], ['A', true, 50]);
  assert.strictEqual(widgetStatus({ latest, points, nodeId: 'zigbee:gone', text }).node, null);
  assert.strictEqual(JSON.stringify(status).includes('"edges"'), false);
  // A new installation has no scan from a day ago: no arrow.
  assert.strictEqual(widgetStatus({ latest, points: [{ timestamp: 10 * DAY, score: 80 }], text }).trend, null);
  assert.strictEqual(widgetStatus({ latest: null }), null);
  assert.deepStrictEqual(nodeChoices(latest, 'hall'), [{ name: 'A', description: 'Hall', id: 'zigbee:a' }]);
  assert.strictEqual(nodeChoices(latest, '').length, 1); // not the coordinator
});

const lock = (id, extra = {}, settings = {}) => ({
  id,
  name: `Lock ${id}`,
  zone: null,
  available: true,
  lastSeenAt: null,
  flags: ['matter'],
  capabilities: ['locked'],
  settings: {
    mtr_node_id: 7, mtr_network_type: 'Thread', mtr_serial_number: 'SERIAL-SECRET', mtr_network_name: 'NET-SECRET', ...settings,
  },
  ...extra,
});

test('Matter devices become nodes, and no serial number or network name is stored', () => {
  const result = mapMatter({
    a: lock('a', { available: false }),
    b: lock('b', { lastSeenAt: '2026-01-01T00:00:00.000Z', capabilitiesObj: { measure_battery: { value: 60, lastUpdated: 9 } } }, { mtr_node_id: 8, mtr_network_type: 'wifi' }),
    c: { id: 'c', name: 'Not Matter', settings: {} },
  });
  assert.strictEqual(result.available, true);
  const [hub, a, b] = result.nodes;
  assert.deepStrictEqual([hub.role, a.id, a.unreachable, a.network, a.sleepy], ['coordinator', 'matter:a', true, 'thread', false]);
  assert.deepStrictEqual([b.unreachable, b.network, b.sleepy, b.battery.level, b.lastSeen], [false, 'wifi', true, 60, Date.parse('2026-01-01T00:00:00.000Z')]);
  assert.deepStrictEqual(result.edges.map((e) => [e.target, e.routeKnown]), [['matter:homey', false], ['matter:homey', false]]);
  assert.doesNotMatch(JSON.stringify(result), /SECRET/);
  // Two devices of one node are one node, and it answers if one of them does.
  const one = mapMatter({ a: lock('a', { available: false }), z: lock('z') });
  assert.deepStrictEqual([one.nodes.length, one.nodes[1].unreachable], [2, false]);
  assert.strictEqual(mapMatter({}).available, false); // no Matter device: no radio
  assert.strictEqual(mapMatter({ a: lock('a') }, {}, false).available, false); // no device list: nothing known
});

test('a scan without Matter, or an older scan, changes nothing for Matter', async () => {
  const { diffSnapshots } = await import('../lib/compare.mjs');
  const older = snap({ timestamp: 1 });
  const newer = snap({ timestamp: 2 });
  assert.deepStrictEqual(diffSnapshots(older, newer).skipped, []); // neither has Matter
  const withMatter = snap({ timestamp: 3, radios: { zigbee: true, zwave: true, matter: true } });
  assert.deepStrictEqual(diffSnapshots(older, withMatter).skipped, ['matter']);
  // A Matter problem stays known when the device list could not be read.
  const known = knownFrom([anomaly('silent_node', 'matter:a')]);
  const blind = updateKnown(known, snap({ radios: { zigbee: true, zwave: true, matter: false } }));
  assert.deepStrictEqual(Object.keys(blind.known), Object.keys(known));
  assert.strictEqual(blind.recovered.length, 0);
  // Node history ignores a scan without Matter.
  const state = compact({ timestamp: 1, radios: { zigbee: true }, nodes: [node('matter:a')] });
  assert.strictEqual(nodeHistory([state], 'matter:a').scans, 0);
});

test('automatic marks: a new Homey version is noted, a start is noted once in 30 minutes, and old ones expire', () => {
  const memory2 = () => { const m = new Map(); return { get: (k) => m.get(k), set: (k, v) => m.set(k, v), unset: (k) => m.delete(k) }; };
  const marks = new Marks(memory2());
  const t0 = 1_000_000_000_000;
  marks.addAuto('app_start', {}, t0);
  marks.addAuto('app_start', {}, t0 + 10 * 60 * 1000);
  assert.deepStrictEqual(marks.listAuto(t0 + 11 * 60 * 1000).map((m) => m.kind), ['app_start'], 'a restart loop does not fill the list');
  marks.addAuto('homey_update', { from: '13.5.2', to: '13.6.0' }, t0 + 12 * 60 * 1000);
  const list = marks.listAuto(t0 + 13 * 60 * 1000);
  assert.deepStrictEqual(list.map((m) => [m.kind, m.from, m.to]), [['homey_update', '13.5.2', '13.6.0'], ['app_start', undefined, undefined]]);
  assert.deepStrictEqual(marks.addAuto('nonsense', {}, t0).length, 2, 'an unknown kind is ignored');
  assert.deepStrictEqual(marks.listAuto(t0 + 8 * 24 * 60 * 60 * 1000), [], 'older than 7 days is dropped');
  assert.deepStrictEqual(marks.list(t0), [], 'the marks of the user are not touched');
});

test('a note per node: saved, trimmed, cut, removed, limited to 100 and kept by the backup', () => {
  const memory2 = () => { const m = new Map(); return { get: (k) => m.get(k), set: (k, v) => m.set(k, v), unset: (k) => m.delete(k) }; };
  const config = new Config(memory2());
  assert.deepStrictEqual(config.get().nodeNotes, {});
  config.setNote('zigbee:a', '  behind the fridge  ');
  assert.deepStrictEqual(config.get().nodeNotes, { 'zigbee:a': 'behind the fridge' });
  config.setNote('zigbee:b', 'x'.repeat(500));
  assert.strictEqual(config.get().nodeNotes['zigbee:b'].length, 300);
  config.setNote('zigbee:a', '   ');
  assert.deepStrictEqual(Object.keys(config.get().nodeNotes), ['zigbee:b'], 'empty text removes the note');
  config.setNote(42, 'no');
  config.setNote('', 'no');
  config.setNote('zigbee:c', { not: 'text' });
  assert.deepStrictEqual(Object.keys(config.get().nodeNotes), ['zigbee:b']);
  for (let i = 0; i < 120; i += 1) config.setNote(`zigbee:n${i}`, 'note');
  assert.strictEqual(Object.keys(config.get().nodeNotes).length, 100);
  config.setNote('zigbee:b', 'changed');
  assert.strictEqual(config.get().nodeNotes['zigbee:b'], 'changed', 'an existing note can still change at the limit');
  // The other settings are untouched by a note.
  assert.strictEqual(config.get().maxChildren, 12);

  const other = new Config(memory2());
  const { skipped } = other.importAll(config.exportAll());
  assert.deepStrictEqual(skipped, []);
  assert.strictEqual(other.get().nodeNotes['zigbee:b'], 'changed');
  const bad = other.importAll({ app: config.exportAll().app, format: 1, config: { nodeNotes: { 'zigbee:a': 5, ok: 'fine' } } });
  assert.deepStrictEqual(bad.skipped, ['nodeNotes']);
  assert.deepStrictEqual(other.get().nodeNotes, { ok: 'fine' });
  assert.deepStrictEqual(other.importAll({ app: config.exportAll().app, format: 1, config: { nodeNotes: 'x' } }).skipped, ['nodeNotes']);
});

test('muted problem types: kept in the backup, and a wrong list is skipped', () => {
  const memory2 = () => { const m = new Map(); return { get: (k) => m.get(k), set: (k, v) => m.set(k, v), unset: (k) => m.delete(k) }; };
  const config = new Config(memory2());
  config.set({ mutedTypes: ['tx_failure', 'low_battery', 'low_battery'] });
  assert.deepStrictEqual(config.get().mutedTypes, ['low_battery', 'tx_failure'], 'once each, in the order of the app');
  const other = new Config(memory2());
  assert.deepStrictEqual(other.importAll(config.exportAll()).skipped, []);
  assert.deepStrictEqual(other.get().mutedTypes, ['low_battery', 'tx_failure']);
  const bad = other.importAll({ app: config.exportAll().app, format: 1, config: { mutedTypes: ['silent_node', 'made_up'] } });
  assert.deepStrictEqual(bad.skipped, ['mutedTypes']);
  assert.deepStrictEqual(other.get().mutedTypes, ['low_battery', 'tx_failure'], 'the old choice stays');
  config.set({ mutedTypes: [] });
  assert.deepStrictEqual(config.get().mutedTypes, []);
  config.set({ maxChildren: 10 });
  assert.deepStrictEqual(config.get().mutedTypes, [], 'other changes keep it');
});

test('a low battery is kept as known when the device list could not be read', () => {
  const low = () => snap({ anomalies: [anomaly('low_battery', 'zigbee:a')] });
  const first = updateKnown({}, low());
  assert.strictEqual(first.appeared.length, 1);
  // One failed read of the device list: the battery is not checked, so nothing is lost.
  const unread = updateKnown(first.known, snap({ anomalies: [], devicesKnown: false }));
  assert.strictEqual(Object.keys(unread.known).length, 1);
  // The next scan sees it again: not new.
  assert.strictEqual(updateKnown(unread.known, low()).appeared.length, 0);
  // A read that worked and shows no problem clears it.
  assert.strictEqual(Object.keys(updateKnown(first.known, snap({ anomalies: [], devicesKnown: true })).known).length, 0);
});

test('problems of Matter nodes that are gone are not kept for ever', () => {
  const low = () => snap({ anomalies: [anomaly('low_battery', 'matter:a')], radios: { zigbee: true, zwave: false, matter: true } });
  const first = updateKnown({}, low());
  const gone = snap({ anomalies: [], radios: { zigbee: true, zwave: false, matter: false }, devicesKnown: true });
  assert.strictEqual(Object.keys(updateKnown(first.known, gone).known).length, 0);
  const unread = snap({ anomalies: [], radios: { zigbee: true, zwave: false, matter: false }, devicesKnown: false });
  assert.strictEqual(Object.keys(updateKnown(first.known, unread).known).length, 1);
});

test('a call that never answers is stopped by withTimeout', async () => {
  const { withTimeout } = require('../lib/collectors/common');
  await assert.rejects(withTimeout(new Promise(() => {}), 20, 'The device list'), /The device list took longer than 0.02 s/);
  assert.strictEqual(await withTimeout(Promise.resolve(5), 20, 'x'), 5);
});
