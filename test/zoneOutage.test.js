'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { splitZoneOutage } = require('../lib/outage');

const MIN = 60 * 1000;
const node = (id, zone, extra = {}) => ({
  id, name: id, zone, lastSeen: 1000 * MIN, sleepy: false, ...extra,
});
const known = (...ids) => Object.fromEntries(ids.map((id) => [`silent_node|${id}`, { type: 'silent_node', nodeId: id, since: 2000 * MIN }]));
const problem = (nodeId) => ({ type: 'silent_node', nodeId, nodeName: nodeId });
const run = (waiting, memory, nodes, extra = {}) => splitZoneOutage(waiting.map(problem), memory, nodes, { minNodes: 3, windowMs: 30 * MIN, ...extra });

test('nodes told in earlier scans count, and the new one is part of the zone notice', () => {
  const nodes = ['a', 'b', 'c'].map((id, i) => node(id, 'Kitchen', { lastSeen: (1000 + i * 10) * MIN }));
  const result = run(['c'], known('a', 'b', 'c'), nodes);
  assert.deepStrictEqual(result.groups.map((g) => [g.zone, g.members.length]), [['Kitchen', 3]]);
  assert.deepStrictEqual(result.rest, []);
});

test('nothing without a new one, with two zones, with a paused or a battery node, or far apart', () => {
  const nodes = [node('a', 'Kitchen'), node('b', 'Kitchen'), node('c', 'Kitchen')];
  const all = known('a', 'b', 'c');
  assert.deepStrictEqual(run([], all, nodes).groups, []);
  assert.deepStrictEqual(run(['c'], all, [nodes[0], nodes[1], node('c', 'Hall')]).groups, []);
  assert.deepStrictEqual(run(['c'], all, nodes, { paused: ['a'] }).groups, []);
  assert.deepStrictEqual(run(['c'], all, [nodes[0], nodes[1], node('c', 'Kitchen', { sleepy: true })]).groups, []);
  assert.deepStrictEqual(run(['c'], all, [nodes[0], nodes[1], node('c', 'Kitchen', { lastSeen: 1 })]).groups, []);
});

test('nodes without a last contact are compared by when they were found silent', () => {
  const nodes = ['a', 'b', 'c'].map((id) => node(id, 'Garage', { lastSeen: null }));
  assert.strictEqual(run(['a'], known('a', 'b', 'c'), nodes).groups.length, 1);
});

test('a new group is told although an older, larger group is still silent', () => {
  const old = ['a', 'b', 'c', 'd'].map((id) => node(id, 'Kitchen', { lastSeen: 100 * MIN }));
  const nodes = [...old, ...['e', 'f', 'g'].map((id) => node(id, 'Kitchen'))];
  const result = run(['e', 'f', 'g'], known('a', 'b', 'c', 'd', 'e', 'f', 'g'), nodes);
  assert.deepStrictEqual(result.groups[0].members.map((m) => m.nodeId), ['e', 'f', 'g']);
});
