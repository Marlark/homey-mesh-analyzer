'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const StorageManager = require('../lib/engine/StorageManager');
const backup = require('../lib/historyBackup');

const HOUR = 3600000;
const now = Date.now();
const scan = (timestamp) => ({
  timestamp,
  radios: { zigbee: true },
  nodes: [{ id: 'zigbee:a', name: 'A', battery: { level: 80 } }, { id: 'zigbee:b', name: 'B' }],
  edges: [],
  anomalies: [{ type: 'silent_node', nodeId: 'zigbee:a' }],
  metrics: { score: 90, anomalies: 1 },
});

async function storage(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mesh-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return new StorageManager({ dir });
}

test('clearing keeps only the newest scan, also with a save that waits', async (t) => {
  const store = await storage(t);
  await store.save(scan(now - HOUR));
  await store.recordBatteries({ ...scan(now - HOUR), anomalies: [] });
  await store.recordHealth(scan(now - HOUR));
  const saving = store.save(scan(now));
  await Promise.all([saving, store.clearAll()]);
  assert.deepStrictEqual(await store.list(), [now]);
  assert.deepStrictEqual(await store.batteryHistory(), {});
  assert.deepStrictEqual((await store.longHealth()).hours, []);
});

test('clearing one node leaves the other one', async (t) => {
  const store = await storage(t);
  await store.save(scan(now - HOUR));
  await store.recordBatteries({ ...scan(now - HOUR), anomalies: [] });
  assert.ok((await store.batteryHistory())['zigbee:a'], 'there is something to clear');
  await store.clearNode('zigbee:a');
  const [state] = await store.allStates();
  assert.deepStrictEqual([...state.nodes.keys()], ['zigbee:b']);
  assert.strictEqual(state.problems.size, 0);
  assert.deepStrictEqual(await store.batteryHistory(), {});
});

test('a history file comes back, and what is there wins', async (t) => {
  const from = await storage(t);
  await from.recordBatteries({ ...scan(now - 48 * HOUR), anomalies: [] });
  await from.recordHealth(scan(now - 48 * HOUR));
  const file = JSON.parse(JSON.stringify(await from.exportHistory()));
  const to = await storage(t);
  await to.recordBatteries({ ...scan(now), anomalies: [] });
  for (const part of ['health', 'batteries']) await to.importPart(part, file[part], () => true);
  assert.strictEqual((await to.batteryHistory())['zigbee:a'].length, 2);
  assert.strictEqual((await to.longHealth()).hours.length, 1);
});

test('Z-Wave data needs the same device, and damaged values are left out', () => {
  assert.strictEqual(backup.sameNode('zwave:5', { 'zwave:5': 'd1' }, { 'zwave:5': 'd2' }), false);
  assert.strictEqual(backup.sameNode('zwave:5', undefined, { 'zwave:5': 'd2' }), false);
  assert.strictEqual(backup.sameNode('zwave:5', { 'zwave:5': 'd1' }, { 'zwave:5': 'd1' }), true);
  assert.strictEqual(backup.sameNode('zigbee:x', undefined, {}), true);
  const merged = backup.mergeBatteries({}, { a: [[now, 500], 'x', [now + HOUR, 5], [now - HOUR, 50]], b: 'no' }, () => true, now);
  assert.deepStrictEqual(merged, { a: [[now - HOUR, 50]] });
  assert.deepStrictEqual(backup.mergeBatteries({ a: [[now, 100]] }, { a: [[now - HOUR, 10]] }, () => true, now), { a: [[now, 100]] }, 'another battery');
  assert.deepStrictEqual(backup.mergeHealth([], 'nonsense', now), []);
});

test('only the known fields of a battery change are read from a file', () => {
  const merged = backup.mergeReplaced({}, { a: [{ at: now, followedDays: 3, extra: 'x' }] }, () => true, now);
  assert.deepStrictEqual(merged, { a: [{ at: now, followedDays: 3, whole: false }] });
});
