'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { compact, availability, chattiest } = require('../lib/history');
const StorageManager = require('../lib/engine/StorageManager');

const HOUR = 60 * 60 * 1000;
const T0 = 1_700_000_000_000;

/** A scan with the given Zigbee nodes: { id: { silent, rx } }. */
function scan(minutes, nodes, radios = { zigbee: true }) {
  return compact({
    timestamp: T0 + minutes * 60 * 1000,
    radios,
    nodes: Object.entries(nodes).map(([id, n]) => ({
      id, name: id.split(':')[1], protocol: 'zigbee', stats: n.rx === undefined ? null : { tx: 0, txError: 0, rx: n.rx },
    })),
    anomalies: Object.entries(nodes).filter(([, n]) => n.silent)
      .map(([id]) => ({ type: 'silent_node', nodeId: id, nodeName: id })),
  });
}

test('availability is the share of scans in which a node answered, lowest first', () => {
  const states = [
    scan(0, { 'zigbee:a': {}, 'zigbee:b': {} }),
    scan(15, { 'zigbee:a': { silent: true }, 'zigbee:b': {} }),
    scan(30, { 'zigbee:a': {}, 'zigbee:b': {} }),
    scan(45, { 'zigbee:a': { silent: true }, 'zigbee:b': {} }),
  ];
  const { nodes, since } = availability(states);
  assert.strictEqual(since, T0);
  assert.deepStrictEqual(nodes.map((n) => [n.name, n.scans, n.percent]), [['a', 4, 50], ['b', 4, 100]]);
});

test('availability skips scans without a readable radio, ignored nodes and nodes that are gone', () => {
  const states = [
    scan(0, { 'zigbee:a': { silent: true }, 'zigbee:gone': {} }),
    scan(15, { 'zigbee:a': { silent: true } }, { zigbee: false }), // not readable: says nothing
    scan(30, { 'zigbee:a': {}, 'zigbee:b': {} }),
  ];
  assert.deepStrictEqual(availability(states).nodes.map((n) => [n.name, n.scans, n.percent]), [['a', 2, 50], ['b', 1, 100]]);
  assert.deepStrictEqual(availability(states, ['zigbee:a']).nodes.map((n) => n.name), ['b']);
  assert.deepStrictEqual(availability([]), { since: null, nodes: [] });
});

const every15 = (count, nodes) => Array.from({ length: count }, (_, i) => scan(i * 15, nodes(i)));

test('chattiest counts received messages per hour and sorts the most first', () => {
  // 13 scans, 15 minutes apart: 3 hours. loud: 150 per scan = 600 per hour.
  const states = every15(13, (i) => ({ 'zigbee:loud': { rx: 1000 + i * 150 }, 'zigbee:quiet': { rx: 50 + i } }));
  const { nodes } = chattiest(states);
  assert.deepStrictEqual(nodes.map((n) => [n.name, n.perHour, n.hours]), [['loud', 600, 3], ['quiet', 4, 3]]);
});

test('chattiest treats a lower counter as a restart, and skips old scans and short time', () => {
  // The counter goes up 10 per scan and falls to 0 once. 5 steps give 50, the fall gives 0 and 6 steps give 60.
  const restart = every15(13, (i) => ({ 'zigbee:a': { rx: i < 6 ? i * 10 : (i - 6) * 10 } }));
  assert.strictEqual(chattiest(restart).nodes[0].perHour, 36.7); // 110 messages in 3 hours
  const old = every15(13, () => ({ 'zigbee:a': {} })); // no counters saved
  assert.deepStrictEqual(chattiest(old).nodes, []);
  const short = every15(3, (i) => ({ 'zigbee:a': { rx: i * 1000 } })); // 30 minutes
  assert.deepStrictEqual(chattiest(short).nodes, []);
  const ignored = every15(13, (i) => ({ 'zigbee:a': { rx: i * 10 } }));
  assert.deepStrictEqual(chattiest(ignored, ['zigbee:a']).nodes, []);
});

