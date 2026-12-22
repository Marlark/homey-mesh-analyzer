'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { updateKnown } = require('../lib/changes');

const DAY = 24 * 60 * 60 * 1000;
const anomaly = (extra = {}) => ({ type: 'tx_failure', nodeId: 'zigbee:a', nodeName: 'A', ...extra });
const snap = (timestamp, anomalies) => ({ timestamp, nodes: [], anomalies, radios: { zigbee: true, zwave: true } });
const options = { remindMs: 3 * DAY, canRemind: true };

/** Scans every 12 hours with the same problem. Returns what each scan gave. */
function run(days, extraOptions = {}, anomalies = [anomaly()]) {
  let known = {};
  const result = [];
  for (let at = 0; at <= days * DAY; at += DAY / 2) {
    const r = updateKnown(known, snap(at, anomalies), { ...options, ...extraOptions });
    known = r.known;
    result.push(r);
  }
  return result;
}

test('a problem that stays is told once more after the days, and only once', () => {
  const reminders = run(10).map((r) => r.reminders.length);
  assert.strictEqual(reminders.reduce((a, b) => a + b, 0), 1);
  assert.strictEqual(reminders[6], 1, 'at 3 days, the seventh scan');
  assert.strictEqual(reminders.slice(0, 6).reduce((a, b) => a + b, 0), 0);
});

test('nothing is told when it is off, when a notice cannot be sent, or for ignored problems', () => {
  const total = (results) => results.reduce((sum, r) => sum + r.reminders.length, 0);
  assert.strictEqual(total(run(10, { remindMs: 0 })), 0);
  assert.strictEqual(total(run(10, { canRemind: false })), 0);
  assert.strictEqual(total(run(10, {}, [anomaly({ ignored: true })])), 0);
});

test('a reminder that could not be sent waits and is not used up', () => {
  let known = {};
  const sends = [];
  for (let at = 0; at <= 6 * DAY; at += DAY / 2) {
    const quiet = at >= 3 * DAY && at < 5 * DAY;
    const r = updateKnown(known, snap(at, [anomaly()]), { ...options, canRemind: !quiet });
    known = r.known;
    if (r.reminders.length) sends.push(at / DAY);
  }
  assert.deepStrictEqual(sends, [5]);
});

test('a problem that goes away and comes back starts again, and the time counts from the announcement', () => {
  let known = updateKnown({}, snap(0, [anomaly()]), options).known;
  known = updateKnown(known, snap(2 * DAY, []), options).known;
  known = updateKnown(known, snap(2.5 * DAY, [anomaly()]), options).known;
  const early = updateKnown(known, snap(5 * DAY, [anomaly()]), options);
  assert.strictEqual(early.reminders.length, 0, 'only 2.5 days since it came back');
  const later = updateKnown(early.known, snap(5.6 * DAY, [anomaly()]), options);
  assert.strictEqual(later.reminders.length, 1);
});

test('a problem that waits for its first notice is not reminded before it is announced', () => {
  const first = updateKnown({}, snap(0, [anomaly()]), { ...options, notBefore: Infinity, confirmMs: 1 });
  const later = updateKnown(first.known, snap(4 * DAY, [anomaly()]), { ...options, notBefore: Infinity, confirmMs: 1 });
  assert.deepStrictEqual([later.appeared.length, later.reminders.length], [0, 0]);
  const open = updateKnown(later.known, snap(4 * DAY + 1000, [anomaly()]), { ...options, confirmMs: 1 });
  assert.deepStrictEqual([open.appeared.length, open.reminders.length], [1, 0]);
});
