'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { updateKnown } = require('../lib/changes');
const { watchNodes } = require('../lib/nodeWatch');
const { markIgnored } = require('../lib/ignore');
const Config = require('../lib/Config');

const A = 'zigbee:a';
const B = 'zigbee:b';
const MIN = 60 * 1000;
const silent = (nodeId) => ({ type: 'silent_node', nodeId, nodeName: nodeId });
const scan = (at, anomalies = []) => ({
  timestamp: at,
  radios: { zigbee: true },
  devicesKnown: true,
  nodes: [A, B].map((id) => ({ id, protocol: 'zigbee', name: id })),
  anomalies,
});
const ids = (list) => list.map((a) => a.nodeId);

test('a new problem of a paused node waits and is announced once after the pause', () => {
  const options = { confirmMs: 10 * MIN, paused: [A], immediate: [A] };
  const first = updateKnown({}, scan(0, [silent(A), silent(B)]), options);
  assert.deepStrictEqual(ids(first.appeared), [], 'B waits for the confirmation, A for the pause');
  const second = updateKnown(first.known, scan(15 * MIN, [silent(A), silent(B)]), options);
  assert.deepStrictEqual(ids(second.appeared), [B]);
  const after = updateKnown(second.known, scan(30 * MIN, [silent(A), silent(B)]), { confirmMs: 10 * MIN });
  assert.deepStrictEqual(ids(after.appeared), [A]);
  assert.deepStrictEqual(ids(updateKnown(after.known, scan(45 * MIN, [silent(A), silent(B)])).appeared), []);
});

test('a problem that is gone before the pause ends is never announced or solved', () => {
  const first = updateKnown({}, scan(0, [silent(A)]), { paused: [A] });
  const gone = updateKnown(first.known, scan(15 * MIN), { paused: [A] });
  assert.deepStrictEqual([gone.appeared, gone.solved], [[], []]);
});

test('a reminder of a paused node is kept for later', () => {
  const known = updateKnown({}, scan(0, [silent(A)])).known;
  const options = { remindMs: MIN, canRemind: true };
  const paused = updateKnown(known, scan(15 * MIN, [silent(A)]), { ...options, paused: [A] });
  assert.deepStrictEqual(paused.reminders, []);
  assert.deepStrictEqual(ids(updateKnown(paused.known, scan(30 * MIN, [silent(A)]), options).reminders), [A]);
});

test('a paused node that disappears is told as gone after the pause', () => {
  const learned = watchNodes(null, scan(0)).state;
  const without = { ...scan(15 * MIN), nodes: scan(0).nodes.filter((n) => n.id !== A) };
  const held = watchNodes(learned, without, { paused: [A] });
  assert.deepStrictEqual(held.gone, []);
  assert.deepStrictEqual(watchNodes(held.state, { ...without, timestamp: 30 * MIN }).gone.map((n) => n.id), [A]);
});

test('an ignored type leaves the other problems of the node, and the node in zone health', async () => {
  const anomalies = markIgnored(
    [{ type: 'low_battery', nodeId: A }, silent(A), silent(B)],
    { ignored: [B], ignoredTypes: { [A]: ['low_battery'] } },
  );
  assert.deepStrictEqual(anomalies.map((a) => [a.ignored === true, a.ignoredType === true]), [[true, true], [false, false], [true, false]]);
  const { zoneHealth } = await import('../lib/zones.mjs');
  const nodes = [A, B].map((id) => ({
    id, name: id, zone: 'Hall', role: 'end_device',
  }));
  const [zone] = zoneHealth({ nodes, anomalies: anomalies.filter((a) => a.type === 'low_battery' || a.nodeId === B) });
  assert.strictEqual(zone.share, 100);
  assert.strictEqual(zone.nodes, 1, 'the ignored node B is left out, A is not');
});

test('ignored types are saved, restored from a file and cleaned', () => {
  const store = new Map();
  const config = new Config({ get: (k) => store.get(k), set: (k, v) => store.set(k, v) });
  config.setIgnoredType(A, 'low_battery', true);
  config.setIgnoredType(A, 'nonsense', true);
  config.set({ maxChildren: 5 });
  assert.deepStrictEqual(config.get().ignoredTypes, { [A]: ['low_battery'] });
  assert.deepStrictEqual(config.ignoredFor('low_battery'), [A]);
  assert.deepStrictEqual(config.ignoredFor('silent_node'), []);
  const file = config.exportAll();
  config.setIgnoredType(A, 'low_battery', false);
  assert.deepStrictEqual(config.get().ignoredTypes, {});
  assert.deepStrictEqual(config.importAll(file).config.ignoredTypes, { [A]: ['low_battery'] });
});

test('the condition for a type of problem leaves out ignored ones and keeps what an unread radio knew', () => {
  const { hasProblem } = require('../lib/flow');
  const latest = scan(0, [silent(A)]);
  assert.strictEqual(hasProblem(latest, {}, [], 'silent_node'), true);
  assert.strictEqual(hasProblem(latest, {}, [], 'low_battery'), false);
  assert.strictEqual(hasProblem(latest, {}, [A], 'silent_node'), false);
  assert.strictEqual(hasProblem(scan(0, [{ ...silent(A), ignored: true }]), {}, [], 'silent_node'), false);
  assert.strictEqual(hasProblem(null, {}, [], 'silent_node'), false);
  const known = { 'silent_node|zwave:3': { type: 'silent_node', nodeId: 'zwave:3' } };
  assert.strictEqual(hasProblem(scan(0), known, [], 'silent_node'), true, 'Z-Wave is not read');
  assert.strictEqual(hasProblem({ ...scan(0), radios: { zwave: true } }, known, [], 'silent_node'), false);
});
