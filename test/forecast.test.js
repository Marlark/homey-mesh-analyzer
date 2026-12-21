'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { recordLevels, daysLeft, forecasts } = require('../lib/batteryHistory');
const StorageManager = require('../lib/engine/StorageManager');

const DAY = 24 * 60 * 60 * 1000;
const START = 100 * DAY;

const scan = (day, level, extra = {}) => ({
  timestamp: START + day * DAY,
  nodes: [{ id: 'zigbee:a', battery: { level, alarm: false }, unreachable: false }],
  anomalies: [],
  ...extra,
});
const record = (scans) => scans.reduce((history, s) => recordLevels(history, s).history, {});

test('one level per node and day, and silent nodes are left out', () => {
  const history = record([
    scan(0, 80), scan(0.5, 79), scan(1, 79),
    scan(2, 79, { anomalies: [{ type: 'silent_node', nodeId: 'zigbee:a' }] }),
  ]);
  assert.deepStrictEqual(history['zigbee:a'].map(([, level]) => level), [79, 79]);
  assert.strictEqual(recordLevels(history, scan(1.1, 79)).changed, false);
});

test('a new battery starts the series again, a small rise does not', () => {
  assert.strictEqual(record([scan(0, 40), scan(1, 45)])['zigbee:a'].length, 2);
  assert.strictEqual(record([scan(0, 10), scan(1, 100)])['zigbee:a'].length, 1);
});

test('levels older than 180 days are dropped', () => {
  assert.strictEqual(record([scan(0, 90), scan(200, 80)])['zigbee:a'].length, 1);
});

test('the forecast needs 14 days and a fall of 5 points', () => {
  const series = (days, perDay) => Array.from({ length: days + 1 }, (_, d) => [START + d * DAY, 80 - d * perDay]);
  assert.strictEqual(daysLeft(series(10, 2)), null); // too short
  assert.strictEqual(daysLeft(series(20, 0.1)), null); // too flat
  assert.strictEqual(daysLeft(series(20, -1)), null); // rising
  assert.strictEqual(daysLeft(series(20, 1)), 60);
  assert.deepStrictEqual(forecasts({ a: series(20, 1), b: series(3, 1) }), { a: 60 });
});

test('the levels are kept after a restart', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storage = new StorageManager({ dir });
  for (let day = 0; day <= 20; day += 1) await storage.recordBatteries(scan(day, 80 - day));
  assert.deepStrictEqual(await new StorageManager({ dir }).batteryForecasts(), { 'zigbee:a': 60 });
  assert.deepStrictEqual(await storage.list(), []); // not seen as a scan
});

test('the words for the time left', async () => {
  const { default: forecastText } = await import('../web-ui/src/forecast.js');
  const t = (key, args) => (args ? `${key} ${args.count}` : key);
  assert.deepStrictEqual(
    [null, 3, 42, 100, 900].map((days) => forecastText(days, t)),
    [null, 'ui.forecast.soon', 'ui.forecast.weeks 6', 'ui.forecast.months 3', 'ui.forecast.year'],
  );
});
