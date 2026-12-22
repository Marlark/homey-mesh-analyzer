'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { watchSlow } = require('../lib/slowWatch');

const run = (values, limit = 500, blockedAt = []) => {
  let state = {};
  return values.map((ms, i) => {
    const r = watchSlow(state, 'n', ms, limit, blockedAt.includes(i));
    state = r.state;
    return r.fire;
  });
};

test('three slow answers in a row tell once, and a fast answer starts again', () => {
  assert.deepStrictEqual(run([600, 700, 800, 900, 1000]), [false, false, true, false, false]);
  assert.deepStrictEqual(run([600, 700, 100, 600, 700]), [false, false, false, false, false], 'a fast answer resets the count');
  assert.deepStrictEqual(run([600, 600, 600, 100, 600, 600, 600]), [false, false, true, false, false, false, true]);
});

test('no answer changes nothing, and limit 0 is off', () => {
  assert.deepStrictEqual(run([600, null, 600, 600]), [false, false, false, true], 'no answer neither counts nor resets');
  assert.deepStrictEqual(run([600, 600, 600], 0), [false, false, false]);
});

test('during a pause the count goes on, and the node is told at the first measurement after it', () => {
  assert.deepStrictEqual(run([600, 600, 600, 600], 500, [2]), [false, false, false, true]);
});
