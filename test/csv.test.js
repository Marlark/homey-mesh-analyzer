'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const csv = require('../lib/csv');
const StorageManager = require('../lib/engine/StorageManager');

test('a CSV field is quoted when needed, and a text that looks like a formula gets a quote mark', () => {
  assert.strictEqual(csv.field('plain'), 'plain');
  assert.strictEqual(csv.field('a,b'), '"a,b"');
  assert.strictEqual(csv.field('say "hi"'), '"say ""hi"""');
  assert.strictEqual(csv.field('=SUM(A1)'), "'=SUM(A1)");
  assert.strictEqual(csv.field('-1+2'), "'-1+2");
  assert.strictEqual(csv.field(-5), '-5'); // a number is not a formula
  assert.strictEqual(csv.field(null), '');
  assert.strictEqual(csv.field(NaN), '');
});

test('the health table has a header, UTC times and CRLF line ends', () => {
  const text = csv.healthCsv([[Date.UTC(2026, 0, 1, 10), 91.5, 80], [Date.UTC(2026, 0, 1, 11), 95, 95]]);
  assert.strictEqual(text, 'time_utc,average_health,lowest_health\r\n2026-01-01T10:00:00.000Z,91.5,80\r\n2026-01-01T11:00:00.000Z,95,95\r\n');
});

test('the problems table gives new problems, sends and failed sends per hour', () => {
  const text = csv.problemsCsv([{ at: Date.UTC(2026, 0, 1, 10), tx: 40, failed: 2, problems: 1 }]);
  assert.strictEqual(text, 'time_utc,new_problems,sends,failed_sends\r\n2026-01-01T10:00:00.000Z,1,40,2\r\n');
});

test('the battery table has one row per level, with the node name of the latest scan', () => {
  const history = { 'zigbee:b': [[Date.UTC(2026, 0, 1), 80]], 'zigbee:a': [[Date.UTC(2026, 0, 1), 55], [Date.UTC(2026, 0, 2), 54]] };
  const text = csv.batteriesCsv(history, [{ id: 'zigbee:a', name: '=Door, front' }]);
  assert.strictEqual(text.split('\r\n').length, 5); // header, three rows and the end
  assert.ok(text.includes('zigbee:a,"\'=Door, front",2026-01-01T00:00:00.000Z,55'));
  assert.ok(text.includes('zigbee:b,,2026-01-01T00:00:00.000Z,80')); // a node that is gone has no name
  assert.ok(text.indexOf('zigbee:a') < text.indexOf('zigbee:b'));
});

test('an empty table is only the header', () => {
  assert.strictEqual(csv.batteriesCsv({}, []), 'node_id,name,time_utc,battery_percent\r\n');
  assert.strictEqual(csv.batteriesCsv(null), 'node_id,name,time_utc,battery_percent\r\n');
});

test('the storage gives each table and refuses an unknown one', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'csv-'));
  try {
    const storage = new StorageManager({ dir });
    await storage.recordHealth({ timestamp: Date.UTC(2026, 0, 1, 10, 5), metrics: { score: 90 } });
    assert.ok((await storage.exportCsv('health')).includes('2026-01-01T10:00:00.000Z,90,90'));
    assert.ok((await storage.exportCsv('problems')).startsWith('time_utc,'));
    assert.ok((await storage.exportCsv('batteries')).startsWith('node_id,'));
    await assert.rejects(storage.exportCsv('secrets'), /Unknown table/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('a semicolon table quotes fields with a semicolon and not with a comma', () => {
  const { field, batteriesCsv } = require('../lib/csv');
  assert.strictEqual(field('a;b', ';'), '"a;b"');
  assert.strictEqual(field('a,b', ';'), 'a,b');
  assert.strictEqual(field('a;b'), 'a;b');
  const text = batteriesCsv({ 'zigbee:a': [[0, 50]] }, [{ id: 'zigbee:a', name: 'Hall; lamp' }], ';');
  assert.strictEqual(text.split('\r\n')[0], 'node_id;name;time_utc;battery_percent');
  assert.strictEqual(text.split('\r\n')[1], 'zigbee:a;"Hall; lamp";1970-01-01T00:00:00.000Z;50');
});
