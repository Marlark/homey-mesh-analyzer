'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const Module = require('module');
const Config = require('../lib/Config');
const { addPoint, isMeasurable } = require('../lib/latency');
const StorageManager = require('../lib/engine/StorageManager');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const load = Module._load;
Module._load = function fake(request, ...rest) {
  if (request === 'homey') return { App: class { log() {} error(err) { this.errors.push(err); } } };
  if (request === 'homey-api') return { HomeyAPI: { createAppAPI: async () => ({}) } };
  return load.call(this, request, ...rest);
};
const MeshAnalyzerApp = require('../app');

Module._load = load;

const configOf = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return new Config({ get: (k) => data.get(k), set: (k, v) => data.set(k, v) });
};

test('only Z-Wave node ids are accepted', () => {
  for (const id of ['zwave:2', 'zwave:232']) assert.strictEqual(isMeasurable(id), true, id);
  for (const id of ['zigbee:a', 'zwave:', 'zwave:x', 'matter:1', '', null, 5, 'zwave:1 ', `zwave:${'1'.repeat(30)}`]) assert.strictEqual(isMeasurable(id), false, String(id));
});

test('at most three nodes are followed, and it is off when the list is empty', () => {
  const config = configOf();
  assert.deepStrictEqual(config.get().latencyNodes, []);
  for (const id of ['zwave:2', 'zwave:3', 'zwave:4', 'zwave:5']) config.setLatencyNode(id, true);
  config.setLatencyNode('zwave:3', true);
  assert.deepStrictEqual(config.get().latencyNodes, ['zwave:2', 'zwave:3', 'zwave:4']);
  config.setLatencyNode('zigbee:a', true);
  assert.strictEqual(config.get().latencyNodes.length, 3);
  config.setLatencyNode('zwave:3', false);
  config.setLatencyNode('zwave:5', true);
  assert.deepStrictEqual(config.get().latencyNodes, ['zwave:2', 'zwave:4', 'zwave:5']);
  // A list in the settings that is too long, or has other ids, is cut when it is read.
  const stored = configOf({ config: { latencyNodes: ['zwave:1', 'zigbee:a', 'zwave:2', 'zwave:3', 'zwave:4'] } });
  assert.deepStrictEqual(stored.get().latencyNodes, ['zwave:1', 'zwave:2', 'zwave:3']);
});

test('the followed nodes are part of the settings file, with the same checks', () => {
  const source = configOf();
  source.setLatencyNode('zwave:2', true);
  const copy = configOf();
  assert.deepStrictEqual(copy.importAll(JSON.parse(JSON.stringify(source.exportAll()))).skipped, []);
  assert.deepStrictEqual(copy.get().latencyNodes, ['zwave:2']);
  const file = (latencyNodes) => ({ app: 'io.github.marlark.mesh.analyzer', config: { latencyNodes } });
  for (const bad of [['zwave:1', 'zwave:2', 'zwave:3', 'zwave:4'], ['zigbee:a'], 'zwave:2', [5]]) {
    const target = configOf();
    assert.deepStrictEqual(target.importAll(file(bad)).skipped, ['latencyNodes']);
    assert.deepStrictEqual(target.get().latencyNodes, []);
  }
});

test('a series keeps a week and at most 200 points, and a miss is null', () => {
  let series = [];
  series = addPoint(series, 0, 40.4);
  series = addPoint(series, HOUR, undefined);
  series = addPoint(series, 2 * HOUR, NaN);
  assert.deepStrictEqual(series, [[0, 40], [HOUR, null], [2 * HOUR, null]]);
  assert.deepStrictEqual(addPoint(series, 8 * DAY, 50), [[8 * DAY, 50]]);
  let long = [];
  for (let i = 0; i < 250; i += 1) long = addPoint(long, i * 60 * 1000, i);
  assert.strictEqual(long.length, 200);
  assert.strictEqual(long.at(-1)[1], 249);
});

