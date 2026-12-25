'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { updateKnown } = require('../lib/changes');
const { watchNodes } = require('../lib/nodeWatch');
const { watchRadios } = require('../lib/radioWatch');
const { watchHealth } = require('../lib/healthWatch');
const Config = require('../lib/Config');

const MIN = 60 * 1000;
const WAIT = 10 * MIN; // the existing confirmation time
const GUARD = 30 * MIN; // notBefore, in these tests counted from time 0

const problem = (minute, present = true) => ({
  timestamp: minute * MIN,
  radios: { zigbee: true, zwave: true },
  nodes: [{ id: 'zigbee:a', protocol: 'zigbee', lastSeen: 0 }],
  anomalies: present ? [{ type: 'silent_node', nodeId: 'zigbee:a', nodeName: 'a', details: { reason: 'no_ack' } }] : [],
});

/** The minutes at which each scan announced something. */
function announced(scans, options) {
  let known = {};
  const at = [];
  for (const [minute, present] of scans) {
    const result = updateKnown(known, problem(minute, present), options);
    known = result.known;
    if (result.appeared.length) at.push(minute);
  }
  return at;
}

test('without the guard a problem is announced at the second scan, with it only after the guard', () => {
  const scans = [[0, true], [15, true], [30, true], [45, true]];
  assert.deepStrictEqual(announced(scans, { confirmMs: WAIT }), [15]);
  assert.deepStrictEqual(announced(scans, { confirmMs: WAIT, notBefore: GUARD }), [30]);
});

test('a problem that has gone before the guard ends is never announced', () => {
  assert.deepStrictEqual(announced([[0, true], [15, true], [30, false], [45, false]], { confirmMs: WAIT, notBefore: GUARD }), []);
  // It comes back later: it is new again and waits for its own confirmation.
  assert.deepStrictEqual(announced([[0, true], [15, true], [30, false], [45, true], [60, true]], { confirmMs: WAIT, notBefore: GUARD }), [60]);
});

test('a problem that is still there after the guard is announced once, not again', () => {
  const scans = [[0, true], [15, true], [30, true], [45, true], [60, true]];
  assert.deepStrictEqual(announced(scans, { confirmMs: WAIT, notBefore: GUARD }), [30]);
});

const snap = (minute, ids) => ({
  timestamp: minute * MIN,
  radios: { zigbee: true, zwave: true },
  nodes: ids.map((id) => ({ id, name: id, zone: null, role: id.endsWith('hub') ? 'coordinator' : 'unknown', protocol: id.split(':')[0] })),
  edges: [],
  anomalies: [],
});

/** Runs the node scans. Returns [minute, added ids, gone ids] for each scan that reported something. */
function nodeReports(scans, notBefore) {
  let state;
  const out = [];
  for (const [minute, ids] of scans) {
    const result = watchNodes(state, snap(minute, ids), { confirmMs: WAIT, notBefore });
    state = result.state;
    if (result.added.length || result.gone.length) out.push([minute, result.added.map((n) => n.id), result.gone.map((n) => n.id)]);
  }
  return out;
}

test('a node that is gone is reported after the guard, once, and only if it is still gone', () => {
  const both = ['zigbee:hub', 'zigbee:a', 'zigbee:b'];
  const gone = ['zigbee:hub', 'zigbee:a'];
  assert.deepStrictEqual(nodeReports([[0, both], [15, gone], [30, gone], [45, gone]], 0), [[30, [], ['zigbee:b']]]);
  // Gone for 15 minutes at minute 30. With a guard until minute 40 it is reported at the next scan.
  assert.deepStrictEqual(nodeReports([[0, both], [15, gone], [30, gone], [45, gone]], 40 * MIN), [[45, [], ['zigbee:b']]]);
  // It is back before the guard ends: nothing is reported.
  assert.deepStrictEqual(nodeReports([[0, both], [15, gone], [30, both], [45, both]], 40 * MIN), []);
});

test('a new node is reported after the guard if it is still there', () => {
  const old = ['zigbee:hub', 'zigbee:a'];
  const more = ['zigbee:hub', 'zigbee:a', 'zigbee:n'];
  assert.deepStrictEqual(nodeReports([[0, old], [15, more], [30, more], [45, more]], 0), [[30, ['zigbee:n'], []]]);
  assert.deepStrictEqual(nodeReports([[0, old], [15, more], [30, more], [45, more]], 40 * MIN), [[45, ['zigbee:n'], []]]);
  assert.deepStrictEqual(nodeReports([[0, old], [15, more], [30, old], [45, old]], 40 * MIN), []);
});

