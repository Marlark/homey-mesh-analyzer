'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { healthMetrics } = require('../lib/engine/AnomalyDetector');

const snapshot = (anomalies, radios = { zigbee: true, zwave: false, matter: false }) => ({
  radios, nodes: [], anomalies,
});
const make = (type, count, extra = {}) => Array.from({ length: count }, (_, i) => ({ type, nodeId: `${type}:${i}`, ...extra }));

test('the explanation gives the same score as the health, for many combinations of problems', async () => {
  const { scoreBreakdown } = await import('../lib/scoreBreakdown.mjs');
  let checked = 0;
  for (let overloaded = 0; overloaded <= 12; overloaded += 1) {
    for (let silent = 0; silent <= 4; silent += 1) {
      for (let flapping = 0; flapping <= 4; flapping += 1) {
        for (let failed = 0; failed <= 6; failed += 1) {
          for (let battery = 0; battery <= 2; battery += 1) {
            const anomalies = [
              ...make('overloaded_router', overloaded), ...make('silent_node', silent),
              ...make('route_flapping', flapping), ...make('tx_failure', failed),
              ...make('low_battery', battery), ...make('silent_node', 1, { ignored: true }),
            ];
            const snap = snapshot(anomalies);
            assert.strictEqual(scoreBreakdown(snap).score, healthMetrics(snap, anomalies).score, JSON.stringify([overloaded, silent, flapping, failed, battery]));
            checked += 1;
          }
        }
      }
    }
  }
  assert.strictEqual(checked, 13 * 5 * 5 * 7 * 3);
});

test('the explanation lists each kind with its count, points and loss, and ignored nodes are left out', async () => {
  const { scoreBreakdown } = await import('../lib/scoreBreakdown.mjs');
  const result = scoreBreakdown(snapshot([
    ...make('silent_node', 2), ...make('silent_node', 1, { ignored: true }), ...make('low_battery', 3),
  ]));
  assert.strictEqual(result.score, 90);
  assert.deepStrictEqual(result.items.map((i) => [i.type, i.count, i.points, i.loss]), [
    ['silent_node', 2, 5, 10],
    ['low_battery', 3, 0, 0],
  ]);
});

test('failed sends take at most 15 points and the explanation says so', async () => {
  const { scoreBreakdown } = await import('../lib/scoreBreakdown.mjs');
  const result = scoreBreakdown(snapshot(make('tx_failure', 5)));
  const item = result.items[0];
  assert.deepStrictEqual([item.loss, item.capped, item.max, result.score], [15, true, 15, 85]);
  assert.strictEqual(scoreBreakdown(snapshot(make('tx_failure', 3))).items[0].capped, false);
});

test('the score stops at 0 and no score is given without a radio', async () => {
  const { scoreBreakdown } = await import('../lib/scoreBreakdown.mjs');
  const low = scoreBreakdown(snapshot(make('overloaded_router', 11)));
  assert.deepStrictEqual([low.score, low.floor], [0, true]);
  assert.strictEqual(scoreBreakdown(snapshot([], { zigbee: false, zwave: false, matter: false })).score, null);
});

test('every kind of problem that takes points is in the list on the page', async () => {
  const { TYPES } = await import('../lib/scoreBreakdown.mjs');
  const { POINTS } = await import('../lib/priorities.mjs');
  assert.deepStrictEqual([...TYPES].sort(), Object.keys(POINTS).sort());
});
