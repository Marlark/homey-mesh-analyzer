'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { addScore, view, clean } = require('../lib/longHealth');
const StorageManager = require('../lib/engine/StorageManager');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const T0 = Math.floor(1_700_000_000_000 / HOUR) * HOUR;

test('scans in the same hour become one point with the average and the lowest score', () => {
  let list = [];
  for (const [minutes, score] of [[0, 100], [15, 80], [30, 90], [75, 70]]) list = addScore(list, T0 + minutes * 60 * 1000, score);
  assert.deepStrictEqual(view(list), [[T0, 90, 80], [T0 + HOUR, 70, 70]]);
  assert.strictEqual(addScore(list, T0, null), list, 'no number: no change');
  assert.strictEqual(addScore(list, NaN, 50), list);
});

test('points older than 90 days are dropped and a late scan finds its hour', () => {
  let list = addScore([], T0, 50);
  list = addScore(list, T0 + 91 * DAY, 60);
  assert.deepStrictEqual(list.map((p) => p[0]), [T0 + 91 * DAY]);
  list = addScore(list, T0 + 91 * DAY + 2 * HOUR, 70);
  list = addScore(list, T0 + 91 * DAY + HOUR, 80);
  assert.deepStrictEqual(list.map((p) => p[0]), [T0 + 91 * DAY, T0 + 91 * DAY + HOUR, T0 + 91 * DAY + 2 * HOUR]);
});

test('a saved list that is not valid is read as empty', () => {
  assert.deepStrictEqual(clean('x'), []);
  assert.deepStrictEqual(clean([[1, 2, 3, 4], [1, 2], ['a', 1, 1, 1], [1, 5, 0, 5]]), [[1, 2, 3, 4]]);
});

test('the storage keeps the health per hour, starts from the stored scans, and survives a restart', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'long-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storage = new StorageManager({ dir });
  const snapshot = (timestamp, score) => ({
    timestamp, radios: { zigbee: true }, nodes: [], edges: [], anomalies: [], metrics: { score, anomalies: 0 },
  });
  // Two scans were stored before the list existed.
  await storage.save(snapshot(T0, 90));
  await storage.save(snapshot(T0 + 15 * 60 * 1000, 80));
  await storage.recordHealth(snapshot(T0 + 30 * 60 * 1000, 70));
  await storage.recordHealth({ ...snapshot(T0 + 45 * 60 * 1000, null) }); // no score: nothing
  assert.deepStrictEqual((await storage.longHealth()).hours, [[T0, 80, 70]]);
  const again = new StorageManager({ dir });
  assert.deepStrictEqual((await again.longHealth()).hours, [[T0, 80, 70]]);
  const empty = new StorageManager({ dir: path.join(dir, 'none') });
  assert.deepStrictEqual((await empty.longHealth()).hours, []);
});

test('the page turns hours into days and finds the change between the first and the last week', async () => {
  const { dailyHealth, trendOf } = await import('../web-ui/src/longHealth.js');
  const day = (n, hour) => new Date(2026, 0, 1 + n, hour).getTime();
  const days = dailyHealth([[day(0, 1), 100, 90], [day(0, 5), 80, 60], [day(1, 3), 70, 70]]);
  assert.deepStrictEqual(days.map((d) => [d.average, d.lowest]), [[90, 60], [70, 70]]);
  assert.strictEqual(trendOf(days), null, 'too few days');
  const many = dailyHealth(Array.from({ length: 20 }, (_, n) => [day(n, 12), n < 7 ? 95 : 80, 70]));
  assert.deepStrictEqual(trendOf(many), { before: 95, now: 80 });
});
