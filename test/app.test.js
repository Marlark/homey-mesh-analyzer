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
const { nodeChoices } = require('../lib/widgetStatus');

Module._load = load;

const cleared = [];
// What the cards "A notice was sent" and "The weekly report is ready" were given.
const notices = [];
const reports = [];
const anomalies = [];
const batteryCards = [];
const listeners = {};
function fakeHomey(sent) {
  const data = new Map();
  const card = (id) => ({
    registerRunListener: (fn) => { listeners[id] = fn; },
    registerArgumentAutocompleteListener: () => {},
    trigger: async (tokens) => {
      if (id === 'notice_sent') notices.push(tokens);
      else if (id === 'report_ready') reports.push(tokens);
      else if (id === 'battery_replaced') batteryCards.push(tokens);
      else if (id === 'anomaly_detected' || id === 'anomaly_of_type') { anomalies.push({ id, tokens }); sent.push(id); }
      else sent.push(id);
    },
  });
  return {
    settings: { get: (k) => data.get(k), set: (k, v) => data.set(k, v), unset: (k) => data.delete(k) },
    flow: {
      getTriggerCard: card,
      getConditionCard: card,
      getActionCard: card,
      createToken: async (id, options) => ({ id, options, value: options.value, setValue(value) { this.value = value; } }),
    },
    notifications: { createNotification: async () => sent.push('notification') },
    clock: { getTimezone: () => 'Europe/Stockholm' },
    i18n: { getLanguage: () => 'sv' },
    api: { getLocalUrl: async () => 'http://homey', realtime: async () => {} },
    dashboards: { getWidget: () => ({ registerSettingAutocompleteListener: () => {} }) },
    __: (key) => key,
    emit: () => {},
    drivers: { getDriver: () => ({ getDevices: () => [{}] }) },
    setTimeout: () => {},
    setInterval: (fn, ms) => ({ fn, ms }),
    clearTimeout: (id) => cleared.push(id),
    clearInterval: (id) => cleared.push(id),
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
  assert.strictEqual(report.zwaveRouteFields, null);
  app.routes.fieldNames = { entry: ['props'], props: ['neighbors'], base: [] };
  assert.deepStrictEqual((await app.diagnostics()).zwaveRouteFields.props, ['neighbors']);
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
  app.config.set({ startupGraceMinutes: 0 }); // this test is not about the guard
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
  app.uptimeMs = () => Date.now() - start; // the test moves the clock, so it moves the uptime too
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
  app.config.set({ startupGraceMinutes: 0 }); // this test is not about the guard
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
  app.config.set({ startupGraceMinutes: 0 }); // this test is not about the guard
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

test('after a start nothing is announced until the guard time has passed, and then once', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit(); // the guard is 30 minutes by default
  app.storage.dir = dir;
  app.latest = null;
  const start = Date.now();
  app.uptimeMs = () => Date.now() - start; // the test moves the clock, so it moves the uptime too
  const scanAt = async (minutes) => {
    t.mock.method(Date, 'now', () => start + minutes * 60 * 1000);
    await app.scanNow();
  };

  await scanAt(0);
  await scanAt(15); // the problem is older than the 10 minute wait, but the guard is on
  assert.deepStrictEqual(sent, []);
  assert.ok(app.latest.anomalies.length > 0, 'the page still shows the problem');
  await scanAt(30);
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
  await scanAt(45);
  assert.strictEqual(sent.length, 3);
  assert.deepStrictEqual(app.errors, []);
});

test('a guard of 0 minutes announces as before', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit();
  app.config.set({ startupGraceMinutes: 0 });
  app.storage.dir = dir;
  app.latest = null;
  const start = Date.now();
  await app.scanNow();
  t.mock.method(Date, 'now', () => start + 15 * 60 * 1000);
  await app.scanNow();
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
});

test('a jump of the wall clock after a start does not end the guard', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit(); // the guard is 30 minutes by default
  app.storage.dir = dir;
  app.latest = null;
  const start = Date.now();

  await app.scanNow();
  // Homey sets its clock one hour forward, as after a start with a clock that was wrong.
  // The app has run for a moment only, so the guard is still on.
  t.mock.method(Date, 'now', () => start + 60 * 60 * 1000);
  await app.scanNow();
  assert.deepStrictEqual(sent, []);
  // The guard ends when the app has run for 30 minutes, whatever the wall clock says.
  app.uptimeMs = () => 31 * 60 * 1000;
  t.mock.method(Date, 'now', () => start + 75 * 60 * 1000);
  await app.scanNow();
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
});

async function startApp(t, sent = []) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  await app.onInit();
  app.config.set({ startupGraceMinutes: 0 }); // these tests are not about the guard
  app.storage.dir = dir;
  app.latest = null;
  return app;
}

test('a problem that starts in a pause is announced once after it, if it is still there', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const start = Date.now();
  const scanAt = async (minutes) => {
    t.mock.method(Date, 'now', () => start + minutes * 60 * 1000);
    await app.scanNow();
  };
  await scanAt(0);
  assert.deepStrictEqual(app.setPause(60), { until: start + 60 * 60 * 1000 });
  await scanAt(15);
  await scanAt(30);
  assert.deepStrictEqual(sent, []);
  assert.ok(app.latest.anomalies.length > 0, 'the page still shows the problem');
  await scanAt(60); // the pause ends at exactly 60 minutes
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
  await scanAt(75);
  assert.strictEqual(sent.length, 3);
  assert.deepStrictEqual(app.errors, []);
});

test('ending the pause lets the next scan announce, and the pause is read back after a restart', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const start = Date.now();
  await app.scanNow();
  app.setPause(1440);
  const restarted = new MeshAnalyzerApp();
  restarted.errors = [];
  restarted.homey = app.homey; // the settings are kept by Homey
  await restarted.onInit();
  assert.strictEqual(restarted.paused(), true);
  assert.strictEqual(restarted.notBefore(), Infinity);

  t.mock.method(Date, 'now', () => start + 15 * 60 * 1000);
  await app.scanNow();
  assert.deepStrictEqual(sent, []);
  assert.deepStrictEqual(app.setPause(0), { until: null });
  assert.strictEqual(app.paused(), false);
  t.mock.method(Date, 'now', () => start + 30 * 60 * 1000);
  await app.scanNow();
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
});

test('only 0, 60 and 1440 minutes are accepted for a pause', async (t) => {
  const app = await startApp(t);
  for (const minutes of [-1, 5, 61, NaN, undefined, 1e9]) assert.throws(() => app.setPause(minutes));
  assert.strictEqual(app.paused(), false);
});

test('a notice held in quiet hours is not sent in a pause, and is sent when the pause is over', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  await app.scanNow();
  const [problem] = app.latest.anomalies;
  const known = { [`${problem.type}|${problem.nodeId}`]: problem };
  app.hold({ problems: [{ type: problem.type, nodeId: problem.nodeId, nodeName: 'Node' }], radios: [] });
  app.setPause(60);
  await app.notifyHeld({ appeared: [], known });
  assert.deepStrictEqual(sent, []);
  assert.strictEqual(app.held().problems.length, 1, 'it still waits');
  app.setPause(0);
  await app.notifyHeld({ appeared: [], known });
  assert.deepStrictEqual(sent, ['notification']);
});