async function startApp(t, { nodes, state = 'ok', replies = {} } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  const data = new Map();
  const card = () => ({ registerRunListener() {}, registerArgumentAutocompleteListener() {}, trigger: async () => {} });
  app.homey = {
    settings: { get: (k) => data.get(k), set: (k, v) => data.set(k, v), unset: (k) => data.delete(k) },
    flow: { getTriggerCard: card, getConditionCard: card, getActionCard: card, createToken: async () => ({ setValue() {} }) },
    notifications: { createNotification: async () => {} },
    clock: { getTimezone: () => 'Europe/Stockholm' },
    i18n: { getLanguage: () => 'sv' },
    api: { getLocalUrl: async () => 'http://homey', realtime: async () => {} },
    dashboards: { getWidget: () => ({ registerSettingAutocompleteListener() {} }) },
    __: (key) => key,
    emit() {},
    drivers: { getDriver: () => ({ getDevices: () => [{}] }) },
    setTimeout: () => {},
    setInterval: (fn, ms) => ({ fn, ms }),
    clearTimeout() {},
    clearInterval: (id) => app.cleared.push(id),
  };
  app.cleared = [];
  await app.onInit();
  app.config.set({ startupGraceMinutes: 0 });
  app.storage.dir = dir;
  app.latest = { timestamp: Date.now(), radios: { zwave: true }, nodes, anomalies: [] };
  app.routes.status = () => ({ saved: true, state });
  const pinged = [];
  app.pinger.ping = async (id) => {
    pinged.push(id);
    return replies[id] ?? { result: 'answered', ms: 60 };
  };
  return { app, pinged };
}

const zwave = (n, extra = {}) => ({
  id: `zwave:${n}`, name: `N${n}`, protocol: 'zwave', role: 'router', sleepy: false, ...extra,
});

test('with no followed node nothing is pinged', async (t) => {
  const { app, pinged } = await startApp(t, { nodes: [zwave(2)] });
  assert.strictEqual(await app.measureLatency(async () => {}), 0);
  assert.deepStrictEqual(pinged, []);
});

test('one round pings each followed node once, waits between them and notes the answers', async (t) => {
  const { app, pinged } = await startApp(t, {
    nodes: [zwave(2), zwave(3), zwave(4)],
    replies: { 'zwave:3': { result: 'no_answer' }, 'zwave:4': { result: 'error' } },
  });
  for (const id of ['zwave:2', 'zwave:3', 'zwave:4']) app.config.setLatencyNode(id, true);
  const waits = [];
  const measured = await app.measureLatency(async (ms) => { waits.push(ms); });
  assert.deepStrictEqual(pinged, ['zwave:2', 'zwave:3', 'zwave:4']);
  assert.strictEqual(measured, 2, 'an error is not a measurement');
  assert.ok(waits.length >= 1 && waits.every((ms) => ms > 3000), 'longer than the cooldown of the pinger');
  const series = await app.storage.latency();
  assert.deepStrictEqual([series['zwave:2'][0][1], series['zwave:3'][0][1], series['zwave:4']], [60, null, undefined]);
  const report = await app.latencyReport();
  assert.deepStrictEqual(report.nodes.map((n) => [n.id, n.skipped, n.points.length]), [['zwave:2', null, 1], ['zwave:3', null, 1], ['zwave:4', null, 0]]);
});

test('a sleeping node and a node that is gone are skipped but stay in the list', async (t) => {
  const { app, pinged } = await startApp(t, { nodes: [zwave(2, { sleepy: true }), zwave(3)] });
  for (const id of ['zwave:2', 'zwave:3', 'zwave:9']) app.config.setLatencyNode(id, true);
  await app.measureLatency(async () => {});
  assert.deepStrictEqual(pinged, ['zwave:3']);
  assert.deepStrictEqual(app.config.get().latencyNodes, ['zwave:2', 'zwave:3', 'zwave:9']);
  const skipped = (await app.latencyReport()).nodes.map((n) => [n.id, n.skipped]);
  assert.deepStrictEqual(skipped, [['zwave:2', 'sleepy'], ['zwave:3', null], ['zwave:9', 'unknown']]);
});

