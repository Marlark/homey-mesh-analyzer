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

const cleared = [];
function fakeHomey(sent) {
  const data = new Map();
  const card = (id) => ({
    registerRunListener: () => {},
    registerArgumentAutocompleteListener: () => {},
    trigger: async () => sent.push(id),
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

test('a problem that stays for days gives one reminder notification and no flow card', async (t) => {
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
