'use strict';

const test = require('node:test');
const assert = require('node:assert');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');
const { updateKnown } = require('../lib/changes');
const { addSolved } = require('../lib/solvedLog');

const HOUR = 60 * 60 * 1000;

const at = (hour) => Date.UTC(2027, 0, 2, hour);

test('a Z-Wave node is not told as silent right after a planned night', () => {
  const detector = new AnomalyDetector({
    silentHours: 12,
    plannedSilence: { 'zwave:2': { from: 22, to: 6 } },
    localHour: (time) => new Date(time).getUTCHours(),
  });
  const node = (lastSeen) => ({
    id: 'zwave:2', protocol: 'zwave', role: 'node', name: 'Garden', unreachable: true, lastSeen,
  });
  const found = (now, lastSeen) => detector.detect({
    timestamp: now, nodes: [node(lastSeen)], edges: [], radios: { zwave: true },
  }, []).filter((a) => a.type === 'silent_node').length;
  const evening = at(-3); // 21:00 the day before
  assert.strictEqual(found(at(7), evening), 0, 'just after the night');
  assert.strictEqual(found(at(23), evening), 0, 'planned again');
  assert.strictEqual(found(at(7) + 24 * HOUR, evening), 1, 'still no answer a day later');
  assert.strictEqual(found(at(9), at(7)), 1, 'heard after the night, then gone: at once');
});

test('a node that was already told as silent gets no new wait after a planned night', () => {
  const options = { silentHours: 12, plannedSilence: { 'zwave:2': { from: 22, to: 6 } }, localHour: (time) => new Date(time).getUTCHours() };
  const scan = (lastSeen) => ({
    timestamp: at(7), edges: [], radios: { zwave: true },
    nodes: [{ id: 'zwave:2', protocol: 'zwave', role: 'node', name: 'Garden', unreachable: true, lastSeen }],
  });
  const found = (toldSilent, lastSeen) => new AnomalyDetector({ ...options, toldSilent }).detect(scan(lastSeen), []).length;
  assert.strictEqual(found({ 'zwave:2': at(-4) }, at(-4)), 1, 'dead before the night');
  assert.strictEqual(found({ 'zwave:2': at(-40) }, at(-4)), 0, 'heard since it was told');
});

test('what was solved is returned with its start, also when only acknowledged', () => {
  const node = { id: 'zigbee:1', name: 'Lamp', lastSeen: 50 };
  const old = {
    type: 'silent_node', nodeId: node.id, reason: 'not_seen', lastSeen: 1,
  };
  const scan = {
    timestamp: 100, anomalies: [], nodes: [node], radios: { zigbee: true },
  };
  const told = updateKnown({ 'silent_node|zigbee:1': { ...old, since: 5 } }, scan, {});
  assert.strictEqual(told.solved[0].since, 5);
  assert.deepStrictEqual(told.quiet, []);
  const acked = { 'silent_node|zigbee:1': { ...old, acked: true, confirmed: false, firstSeen: 7 } };
  const result = updateKnown(acked, scan, {});
  assert.deepStrictEqual(result.solved, []);
  assert.strictEqual(result.quiet[0].since, 7);
  assert.deepStrictEqual(updateKnown(acked, scan, { settling: true }).quiet, []);
});

test('the log keeps 90 days', () => {
  const entry = { type: 'silent_node', node: { id: 'a', name: 'A' }, since: 1 };
  const day = 24 * HOUR;
  const first = addSolved([], [entry], 0);
  assert.strictEqual(addSolved(first, [entry], 10 * day).length, 2);
  assert.strictEqual(addSolved(first, [entry], 100 * day).length, 1);
});
