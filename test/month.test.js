'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const {
  addScan, withoutNode, monthHealth, summarize, MIN_SCANS,
} = require('../lib/month');
const StorageManager = require('../lib/engine/StorageManager');

const QUARTER = 15 * 60 * 1000;
const START = Date.UTC(2026, 11, 1);

const scan = (i, { silent = false, tx = 0, txError = 0 } = {}) => ({
  timestamp: START + i * QUARTER,
  radios: { zigbee: true },
  nodes: [
    {
      id: 'zigbee:0', protocol: 'zigbee', role: 'coordinator', name: 'Homey',
    },
    {
      id: 'zigbee:1', protocol: 'zigbee', name: 'Good', stats: { tx: i * 2, txError: 0 },
    },
    {
      id: 'zigbee:2', protocol: 'zigbee', name: 'Bad', stats: { tx, txError },
    },
  ],
  anomalies: silent ? [{ type: 'silent_node', nodeId: 'zigbee:2' }] : [],
});

function month(count) {
  let state = null;
  for (let i = 0; i < count; i += 1) state = addScan(state, scan(i, { silent: i % 4 === 0, tx: i * 2, txError: i }), '2026-12');
  return state;
}

test('the best and the worst node of a month', () => {
  const state = month(MIN_SCANS);
  assert.strictEqual(state.nodes['zigbee:0'], undefined, 'the coordinator is not counted');
  const result = summarize(state);
  assert.strictEqual(result.best.name, 'Good');
  assert.strictEqual(result.worst.name, 'Bad');
  assert.strictEqual(result.worst.answered, 75);
  assert.strictEqual(result.worst.failed, 50);
  assert.strictEqual(summarize(state, new Set(['zigbee:2'])).worst, null);
});

test('a node with less than a day of scans is not picked', () => {
  const result = summarize(month(MIN_SCANS - 1));
  assert.strictEqual(result.counted, 0);
  assert.strictEqual(result.best, null);
  assert.strictEqual(result.worst, null);
});

test('a new month keeps the counts of the old one', () => {
  const state = addScan(month(3), scan(3, { tx: 10, txError: 2 }), '2027-01');
  assert.strictEqual(state.previous.month, '2026-12');
  assert.strictEqual(state.previous.sent, false);
  assert.strictEqual(state.previous.nodes['zigbee:1'].scans, 3);
  assert.strictEqual(state.nodes['zigbee:1'].scans, 1);
  assert.strictEqual(state.nodes['zigbee:1'].tx, 2, 'the sends since the last scan of the old month');
  assert.strictEqual(withoutNode(state, 'zigbee:1').previous.nodes['zigbee:1'], undefined);
});

test('the health of one month from the points per hour', () => {
  const hours = [[1, 80, 70], [2, 91, 88], [40, 10, 10]];
  const monthOf = (at) => (at < 10 ? 'a' : 'b');
  assert.deepStrictEqual(monthHealth(hours, 'a', monthOf), { average: 86, lowest: 70 });
  assert.strictEqual(monthHealth(hours, 'c', monthOf), null);
});

test('the counts are stored, removed when off and with the history', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'month-'));
  const store = new StorageManager({ dir });
  await store.addMonthScan(scan(0), '2026-12');
  await store.addMonthScan(scan(1), '2027-01');
  await store.markMonthSent();
  const stored = await new StorageManager({ dir }).month();
  assert.strictEqual(stored.previous.sent, true);
  await store.clearNode('zigbee:1');
  assert.strictEqual((await store.month()).nodes['zigbee:1'], undefined);
  await store.forgetMonth();
  assert.strictEqual(await new StorageManager({ dir }).month(), null);
  await store.addMonthScan(scan(2), '2027-01');
  await store.clearAll();
  assert.strictEqual(await store.month(), null);
  await fs.rm(dir, { recursive: true, force: true });
});