test('the folder usage counts scans and other files apart', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'usage-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'snapshot-1.json.gz'), Buffer.alloc(100));
  await fs.writeFile(path.join(dir, 'snapshot-2.json'), Buffer.alloc(50));
  await fs.writeFile(path.join(dir, 'floorplan.json'), Buffer.alloc(30));
  const storage = new StorageManager({ dir });
  const usage = await storage.usage();
  assert.deepStrictEqual(usage, { snapshots: { count: 2, bytes: 150 }, other: [{ name: 'floorplan.json', bytes: 30 }], bytes: 180 });
  const empty = await new StorageManager({ dir: path.join(dir, 'missing') }).usage();
  assert.deepStrictEqual(empty, { snapshots: { count: 0, bytes: 0 }, other: [], bytes: 0 });
});

/** A scan with nodes that are silent or not, and problems "type|id". */
function problemScan(minutes, silentIds, problems = [], ids = ['zigbee:a', 'zigbee:b']) {
  return compact({
    timestamp: T0 + minutes * 60 * 1000,
    radios: { zigbee: true },
    nodes: ids.map((id) => ({ id, name: id.split(':')[1], protocol: 'zigbee' })),
    anomalies: [
      ...silentIds.map((id) => ({ type: 'silent_node', nodeId: id })),
      ...problems,
    ],
  });
}

test('comebacks lists nodes that answer now but were silent and returned at least twice', () => {
  const { comebacks } = require('../lib/history');
  // a: silent, back, silent, back, silent, back (3 returns). b: silent once and back. c: silent now.
  const ids = ['zigbee:a', 'zigbee:b', 'zigbee:c'];
  const states = [
    [[], 0], [['zigbee:a', 'zigbee:b', 'zigbee:c'], 15], [['zigbee:c'], 30], [['zigbee:a', 'zigbee:c'], 45],
    [['zigbee:c'], 60], [['zigbee:a', 'zigbee:c'], 75], [['zigbee:c'], 90],
  ].map(([silent, at]) => problemScan(at, silent, [], ids));
  const out = comebacks(states);
  assert.deepStrictEqual(out.nodes.map((n) => [n.name, n.comebacks, n.last]), [['a', 3, T0 + 90 * 60 * 1000]]);
  assert.deepStrictEqual(comebacks(states, ['zigbee:a']).nodes, []);
  assert.deepStrictEqual(comebacks([]), { since: null, nodes: [] });
});

test('problem durations count only problems seen to start and to end', () => {
  const { problemDurations } = require('../lib/history');
  const p = (type, nodeId) => ({ type, nodeId });
  const states = [
    problemScan(0, [], [p('route_flapping', 'zigbee:a')]), // there at the start: unknown start
    problemScan(15, [], []),
    problemScan(30, ['zigbee:a']), // silent starts
    problemScan(45, ['zigbee:a']),
    problemScan(60, []), // ends after 30 minutes
    problemScan(75, ['zigbee:b']),
    problemScan(90, ['zigbee:b']),
    problemScan(105, ['zigbee:b']),
    problemScan(120, []), // 45 minutes
    problemScan(135, ['zigbee:a']), // still there at the end: not counted
  ];
  const out = problemDurations(states);
  assert.deepStrictEqual(out.types.map((t) => [t.type, t.count, t.median, t.longest, t.buckets]), [['silent_node', 2, 0.6, 0.8, [2, 0, 0, 0]]]);
  assert.deepStrictEqual(problemDurations(states, ['zigbee:a', 'zigbee:b']).types, []);
  // A gap in the scans: the problem that ended in the gap is not counted.
  const gap = [problemScan(0, []), problemScan(15, ['zigbee:a']), problemScan(300, [])];
  assert.deepStrictEqual(problemDurations(gap).types, []);
  // A problem that was there after a gap began at an unknown time: it is not counted when it ends.
  const after = [problemScan(0, []), problemScan(300, ['zigbee:a']), problemScan(315, ['zigbee:a']), problemScan(330, [])];
  assert.deepStrictEqual(problemDurations(after).types, []);
  const first = [problemScan(0, ['zigbee:a']), problemScan(15, ['zigbee:a']), problemScan(30, [])];
  assert.deepStrictEqual(problemDurations(first).types, []);
});
