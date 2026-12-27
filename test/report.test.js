'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const StorageManager = require('../lib/engine/StorageManager');
const { matchesType } = require('../lib/flow');
const { localTime, isReportDue, healthSummary } = require('../lib/report');

const HOUR = 60 * 60 * 1000;
const ZONE = 'Europe/Stockholm';

test('a battery node may be silent for longer than a mains node', () => {
  const now = Date.now();
  const node = (id, sleepy, hours) => ({
    id, name: id, protocol: 'zigbee', role: 'endDevice', sleepy, lastSeen: now - hours * HOUR,
  });
  const nodes = [node('mains', false, 30), node('battery', true, 30), node('dead', true, 80)];
  const found = new AnomalyDetector().detect({ timestamp: now, nodes, edges: [] });
  assert.deepStrictEqual(found.map((a) => a.nodeId), ['mains', 'dead']);
});

test('the typed flow card runs only for the chosen type', async () => {
  assert.strictEqual(await matchesType({ type: 'silent_node' }, { type: 'silent_node' }), true);
  assert.strictEqual(await matchesType({ type: 'silent_node' }, { type: 'tx_failure' }), false);
});

test('ISO weeks follow the local time zone', () => {
  // Sunday 23:30 UTC is already Monday in Stockholm.
  const local = localTime(Date.parse('2026-12-20T23:30:00Z'), ZONE);
  assert.deepStrictEqual(local, { weekday: 1, hour: 0, date: '2026-12-21', week: '2026-W52' });
  assert.strictEqual(localTime(Date.parse('2027-01-02T12:00:00Z'), ZONE).week, '2026-W53');
});

test('the report is due once, from Monday morning', () => {
  const due = (iso, last) => isReportDue(Date.parse(iso), last, ZONE);
  assert.strictEqual(due('2026-12-21T06:00:00Z', '2026-W51'), false); // Monday 07:00
  assert.strictEqual(due('2026-12-21T07:30:00Z', '2026-W51'), true);
  assert.strictEqual(due('2026-12-23T03:00:00Z', '2026-W51'), true);
  assert.strictEqual(due('2026-12-23T03:00:00Z', '2026-W52'), false);
  assert.strictEqual(due('2026-12-23T03:00:00Z', undefined), false);
});

test('health summary skips scans without a score', () => {
  const points = [{ timestamp: 1, score: null }, { timestamp: 2, score: 90 }, { timestamp: 3, score: 70 }, { timestamp: 4, score: 80 }];
  assert.deepStrictEqual(healthSummary(points), {
    since: 1, start: 90, end: 80, lowest: 70,
  });
});

test('the series reads each stored snapshot only once', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const now = Date.now();
  await new StorageManager({ dir }).save({ timestamp: now - HOUR, metrics: { score: 90, anomalies: 1 } });
  const storage = new StorageManager({ dir });
  let reads = 0;
  const load = storage.load.bind(storage);
  storage.load = (ts) => {
    reads++;
    return load(ts);
  };
  await storage.save({ timestamp: now, metrics: { score: 80, anomalies: 2 } });
  await storage.series(0);
  const points = await storage.series(0);
  assert.deepStrictEqual(points.map((p) => p.score), [90, 80]);
  assert.strictEqual(reads, 1);
});

test('the health line breaks at gaps and missing scores', async () => {
  const { lineSegments, MAX_GAP_MS } = await import('../web-ui/src/series.js');
  const point = (timestamp, score = 80) => ({ timestamp, score });
  const segments = lineSegments([point(0), point(1), point(2 + MAX_GAP_MS), point(3 + MAX_GAP_MS, null), point(4 + MAX_GAP_MS)]);
  assert.deepStrictEqual(segments.map((s) => s.length), [2, 1, 1]);
});

test('the server never imports files that are left out of the app', async () => {
  const files = ['app.js', 'api.js', 'widgets/mesh-health/api.js', 'lib/MeshService.js', 'lib/RouteAccess.js', 'lib/Pinger.js'];
  for (const file of files) {
    const source = await fs.readFile(path.join(__dirname, '..', file), 'utf8');
    assert.doesNotMatch(source, /(require|import)\(['"][^'"]*(web-ui|test)\//, file);
  }
});

test('placement suggests zones with weak nodes, not gone or ignored ones', async () => {
  const { placementSuggestions } = await import('../web-ui/src/placement.js');
  const node = (id, zone, extra = {}) => ({
    id, name: id, zone, protocol: 'zigbee', role: 'endDevice', sleepy: true, ...extra,
  });
  const edge = (source, target) => ({ source, target, routeKnown: true });
  const problem = (type, nodeId, extra = {}) => ({
    type, nodeId, details: {}, ...extra,
  });
  const nodes = [
    node('c', null, { role: 'coordinator' }), node('r', 'Hall', { sleepy: false }), node('s', 'Hall'),
    node('far', 'Attic'), node('weak', 'Attic'), node('gone', 'Cellar'), node('gone2', 'Cellar'),
    node('off', 'Shed'),
  ];
  const result = placementSuggestions({
    nodes,
    edges: [edge('r', 'c'), edge('s', 'r'), edge('far', 's')],
    anomalies: [
      problem('tx_failure', 'weak'),
      problem('silent_node', 'gone', { details: { hoursSilent: 7000 } }),
      problem('silent_node', 'gone2', { details: { hoursSilent: 7000 } }),
      problem('tx_failure', 'off', { ignored: true }),
    ],
  });
  assert.deepStrictEqual(result.map((z) => [z.zone, z.score, z.mains]), [['Attic', 3, 0]]);
  assert.deepStrictEqual(result[0].reasons.map((r) => r.key), ['longRoute', 'tx_failure']);
});