test('a node that answers again is still announced in a pause', async (t) => {
  const { updateKnown, knownFrom } = require('../lib/changes');
  const silent = { type: 'silent_node', nodeId: 'zigbee:a', nodeName: 'A' };
  const node = {
    id: 'zigbee:a', name: 'A', protocol: 'zigbee', lastSeen: 2000,
  };
  const before = knownFrom([silent], [{ ...node, lastSeen: 1000 }]);
  const result = updateKnown(before, {
    timestamp: 3000, nodes: [node], anomalies: [], radios: { zigbee: true, zwave: true },
  }, { confirmMs: 0, notBefore: Infinity });
  assert.deepStrictEqual(result.recovered.map((n) => n.id), ['zigbee:a']);
});

test('a weekly report that is due in a pause is sent after it', async (t) => {
  const app = await startApp(t);
  app.config.set({ quietFrom: 0, quietTo: 0 });
  app.homey.settings.set('reportWeek', '2026-W02');
  let reports = 0;
  app.sendReport = async () => { reports += 1; };

  t.mock.method(Date, 'now', () => Date.parse('2026-01-12T08:00:00Z')); // Monday of week 03
  app.setPause(60);
  await app.reportIfDue();
  assert.strictEqual(reports, 0);
  assert.strictEqual(app.homey.settings.get('reportWeek'), '2026-W02', 'the week is not marked, so it stays due');
  app.setPause(0);
  await app.reportIfDue();
  assert.strictEqual(reports, 1);
  assert.strictEqual(app.homey.settings.get('reportWeek'), '2026-W03');
});

test('many nodes that went silent together are one notification, the rest another', async (t) => {
  const sent = [];
  const excerpts = [];
  const app = await startApp(t, sent);
  app.homey.notifications.createNotification = async ({ excerpt }) => { sent.push('notification'); excerpts.push(excerpt); };
  app.homey.__ = (key, tokens = {}) => `${key} ${tokens.count ?? ''}`.trim();
  const MIN = 60 * 1000;
  const ids = ['zigbee:a', 'zigbee:b', 'zigbee:c', 'zigbee:d', 'zigbee:e', 'zigbee:f'];
  app.latest = {
    radios: { zigbee: true },
    nodes: ids.map((id, i) => ({ id, name: id, lastSeen: i < 5 ? 1000 + i * MIN : 1000 + 9 * 60 * MIN })),
  };
  const silent = ids.map((nodeId) => ({ type: 'silent_node', nodeId, nodeName: nodeId }));
  const known = Object.fromEntries(silent.map((p) => [`${p.type}|${p.nodeId}`, p]));
  await app.notifyHeld({ appeared: silent, known });
  assert.deepStrictEqual(excerpts, ['notification.outage 5', 'notification.new 1']);

  // A failed second notice does not send the first one again.
  const failing = [];
  let calls = 0;
  app.homey.notifications.createNotification = async ({ excerpt }) => {
    calls += 1;
    if (calls === 2) throw new Error('no');
    failing.push(excerpt);
  };
  app.hold({ problems: [], radios: [] });
  await assert.rejects(app.notifyHeld({ appeared: silent, known }));
  await app.notifyHeld({ appeared: [], known });
  assert.deepStrictEqual(failing, ['notification.outage 5', 'notification.new 1']);
  app.homey.notifications.createNotification = async ({ excerpt }) => { sent.push('notification'); excerpts.push(excerpt); };

  // With the setting at 0 the notification is the list as before.
  sent.length = 0;
  excerpts.length = 0;
  app.config.set({ outageNodes: 0 });
  await app.notifyHeld({ appeared: silent, known });
  assert.deepStrictEqual(excerpts, ['notification.new 6']);
});

test('the summary token follows the latest scan', async (t) => {
  const app = await startApp(t);
  assert.strictEqual(app.summaryToken.value, ''); // no scan yet
  await app.scanNow();
  assert.match(app.summaryToken.value, /^summary\.score/);
  assert.deepStrictEqual(app.errors, []);
});

test('a problem that stays for days gives one reminder notification and no anomaly card', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const start = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  app.config.set({ weeklyReport: false }); // the report would also be a notification
  const scanAt = async (days) => {
    t.mock.method(Date, 'now', () => start + days * DAY);
    await app.scanNow();
  };
  await scanAt(0);
  await scanAt(0.5);
  assert.deepStrictEqual(sent, ['anomaly_detected', 'anomaly_of_type', 'notification']);
  await scanAt(2);
  assert.strictEqual(sent.length, 3);
  await scanAt(3.6);
  assert.deepStrictEqual(sent.slice(3), ['notification']);
  await scanAt(8);
  assert.strictEqual(sent.length, 4);
  assert.deepStrictEqual(app.errors, []);
});

test('a new device is offered for three days after it was announced', async (t) => {
  const app = await startApp(t);
  const now = Date.now();
  app.latest = { nodes: [{ id: 'zigbee:a' }, { id: 'zigbee:b' }, { id: 'zigbee:c' }] };
  app.homey.settings.set('nodeState', { radios: {}, nodes: {
    'zigbee:a': { addedAt: now - 2 * 24 * 60 * 60 * 1000 },
    'zigbee:b': { addedAt: now - 4 * 24 * 60 * 60 * 1000 },
    'zigbee:c': {},
    'zigbee:gone': { addedAt: now - 1000 },
  } });
  assert.deepStrictEqual(app.recentlyAdded().map((n) => n.id), ['zigbee:a']);
});

test('a reminder that is due is not sent in the startup guard, but once after it', async (t) => {
  const sent = [];
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey(sent);
  const DAY = 24 * 60 * 60 * 1000;
  const start = Date.now();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await app.onInit(); // the guard is 30 minutes
  app.storage.dir = dir;
  app.latest = null;
  app.config.set({ weeklyReport: false });
  app.uptimeMs = () => Date.now() - start;
  const scanAt = async (minutes) => {
    t.mock.method(Date, 'now', () => start + minutes * 60 * 1000);
    await app.scanNow();
  };
  await scanAt(0);
  // As if the problem was announced 4 days ago, before a restart.
  const known = app.homey.settings.get('knownAnomalies');
  for (const key of Object.keys(known)) known[key] = { ...known[key], confirmed: true, since: start - 4 * DAY };
  app.homey.settings.set('knownAnomalies', known);
  await scanAt(5);
  assert.deepStrictEqual(sent, [], 'nothing in the guard');
  await scanAt(31);
  assert.deepStrictEqual(sent, ['notification'], 'one reminder after it');
  await scanAt(46);
  assert.strictEqual(sent.length, 1);
});

test('a changed Zigbee channel is told once: a flow card at once, a notice that waits for a pause', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const excerpts = [];
  const triggered = [];
  app.homey.notifications.createNotification = async ({ excerpt }) => { sent.push('notification'); excerpts.push(excerpt); };
  app.homey.__ = (key, tokens = {}) => (tokens.from !== undefined ? `${key} ${tokens.from}>${tokens.to}` : key);
  app.channelTrigger.trigger = async (tokens) => triggered.push(tokens);
  const scan = async (channel, minute) => {
    app.latest = { timestamp: minute * 60 * 1000, zigbeeChannel: channel, radios: { zigbee: true }, nodes: [], anomalies: [] };
    await app.announceChannel();
    await app.notifyHeld({ appeared: [], known: {} });
  };
  await scan(20, 0);
  await scan(15, 15);
  assert.deepStrictEqual(triggered, []);
  app.setPause(60);
  await scan(15, 30);
  assert.deepStrictEqual(triggered, [], 'nothing in a pause');
  app.setPause(0);
  await scan(15, 45);
  assert.deepStrictEqual(triggered, [{ from: 20, to: 15 }]);
  assert.deepStrictEqual(excerpts, ['notification.channel 20>15']);
  await scan(15, 60);
  assert.strictEqual(triggered.length, 1);
  assert.strictEqual(excerpts.length, 1, 'told once');
});

