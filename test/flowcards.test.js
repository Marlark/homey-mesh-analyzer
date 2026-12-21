'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { watchNodes } = require('../lib/nodeWatch');
const { isSilent } = require('../lib/flow');
const { weekAverage, weekTrend } = require('../lib/report');
const { compact, nodeHistory, routeStability } = require('../lib/history');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const snap = (minute, ids, extra = {}) => ({
  timestamp: minute * MIN,
  radios: { zigbee: true, zwave: true },
  nodes: ids.map((id) => ({
    id, name: id, zone: null, role: id.endsWith('hub') ? 'coordinator' : 'unknown', protocol: id.split(':')[0],
  })),
  edges: [],
  anomalies: [],
  ...extra,
});

/** Runs the scans in order. Returns the ids reported by each. */
function run(scans) {
  let state;
  return scans.map((scan) => {
    const result = watchNodes(state, scan, { confirmMs: 10 * MIN });
    state = result.state;
    return [result.added.map((n) => n.id), result.gone.map((n) => n.id)];
  });
}

test('new and gone nodes are reported after 10 minutes, not at the first scan', () => {
  assert.deepStrictEqual(run([
    snap(0, ['zigbee:hub', 'zigbee:a']),
    snap(15, ['zigbee:hub', 'zigbee:a', 'zigbee:b']),
    snap(30, ['zigbee:hub', 'zigbee:b']),
    snap(45, ['zigbee:hub', 'zigbee:b']),
    snap(60, ['zigbee:hub', 'zigbee:b']),
  ]), [
    [[], []],
    [[], []],
    [['zigbee:b'], []],
    [[], ['zigbee:a']],
    [[], []],
  ]);
});

test('a short glitch and a radio that is not read report nothing', () => {
  const both = ['zigbee:a', 'zigbee:b', 'zwave:2'];
  const quiet = run([
    snap(0, both),
    snap(15, ['zigbee:a', 'zwave:2']),
    snap(20, [...both, 'zwave:3']),
    snap(30, ['zwave:2'], { radios: { zigbee: false, zwave: true } }),
    // Zigbee lists nothing: taken as a failed read.
    snap(45, ['zwave:2']),
    snap(60, both),
    snap(75, both),
  ]);
  assert.deepStrictEqual(quiet, Array(7).fill([[], []]));
});

test('a gone node keeps its name and zone', () => {
  const first = snap(0, ['zigbee:a', 'zigbee:b']);
  first.nodes[1] = { ...first.nodes[1], name: 'Lamp', zone: 'Hall' };
  const missing = watchNodes(watchNodes(null, first).state, snap(15, ['zigbee:a']));
  assert.deepStrictEqual(missing.gone, [{
    id: 'zigbee:b', protocol: 'zigbee', name: 'Lamp', zone: 'Hall',
  }]);
});

test('silent condition: ignored nodes and unread radios', () => {
  const latest = snap(0, ['zigbee:a'], {
    radios: { zigbee: true, zwave: false },
    anomalies: [{ type: 'silent_node', nodeId: 'zigbee:a' }],
  });
  const known = { 'silent_node|zwave:2': {} };
  assert.strictEqual(isSilent(latest, known, [], 'zigbee:a'), true);
  assert.strictEqual(isSilent(latest, known, ['zigbee:a'], 'zigbee:a'), false);
  assert.strictEqual(isSilent(latest, known, [], 'zigbee:other'), false);
  assert.strictEqual(isSilent(latest, known, [], 'zwave:2'), true);
  assert.strictEqual(isSilent(null, known, [], 'zwave:2'), false);
});

test('week trend: only against last week, one point is noise', () => {
  const now = Date.UTC(2026, 11, 21, 9); // Monday, week 52
  const points = [{ timestamp: now - 2 * DAY, score: 80 }, { timestamp: now - DAY, score: 90 }];
  assert.strictEqual(weekAverage(points, now), 85);
  assert.strictEqual(weekAverage([{ timestamp: now - MIN, score: 80 }], now), null);
  const trend = (week, average) => weekTrend({ week, average }, 85, now, 'Europe/Stockholm')?.trend;
  assert.strictEqual(trend('2026-W51', 80), 'better');
  assert.strictEqual(trend('2026-W52', 90), 'worse');
  assert.strictEqual(trend('2026-W51', 86), 'same');
  assert.strictEqual(trend('2026-W50', 80), undefined);
});

test('route stability counts changes and leaves out unknown routes', () => {
  const state = (minute, parents) => compact(snap(minute, ['zigbee:a', 'zigbee:b', 'zwave:2', 'zigbee:hub'], {
    edges: Object.entries(parents).map(([source, target]) => ({ source, target, routeKnown: true })),
  }));
  const states = [
    state(0, { 'zigbee:a': 'zigbee:hub', 'zigbee:b': 'zigbee:hub' }),
    state(15, { 'zigbee:a': 'zigbee:b', 'zigbee:b': 'zigbee:hub' }),
    state(30, { 'zigbee:a': 'zigbee:hub' }),
  ];
  assert.deepStrictEqual(routeStability(states), {
    since: 0, known: 2, nodes: [{ id: 'zigbee:a', name: 'zigbee:a', changes: 2 }],
  });
  assert.strictEqual(nodeHistory(states, 'zigbee:b').routeChanges, 0);
  assert.strictEqual(nodeHistory(states, 'zwave:2').routeChanges, null);
});
