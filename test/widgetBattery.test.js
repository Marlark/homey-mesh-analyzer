'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { widgetStatus, nextBattery } = require('../lib/widgetStatus');

const node = (id, extra = {}) => ({
  id, name: id.toUpperCase(), zone: null, role: 'endDevice', battery: { level: 50, alarm: false, updatedAt: 1 }, ...extra,
});
const latest = {
  timestamp: 5000,
  nodes: [node('a'), node('b', { zone: 'Hall', battery: { level: 12, alarm: false } }), node('c'), node('d', { battery: null }), node('hub', { role: 'coordinator' })],
  anomalies: [],
  metrics: { score: 90, anomalies: 0 },
};

test('the battery that runs out first is chosen, with its zone and level', () => {
  assert.deepStrictEqual(nextBattery(latest, { a: 40, b: 9, c: 20 }), { name: 'B', zone: 'Hall', days: 9, level: 12 });
});

test('ignored nodes, the controller, nodes without a battery and without a forecast are left out', () => {
  assert.deepStrictEqual(nextBattery(latest, { b: 9, a: 40 }, ['b']).name, 'A');
  assert.strictEqual(nextBattery(latest, { hub: 1, d: 2 }), null);
  assert.strictEqual(nextBattery(latest, {}), null);
  assert.strictEqual(nextBattery(latest, { a: 'soon', b: null, c: NaN }), null);
});

test('the widget only gets the battery part when the view asks for it', () => {
  assert.strictEqual('nextBattery' in widgetStatus({ latest }), false);
  assert.strictEqual(widgetStatus({ latest, forecasts: { a: 30 } }).nextBattery.name, 'A');
  assert.strictEqual(widgetStatus({ latest, forecasts: {} }).nextBattery, null);
});