test('a channel notice waits for quiet hours, and notices are off when the user turned them off', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  app.channelTrigger.trigger = async () => {};
  app.latest = { timestamp: 1000, zigbeeChannel: 20, radios: { zigbee: true }, nodes: [], anomalies: [] };
  await app.announceChannel();
  app.latest = { ...app.latest, timestamp: 2000, zigbeeChannel: 15 };
  await app.announceChannel();
  app.latest = { ...app.latest, timestamp: 3000 };
  app.quiet = () => true;
  await app.announceChannel();
  await app.notifyHeld({ appeared: [], known: {} });
  assert.deepStrictEqual(sent, [], 'quiet hours');
  assert.deepStrictEqual(app.held().channels, [{ from: 20, to: 15 }], 'it waits');
  app.quiet = () => false;
  await app.notifyHeld({ appeared: [], known: {} });
  assert.deepStrictEqual(sent, ['notification']);
  assert.deepStrictEqual(app.held().channels, []);

  app.config.set({ notify: false });
  app.hold({ channels: [{ from: 1, to: 2 }] });
  await app.notifyHeld({ appeared: [], known: {} });
  assert.deepStrictEqual(sent, ['notification']);
  assert.deepStrictEqual(app.held().channels, [], 'dropped when notices are off');
});

test('a test alarm fires the two problem cards and one notice, saves nothing and is refused twice in 10 seconds', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const calls = [];
  app.anomalyTrigger.trigger = async (tokens) => calls.push(['detected', tokens]);
  app.typedTrigger.trigger = async (tokens, state) => calls.push(['typed', tokens, state]);
  app.homey.__ = (key, tokens = {}) => `${key}${tokens.type ? ` ${tokens.type}` : ''}`;
  const excerpts = [];
  app.homey.notifications.createNotification = async ({ excerpt }) => excerpts.push(excerpt);
  app.setPause(60); // the user asked for it, so a pause does not stop it
  const before = JSON.stringify([app.homey.settings.get('knownAnomalies'), app.held(), app.latest]);

  assert.deepStrictEqual(await app.testAlarm('silent_node', 1000), { result: 'sent' });
  const tags = {
    type: 'silent_node',
    node: 'notification.testNode',
    zone: '',
    severity: 'critical',
    radio: '',
    text: 'notification.testNode (notification.silent_node)',
  };
  assert.deepStrictEqual(calls, [
    ['detected', tags],
    ['typed', tags, { type: 'silent_node' }],
  ]);
  assert.deepStrictEqual(excerpts, ['notification.test notification.silent_node']);
  assert.strictEqual(JSON.stringify([app.homey.settings.get('knownAnomalies'), app.held(), app.latest]), before, 'nothing is saved');

  assert.deepStrictEqual(await app.testAlarm('silent_node', 5000), { result: 'busy' });
  assert.strictEqual(calls.length, 2);
  assert.deepStrictEqual(await app.testAlarm('low_battery', 12000), { result: 'sent' });
  assert.strictEqual(calls.length, 4);
});

test('a test alarm of an unknown type sends nothing, and a failing flow card is reported as an error', async (t) => {
  const app = await startApp(t, []);
  const calls = [];
  app.anomalyTrigger.trigger = async () => calls.push('detected');
  for (const type of ['nonsense', undefined, null, 5, {}, '__proto__']) {
    assert.deepStrictEqual(await app.testAlarm(type, 1000), { result: 'unknown_type' });
  }
  assert.deepStrictEqual(calls, []);
  app.anomalyTrigger.trigger = async () => { throw new Error('boom'); };
  assert.deepStrictEqual(await app.testAlarm('silent_node', 100000), { result: 'error' });
});

test('the test alarm route needs confirm: true', async () => {
  const api = require('../api');
  const calls = [];
  const homey = { app: { testAlarm: async (type) => { calls.push(type); return { result: 'sent' }; } } };
  assert.deepStrictEqual(await api.testAlarm({ homey, body: { type: 'silent_node' } }), { result: 'unconfirmed' });
  assert.deepStrictEqual(await api.testAlarm({ homey, body: { type: 'silent_node', confirm: 'yes' } }), { result: 'unconfirmed' });
  assert.deepStrictEqual(await api.testAlarm({ homey, body: null }), { result: 'unconfirmed' });
  assert.deepStrictEqual(calls, []);
  assert.deepStrictEqual(await api.testAlarm({ homey, body: { type: 'silent_node', confirm: true } }), { result: 'sent' });
  assert.deepStrictEqual(calls, ['silent_node']);
});

test('after a heal the routes are read again and the route before and after is saved', async (t) => {
  const app = await startApp(t, []);
  const mesh = (parent) => ({
    timestamp: 1, radios: { zwave: true }, zwaveRoutes: true, anomalies: [],
    nodes: [{ id: 'zwave:1', name: 'Hub', role: 'coordinator' }, { id: 'zwave:2', name: 'Lamp', role: 'router' }, { id: 'zwave:3', name: 'Door', role: 'router' }],
    edges: [{ source: 'zwave:2', target: parent, routeKnown: true }, { source: 'zwave:3', target: 'zwave:1', routeKnown: true }],
  });
  app.latest = mesh('zwave:3');
  let scans = 0;
  app.scanNow = async () => { scans += 1; app.latest = mesh('zwave:1'); };
  app.pinger.lastHeal = {
    nodeId: 'zwave:2', result: 'done', at: 5000, startedAt: 1000, before: { parentId: 'zwave:3', parentName: 'Door', hops: 2 },
  };
  await app.afterHeal();
  assert.strictEqual(scans, 1);
  const [report] = await app.healReport();
  assert.deepStrictEqual([report.name, report.before.parentName, report.after.parentName, report.after.hops, report.changed], ['Lamp', 'Door', 'Hub', 1, true]);

  // A failing scan does not lose the record, and the old routes are not told as the new ones.
  app.scanNow = async () => { throw new Error('scan failed'); };
  await app.afterHeal();
  const both = await app.healReport();
  assert.strictEqual(both.length, 2);
  assert.deepStrictEqual([both[0].after, both[0].changed], [null, false]);
});

