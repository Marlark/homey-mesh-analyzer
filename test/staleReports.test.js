'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { reportOf } = require('../lib/collectors/common');

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const node = (id, ago, extra = {}) => ({
  id, name: id, zone: null, role: 'endDevice', unreachable: false, report: ago === null ? null : { updatedAt: NOW - ago * DAY }, ...extra,
});

test('the last report is the newest measured value, without the battery', () => {
  assert.strictEqual(reportOf({ capabilitiesObj: { measure_battery: { lastUpdated: 9 } } }), null);
  assert.strictEqual(reportOf({ capabilitiesObj: { onoff: { lastUpdated: 9 } } }), null);
  assert.strictEqual(reportOf({}), null);
  assert.strictEqual(reportOf(undefined), null);
  assert.deepStrictEqual(reportOf({ capabilitiesObj: {
    measure_temperature: { lastUpdated: '1970-01-01T00:00:01.000Z' },
    measure_humidity: { lastUpdated: 5000 },
    measure_battery: { lastUpdated: 99999 },
    onoff: { lastUpdated: 99999 },
  } }), { updatedAt: 5000 });
});

test('nodes without a report for the days are listed, the longest first', async () => {
  const { staleReporters } = await import('../lib/staleReports.mjs');
  const snapshot = {
    timestamp: NOW,
    nodes: [
      node('a', 5), node('b', 3), node('c', 2.9), node('d', null), node('e', 10, { unreachable: true }),
      node('f', 10), node('g', 10), node('h', 10, { role: 'coordinator' }), node('i', 7, { zone: 'Hall' }),
    ],
    anomalies: [{ type: 'silent_node', nodeId: 'f' }, { type: 'tx_failure', nodeId: 'g', ignored: true }],
  };
  assert.deepStrictEqual(staleReporters(snapshot, 3).map((n) => [n.id, n.days]), [['i', 7], ['a', 5], ['b', 3]]);
  assert.strictEqual(staleReporters(snapshot, 3)[0].zone, 'Hall');
  assert.deepStrictEqual(staleReporters(snapshot, 0), []);
  assert.deepStrictEqual(staleReporters({}, 3), []);
});
