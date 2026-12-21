'use strict';

// Runs app.js itself, with a fake Homey in place of the modules that only
// exist on the device.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const Module = require('module');

const api = {
  zigbee: {
    getState: async () => ({
      zigbee_ready: true,
      nodes: { a: { ieeeAddress: 'a', networkAddress: 5, lastSeen: 1 } },
    }),
  },
  zwave: { getState: async () => null },
  devices: { getDevices: async () => ({}) },
  zones: { getZones: async () => ({}) },
};

const load = Module._load;
Module._load = function fake(request, ...rest) {
  if (request === 'homey') return { App: class { log() {} error(err) { this.errors.push(err); } } };
  if (request === 'homey-api') return { HomeyAPI: { createAppAPI: async () => api } };
  return load.call(this, request, ...rest);
};
const MeshAnalyzerApp = require('../app');

Module._load = load;

function fakeHomey(sent) {
  const data = new Map();
  const card = (id) => ({
    registerRunListener: () => {},
    registerArgumentAutocompleteListener: () => {},
    trigger: async () => sent.push(id),
  });
  return {
    settings: { get: (k) => data.get(k), set: (k, v) => data.set(k, v), unset: (k) => data.delete(k) },
    flow: { getTriggerCard: card, getConditionCard: card, getActionCard: card },
    notifications: { createNotification: async () => sent.push('notification') },
    clock: { getTimezone: () => 'Europe/Stockholm' },
    i18n: { getLanguage: () => 'sv' },
    api: { getLocalUrl: async () => 'http://homey', realtime: async () => {} },
    dashboards: { getWidget: () => ({ registerSettingAutocompleteListener: () => {} }) },
    __: (key) => key,
    emit: () => {},
    drivers: { getDriver: () => ({ getDevices: () => [{}] }) },
    setTimeout: () => {},
    setInterval: () => {},
  };
}

test('diagnostics show a failed scan and never the saved key', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey([]);
  const key = 'user-id:session:secret-value';
  app.homey.settings.set('routesToken', key);
  const { getState } = api.zwave;
  api.zwave.getState = async () => { throw new Error(`bad ${key}`); };
  t.after(() => { api.zwave.getState = getState; });
  await app.onInit();
  app.storage.dir = dir;
  app.latest = null;

  await app.scanNow();
  let report = await app.diagnostics();
  assert.strictEqual(report.lastScan.ok, true);
  assert.strictEqual(report.radios.zwave.available, false);
  assert.ok(report.log.some((e) => e.text.includes('bad ***')));

  app.service.scanFresh = async () => { throw new Error(`broken ${key}`); };
  await assert.rejects(app.scanNow());
  report = await app.diagnostics();
  assert.strictEqual(report.lastScan.ok, false);
  assert.strictEqual(report.lastError.text, 'Scan failed: broken ***');
  assert.ok(!JSON.stringify(report).includes(key));
});

test('a new installation without history scans, publishes and announces', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit();
  app.storage.dir = dir; // the same object that the scan service uses
  app.latest = null; // as with an empty /userdata

  const snapshot = await app.scanNow();
  assert.strictEqual(app.latest, snapshot);
  assert.deepStrictEqual(sent, []); // waits for a later scan
  const later = Date.now() + 15 * 60 * 1000;
  t.mock.method(Date, 'now', () => later);
  await app.scanNow();
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
  t.mock.method(Date, 'now', () => later + 15 * 60 * 1000);
  await app.scanNow();
  assert.strictEqual(sent.length, 3);
  assert.deepStrictEqual(await app.sendReport(), { sent: true });
  assert.deepStrictEqual(app.errors, []);
});

test('a lost radio is warned about once, through the whole app', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit();
  app.storage.dir = dir;
  app.latest = null;
  const { getState } = api.zigbee;
  t.after(() => { api.zigbee.getState = getState; });
  const start = Date.now();
  const scanAt = async (minutes) => {
    t.mock.method(Date, 'now', () => start + minutes * 60 * 1000);
    await app.scanNow();
  };

  await scanAt(0);
  api.zigbee.getState = async () => null;
  await scanAt(15);
  assert.ok(!sent.includes('radio_unreadable'));
  await scanAt(30);
  await scanAt(45);
  assert.strictEqual(sent.filter((s) => s === 'radio_unreadable').length, 1);
  assert.deepStrictEqual(app.errors.filter((e) => /Radio|Health|Announcement/.test(String(e))), []);
});