test('a muted problem type gives no notice and no reminder, the others still do', async (t) => {
  const sent = [];
  const excerpts = [];
  const app = await startApp(t, sent);
  app.homey.notifications.createNotification = async ({ excerpt }) => { sent.push('notification'); excerpts.push(excerpt); };
  app.homey.__ = (key, tokens = {}) => `${key} ${tokens.count ?? ''}`.trim();
  app.latest = { radios: { zigbee: true }, nodes: [{ id: 'zigbee:a', name: 'A', lastSeen: 1 }, { id: 'zigbee:b', name: 'B', lastSeen: 1 }] };
  const silent = { type: 'silent_node', nodeId: 'zigbee:a', nodeName: 'A' };
  const battery = { type: 'low_battery', nodeId: 'zigbee:b', nodeName: 'B' };
  const known = { [`${silent.type}|${silent.nodeId}`]: silent, [`${battery.type}|${battery.nodeId}`]: battery };

  app.config.set({ mutedTypes: ['low_battery', 'nonsense', 5] });
  assert.deepStrictEqual(app.config.get().mutedTypes, ['low_battery'], 'only known types are kept');
  await app.notifyHeld({ appeared: [silent, battery], known });
  assert.deepStrictEqual(excerpts, ['notification.new 1'], 'the muted type is left out of the notice');

  excerpts.length = 0;
  await app.remind([battery]);
  assert.deepStrictEqual(excerpts, [], 'no reminder for a muted type');
  await app.remind([silent, battery]);
  assert.deepStrictEqual(excerpts, ['notification.reminder 1']);

  // Everything muted: no notice, and nothing stays held.
  excerpts.length = 0;
  app.config.set({ mutedTypes: ['silent_node', 'low_battery'] });
  app.hold({ problems: [silent, battery] });
  await app.notifyHeld({ appeared: [], known });
  assert.deepStrictEqual(excerpts, []);
  assert.deepStrictEqual(app.held().problems, []);

  // A power cut is still told when single silent nodes are muted.
  excerpts.length = 0;
  const many = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ type: 'silent_node', nodeId: `zigbee:${x}`, nodeName: x.toUpperCase() }));
  app.latest = { radios: { zigbee: true }, nodes: many.map((p) => ({ id: p.nodeId, name: p.nodeName, lastSeen: 1000 })) };
  app.hold({ problems: [] });
  await app.notifyHeld({ appeared: many, known: Object.fromEntries(many.map((p) => [`${p.type}|${p.nodeId}`, p])) });
  assert.deepStrictEqual(excerpts, ['notification.outage 5'], 'the outage notice is sent, and nothing else');

  // The flow cards are not changed by muting.
  const triggered = [];
  app.anomalyTrigger.trigger = async (tokens) => triggered.push(tokens.type);
  app.typedTrigger.trigger = async () => {};
  await app.announce({ appeared: [silent], recovered: [] });
  assert.deepStrictEqual(triggered, ['silent_node']);
});

test('the guide for moving a node and the flows of a node, through the app', async (t) => {
  const app = await startApp(t, []);
  const mesh = (lastSeen, parent) => ({
    timestamp: lastSeen,
    radios: { zigbee: true },
    anomalies: [],
    nodes: [
      { id: 'zigbee:hub', name: 'Hub', role: 'coordinator' },
      { id: 'zigbee:p', name: 'P', role: 'router' },
      { id: 'zigbee:n', name: 'N', role: 'endDevice', lastSeen, deviceId: 'dev-1' },
    ],
    edges: [{ source: 'zigbee:p', target: 'zigbee:hub', routeKnown: true }, { source: 'zigbee:n', target: parent, routeKnown: true }],
  });
  app.latest = mesh(0, 'zigbee:p');
  const t0 = Date.now();
  const view = await app.startMoveGuide('zigbee:n');
  assert.strictEqual(view.status, 'watching');
  assert.strictEqual(app.startMoveGuide('zigbee:nope'), null);

  app.latest = mesh(t0 + 40 * 60 * 1000, 'zigbee:hub');
  app.homey.settings.set('moveGuide', require('../lib/moveGuide').checkGuide(app.homey.settings.get('moveGuide'), app.latest, t0 + 41 * 60 * 1000));
  const done = await app.moveGuide();
  assert.deepStrictEqual([done.status, done.changed, done.after.parentName], ['done', true, 'Hub']);
  assert.strictEqual(app.stopMoveGuide(), null);
  assert.strictEqual(await app.moveGuide(), null);

  // Flows: read on demand, only name, state and kind come back.
  app.homeyApi = { flow: {
    getFlows: async () => ({ f: { name: 'Light', enabled: true, trigger: { args: { device: { id: 'dev-1' } } } } }),
    getAdvancedFlows: async () => { throw new Error('no scope'); },
  } };
  assert.deepStrictEqual(await app.flowsForNode('zigbee:n'), { available: true, flows: [{ name: 'Light', enabled: true, kind: 'flow' }] });
  app.homeyApi.flow.getFlows = async () => { throw new Error('no scope'); };
  assert.deepStrictEqual(await app.flowsForNode('zigbee:n'), { available: false, flows: [] });
  assert.deepStrictEqual(await app.flowsForNode('zigbee:p'), { available: true, flows: [] }, 'a node without a device');
  assert.deepStrictEqual(await app.flowsForNode('zigbee:nope'), { available: true, flows: [] });
});

test('with the daily summary on, smaller problems wait and are told once a day, the rest at once', async (t) => {
  const sent = [];
  const excerpts = [];
  const app = await startApp(t, sent);
  app.homey.notifications.createNotification = async ({ excerpt }) => { excerpts.push(excerpt); };
  app.homey.__ = (key, tokens = {}) => `${key} ${tokens.count ?? ''}`.trim();
  app.homey.clock = { getTimezone: () => 'UTC' };
  app.latest = { radios: { zigbee: true }, nodes: [{ id: 'zigbee:a', name: 'A', lastSeen: 1 }, { id: 'zigbee:b', name: 'B', lastSeen: 1 }] };
  const silent = { type: 'silent_node', nodeId: 'zigbee:a', nodeName: 'A' };
  const battery = { type: 'low_battery', nodeId: 'zigbee:b', nodeName: 'B' };
  const known = { [`${silent.type}|${silent.nodeId}`]: silent, [`${battery.type}|${battery.nodeId}`]: battery };
  const realNow = Date.now;
  t.after(() => { Date.now = realNow; });
  const at = (hour) => { Date.now = () => Date.UTC(2026, 11, 22, hour, 0); };
  app.config.set({ dailySummary: true, quietFrom: 0, quietTo: 0, startupGraceMinutes: 0 });

  at(6);
  await app.notifyHeld({ appeared: [silent, battery], known });
  assert.deepStrictEqual(excerpts, ['notification.new 1'], 'the silent node is told at once, the battery is not');
  await app.dailyNotice(known);
  assert.deepStrictEqual(excerpts, ['notification.new 1'], 'not before 08:00');
  assert.strictEqual(app.held().minor.length, 1);

  at(9);
  await app.dailyNotice(known);
  assert.deepStrictEqual(excerpts, ['notification.new 1', 'notification.daily 1']);
  assert.deepStrictEqual(app.held().minor, []);

  // Only once a day, also with new problems.
  await app.notifyHeld({ appeared: [battery], known });
  await app.dailyNotice(known);
  assert.strictEqual(excerpts.length, 2);
  assert.strictEqual(app.held().minor.length, 1, 'it waits for tomorrow');

  // A problem that has gone is not told.
  Date.now = () => Date.UTC(2026, 11, 23, 9, 0);
  await app.dailyNotice({});
  assert.strictEqual(excerpts.length, 2);
  assert.deepStrictEqual(app.held().minor, []);

  // Off: nothing is kept, and the problems are told one by one as before.
  app.config.set({ dailySummary: false });
  excerpts.length = 0;
  app.hold({ problems: [], minor: [] });
  await app.notifyHeld({ appeared: [battery], known });
  assert.deepStrictEqual(excerpts, ['notification.new 1']);
});

