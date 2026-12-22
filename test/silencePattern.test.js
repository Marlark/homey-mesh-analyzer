'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { compact, silenceStarts } = require('../lib/history');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN = 60 * 1000;
// Everything is counted in UTC here, so the tests do not depend on the time zone.
const utc = (at) => ({ day: String(Math.floor(at / DAY)), hour: Math.floor((at % DAY) / HOUR) });
const NOW = 100 * DAY;
const ev = (id, daysAgo, hour, minute = 0) => ({
  id, name: id, at: NOW - daysAgo * DAY + hour * HOUR + minute * MIN,
});

test('silence at about the same time on several days is a pattern', async () => {
  const { silencePatterns } = await import('../web-ui/src/silencePattern.js');
  const events = [1, 2, 3, 4, 5].flatMap((d) => [ev('a', d, 3, 20), ev('b', d, 4, 10)]);
  const found = silencePatterns(events, NOW - 6 * DAY, NOW, utc);
  assert.strictEqual(found.length, 1);
  assert.deepStrictEqual([found[0].from, found[0].to, found[0].days], [3, 5, 5]);
  assert.deepStrictEqual(found[0].nodes.map((n) => [n.id, n.days]), [['a', 5], ['b', 5]]);
});

test('too few days, spread out times and no data are no pattern', async () => {
  const { silencePatterns } = await import('../web-ui/src/silencePattern.js');
  const two = [1, 2].map((d) => ev('a', d, 3));
  assert.deepStrictEqual(silencePatterns(two, NOW - 3 * DAY, NOW, utc), []);
  const spread = [1, 2, 3, 4, 5].map((d) => ev('a', d, 2 + d * 3));
  assert.deepStrictEqual(silencePatterns(spread, NOW - 6 * DAY, NOW, utc), []);
  const rare = [1, 2, 3].map((d) => ev('a', d, 3));
  assert.deepStrictEqual(silencePatterns(rare, NOW - 20 * DAY, NOW, utc), [], 'under half of the days');
  assert.deepStrictEqual(silencePatterns([], NOW - DAY, NOW, utc), []);
  assert.deepStrictEqual(silencePatterns(rare, null, NOW, utc), []);
});

test('two separate times of day are two patterns, and a window around midnight works', async () => {
  const { silencePatterns } = await import('../web-ui/src/silencePattern.js');
  const events = [1, 2, 3].flatMap((d) => [ev('a', d, 3), ev('b', d, 15), ev('c', d, 23, 30)]);
  const found = silencePatterns(events, NOW - 4 * DAY, NOW, utc);
  assert.strictEqual(found.length, 3);
  const covers = (hour) => found.some((p) => p.from === hour || (p.from + 1) % 24 === hour);
  assert.deepStrictEqual([3, 15, 23].map(covers), [true, true, true]);
});

const state = (at, silentIds, ids = ['zigbee:a', 'zigbee:b']) => compact({
  timestamp: at,
  radios: { zigbee: true },
  nodes: ids.map((id) => ({ id, name: id })),
  anomalies: silentIds.map((nodeId) => ({ type: 'silent_node', nodeId })),
});

test('the times at which nodes became silent come from the stored scans', () => {
  const states = [
    state(0, ['zigbee:b']), // silent from the start: no time known
    state(15 * MIN, ['zigbee:a', 'zigbee:b']),
    state(30 * MIN, ['zigbee:a']),
    state(45 * MIN, []),
    state(60 * MIN, ['zigbee:b']),
    state(5 * HOUR, []), // a long pause
    state(5 * HOUR + 15 * MIN, ['zigbee:a']),
  ];
  const { since, events } = silenceStarts(states, []);
  assert.strictEqual(since, 0);
  assert.deepStrictEqual(events.map((e) => [e.id, e.at]), [['zigbee:a', 15 * MIN], ['zigbee:b', 60 * MIN], ['zigbee:a', 5 * HOUR + 15 * MIN]]);
  assert.deepStrictEqual(silenceStarts(states, ['zigbee:a']).events.map((e) => e.id), ['zigbee:b']);
  assert.deepStrictEqual(silenceStarts([], []), { since: null, events: [] });
});
