'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { watchChannel } = require('../lib/channelWatch');

/** Runs the readings in order. Returns the changes that were told, with the scan number. */
function run(readings, notBefore = 0) {
  let state;
  const told = [];
  readings.forEach((channel, index) => {
    const result = watchChannel(state, channel, index * 1000, notBefore);
    state = result.state;
    if (result.change) told.push([index, result.change.from, result.change.to]);
  });
  return { told, state };
}

test('the first reading is only remembered', () => {
  assert.deepStrictEqual(run([20, 20, 20]).told, []);
});

test('a change is told when it is read twice in a row, once', () => {
  assert.deepStrictEqual(run([20, 20, 15, 15, 15, 15]).told, [[3, 20, 15]]);
});

test('one wrong reading, or a reading that comes back, tells nothing', () => {
  assert.deepStrictEqual(run([20, 15, 20, 20]).told, []);
  assert.deepStrictEqual(run([20, 15, 25, 15, 20]).told, [], 'two different new numbers are not the same change');
});

test('a scan that cannot read the channel changes nothing', () => {
  assert.deepStrictEqual(run([20, 15, null, undefined, 15]).told, [[4, 20, 15]]);
  assert.deepStrictEqual(run([20, null, 3, 99, 'x', 20]).told, []);
  assert.deepStrictEqual(run([null, null, 15, 15]).told, [], 'there was no earlier channel');
});

test('in the guard or a pause nothing is told, and a change that is still there is told once after it', () => {
  assert.deepStrictEqual(run([20, 15, 15, 15, 15], 3000).told, [[3, 20, 15]]);
  assert.deepStrictEqual(run([20, 15, 15, 20, 20], 3000).told, [], 'it went back before the guard ended');
  assert.deepStrictEqual(run([20, 15, 15, 15, 15], Infinity).told, []);
});

test('two changes one after the other are two messages', () => {
  assert.deepStrictEqual(run([20, 15, 15, 25, 25]).told, [[2, 20, 15], [4, 15, 25]]);
});

test('a broken stored state does not crash', () => {
  for (const bad of [null, undefined, {}, { channel: 'x' }, { channel: 20, pending: 5 }, { channel: 20, pending: { to: 99, seen: 1 } }]) {
    assert.doesNotThrow(() => watchChannel(bad, 15, 0, 0));
  }
});
