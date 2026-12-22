'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  startGuide, checkGuide, guideView, WATCH_MS, GIVE_UP_MS,
} = require('../lib/moveGuide');

const MIN = 60 * 1000;
const mesh = ({ parent = 'zigbee:p', lastSeen = 0, unreachable = false, silent = false, withNode = true } = {}) => ({
  nodes: [
    { id: 'zigbee:hub', name: 'Hub', role: 'coordinator' },
    { id: 'zigbee:p', name: 'Lamp', role: 'router' },
    { id: 'zigbee:q', name: 'Plug', role: 'router' },
    ...(withNode ? [{ id: 'zigbee:n', name: 'Sensor', role: 'endDevice', lastSeen, unreachable }] : []),
  ],
  edges: [
    { source: 'zigbee:p', target: 'zigbee:hub', routeKnown: true },
    { source: 'zigbee:q', target: 'zigbee:hub', routeKnown: true },
    ...(withNode ? [{ source: 'zigbee:n', target: parent, routeKnown: true }] : []),
  ],
  anomalies: silent ? [{ type: 'silent_node', nodeId: 'zigbee:n' }] : [],
});

test('the guide notes the route before, and refuses the controller and unknown nodes', () => {
  const state = startGuide(mesh(), 'zigbee:n', 1000);
  assert.deepStrictEqual([state.status, state.before.parentName, state.before.hops], ['watching', 'Lamp', 2]);
  assert.strictEqual(startGuide(mesh(), 'zigbee:hub', 1000), null);
  assert.strictEqual(startGuide(mesh(), 'zigbee:nope', 1000), null);
  assert.strictEqual(startGuide(null, 'zigbee:n', 1000), null);
  assert.strictEqual(startGuide(mesh(), { id: 'zigbee:n' }, 1000), null);
});

test('before 30 minutes nothing is decided, then a node that was heard gives the route after', () => {
  const state = startGuide(mesh(), 'zigbee:n', 0);
  assert.strictEqual(checkGuide(state, mesh({ lastSeen: 10 * MIN, parent: 'zigbee:q' }), 15 * MIN), state);
  const done = checkGuide(state, mesh({ lastSeen: 20 * MIN, parent: 'zigbee:q' }), WATCH_MS + MIN);
  assert.deepStrictEqual([done.status, done.after.parentName, done.silent], ['done', 'Plug', false]);
  const view = guideView(done, WATCH_MS + 2 * MIN);
  assert.deepStrictEqual([view.changed, view.hopsChange], [true, 0]);
});

test('a node that was not heard since the start, or is silent, waits and then ends as not seen', () => {
  const state = startGuide(mesh({ lastSeen: 0 }), 'zigbee:n', 100);
  assert.strictEqual(checkGuide(state, mesh({ lastSeen: 50 }), WATCH_MS + 200), state, 'last heard before the start');
  assert.strictEqual(checkGuide(state, mesh({ lastSeen: 5000, silent: true }), WATCH_MS + 200), state, 'silent');
  assert.strictEqual(checkGuide(state, mesh({ lastSeen: 5000, unreachable: true }), WATCH_MS + 200), state, 'unreachable');
  const ended = checkGuide(state, mesh({ lastSeen: 50 }), GIVE_UP_MS + 200);
  assert.strictEqual(ended.status, 'not_seen');
});

test('a node that left the scan ends the guide as gone, and finished or missing states are left alone', () => {
  const state = startGuide(mesh(), 'zigbee:n', 0);
  assert.strictEqual(checkGuide(state, mesh({ withNode: false }), MIN).status, 'gone');
  const done = { ...state, status: 'done', finishedAt: 5 };
  assert.strictEqual(checkGuide(done, mesh(), 10 * WATCH_MS), done);
  assert.strictEqual(checkGuide(null, mesh(), 1), null);
  assert.strictEqual(checkGuide(state, null, 1), state);
});

test('the view hides a finished guide after a day and tells when the result is ready', () => {
  const state = { ...startGuide(mesh(), 'zigbee:n', 1000), status: 'not_seen', finishedAt: 5000 };
  assert.strictEqual(guideView(state, 5000 + 25 * 60 * MIN), null);
  assert.strictEqual(guideView(state, 6000).status, 'not_seen');
  assert.strictEqual(guideView(startGuide(mesh(), 'zigbee:n', 1000), 2000).readyAt, 1000 + WATCH_MS);
  assert.strictEqual(guideView(null, 1), null);
});