test('quiet hours hold the notification, but not the flow cards', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit();
  app.storage.dir = dir;
  app.latest = null;
  // 23:00 in Stockholm (winter time).
  const night = Date.parse('2026-01-12T22:00:00Z');
  app.config.set({ quietFrom: 22, quietTo: 7 });
  app.homey.settings.set('reportWeek', '2026-W03'); // no weekly report in this test
  const scanAt = async (minutes) => {
    t.mock.method(Date, 'now', () => night + minutes * 60 * 1000);
    await app.scanNow();
  };

  await scanAt(0);
  await scanAt(15);
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type']);
  await scanAt(30);
  assert.strictEqual(sent.length, 2);
  await scanAt(8 * 60); // 07:00
  assert.deepStrictEqual(sent.slice(2), ['notification']);
  await scanAt(8 * 60 + 15);
  assert.strictEqual(sent.length, 3);
  assert.deepStrictEqual(app.errors, []);
});

test('a weekly report that is due in quiet hours is sent afterwards', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey([]);
  await app.onInit();
  app.storage.dir = dir;
  app.config.set({ quietFrom: 0, quietTo: 10 });
  app.homey.settings.set('reportWeek', '2026-W02');
  let reports = 0;
  app.sendReport = async () => { reports += 1; };

  t.mock.method(Date, 'now', () => Date.parse('2026-01-12T08:00:00Z')); // Monday 09:00
  await app.reportIfDue();
  assert.strictEqual(reports, 0);
  t.mock.method(Date, 'now', () => Date.parse('2026-01-12T09:00:00Z'));
  await app.reportIfDue();
  assert.strictEqual(reports, 1);
});

test('the app logs the health in Insights only without the mesh monitor device', async () => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  app.latest = { metrics: { score: 85 } };
  const entries = [];
  let created = null;
  app.homey.insights = {
    getLog: async () => { if (!created) throw new Error('missing'); return created; },
    createLog: async () => { created = { createEntry: async (v) => entries.push(v) }; return created; },
  };

  await app.logHealth();
  assert.deepStrictEqual(entries, []);
  app.homey.drivers.getDriver = () => ({ getDevices: () => [] });
  await app.logHealth();
  await app.logHealth();
  assert.deepStrictEqual(entries, [85, 85]);
});

test('the new flow cards are wired to scans, and the report gets a trend', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  const sent = [];
  const listeners = {};
  const excerpts = [];
  app.homey = fakeHomey(sent);
  const { flow } = app.homey;
  for (const name of ['getActionCard', 'getConditionCard']) {
    const card = flow[name];
    flow[name] = (id) => ({ ...card(id), registerRunListener: (run) => { listeners[id] = run; } });
    flow[name] = ((make) => (id) => ({ ...make(id), registerArgumentAutocompleteListener: () => {} }))(flow[name]);
  }
  app.homey.__ = (key) => key;
  app.homey.notifications.createNotification = async ({ excerpt }) => excerpts.push(excerpt);
  await app.onInit();
  app.storage.dir = dir;
  app.latest = null;

  await listeners.scan_now();
  const first = app.latest;
  assert.ok(first);
  await listeners.scan_now();
  assert.strictEqual(app.latest, first, 'no second scan within a minute');

  const nodes = first.nodes.filter((n) => n.role !== 'coordinator');
  assert.ok(nodes.length > 0);
  for (const { id } of nodes) {
    const silent = first.anomalies.some((a) => a.type === 'silent_node' && a.nodeId === id);
    assert.strictEqual(await listeners.node_silent({ node: { id } }), silent, id);
  }

  // As if the node had not been seen before, and had been there for an hour.
  const state = app.homey.settings.get('nodeState');
  state.nodes[nodes[0].id].newSince = first.timestamp - 60 * 60 * 1000;
  await app.announceNodes();
  assert.ok(sent.includes('node_added'));

  const DAY = 24 * 60 * 60 * 1000;
  await app.storage.save({ ...first, timestamp: first.timestamp - 2 * DAY });
  app.homey.settings.set('reportWeek', undefined);
  await app.reportIfDue();
  assert.strictEqual(typeof app.homey.settings.get('reportAverage').average, 'number');
  await app.sendReport();
  assert.match(excerpts.at(-1), /notification\.trend_/);
  assert.deepStrictEqual(app.errors, []);
});