/** The minutes at which the Zigbee radio was reported lost. */
function radioReports(scans, notBefore) {
  let state = null;
  const out = [];
  for (const [minute, zigbee] of scans) {
    const result = watchRadios(state, { zigbee, zwave: true }, minute * MIN, WAIT, notBefore);
    state = result.state;
    if (result.lost.length) out.push(minute);
  }
  return out;
}

test('a radio that cannot be read is reported after the guard, once, and only if it is still down', () => {
  const down = [[0, true], [5, false], [15, false], [25, false], [35, false], [45, false]];
  assert.deepStrictEqual(radioReports(down, 0), [15]);
  assert.deepStrictEqual(radioReports(down, GUARD), [35]);
  // Up again before the guard ends: never reported.
  assert.deepStrictEqual(radioReports([[0, true], [5, false], [15, false], [25, true], [35, true]], GUARD), []);
});

/** The settled score after each scan, scans every 5 minutes. The score was 100 before the start, as the app remembers. */
function healthAfter(scores, notBefore) {
  let state = { points: [], settled: 100 };
  const out = [];
  scores.forEach((score, i) => {
    const result = watchHealth(state, score, i * 5 * MIN, WAIT, notBefore);
    state = { points: result.points, settled: result.settled };
    out.push(result.settled);
  });
  return out;
}

test('the settled health does not drop before the guard ends, and a dip that has gone is never seen', () => {
  // 100 for two scans, then 60 for good. Scans at 0, 5, 10 ... minutes.
  const drop = [100, 100, 60, 60, 60, 60, 60, 60, 60];
  assert.strictEqual(healthAfter(drop, 0).at(4), 60); // 20 minutes: without the guard the drop is settled
  const guarded = healthAfter(drop, 30 * MIN);
  assert.strictEqual(guarded[4], 100); // minute 20, inside the guard
  assert.strictEqual(guarded[5], 100); // minute 25
  assert.strictEqual(guarded[6], 60); // minute 30, the guard has ended and the drop is still there
  // A dip that is over before the guard ends is never settled.
  const dip = [100, 100, 60, 60, 100, 100, 100, 100, 100];
  assert.ok(healthAfter(dip, 30 * MIN).every((v) => v === 100));
});

test('the guard is a whole number of minutes from 0 to 120, 30 by default', () => {
  const store = (stored) => new Config({ get: () => stored, set() {} });
  assert.strictEqual(store({}).get().startupGraceMinutes, 30);
  assert.strictEqual(store({ startupGraceMinutes: 0 }).get().startupGraceMinutes, 0);
  assert.strictEqual(store({ startupGraceMinutes: 120 }).get().startupGraceMinutes, 120);
  assert.strictEqual(store({ startupGraceMinutes: 121 }).get().startupGraceMinutes, 30);
  assert.strictEqual(store({ startupGraceMinutes: -1 }).get().startupGraceMinutes, 30);
  assert.strictEqual(store({ startupGraceMinutes: 1.5 }).get().startupGraceMinutes, 30);
});

test('the outage setting is a whole number from 0 to 50, 5 by default', () => {
  const Config = require('../lib/Config');
  const store = (config) => new Config({ get: () => config, set: () => {} });
  assert.strictEqual(store({}).get().outageNodes, 5);
  assert.strictEqual(store({ outageNodes: 0 }).get().outageNodes, 0);
  assert.strictEqual(store({ outageNodes: 51 }).get().outageNodes, 5);
});

test('route changes in scans from the guard after a start are not flapping', () => {
  const AnomalyDetector = require('../lib/engine/AnomalyDetector');
  const scan = (timestamp, parent, extra = {}) => ({
    timestamp,
    nodes: [{ id: 'zigbee:a', name: 'A', protocol: 'zigbee', role: 'endDevice' }],
    edges: [{ source: 'zigbee:a', target: parent, routeKnown: true }],
    radios: { zigbee: true },
    ...extra,
  });
  const detector = new AnomalyDetector();
  const flapping = (current, history) => detector.detect(current, history).some((a) => a.type === 'route_flapping');
  // Two changes after the start, in scans from the guard: not flapping.
  const before = [scan(1, 'zigbee:r1')];
  const guard = [scan(2, 'zigbee:r2', { settling: true })];
  assert.strictEqual(flapping(scan(3, 'zigbee:r3', { settling: true }), [...before, ...guard]), false);
  // The same changes outside the guard still count.
  assert.strictEqual(flapping(scan(3, 'zigbee:r3'), [...before, scan(2, 'zigbee:r2')]), true);
});