test('without a working route key, in the startup guard, or while a ping runs, no round is made', async (t) => {
  for (const state of ['no_token', 'untested', 'invalid', 'missing_scope']) {
    const { app, pinged } = await startApp(t, { nodes: [zwave(2)], state });
    app.config.setLatencyNode('zwave:2', true);
    assert.strictEqual(await app.measureLatency(async () => {}), 0, state);
    assert.deepStrictEqual(pinged, [], state);
  }
  const guarded = await startApp(t, { nodes: [zwave(2)] });
  guarded.app.config.setLatencyNode('zwave:2', true);
  guarded.app.config.set({ startupGraceMinutes: 30 });
  guarded.app.uptimeMs = () => 60 * 1000;
  assert.strictEqual(await guarded.app.measureLatency(async () => {}), 0);
  assert.deepStrictEqual(guarded.pinged, []);
  guarded.app.uptimeMs = () => 31 * 60 * 1000;
  assert.strictEqual(await guarded.app.measureLatency(async () => {}), 1);

  const busy = await startApp(t, { nodes: [zwave(2)] });
  busy.app.config.setLatencyNode('zwave:2', true);
  busy.app.pinger.busy = true;
  assert.strictEqual(await busy.app.measureLatency(async () => {}), 0);
  assert.deepStrictEqual(busy.pinged, []);
});

test('stopping to follow a node forgets its series, and the series is kept after a restart', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storage = new StorageManager({ dir });
  await storage.recordLatency('zwave:2', 1000, 50);
  await storage.recordLatency('zwave:3', 1000, null);
  assert.deepStrictEqual((await new StorageManager({ dir }).latency())['zwave:3'], [[1000, null]]);
  await storage.keepLatency(['zwave:2']);
  assert.deepStrictEqual(Object.keys(await new StorageManager({ dir }).latency()), ['zwave:2']);
});

test('a scan never pings, and the timer is set once an hour and cleared when the app stops', async (t) => {
  const { app, pinged } = await startApp(t, { nodes: [zwave(2)] });
  app.config.setLatencyNode('zwave:2', true);
  assert.strictEqual(app.latencyTimer.ms, HOUR);
  await app.scanNow();
  assert.deepStrictEqual(pinged, []);
  await app.onUninit();
  assert.ok(app.cleared.includes(app.latencyTimer));
});

test('the hourly timer itself measures every followed node with the real default wait', async (t) => {
  const { app, pinged } = await startApp(t, { nodes: [zwave(2), zwave(3)] });
  for (const id of ['zwave:2', 'zwave:3']) app.config.setLatencyNode(id, true);
  const waits = [];
  app.homey.setTimeout = (fn, ms) => { waits.push(ms); fn(); };
  await app.latencyTimer.fn();
  assert.deepStrictEqual(pinged, ['zwave:2', 'zwave:3']);
  assert.ok(waits.length >= 1 && waits.every((ms) => ms > 3000));
});

test('a flow card is sent once when a followed node answers slowly three times in a row', async (t) => {
  const { app } = await startApp(t, { nodes: [zwave(2)], replies: { 'zwave:2': { result: 'answered', ms: 800 } } });
  app.config.setLatencyNode('zwave:2', true);
  const sent = [];
  app.slowTrigger.trigger = async (tokens) => { sent.push(tokens); };
  const round = () => app.measureLatency(async () => {});

  await round();
  await round();
  assert.deepStrictEqual(sent, [], 'the limit is off by default');

  app.config.set({ slowAnswerMs: 500 });
  await round();
  await round();
  assert.strictEqual(sent.length, 0, 'two are not enough');
  await round();
  assert.deepStrictEqual(sent, [{ node: 'N2', zone: '', ms: 800 }]);
  await round();
  assert.strictEqual(sent.length, 1, 'told once');

  app.pinger.ping = async () => ({ result: 'answered', ms: 100 });
  await round();
  app.pinger.ping = async () => ({ result: 'answered', ms: 900 });
  await round();
  await round();
  await round();
  assert.strictEqual(sent.length, 2, 'told again after a fast answer');
});
