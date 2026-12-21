'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { compact, nodeSends, timeline } = require('../lib/history');

const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const silent = (nodeId, extra = {}) => ({ type: 'silent_node', nodeId, ...extra });
const scan = (at, tx, txError, anomalies = [], radio = true) => compact({
  timestamp: at,
  radios: { zwave: radio },
  nodes: radio ? [{ id: 'zwave:2', name: 'A', stats: { tx, txError } }] : [],
  anomalies,
});

test('sends per hour: differences, restarts and pauses', () => {
  const states = [
    scan(0, 100, 10),
    scan(15 * MIN, 110, 13),
    scan(30 * MIN, 5, 1), // the radio restarted
    scan(45 * MIN, 0, 0, [], false), // the radio could not be read
    scan(60 * MIN, 9, 2),
    scan(5 * HOUR, 500, 400), // after a pause: not known when
    scan(5 * HOUR + 15 * MIN, 502, 400),
  ];
  assert.deepStrictEqual(nodeSends(states, 'zwave:2'), [
    { at: 0, tx: 19, failed: 5 },
    { at: 5 * HOUR, tx: 2, failed: 0 },
  ]);
});

test('timeline: counts when a problem starts, not while it stays', () => {
  const down = [silent('zwave:2')];
  const states = [
    scan(0, 0, 0, down), // already there: the start is not known
    scan(15 * MIN, 0, 0, down),
    scan(30 * MIN, 0, 0),
    scan(45 * MIN, 0, 0, down),
    scan(60 * MIN, 0, 0, [silent('zwave:2', { ignored: true })]),
    scan(75 * MIN, 0, 0, [{ type: 'low_battery', nodeId: 'zwave:2' }]),
  ];
  const { since, hours } = timeline(states);
  assert.strictEqual(since, 0);
  assert.strictEqual(hours.reduce((sum, h) => sum + h.problems, 0), 1);
});

test('time of day: hours are summed and a few sends give no share', async () => {
  const { byTimeOfDay } = await import('../web-ui/src/timeOfDay.js');
  const hourOf = (at) => (at / HOUR) % 24;
  const entry = (hour, tx, failed, problems) => ({
    at: hour * HOUR, tx, failed, problems,
  });
  const day = byTimeOfDay([entry(1, 30, 3, 1), entry(25, 10, 7, 2), entry(2, 4, 4, 0)], hourOf);
  assert.deepStrictEqual([day[1].problems, day[1].share], [3, 25]);
  assert.deepStrictEqual([day[2].problems, day[2].share], [0, null]);
  assert.deepStrictEqual([day[3].problems, day[3].share], [null, null]);
});

const node = (address, neighbors, extra = {}) => ({
  id: `zwave:${address}`,
  protocol: 'zwave',
  name: `N${address}`,
  role: address === 1 ? 'coordinator' : 'unknown',
  neighbors: neighbors && neighbors.length,
  neighborIds: neighbors && neighbors.map((n) => `zwave:${n}`),
  ...extra,
});
const names = (list) => list.map((n) => n.name).sort();

test('what if: another way, no way, and sleeping nodes pass nothing on', async () => {
  const { whatIf, singlePaths } = await import('../lib/paths.mjs');
  const snapshot = {
    nodes: [
      node(1, [2, 3]),
      node(2, [1, 4, 5]),
      node(3, [1, 4, 6], { sleepy: true }),
      node(4, [2, 3]),
      node(5, [2]),
      node(6, [3]),
    ],
  };
  const via = new Map([['zwave:2', ['zwave:4', 'zwave:5']]]);
  // 4 is otherwise only near 3, which sleeps.
  const result = whatIf(snapshot, 'zwave:2', via);
  assert.deepStrictEqual(names(result.none), ['N4', 'N5']);
  assert.deepStrictEqual(names(result.other), []);
  snapshot.nodes[2].sleepy = false;
  assert.deepStrictEqual(names(whatIf(snapshot, 'zwave:2', via).other), ['N4']);
  assert.deepStrictEqual(singlePaths(snapshot).nodes.map((n) => [n.name, n.neighbor]), [['N5', 'N2'], ['N6', 'N3']]);
});

test('what if: without neighbour lists nothing is guessed', async () => {
  const { whatIf, singlePaths } = await import('../lib/paths.mjs');
  const snapshot = { nodes: [node(1, null), node(2, null), node(3, null)] };
  const result = whatIf(snapshot, 'zwave:2', new Map([['zwave:2', ['zwave:3']]]));
  assert.deepStrictEqual([names(result.unknown), result.none.length, result.other.length], [['N3'], 0, 0]);
  assert.deepStrictEqual([singlePaths(snapshot).known, singlePaths(snapshot).total], [0, 2]);
});
