'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Config = require('../lib/Config');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');

const HOUR = 60 * 60 * 1000;
const config = () => {
  const data = new Map();
  return new Config({ get: (k) => data.get(k), set: (k, v) => data.set(k, v) });
};

test('a planned silence is kept, changed and removed, and impossible hours are refused', () => {
  const c = config();
  assert.deepStrictEqual(c.get().plannedSilence, {});
  c.setPlannedSilence('zigbee:a', 23, 6);
  assert.deepStrictEqual(c.get().plannedSilence, { 'zigbee:a': { from: 23, to: 6 } });
  c.setPlannedSilence('zigbee:a', 22, 5);
  assert.deepStrictEqual(c.get().plannedSilence['zigbee:a'], { from: 22, to: 5 });
  for (const [from, to] of [[24, 3], [-1, 3], [1.5, 3], ['1', 3], [4, 4]]) {
    c.setPlannedSilence('zigbee:b', from, to);
  }
  assert.deepStrictEqual(Object.keys(c.get().plannedSilence), ['zigbee:a']);
  assert.deepStrictEqual(c.detectorOptions().plannedSilence, c.get().plannedSilence);
  c.setPlannedSilence('zigbee:a', null, null);
  assert.deepStrictEqual(c.get().plannedSilence, {});
});

test('a planned silence is read from a settings file, and a bad window is skipped', () => {
  const c = config();
  const { skipped } = c.importAll({
    app: 'io.github.marlark.mesh.analyzer',
    config: { plannedSilence: { 'zigbee:a': { from: 1, to: 5 }, 'zigbee:b': { from: 9, to: 9 }, 'zigbee:c': 'x' } },
  });
  assert.deepStrictEqual(c.get().plannedSilence, { 'zigbee:a': { from: 1, to: 5 } });
  assert.deepStrictEqual(skipped, ['plannedSilence']);
});

test('a node is not silent in its planned hours, also when the window passes midnight', () => {
  // The time zone of the test is made by hand: the hour is the timestamp in hours, modulo 24.
  const localHour = (at) => Math.floor(at / HOUR) % 24;
  const silentAt = (hour, planned) => {
    const timestamp = (1000 * 24 + hour) * HOUR;
    const node = {
      id: 'zigbee:a', name: 'Lamp', protocol: 'zigbee', role: 'endDevice', sleepy: false, unreachable: false, lastSeen: timestamp - 48 * HOUR,
    };
    return new AnomalyDetector({ localHour, plannedSilence: planned })
      .detect({ timestamp, nodes: [node], edges: [], radios: { zigbee: true } }, [])
      .some((a) => a.type === 'silent_node');
  };
  const night = { 'zigbee:a': { from: 23, to: 6 } };
  assert.strictEqual(silentAt(3, {}), true, 'without a plan');
  assert.deepStrictEqual([23, 0, 3, 5].map((h) => silentAt(h, night)), [false, false, false, false]);
  assert.deepStrictEqual([6, 12, 22].map((h) => silentAt(h, night)), [true, true, true], 'outside the window');
  assert.strictEqual(silentAt(12, { 'zigbee:a': { from: 9, to: 15 } }), false, 'a window in the day');
  assert.strictEqual(silentAt(3, { 'zigbee:other': { from: 23, to: 6 } }), true, 'another node');
  // No way to tell the hour: the plan is not used, and the problem is still told.
  assert.strictEqual(new AnomalyDetector({ plannedSilence: night })
    .detect({ timestamp: 24000 * HOUR + 3 * HOUR, nodes: [{ id: 'zigbee:a', name: 'L', protocol: 'zigbee', role: 'endDevice', unreachable: false, lastSeen: 1 }], edges: [], radios: { zigbee: true } }, [])
    .some((a) => a.type === 'silent_node'), true);
});

test('a node that reports less often than its silent time gets a longer one suggested', () => {
  const { compact, silentSuggestions } = require('../lib/history');
  // Scans every 30 minutes. The node reports at hour 0, 48, 96, 99 and 144 (gaps of 48, 48, 3 and 45 hours).
  const reports = [0, 48, 96, 99, 144].map((h) => h * HOUR);
  const scan = (hour, lastSeen, extra = []) => compact({
    timestamp: hour * HOUR,
    radios: { zigbee: true },
    nodes: [{ id: 'zigbee:a', name: 'Sensor', protocol: 'zigbee', lastSeen }, ...extra],
  });
  const lastReport = (hour) => reports.filter((r) => r <= hour * HOUR).at(-1);
  const every = (from, to, report) => Array.from({ length: (to - from) * 2 + 1 }, (_, i) => scan(from + i / 2, report(from + i / 2)));
  const states = every(0, 144, lastReport);
  const out = silentSuggestions(states, new Map([['zigbee:a', 24]]));
  // gaps: 48, 48, 3, 45 hours. Three are over 24. The second longest is 48: 48 x 1.25 = 60.
  assert.deepStrictEqual(out.nodes, [{ id: 'zigbee:a', name: 'Sensor', limit: 24, suggested: 60, gaps: 3 }]);
  // The limit is already long enough, or the node is not in the list, or it is ignored.
  assert.deepStrictEqual(silentSuggestions(states, new Map([['zigbee:a', 60]])).nodes, []);
  assert.deepStrictEqual(silentSuggestions(states, new Map()).nodes, []);
  assert.deepStrictEqual(silentSuggestions(states, new Map([['zigbee:a', 24]]), ['zigbee:a']).nodes, []);
  // One long gap is not enough: it can be a real fault.
  const once = [...every(0, 3, (h) => h * HOUR), ...every(3, 60, () => 3 * HOUR)];
  assert.deepStrictEqual(silentSuggestions(once, new Map([['zigbee:a', 24]])).nodes, []);
  // A gap in the scans (the app was off) is not a gap between reports.
  const off = [
    ...every(0, 1, () => 0), scan(50, 49 * HOUR), scan(50.5, 49 * HOUR), scan(100, 99 * HOUR), scan(100.5, 99 * HOUR),
    scan(150, 149 * HOUR), scan(150.5, 149 * HOUR),
  ];
  assert.deepStrictEqual(silentSuggestions(off, new Map([['zigbee:a', 24]])).nodes, []);
  // Without lastSeen nothing is said.
  assert.deepStrictEqual(silentSuggestions([scan(0, null), scan(60, null)], new Map([['zigbee:a', 24]])).nodes, []);
});

