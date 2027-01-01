'use strict';

const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../lib/holiday.mjs');

test('the days to a date are calendar days, also over daylight saving time', async () => {
  const { daysUntil } = await load();
  const now = new Date(2027, 2, 27, 23, 30).getTime();
  assert.strictEqual(daysUntil('2027-03-29', now), 2);
  assert.strictEqual(daysUntil('2027-03-27', now), null, 'today');
  assert.strictEqual(daysUntil('', now), null);
});

test('batteries that run out, that are low, and that cannot be told', async () => {
  const { holidayCheck } = await load();
  const node = (id, battery) => ({ id, name: id, role: 'end_device', battery });
  const found = holidayCheck({
    nodes: [
      node('out', { level: 30 }), node('low', { level: 15 }), node('alarm', { level: null, alarm: true }),
      node('fine', { level: 80 }), node('unknown', { level: 60 }), node('skipped', { level: 1 }), { id: 'mains', name: 'mains' },
    ],
  }, { out: 10, fine: 200 }, { days: 14, ignored: ['skipped'] });
  assert.deepStrictEqual(found.runsOut.map((n) => n.id), ['out']);
  assert.deepStrictEqual(found.low.map((n) => n.id), ['alarm', 'low']);
  assert.deepStrictEqual([found.unknown, found.fine], [1, 1]);
});