test('the daily summary loses no notice when it is turned on or off, and an important node is not delayed', async (t) => {
  const excerpts = [];
  const app = await startApp(t, []);
  app.homey.notifications.createNotification = async ({ excerpt }) => { excerpts.push(excerpt); };
  app.homey.__ = (key, tokens = {}) => `${key} ${tokens.count ?? ''}`.trim();
  app.homey.clock = { getTimezone: () => 'UTC' };
  app.latest = { radios: { zigbee: true }, nodes: [{ id: 'zigbee:a', name: 'A', lastSeen: 1 }, { id: 'zigbee:b', name: 'B', lastSeen: 1 }] };
  const battery = { type: 'low_battery', nodeId: 'zigbee:a', nodeName: 'A' };
  const lock = { type: 'low_battery', nodeId: 'zigbee:b', nodeName: 'B' };
  const known = { [`${battery.type}|${battery.nodeId}`]: battery, [`${lock.type}|${lock.nodeId}`]: lock };
  const realNow = Date.now;
  t.after(() => { Date.now = realNow; });
  app.config.set({ startupGraceMinutes: 0, dailySummary: true });
  app.config.setImportant('zigbee:b', true);

  // A problem that waited for the end of quiet hours moves to the summary when it is turned on.
  Date.now = () => Date.UTC(2026, 11, 22, 3, 0);
  app.config.set({ dailySummary: false, quietFrom: 22, quietTo: 7 });
  await app.notifyHeld({ appeared: [battery], known });
  assert.strictEqual(app.held().problems.length, 1, 'held for quiet hours');
  app.config.set({ dailySummary: true });
  await app.notifyHeld({ appeared: [], known });
  assert.strictEqual(app.held().minor.length, 1, 'moved to the summary');
  assert.deepStrictEqual(excerpts, []);

  // Turned off again: it is told one by one, not lost.
  app.config.set({ dailySummary: false, quietFrom: 0, quietTo: 0 });
  await app.dailyNotice(known);
  assert.deepStrictEqual(app.held().minor, []);
  assert.strictEqual(app.held().problems.length, 1);
  await app.notifyHeld({ appeared: [], known });
  assert.deepStrictEqual(excerpts, ['notification.new 1']);

  // An important node is told at once, also with the summary on.
  excerpts.length = 0;
  app.config.set({ dailySummary: true });
  await app.notifyHeld({ appeared: [lock], known });
  assert.deepStrictEqual(excerpts, ['notification.new 1']);
  assert.deepStrictEqual(app.held().minor, []);
});

test('the route card matches one node or all important nodes, as the picker returns them', async (t) => {
  const app = await startApp(t, []);
  const scan = { nodes: [{ id: 'zigbee:n', name: 'N', zone: 'Kök', role: 'endDevice' }] };
  const [choice] = nodeChoices(scan, 'N');
  const run = (args, state) => MeshAnalyzerApp.routeCardMatches(args, state);
  assert.strictEqual(run({ node: choice }, { nodeId: 'zigbee:n', important: false }), true);
  assert.strictEqual(run({ node: choice }, { nodeId: 'zigbee:other', important: true }), false);
  assert.strictEqual(run({ node: { id: 'important' } }, { nodeId: 'zigbee:n', important: true }), true);
  assert.strictEqual(run({ node: { id: 'important' } }, { nodeId: 'zigbee:n', important: false }), false);
});

test('a flow card is sent when a node has another parent than in the scan before, with the filters', async (t) => {
  const app = await startApp(t, []);
  const scan = (parent, extra = {}) => ({
    timestamp: Date.now(),
    radios: { zigbee: true },
    anomalies: [],
    nodes: [
      { id: 'zigbee:hub', name: 'Hub', role: 'coordinator' },
      { id: 'zigbee:r1', name: 'R1', role: 'router' },
      { id: 'zigbee:r2', name: 'R2', role: 'router' },
      { id: 'zigbee:n', name: 'N', zone: 'Kök', role: 'endDevice' },
    ],
    edges: [
      { source: 'zigbee:r1', target: 'zigbee:hub', routeKnown: true },
      { source: 'zigbee:r2', target: 'zigbee:hub', routeKnown: true },
      { source: 'zigbee:n', target: parent, routeKnown: true },
    ],
    ...extra,
  });
  const sent = [];
  app.routeTrigger.trigger = async (tokens, state) => { sent.push([tokens, state]); };
  const realNow = Date.now;
  t.after(() => { Date.now = realNow; });
  app.config.set({ startupGraceMinutes: 0 });

  app.latest = scan('zigbee:r1');
  await app.announceRouteMoves(null);
  assert.deepStrictEqual(sent, [], 'no scan before');

  const before = app.latest;
  app.latest = scan('zigbee:r2');
  await app.announceRouteMoves(before);
  assert.deepStrictEqual(sent, [[{ node: 'N', zone: 'Kök', from: 'R1', to: 'R2' }, { nodeId: 'zigbee:n', important: false }]]);

  // The same node waits an hour.
  const again = scan('zigbee:r1');
  app.latest = again;
  await app.announceRouteMoves(scan('zigbee:r2'));
  assert.strictEqual(sent.length, 1);
  Date.now = () => realNow() + 61 * 60 * 1000;
  await app.announceRouteMoves(scan('zigbee:r2'));
  assert.strictEqual(sent.length, 2);

  // Nothing during a pause, and nothing for a healed node.
  Date.now = () => realNow() + 3 * 60 * 60 * 1000;
  app.homey.settings.set('pausedUntil', Date.now() + 60 * 1000);
  app.latest = scan('zigbee:r2');
  await app.announceRouteMoves(scan('zigbee:r1'));
  assert.strictEqual(sent.length, 2, 'paused');
  app.homey.settings.set('pausedUntil', 0);
  app.latest = scan('zigbee:r2', { healed: ['zigbee:n'] });
  await app.announceRouteMoves(scan('zigbee:r1'));
  assert.strictEqual(sent.length, 2, 'healed');
});

test('the flow cards pause the alarms, end the pause, mark a change and tell if the alarms are paused', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  const listeners = {};
  app.homey = fakeHomey([]);
  for (const name of ['getActionCard', 'getConditionCard']) {
    const make = app.homey.flow[name];
    app.homey.flow[name] = (id) => ({ ...make(id), registerRunListener: (run) => { listeners[id] = run; } });
  }
  await app.onInit();
  app.storage.dir = dir;
  const start = Date.now();
  t.mock.method(Date, 'now', () => start);

  assert.strictEqual(await listeners.alarms_paused(), false);
  assert.strictEqual(await listeners.pause_alarms({ hours: 2 }), true);
  assert.strictEqual(await listeners.alarms_paused(), true);
  assert.strictEqual(app.pauseStatus().until, start + 2 * 60 * 60 * 1000);

  // A shorter pause does not shorten a longer one, and the hours are kept between 1 and 24.
  await listeners.pause_alarms({ hours: 1 });
  assert.strictEqual(app.pauseStatus().until, start + 2 * 60 * 60 * 1000);
  await listeners.pause_alarms({ hours: 99 });
  assert.strictEqual(app.pauseStatus().until, start + 24 * 60 * 60 * 1000);

  await listeners.resume_alarms();
  assert.strictEqual(await listeners.alarms_paused(), false);
  assert.strictEqual(app.pauseStatus().until, null);

  await listeners.mark_change({ note: '  Moved the router  ' });
  await listeners.mark_change({ note: '   ' });
  assert.deepStrictEqual(app.marksStore.list().map((m) => m.note), ['Moved the router']);
});

test('a notice goes to the timeline and to the card, or only to the card when the timeline is off', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  notices.length = 0;
  await app.notice('daily', 'text one');
  assert.deepStrictEqual([sent, notices], [['notification'], [{ kind: 'daily', text: 'text one' }]]);
  app.config.set({ timeline: false });
  sent.length = 0;
  await app.notice('reminder', 'text two');
  assert.deepStrictEqual([sent, notices.at(-1)], [[], { kind: 'reminder', text: 'text two' }]);
  // A timeline that fails sends no card, so the retry does not send it twice.
  app.config.set({ timeline: true });
  app.homey.notifications.createNotification = async () => { throw new Error('down'); };
  const before = notices.length;
  await assert.rejects(app.notice('new', 'text three'));
  assert.strictEqual(notices.length, before);
});

