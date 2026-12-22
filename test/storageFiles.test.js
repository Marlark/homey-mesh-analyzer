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
