'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { isMinor, summaryDue, localDay } = require('../lib/dailySummary');

test('only the smaller problem types are minor', () => {
  assert.deepStrictEqual(['low_battery', 'route_flapping', 'tx_failure', 'silent_node', 'overloaded_router'].map(isMinor), [true, true, true, false, false]);
});

test('the summary is due once per local day, from 08:00', () => {
  const now = Date.UTC(2026, 11, 22, 10, 0); // 11:00 in Stockholm
  assert.strictEqual(localDay(now, 'Europe/Stockholm'), '2026-12-22');
  assert.deepStrictEqual(summaryDue(now, 'Europe/Stockholm', 11, undefined), { due: true, day: '2026-12-22' });
  assert.strictEqual(summaryDue(now, 'Europe/Stockholm', 11, '2026-12-22').due, false, 'already sent today');
  assert.strictEqual(summaryDue(now, 'Europe/Stockholm', 11, '2026-12-21').due, true);
  assert.strictEqual(summaryDue(now, 'Europe/Stockholm', 7, undefined).due, false, 'not in the night');
  // A day in the time zone of the Homey, not in UTC.
  assert.strictEqual(localDay(Date.UTC(2026, 11, 22, 23, 30), 'Europe/Stockholm'), '2026-12-23');
});
