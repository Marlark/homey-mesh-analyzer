'use strict';

const test = require('node:test');
const assert = require('node:assert');

test('the silence level has four steps and an unknown time gives none', async () => {
  const { silenceLevel } = await import('../lib/silence.mjs');
  const now = 100 * 3600 * 1000;
  const ago = (hours) => now - hours * 3600 * 1000;
  assert.deepStrictEqual([0.5, 1, 5.9, 6, 23.9, 24, 500].map((h) => silenceLevel(ago(h), now)), [0, 1, 1, 2, 2, 3, 3]);
  assert.strictEqual(silenceLevel(null, now), 0);
  assert.strictEqual(silenceLevel(undefined, now), 0);
  assert.strictEqual(silenceLevel(now + 5000, now), 0, 'a time in the future is not silence');
  const { silenceOf } = await import('../lib/silence.mjs');
  assert.strictEqual(silenceOf({ protocol: 'zigbee', lastSeen: ago(30) }, now), 3);
  assert.strictEqual(silenceOf({ protocol: 'zwave', lastSeen: ago(30) }, now), 0, 'a Z-Wave time is a change of a value, not a report');
  assert.strictEqual(silenceOf({ protocol: 'matter', lastSeen: ago(30) }, now), 0);
});
