'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const {
  recordLevels, daysLeft, forecasts, addReplacements, latestReplacements,
} = require('../lib/batteryHistory');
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

test('a rise of more than 10 points is noted as a battery change', () => {
  const fall = Array.from({ length: 21 }, (_, d) => scan(d, 80 - d));
  const last = recordLevels(record(fall), scan(21, 100));
  assert.deepStrictEqual(last.replaced, [{ id: 'zigbee:a', at: START + 21 * DAY, followedDays: 20 }]);
  // A small rise, a first reading and a short follow time do not give a lifetime.
  assert.deepStrictEqual(recordLevels(record([scan(0, 40)]), scan(1, 50)).replaced, []);
  assert.deepStrictEqual(recordLevels({}, scan(0, 90)).replaced, []);
  assert.strictEqual(recordLevels(record([scan(0, 10)]), scan(2, 100)).replaced[0].followedDays, null);
});

test('only the later changes of a node say the old battery was followed whole', () => {
  const event = (day, followedDays) => [{ id: 'zigbee:a', at: START + day * DAY, followedDays }];
  const first = addReplacements({}, event(20, 20));
  assert.strictEqual(latestReplacements(first.saved)['zigbee:a'].whole, false);
  const second = addReplacements(first.saved, event(420, 180)); // the levels reach back 180 days only
  assert.deepStrictEqual(latestReplacements(second.saved)['zigbee:a'], { at: START + 420 * DAY, followedDays: 400, whole: true });
  assert.strictEqual(addReplacements(second.saved, []).changed, false);
  let saved = {};
  for (let i = 0; i < 8; i += 1) saved = addReplacements(saved, event(i * 100, 90)).saved;
  assert.strictEqual(saved['zigbee:a'].length, 5);
});

test('a battery change is kept after a restart and the forecast starts again', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storage = new StorageManager({ dir });
  for (let day = 0; day <= 20; day += 1) await storage.recordBatteries(scan(day, 80 - day));
  assert.deepStrictEqual(await storage.recordBatteries(scan(21, 100)), [{ id: 'zigbee:a', followedDays: 20 }]);
  assert.deepStrictEqual(await storage.recordBatteries(scan(22, 99)), []);
  const again = new StorageManager({ dir });
  assert.deepStrictEqual(await again.batteryChanges(), { 'zigbee:a': { at: START + 21 * DAY, followedDays: 20, whole: false } });
  assert.deepStrictEqual(await again.batteryForecasts(), {}); // the new battery has no history yet
});

test('a battery that lasted over 180 days is counted from the earlier change', () => {
  // New batteries on day 0 and day 400. The level falls 0.2 points a day.
  let history = {};
  let saved = {};
  const scans = [scan(-1, 5), ...Array.from({ length: 401 }, (_, day) => scan(day, day === 400 ? 100 : Math.round(100 - day * 0.2)))];
  for (const s of scans) {
    const result = recordLevels(history, s);
    history = result.history;
    saved = addReplacements(saved, result.replaced).saved;
  }
  assert.strictEqual(saved['zigbee:a'].length, 2);
  assert.deepStrictEqual(latestReplacements(saved)['zigbee:a'], { at: START + 400 * DAY, followedDays: 400, whole: true });
});

test('a rise of 11 to 30 points restarts the forecast but is not shown as a change', () => {
  const result = recordLevels(record([scan(0, 40), scan(20, 30)]), scan(21, 55));
  assert.deepStrictEqual(result.replaced, []);
  assert.strictEqual(result.history['zigbee:a'].length, 1);
});

test('the words for a battery change', async () => {
  const { default: replacedText } = await import('../web-ui/src/replaced.js');
  const t = (key, args) => `${key} ${args.days ?? ''}`.trim();
  const at = START;
  assert.strictEqual(replacedText(undefined, t), null);
  assert.strictEqual(replacedText({ at, followedDays: 400, whole: true }, t), 'ui.replaced.whole 400');
  assert.strictEqual(replacedText({ at, followedDays: 40, whole: false }, t), 'ui.replaced.partial 40');
  assert.strictEqual(replacedText({ at, followedDays: null, whole: true }, t), 'ui.replaced.unknown');
});