test('weekdays, the night after a chosen day, and a period of dates', () => {
  const { inWindow, inPeriod, unplannedHours } = require('../lib/planned');
  const friday = { from: 23, to: 6, days: [5] };
  assert.strictEqual(inWindow(friday, { hour: 23, weekday: 5 }), true);
  assert.strictEqual(inWindow(friday, { hour: 2, weekday: 6 }), true, 'Saturday night belongs to Friday');
  assert.strictEqual(inWindow(friday, { hour: 2, weekday: 5 }), false);
  assert.strictEqual(inWindow({ from: 0, to: 0, days: [6, 7] }, { hour: 13, weekday: 7 }), true);
  assert.strictEqual(inWindow({ from: 23, to: 6, days: [7] }, { hour: 2, weekday: 1 }), true, 'the week wraps');
  assert.strictEqual(inPeriod({ start: '2026-07-01', end: '2026-07-14' }, { date: '2026-07-14' }), true);
  assert.strictEqual(inPeriod({ start: '2026-07-01', end: '2026-07-14' }, { date: '2026-07-15' }), false);
  const HOUR = 3600000;
  assert.strictEqual(unplannedHours(0, 1000 * HOUR, 24, (at) => at < 999 * HOUR), 1, 'right after a long holiday');
  assert.ok(unplannedHours(0, 1000 * HOUR, 24, (at) => Math.floor(at / HOUR) % 24 < 8) > 24, 'a dead node is still found');
});

test('the local date follows the calendar over a change to daylight saving time', () => {
  const { localTime } = require('../lib/report');
  const night = localTime(Date.parse('2026-03-29T01:30:00Z'), 'Europe/Stockholm');
  assert.deepStrictEqual([night.date, night.weekday, night.hour], ['2026-03-29', 7, 3]);
});

test('a node does not alarm the moment its period ends', () => {
  const AnomalyDetector = require('../lib/engine/AnomalyDetector');
  const { localTime } = require('../lib/report');
  const lastSeen = Date.parse('2026-07-01T00:00:00Z');
  const detect = (now) => new AnomalyDetector({
    plannedPeriods: { 'zigbee:a': { start: '2026-07-01', end: '2026-07-14' } },
    localDay: (at) => localTime(at, 'UTC'),
    localHour: (at) => localTime(at, 'UTC').hour,
  }).detect({
    timestamp: Date.parse(now),
    nodes: [{ id: 'zigbee:a', protocol: 'zigbee', role: 'end_device', name: 'a', lastSeen }],
    edges: [],
  }).filter((a) => a.type === 'silent_node').length;
  assert.strictEqual(detect('2026-07-10T12:00:00Z'), 0);
  assert.strictEqual(detect('2026-07-15T01:00:00Z'), 0);
  assert.strictEqual(detect('2026-07-16T02:00:00Z'), 1);
});

test('with a period, the hours of the nightly window do not count either', () => {
  const AnomalyDetector = require('../lib/engine/AnomalyDetector');
  const { localTime } = require('../lib/report');
  const found = new AnomalyDetector({
    silentHours: 6,
    plannedSilence: { 'zigbee:a': { from: 23, to: 6 } },
    plannedPeriods: { 'zigbee:a': { start: '2026-01-01', end: '2026-01-02' } },
    localDay: (at) => localTime(at, 'UTC'),
    localHour: (at) => localTime(at, 'UTC').hour,
  }).detect({
    timestamp: Date.parse('2026-07-02T07:00:00Z'),
    nodes: [{
      id: 'zigbee:a', protocol: 'zigbee', role: 'end_device', name: 'a', lastSeen: Date.parse('2026-07-01T23:00:00Z'),
    }],
    edges: [],
  });
  assert.deepStrictEqual(found.filter((a) => a.type === 'silent_node'), []);
});

test('a node does not alarm the moment its nightly window ends', () => {
  const AnomalyDetector = require('../lib/engine/AnomalyDetector');
  const found = (now, lastSeen, planned = { 'zigbee:a': { from: 23, to: 6 } }) => new AnomalyDetector({
    silentHours: 6, plannedSilence: planned, localHour: (at) => new Date(at).getUTCHours(),
  }).detect({
    timestamp: Date.parse(now),
    nodes: [{
      id: 'zigbee:a', protocol: 'zigbee', role: 'end_device', name: 'a', lastSeen: Date.parse(lastSeen),
    }],
    edges: [],
  }).filter((a) => a.type === 'silent_node').length;
  assert.strictEqual(found('2026-07-02T06:30:00Z', '2026-07-01T22:30:00Z'), 0, 'right after the night');
  assert.strictEqual(found('2026-07-02T14:30:00Z', '2026-07-01T22:30:00Z'), 1, 'still silent in the afternoon');
  assert.strictEqual(found('2026-07-05T06:30:00Z', '2026-07-01T22:30:00Z'), 1, 'dead for days');
  assert.strictEqual(found('2026-07-02T06:30:00Z', '2026-07-01T22:30:00Z', {}), 1, 'without a window');
});
