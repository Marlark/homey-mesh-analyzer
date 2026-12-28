'use strict';

const test = require('node:test');
const assert = require('node:assert');
const AnomalyDetector = require('../lib/engine/AnomalyDetector');

const load = () => import('../lib/linkGrade.mjs');

test('the levels of a link, rounded down', async () => {
  const { linkOf, MIN_SENDS } = await load();
  const level = (failed) => linkOf({ stats: { tx: 1000, txError: failed } }).level;
  assert.deepStrictEqual([0, 50, 51, 150, 151, 300, 301].map(level), ['good', 'good', 'fair', 'fair', 'weak', 'weak', 'bad']);
  assert.strictEqual(MIN_SENDS, AnomalyDetector.MIN_TX, 'the same limit as the detector');
});

test('the newest sends are used when there are enough, else all of them', async () => {
  const { linkOf } = await load();
  const stats = { tx: 100, txError: 50 };
  assert.strictEqual(linkOf({ stats, recent: { tx: 20, txError: 0, since: 5 } }).percent, 100);
  assert.strictEqual(linkOf({ stats, recent: { tx: 20, txError: 0, since: 5 } }).since, 5);
  assert.strictEqual(linkOf({ stats, recent: { tx: 19, txError: 0, since: 5 } }).percent, 50);
  assert.strictEqual(linkOf({ stats: { tx: 19, txError: 19 } }), null, 'too few');
  assert.strictEqual(linkOf({ stats: null }), null, 'no counters');
});

test('the weakest link comes first, with the next step when it is known', async () => {
  const { linkGrades } = await load();
  const node = (id, txError, role = 'router') => ({ id, name: id, role, stats: { tx: 100, txError } });
  const found = linkGrades({
    nodes: [node('hub', 0, 'coordinator'), node('a', 2), node('b', 40)],
    edges: [{ source: 'a', target: 'hub', routeKnown: true }, { source: 'b', target: 'a', routeKnown: false }],
  });
  assert.deepStrictEqual(found.map((l) => [l.node.id, l.level, l.parent?.id ?? null]), [['b', 'bad', null], ['a', 'good', 'hub']]);
});
