'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { splitOutage } = require('../lib/outage');

const MIN = 60 * 1000;
const options = { minNodes: 3, windowMs: 30 * MIN };
const problem = (id, type = 'silent_node') => ({ type, nodeId: id, nodeName: id });
const nodes = (seen) => Object.entries(seen).map(([id, lastSeen]) => ({ id, lastSeen }));

test('silent nodes last heard together are one outage', () => {
  const problems = ['a', 'b', 'c', 'd'].map((id) => problem(id));
  const { outage, rest } = splitOutage(problems, nodes({ a: 0, b: 5 * MIN, c: 20 * MIN, d: 5 * 60 * MIN }), options);
  assert.deepStrictEqual(outage.map((p) => p.nodeId), ['a', 'b', 'c']);
  assert.deepStrictEqual(rest.map((p) => p.nodeId), ['d']);
});

test('too few nodes, a wide spread, other problems and no last contact are not an outage', () => {
  const four = ['a', 'b', 'c', 'd'].map((id) => problem(id));
  const spread = nodes({ a: 0, b: 40 * MIN, c: 80 * MIN, d: 120 * MIN });
  assert.deepStrictEqual(splitOutage(four, spread, options), { outage: [], rest: four });
  const two = four.slice(0, 2);
  assert.strictEqual(splitOutage(two, nodes({ a: 0, b: MIN }), options).outage.length, 0);
  const other = ['a', 'b', 'c'].map((id) => problem(id, 'tx_failure'));
  assert.strictEqual(splitOutage(other, nodes({ a: 0, b: 0, c: 0 }), options).outage.length, 0);
  const unknown = ['a', 'b', 'c'].map((id) => problem(id));
  assert.strictEqual(splitOutage(unknown, nodes({ a: null, b: null, c: null }), options).outage.length, 0);
});

test('0 turns it off', () => {
  const problems = ['a', 'b', 'c'].map((id) => problem(id));
  const seen = nodes({ a: 0, b: 0, c: 0 });
  assert.strictEqual(splitOutage(problems, seen, { ...options, minNodes: 0 }).outage.length, 0);
  assert.strictEqual(splitOutage(problems, seen, options).outage.length, 3);
});
