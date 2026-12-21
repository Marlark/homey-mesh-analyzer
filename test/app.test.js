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
    trigger: async () => sent.push(id),
  });
  return {
    settings: { get: (k) => data.get(k), set: (k, v) => data.set(k, v), unset: (k) => data.delete(k) },
    flow: { getTriggerCard: card, getConditionCard: card },
    notifications: { createNotification: async () => sent.push('notification') },
    clock: { getTimezone: () => 'Europe/Stockholm' },
    i18n: { getLanguage: () => 'sv' },
    api: { getLocalUrl: async () => 'http://homey', realtime: async () => {} },
    dashboards: { getWidget: () => ({ registerSettingAutocompleteListener: () => {} }) },
    __: (key) => key,
    emit: () => {},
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
