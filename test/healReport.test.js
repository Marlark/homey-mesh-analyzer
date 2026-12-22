'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  routeOf, routeChanged, addHeal, healReport, MAX_HEALS,
} = require('../lib/healReport');

const node = (id, extra = {}) => ({ id, name: id.toUpperCase(), role: 'router', ...extra });
const edge = (source, target, routeKnown = true) => ({ source, target, routeKnown });
const mesh = (parentOfA) => ({
  nodes: [node('zwave:1', { role: 'coordinator' }), node('zwave:2'), node('zwave:3'), node('zwave:4', { role: 'endDevice' })],
  edges: [edge('zwave:2', 'zwave:1'), edge('zwave:3', 'zwave:2'), edge('zwave:4', parentOfA)],
});

test('the route of a node: the parent and the hops to the controller', () => {
  assert.deepStrictEqual(routeOf(mesh('zwave:3'), 'zwave:4'), { parentId: 'zwave:3', parentName: 'ZWAVE:3', hops: 3 });
  assert.deepStrictEqual(routeOf(mesh('zwave:1'), 'zwave:4'), { parentId: 'zwave:1', parentName: 'ZWAVE:1', hops: 1 });
});

test('unknown routes, unknown nodes, loops and lost parents do not crash and do not invent hops', () => {
  assert.strictEqual(routeOf(null, 'zwave:4'), null);
  assert.strictEqual(routeOf({ nodes: [] }, 'zwave:4'), null);
  assert.strictEqual(routeOf(mesh('zwave:3'), 'zwave:99'), null);
  const unknown = mesh('zwave:3');
  unknown.edges[2].routeKnown = false;
  assert.strictEqual(routeOf(unknown, 'zwave:4'), null);
  const loop = { nodes: [node('a'), node('b')], edges: [edge('a', 'b'), edge('b', 'a')] };
  assert.deepStrictEqual(routeOf(loop, 'a'), { parentId: 'b', parentName: 'B', hops: null });
  const lost = { nodes: [node('a')], edges: [edge('a', 'gone')] };
  assert.deepStrictEqual(routeOf(lost, 'a'), { parentId: 'gone', parentName: 'gone', hops: null });
});

test('a route has changed only when both are known and the parent is another one', () => {
  const a = { parentId: 'x', parentName: 'X', hops: 1 };
  assert.strictEqual(routeChanged(a, { ...a, parentId: 'y' }), true);
  assert.strictEqual(routeChanged(a, a), false);
  assert.strictEqual(routeChanged(null, a), false);
  assert.strictEqual(routeChanged(a, null), false);
});

test('saved heals: newest first, at most 20, and a bad entry is not saved', () => {
  let list = [];
  for (let i = 0; i < 25; i += 1) list = addHeal(list, { nodeId: 'zwave:2', startedAt: i, at: i + 1, result: 'done' });
  assert.strictEqual(list.length, MAX_HEALS);
  assert.strictEqual(list[0].startedAt, 24);
  assert.strictEqual(addHeal(list, { nodeId: 'zwave:2', startedAt: 'x', at: 1, result: 'done' }), list);
  const kept = addHeal([], { nodeId: 'a', startedAt: 1, at: 2, result: 'done', before: { parentId: 5 }, after: { parentId: 'p', parentName: 'P', hops: 1 } });
  assert.deepStrictEqual([kept[0].before, kept[0].after.parentId], [null, 'p'], 'a broken route is dropped');
  assert.deepStrictEqual(addHeal('nonsense', { nodeId: 'a', startedAt: 1, at: 2, result: 'done' }).length, 1);
});

test('the answer time before and after comes from the measurements, and is missing where there are none', () => {
  const heal = {
    nodeId: 'zwave:2', startedAt: 1000, at: 2000, result: 'done', before: { parentId: 'a', parentName: 'A', hops: 2 }, after: { parentId: 'b', parentName: 'B', hops: 1 },
  };
  const series = { 'zwave:2': [[500, 80], [900, null], [950, 70], [2500, null], [3000, 40], [4000, 30]] };
  const [report] = healReport([heal], series);
  assert.deepStrictEqual(report.latency, { before: 70, after: 40 }, 'a node that did not answer is not an answer time');
  assert.strictEqual(report.changed, true);
  assert.deepStrictEqual(healReport([heal], {})[0].latency, { before: null, after: null });
  assert.deepStrictEqual(healReport(undefined, series), []);
  assert.deepStrictEqual(healReport([heal], { 'zwave:2': 'x' })[0].latency, { before: null, after: null });
});
