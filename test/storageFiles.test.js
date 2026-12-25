'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const StorageManager = require('../lib/engine/StorageManager');

const snap = (timestamp) => ({ timestamp, nodes: [], edges: [], anomalies: [], metrics: { score: 90, anomalies: 0 } });
const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));

test('a snapshot is saved gzipped and read back', async () => {
  const dir = await tempDir();
  await new StorageManager({ dir }).save(snap(1000));
  assert.deepStrictEqual(await fs.readdir(dir), ['snapshot-1000.json.gz']);
  assert.strictEqual((await new StorageManager({ dir }).load(1000)).timestamp, 1000);
});

test('an older plain snapshot is still listed and read', async () => {
  const dir = await tempDir();
  await fs.writeFile(path.join(dir, 'snapshot-500.json'), JSON.stringify(snap(500)));
  const storage = new StorageManager({ dir });
  await storage.save(snap(1000));
  assert.deepStrictEqual(await new StorageManager({ dir }).list(), [500, 1000]);
  assert.strictEqual((await new StorageManager({ dir }).load(500)).timestamp, 500);
  assert.deepStrictEqual((await new StorageManager({ dir }).series(0)).map((p) => p.timestamp), [500, 1000]);
});

test('prune removes both kinds of file and the cached time', async () => {
  const dir = await tempDir();
  await fs.writeFile(path.join(dir, 'snapshot-500.json'), JSON.stringify(snap(500)));
  const storage = new StorageManager({ dir, retentionMs: 100 });
  await storage.save(snap(1000));
  assert.strictEqual(await storage.prune(1100), 1);
  assert.deepStrictEqual(await fs.readdir(dir), ['snapshot-1000.json.gz']);
  assert.deepStrictEqual(await storage.list(), [1000]);
});

test('more snapshots than one batch are all cached', async () => {
  const dir = await tempDir();
  const writer = new StorageManager({ dir });
  for (let i = 1; i <= 20; i += 1) await writer.save(snap(i * 1000));
  const points = await new StorageManager({ dir }).series(0);
  assert.strictEqual(points.length, 20);
});

test('calls at the same time read each stored scan once', async () => {
  const dir = await tempDir();
  const storage = new StorageManager({ dir });
  for (const t of [1000, 2000, 3000]) await storage.save(snap(t));
  const fresh = new StorageManager({ dir });
  let reads = 0;
  const load = fresh.load.bind(fresh);
  fresh.load = async (t) => { reads += 1; return load(t); };
  const results = await Promise.all(Array.from({ length: 8 }, () => fresh.allStates()));
  assert.strictEqual(reads, 3);
  results.forEach((r) => assert.strictEqual(r.length, 3));
});

test('a damaged history file is kept as .bad and not written over', async () => {
  const dir = await tempDir();
  await fs.writeFile(path.join(dir, 'battery-history.json'), '{"broken');
  const logs = [];
  const storage = new StorageManager({ dir, log: (...a) => logs.push(a.join(' ')) });
  assert.deepStrictEqual(await storage.batteryHistory(), {});
  assert.ok((await fs.readdir(dir)).includes('battery-history.json.bad'));
  assert.strictEqual(logs.length, 1);
});

test('reading the long health before the first scan does not stop it from starting at the stored scans', async () => {
  const dir = await tempDir();
  const storage = new StorageManager({ dir });
  const HOUR = 60 * 60 * 1000;
  for (const h of [1, 2, 3]) await storage.save({ ...snap(h * HOUR), metrics: { score: 80, anomalies: 0 } });
  const fresh = new StorageManager({ dir });
  assert.deepStrictEqual((await fresh.longHealth()).hours, []);
  await fresh.recordHealth({ ...snap(4 * HOUR), metrics: { score: 90, anomalies: 0 } });
  assert.strictEqual((await fresh.longHealth()).hours.length, 4);
});

test('an analysis is counted once until a scan is added, and a caller cannot change the kept answer', async () => {
  const dir = await tempDir();
  const storage = new StorageManager({ dir });
  await storage.save(snap(1000));
  let runs = 0;
  const compute = () => { runs += 1; return { list: [1, 2] }; };
  const first = await storage.derived('x', ['a'], compute);
  first.list.push(3);
  assert.deepStrictEqual(await storage.derived('x', ['a'], compute), { list: [1, 2] });
  assert.strictEqual(runs, 1);
  await storage.derived('x', ['b'], compute); // other arguments: counted again
  assert.strictEqual(runs, 2);
  await storage.save(snap(2000)); // a new scan: counted again
  await storage.derived('x', ['a'], compute);
  assert.strictEqual(runs, 3);
});

test('the baseline of a scan in memory gives the counters without reading the file', async () => {
  const dir = await tempDir();
  const storage = new StorageManager({ dir });
  await storage.save({ ...snap(1000), nodes: [{ id: 'zigbee:a', name: 'A', stats: { tx: 10, txError: 1 } }] });
  storage.load = async () => { throw new Error('the file was read'); };
  const baseline = await storage.baseline(1000);
  assert.deepStrictEqual(baseline, { timestamp: 1000, nodes: [{ id: 'zigbee:a', stats: { tx: 10, txError: 1 } }] });
});
