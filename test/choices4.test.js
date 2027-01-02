'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { updateKnown } = require('../lib/changes');
const { stillThere } = require('../lib/quietHours');

const node = (extra = {}) => ({
  id: 'zigbee:1', name: 'Lamp', protocol: 'zigbee', lastSeen: 1, ...extra,
});
const problem = (type, details) => ({
  type, nodeId: 'zigbee:1', nodeName: 'Lamp', details,
});
const scan = (timestamp, anomalies, n = node()) => ({
  timestamp, anomalies, nodes: [n], radios: { zigbee: true },
});
const ackAll = (known) => Object.fromEntries(Object.entries(known).map(([k, v]) => [k, { ...v, acked: true }]));
const silent = problem('silent_node', { reason: 'silent' });

test('an acknowledged problem that was never told gives nothing, also when solved', () => {
  const first = updateKnown({}, scan(0, [silent]), { confirmMs: 10 });
  const later = updateKnown(ackAll(first.known), scan(20, [silent]), { confirmMs: 10 });
  assert.deepStrictEqual(later.appeared, []);
  assert.strictEqual(later.known['silent_node|zigbee:1'].acked, true);
  const solved = updateKnown(later.known, scan(30, [], node({ lastSeen: 25 })), { confirmMs: 10 });
  assert.deepStrictEqual([solved.solved, solved.recovered, solved.known], [[], [], {}]);
  assert.strictEqual(updateKnown(solved.known, scan(40, [silent]), {}).appeared.length, 1, 'back again: told');
});

test('an acknowledged problem gets no reminder but its return is told', () => {
  const first = updateKnown({}, scan(0, [silent]), {});
  const later = updateKnown(ackAll(first.known), scan(100, [silent]), { remindMs: 10, canRemind: true });
  assert.deepStrictEqual(later.reminders, []);
  assert.strictEqual(updateKnown(later.known, scan(200, [], node({ lastSeen: 150 })), {}).recovered.length, 1);
});

test('an acknowledgement of one type does not silence another', () => {
  const first = updateKnown({}, scan(0, [problem('low_battery')]), {});
  const next = updateKnown(ackAll(first.known), scan(1, [problem('low_battery'), silent]), {});
  assert.deepStrictEqual(next.appeared.map((a) => a.type), ['silent_node']);
  assert.deepStrictEqual(stillThere([problem('low_battery'), silent], next.known).map((p) => p.type), ['silent_node']);
});

test('an acknowledgement stays while the data is missing', () => {
  const first = updateKnown({}, scan(0, [problem('tx_failure')]), {});
  const few = updateKnown(ackAll(first.known), scan(1, [], node({ recent: { tx: 1 } })), {});
  assert.strictEqual(few.known['tx_failure|zigbee:1'].acked, true);
  const down = updateKnown(few.known, { ...scan(2, []), radios: { zigbee: false } }, {});
  assert.strictEqual(down.known['tx_failure|zigbee:1'].acked, true);
  const fine = updateKnown(down.known, scan(3, [], node({ recent: { tx: 1000 } })), {});
  assert.deepStrictEqual(fine.known, {});
});
