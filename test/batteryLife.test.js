'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { batteryLifetimes, fastDrains } = require('../lib/batteryLife');
const { fallPerDay, falls, daysLeft } = require('../lib/batteryHistory');

const DAY = 24 * 60 * 60 * 1000;
const node = (id, extra = {}) => ({
  id, name: id.toUpperCase(), role: 'endDevice', manufacturer: 'Acme', model: 'Door', battery: { level: 50 }, ...extra,
});
const change = (followedDays, whole = true) => ({ at: 1, followedDays, whole });

test('the lifetime per model uses only changes that have an earlier change, and the shortest model comes first', () => {
  const saved = {
    a: [change(null, false), change(400), change(380)],
    b: [change(300, false)],
    c: [change(200)],
    d: [change(5)],
  };
  const nodes = [node('a'), node('b'), node('c', { model: 'Leak', manufacturer: null }), node('d', { model: 'Tiny' }), node('hub', { role: 'coordinator' })];
  const list = batteryLifetimes(saved, nodes);
  assert.deepStrictEqual(list.map((m) => [m.model, m.batteries, m.nodes, m.averageDays, m.shortestDays, m.longestDays]), [
    ['Leak', 1, 1, 200, 200, 200],
    ['Door', 2, 1, 390, 380, 400],
  ]);
  assert.strictEqual(list[0].manufacturer, null);
});

test('nodes without a model or a history, and bad input, give an empty list', () => {
  assert.deepStrictEqual(batteryLifetimes({ a: [change(100)] }, [node('a', { model: null })]), []);
  assert.deepStrictEqual(batteryLifetimes({}, [node('a')]), []);
  assert.deepStrictEqual(batteryLifetimes(null, null), []);
  assert.deepStrictEqual(batteryLifetimes({ a: 'x' }, [node('a')]), []);
  assert.deepStrictEqual(batteryLifetimes({ a: [{ whole: true, followedDays: 'x' }, null] }, [node('a')]), []);
});

test('a battery that falls three times faster than the middle of its model is listed', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id) => node(id));
  const result = fastDrains(nodes, { a: 0.3, b: 0.3, c: 0.3, d: 1.5 });
  assert.deepStrictEqual(result.map((r) => [r.id, r.perDay, r.normalPerDay, r.times]), [['d', 1.5, 0.3, 5]]);
});

test('too few nodes, too small a difference, ignored nodes and other models are not listed', () => {
  const three = ['a', 'b', 'c'].map((id) => node(id));
  assert.strictEqual(fastDrains(three.slice(0, 2), { a: 0.1, b: 5 }).length, 0, 'two nodes are too few to compare');
  assert.strictEqual(fastDrains(three, { a: 0.05, b: 0.05, c: 0.2 }).length, 0, 'a small difference is noise');
  assert.strictEqual(fastDrains(three, { a: 0.3, b: 0.3, c: 2 }, ['c']).length, 0, 'ignored');
  const mixed = [node('a'), node('b'), node('c', { model: 'Other' })];
  assert.strictEqual(fastDrains(mixed, { a: 0.3, b: 0.3, c: 5 }).length, 0, 'models are not mixed');
  assert.deepStrictEqual(fastDrains(null, null), []);
  assert.deepStrictEqual(fastDrains(three, { a: -1, b: 0, c: NaN }), []);
});

test('the fall per day and the days left come from the same line', () => {
  const series = [[0, 90], [10 * DAY, 80], [20 * DAY, 70], [30 * DAY, 60]];
  assert.strictEqual(fallPerDay(series), 1);
  assert.strictEqual(daysLeft(series), 60);
  assert.strictEqual(fallPerDay([[0, 90], [DAY, 89]]), null, 'too short');
  assert.strictEqual(fallPerDay([[0, 90], [20 * DAY, 90]]), null, 'no fall');
  assert.deepStrictEqual(falls({ a: series, b: [[0, 50]] }), { a: 1 });
});