test('the weekly report gives the report card with its tags, and the timeline only when it is on', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const DAY = 24 * 60 * 60 * 1000;
  const start = Date.now();
  app.config.set({ weeklyReport: false });
  await app.scanNow();
  t.mock.method(Date, 'now', () => start + 2 * DAY);
  await app.scanNow();
  sent.length = 0;
  reports.length = 0;
  assert.deepStrictEqual(await app.sendReport(), { sent: true });
  assert.strictEqual(sent.filter((x) => x === 'notification').length, 1);
  assert.deepStrictEqual(Object.keys(reports[0]).sort(), ['appeared', 'cleared', 'end', 'lowest', 'report', 'start']);
  assert.strictEqual(typeof reports[0].report, 'string');
  app.config.set({ timeline: false });
  sent.length = 0;
  await app.sendReport();
  assert.strictEqual(sent.filter((x) => x === 'notification').length, 0);
  assert.strictEqual(reports.length, 2);
});

test('both anomaly cards give the severity, the radio and a ready line', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  anomalies.length = 0;
  app.latest = { nodes: [{ id: 'zigbee:a', protocol: 'zigbee', zone: 'Kitchen' }] };
  await app.announce({
    appeared: [{ type: 'silent_node', nodeId: 'zigbee:a', nodeName: 'Lamp', severity: 'critical' }],
    recovered: [],
  });
  assert.strictEqual(anomalies.length, 2);
  for (const { tokens } of anomalies) {
    assert.deepStrictEqual(
      [tokens.severity, tokens.node, tokens.text],
      ['critical', 'Lamp', 'Lamp (notification.silent_node)'],
    );
  }
  assert.strictEqual(anomalies[0].tokens.radio, 'Zigbee');
});

test('a muted problem type still gives the flow cards', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  app.config.set({ mutedTypes: ['low_battery'] });
  app.latest = { nodes: [{ id: 'zigbee:a', protocol: 'zigbee' }] };
  anomalies.length = 0;
  await app.announce({ appeared: [{ type: 'low_battery', nodeId: 'zigbee:a', nodeName: 'Sensor', severity: 'warning' }], recovered: [] });
  assert.strictEqual(anomalies.length, 2);
});

test('the card "A battery was replaced" gives node, zone, radio and days', async (t) => {
  const app = await startApp(t, []);
  app.latest = { nodes: [
    { id: 'zigbee:a', name: 'Lock', zone: 'Hall', protocol: 'zigbee' },
    { id: 'zigbee:b', name: 'Ignored', zone: '', protocol: 'zigbee' },
  ] };
  app.config.setIgnored('zigbee:b', true);
  batteryCards.length = 0;
  await app.announceBatteries([
    { id: 'zigbee:a', followedDays: 240 }, { id: 'zigbee:b', followedDays: 5 }, { id: 'zigbee:gone', followedDays: 1 },
  ]);
  assert.deepStrictEqual(batteryCards, [{ node: 'Lock', zone: 'Hall', radio: 'Zigbee', days: 240 }]);
  await app.announceBatteries([{ id: 'zigbee:a', followedDays: null }]);
  assert.strictEqual(batteryCards.at(-1).days, 0);
});

test('the condition "battery below" compares the level of the chosen node', async (t) => {
  const app = await startApp(t, []);
  app.latest = { nodes: [
    { id: 'zigbee:a', battery: { level: 35 } }, { id: 'zigbee:b', battery: null }, { id: 'zigbee:c', battery: { level: 80 } },
  ] };
  const below = listeners.battery_below;
  assert.deepStrictEqual(
    [await below({ node: { id: 'zigbee:a' }, threshold: 40 }), await below({ node: { id: 'zigbee:a' }, threshold: 35 }),
      await below({ node: { id: 'zigbee:b' }, threshold: 40 }), await below({ node: { id: 'zigbee:c' }, threshold: 40 }),
      await below({ node: { id: 'zigbee:none' }, threshold: 40 })],
    [true, false, false, false, false],
  );
});

test('a change of firmware gives one mark for one node and one mark with a count for several', async (t) => {
  const app = await startApp(t, []);
  const marks = () => app.marksStore.listAuto().filter((m) => m.kind.startsWith('firmware'));
  const node = (id, firmware) => ({ id, name: id, firmware });
  const before = { nodes: [node('a', '1.0'), node('b', '1.0'), node('c', null), node('d', '2.0')] };
  app.latest = { timestamp: Date.now(), nodes: [node('a', '1.1'), node('b', '1.0'), node('c', '3.0'), node('d', '2.0')] };
  await app.markFirmware(before);
  assert.deepStrictEqual(marks().map(({ kind, node: n, from, to }) => ({ kind, n, from, to })), [{ kind: 'firmware', n: 'a', from: '1.0', to: '1.1' }]);
  app.latest = { timestamp: Date.now() + 1000, nodes: [node('a', '1.2'), node('b', '1.1'), node('c', '3.0'), node('d', '2.0')] };
  await app.markFirmware({ nodes: [node('a', '1.1'), node('b', '1.0'), node('c', '3.0'), node('d', '2.0')] });
  assert.deepStrictEqual(marks()[0], { at: app.latest.timestamp, kind: 'firmware_many', count: 2 });
  await app.markFirmware(null);
  assert.strictEqual(marks().length, 2);
});

test('rescore applies a new ignore setting to the latest scan without a new scan', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey([]);
  await app.onInit();
  app.storage.dir = dir;
  app.latest = null;

  const scanned = await app.scanNow();
  const problem = scanned.anomalies.find((a) => !a.ignored);
  assert.ok(problem, 'the test data has a problem');
  const before = (await app.storage.list()).length;
  app.config.setIgnored(problem.nodeId, true);
  const again = await app.rescore();
  assert.strictEqual(again.timestamp, scanned.timestamp);
  assert.strictEqual((await app.storage.list()).length, before);
  assert.strictEqual(again.anomalies.find((a) => a.nodeId === problem.nodeId && a.type === problem.type).ignored, true);
  assert.ok(again.metrics.anomalies < scanned.metrics.anomalies);
  assert.strictEqual(app.latest, again);
  assert.deepStrictEqual(app.errors, []);
});

test('an error in the log of Homey never holds the key', async () => {
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey([]);
  const key = 'user-id:session:secret-value';
  app.homey.settings.set('routesToken', key);
  await app.onInit();
  const logged = [];
  app.error = (...args) => logged.push(args);
  app.fail('Failed:', new Error(`bad ${key}`));
  assert.strictEqual(logged.length, 1);
  assert.ok(logged[0][1].includes('bad ***'));
  assert.ok(!JSON.stringify(logged).includes(key));
});

test('the problems before and after a mark are read from the stored scans once', async (t) => {
  const app = await startApp(t, []);
  const base = Date.now() - 4 * 60 * 60 * 1000;
  const scan = (at) => ({ timestamp: at, nodes: [], edges: [], anomalies: [], radios: { zigbee: true, zwave: true }, metrics: { score: 90, anomalies: 0 } });
  for (const at of [base, base + 15 * 60 * 1000, base + 30 * 60 * 1000]) await app.storage.save(scan(at));
  app.marksStore.add('moved a lamp', base + 20 * 60 * 1000);
  const load = app.storage.load.bind(app.storage);
  let reads = 0;
  app.storage.load = async (at) => { reads += 1; return load(at); };
  const first = await app.marks();
  const afterFirst = reads;
  const second = await app.marks();
  assert.ok(afterFirst > 0);
  assert.strictEqual(reads, afterFirst);
  assert.deepStrictEqual(second, first);
  assert.deepStrictEqual(first.find((m) => m.note === 'moved a lamp').problems, { appeared: [], cleared: [] });
});

test('each problem card gets exactly the tags it declares, from a scan and from a test alarm', async (t) => {
  const app = await startApp(t, []);
  const sent = {};
  const cards = {
    anomaly_detected: 'anomalyTrigger',
    anomaly_of_type: 'typedTrigger',
    node_recovered: 'recoveredTrigger',
    problem_solved: 'solvedTrigger',
  };
  for (const [card, field] of Object.entries(cards)) {
    app[field].trigger = async (tokens) => { sent[card] = Object.keys(tokens).sort(); };
  }
  const declared = (card) => require(`../.homeycompose/flow/triggers/${card}.json`).tokens.map((x) => x.name).sort();
  const node = {
    id: 'zigbee:a', protocol: 'zigbee', name: 'Lamp', zone: 'Hall',
  };
  app.latest = { nodes: [node] };
  await app.announce({
    appeared: [{ type: 'silent_node', nodeId: node.id, nodeName: node.name }],
    recovered: [node],
    solved: [{ type: 'silent_node', node }],
  });
  for (const card of Object.keys(cards)) assert.deepStrictEqual(sent[card], declared(card), card);

  delete sent.anomaly_detected;
  delete sent.anomaly_of_type;
  await app.testAlarm('silent_node', 1000);
  for (const card of ['anomaly_detected', 'anomaly_of_type']) assert.deepStrictEqual(sent[card], declared(card), card);
});

test('the pause of a node ends by itself or on request, and its waiting notices are kept', async (t) => {
  const app = await startApp(t, []);
  assert.throws(() => app.setNodePause('zigbee:a', 5));
  assert.throws(() => app.setNodePause('', 1));
  assert.deepStrictEqual(Object.keys(app.setNodePause('zigbee:a', 1)), ['zigbee:a']);
  const waiting = { type: 'silent_node', nodeId: 'zigbee:a', nodeName: 'A' };
  const other = { type: 'silent_node', nodeId: 'zigbee:b', nodeName: 'B' };
  app.hold({ problems: [waiting, other] });
  let seen;
  await app.keepPaused('problems', async () => {
    seen = app.held().problems;
    app.hold({ problems: [] });
  });
  assert.deepStrictEqual(seen, [other]);
  assert.deepStrictEqual(app.held().problems, [waiting]);
  assert.deepStrictEqual(app.setNodePause('zigbee:a', 0), {});
  app.homey.settings.set('pausedNodes', { 'zigbee:a': Date.now() - 1 });
  assert.deepStrictEqual(app.pausedNodes(), {});
});

test('choices made at the same time, and during a scan, all reach the latest scan', async (t) => {
  const app = await startApp(t, []);
  await app.scanNow();
  const redetect = app.service.redetect.bind(app.service);
  let calls = 0;
  app.service.redetect = async (snapshot) => {
    calls += 1;
    const next = await redetect(snapshot);
    // A scan comes in while the first look runs.
    if (calls === 1) app.latest = { ...app.latest };
    return next;
  };
  await Promise.all([
    app.chooseForNode('ignored', 'setIgnored', 'zigbee:a', true),
    app.chooseForNode('ignored', 'setIgnored', 'zigbee:b', true),
  ]);
  assert.strictEqual(calls, 3, 'the first look is done again');
  assert.deepStrictEqual(app.config.get().ignored, ['zigbee:a', 'zigbee:b']);
  await app.chooseForNode('ignored', 'setIgnored', 'zigbee:a', true);
  assert.strictEqual(calls, 3, 'nothing to do when the choice already holds');
});

test('a flow can end the pause of a node but not shorten it', async (t) => {
  const app = await startApp(t, []);
  app.pauseNodeFromFlow('zigbee:a', 168);
  const long = app.pausedNodes()['zigbee:a'];
  app.pauseNodeFromFlow('zigbee:a', 1);
  assert.strictEqual(app.pausedNodes()['zigbee:a'], long);
  app.pauseNodeFromFlow('zigbee:a', 0);
  assert.deepStrictEqual(app.pausedNodes(), {});
});

test('the report card sends nothing right after a report, also from a flow on that report', async (t) => {
  const app = await startApp(t, []);
  let listener;
  app.homey.flow.getActionCard = () => ({
    registerArgumentAutocompleteListener() {},
    registerRunListener(fn) { listener = fn; }, // the report card is registered last
  });
  app.registerChoiceCards();
  let sends = 0;
  app.sendReport = async () => {
    app.lastReport = Date.now();
    sends += 1;
    await listener({}); // the flow "the weekly report is ready" runs the card again
    return { sent: true };
  };
  await listener({});
  assert.strictEqual(sends, 1);
});

test('choices move only from a node that is gone to one in the mesh', async (t) => {
  const app = await startApp(t, []);
  app.latest = {
    timestamp: Date.now(), radios: { zigbee: true, zwave: false }, nodes: [{ id: 'zigbee:new', name: 'New' }], edges: [], anomalies: [],
  };
  app.rescore = async () => app.latest;
  app.config.setNote('zigbee:old', 'behind the sofa');
  app.config.setNote('zwave:4', 'unread radio');
  assert.deepStrictEqual((await app.goneChoices()).map((g) => g.id), ['zigbee:old']);
  await assert.rejects(app.moveChoices('zwave:4', 'zigbee:new'));
  await assert.rejects(app.moveChoices('zigbee:old', 'zigbee:missing'));
  const { moved } = await app.moveChoices('zigbee:old', 'zigbee:new');
  assert.deepStrictEqual(moved, ['nodeNotes']);
});

test('a changed limit is noticed once, so it does not solve a problem', async (t) => {
  const app = await startApp(t, []);
  app.limitsChanged();
  assert.strictEqual(app.limitsChanged(), false);
  app.config.set({ batteryPercent: 10 });
  assert.strictEqual(app.limitsChanged(), true);
  assert.strictEqual(app.limitsChanged(), false);
});

test('after a report that could not be sent, the card tries again', async (t) => {
  const app = await startApp(t, []);
  let listener;
  app.homey.flow.getActionCard = () => ({
    registerArgumentAutocompleteListener() {},
    registerRunListener(fn) { listener = fn; }, // the report card is registered last
  });
  app.registerChoiceCards();
  let tries = 0;
  app.sendReport = async () => {
    app.lastReport = Date.now();
    tries += 1;
    return { sent: false };
  };
  await assert.rejects(listener({}));
  await assert.rejects(listener({}));
  assert.strictEqual(tries, 2);
});

test('a zone that answers again is told once, after quiet hours and also when the first send fails', async (t) => {
  const sent = [];
  const app = await startApp(t, sent);
  const excerpts = [];
  let fail = false;
  app.homey.notifications.createNotification = async ({ excerpt }) => {
    if (fail) throw new Error('no');
    excerpts.push(excerpt);
  };
  app.inStartupGuard = () => false;
  app.latest = { radios: { zigbee: true }, nodes: [{ id: 'zigbee:a', lastSeen: 2000 }], anomalies: [] };
  // The record is in the settings, so it is there after a restart too.
  app.homey.settings.set('silentZones', { Garage: { since: Date.now() - 3600000, members: [{ nodeId: 'zigbee:a', seen: 1000 }] } });
  app.quiet = () => true;
  await app.announceZoneReturns({});
  assert.deepStrictEqual(excerpts, [], 'quiet hours');
  app.quiet = () => false;
  fail = true;
  await assert.rejects(app.announceZoneReturns({}));
  fail = false;
  await app.announceZoneReturns({});
  await app.announceZoneReturns({});
  assert.deepStrictEqual(excerpts, ['notification.zoneBack'], 'once');
});

test('a new install has nothing new to read, and closing the box is remembered', async (t) => {
  const app = await startApp(t, []);
  app.homey.manifest = { version: '0.3.12' };
  assert.deepStrictEqual(app.whatsNew().entries.map((e) => e.version), ['0.3.12'], 'an earlier user');
  app.seeWhatsNew();
  assert.deepStrictEqual(app.whatsNew().entries, []);
});

test('the monthly summary is off until turned on, and is sent once when the month ends', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = new MeshAnalyzerApp();
  app.errors = [];
  app.homey = fakeHomey([]);
  const notices = [];
  app.homey.notifications.createNotification = async ({ excerpt }) => { notices.push(excerpt); };
  await app.onInit();
  app.storage.dir = dir;
  const scan = (at) => ({
    timestamp: Date.parse(at), radios: { zigbee: true }, nodes: [{ id: 'zigbee:1', protocol: 'zigbee', name: 'Lamp' }], anomalies: [],
  });

  await app.updateMonth(scan('2026-12-31T12:00:00Z'));
  assert.deepStrictEqual(await app.month(), { enabled: false, current: null, previous: null });

  app.config.set({ monthlyReport: true });
  await app.storage.recordHealth({ timestamp: Date.parse('2026-12-31T12:00:00Z'), metrics: { score: 90 } });
  await app.updateMonth(scan('2026-12-31T12:00:00Z'));
  assert.strictEqual(notices.length, 0);
  await app.updateMonth(scan('2027-01-01T12:00:00Z'));
  await app.updateMonth(scan('2027-01-01T12:15:00Z'));
  assert.strictEqual(notices.length, 1);
  assert.strictEqual((await app.month()).previous.month, '2026-12');
});

test('a zone pause covers its nodes without being saved on them', () => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  const snapshot = {
    nodes: [
      { id: 'zigbee:1', zone: 'Garage' }, { id: 'zigbee:2', zone: 'Hall' }, { id: 'zigbee:3', zone: null },
    ],
  };
  app.setZonePause('Garage', 1);
  assert.deepStrictEqual(Object.keys(app.pausedNodes(snapshot)), ['zigbee:1']);
  assert.deepStrictEqual(app.pausedNodes(), {}, 'no scan yet: nothing to expand');
  app.latest = snapshot;
  app.setNodePause('zigbee:2', 24);
  assert.deepStrictEqual(Object.keys(app.ownPauses()), ['zigbee:2']);
  app.setZonePause('Garage', 0);
  assert.deepStrictEqual(Object.keys(app.pausedNodes()), ['zigbee:2']);
  assert.throws(() => app.setZonePause('', 1));
  assert.throws(() => app.setZonePause('Hall', 5));
});

test('a problem is acknowledged only when it is there, and it can be undone', () => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  app.latest = {
    timestamp: 5, nodes: [{ id: 'zigbee:1', name: 'Lamp' }], anomalies: [{ type: 'low_battery', nodeId: 'zigbee:1', nodeName: 'Lamp' }],
  };
  assert.throws(() => app.setAck('zigbee:1', 'silent_node', true));
  assert.deepStrictEqual(app.setAck('zigbee:1', 'low_battery', true), ['low_battery|zigbee:1']);
  assert.deepStrictEqual(app.setAck('zigbee:1', 'low_battery', false), []);
});

test('the notice about a silent router names the nodes that go through it', () => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  app.homey.__ = (key, tokens) => (key === 'notification.via' ? `${tokens.problem}, ${tokens.count}: ${tokens.list}` : 'silent');
  app.latest = { nodes: [1, 2, 3, 4, 5].map((i) => ({ id: `n${i}`, name: `N${i}` })) };
  const behind = new Map([['n1', ['n2', 'n3', 'n4', 'n5']]]);
  assert.strictEqual(app.problemText({ type: 'silent_node', nodeId: 'n1', nodeName: 'N1' }, behind), 'N1 (silent, 4: N2, N3, N4, …)');
  assert.strictEqual(app.problemText({ type: 'silent_node', nodeId: 'n2', nodeName: 'N2' }, behind), 'N2 (silent)');
  assert.strictEqual(app.problemText({ type: 'low_battery', nodeId: 'n1', nodeName: 'N1' }, behind), 'N1 (silent)');
});

test('the notice that an outage is over waits for quiet hours and is sent once', async (t) => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  await app.onInit();
  const sent = [];
  app.notice = async (kind) => sent.push(kind);
  app.inStartupGuard = () => false;
  const start = Date.parse('2026-01-12T00:00:00Z');
  t.mock.method(Date, 'now', () => start + 3 * 60 * 60 * 1000);
  app.homey.settings.set('silentOutages', {
    [start]: { since: start, members: [{ nodeId: 'zigbee:1', seen: start }, { nodeId: 'zigbee:2', seen: start }] },
  });
  const node = (id, lastSeen) => ({ id, lastSeen });
  app.latest = { radios: { zigbee: true }, anomalies: [], nodes: [node('zigbee:1', start + 5), node('zigbee:2', start)] };
  await app.announceOutageReturns({});
  assert.deepStrictEqual(sent, [], 'one node has not been heard');
  app.latest.nodes[1] = node('zigbee:2', start + 5);
  app.quiet = () => true;
  await app.announceOutageReturns({});
  assert.deepStrictEqual(sent, []);
  app.quiet = () => false;
  await app.announceOutageReturns({});
  await app.announceOutageReturns({});
  assert.deepStrictEqual(sent, ['outage_back']);
});

test('a tick on the to-do list stays while the problem is known', async () => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  await app.onInit();
  app.storage.batteryForecasts = async () => ({ 'zigbee:2': 5 });
  app.storage.batteryChanges = async () => ({});
  app.latest = {
    devicesKnown: true,
    nodes: [{ id: 'zigbee:1', name: 'Lamp' }, { id: 'zigbee:2', name: 'Sensor', battery: { level: 60, types: ['CR2032'] } }],
    anomalies: [{ type: 'silent_node', nodeId: 'zigbee:1' }],
  };
  assert.deepStrictEqual((await app.todo()).map((r) => r.key), ['silent_node|zigbee:1', 'battery|zigbee:2']);
  await app.setTodo('silent_node|zigbee:1', true);
  await assert.rejects(app.setTodo('silent_node|zigbee:9', true));
  await app.pruneTodo({ 'silent_node|zigbee:1': {} });
  assert.strictEqual((await app.todo())[0].done, true);
  await app.pruneTodo({});
  assert.strictEqual((await app.todo())[0].done, false);
});

test('the widget pause does not shorten a longer pause', () => {
  const app = new MeshAnalyzerApp();
  app.homey = fakeHomey([]);
  const { until } = app.setPause(1440);
  assert.strictEqual(app.pauseForHours(1).until, until);
});
