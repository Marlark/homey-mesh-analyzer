'use strict';

const test = require('node:test');
const assert = require('node:assert');

const times = [10, 20, 30, 40, 50];

test('the next scan is one step on, and the end is null', async () => {
  const { nextTimestamp } = await import('../web-ui/src/playback.js');
  assert.strictEqual(nextTimestamp(times, 10), 20);
  assert.strictEqual(nextTimestamp(times, 40), 50);
  assert.strictEqual(nextTimestamp(times, 50), null);
  assert.strictEqual(nextTimestamp(times, 25), null, 'a time that is not stored');
  assert.strictEqual(nextTimestamp([], 10), null);
});

test('a faster speed skips scans and stops at the last one', async () => {
  const { nextTimestamp, SPEEDS } = await import('../web-ui/src/playback.js');
  assert.deepStrictEqual(SPEEDS, [1, 4, 16]);
  assert.strictEqual(nextTimestamp(times, 10, 4), 50);
  assert.strictEqual(nextTimestamp(times, 20, 16), 50);
  assert.strictEqual(nextTimestamp(times, 10, 0), 20, 'at least one step');
});

test('it starts where the slider is, and from the first scan at the end', async () => {
  const { startOf } = await import('../web-ui/src/playback.js');
  assert.strictEqual(startOf(times, 30), 30);
  assert.strictEqual(startOf(times, 50), 10);
  assert.strictEqual(startOf(times, 99), 10);
});

test('playing the whole time line shows every scan once, in order', async () => {
  const { nextTimestamp, startOf } = await import('../web-ui/src/playback.js');
  const shown = [startOf(times, 50)];
  for (let next = nextTimestamp(times, shown.at(-1)); next !== null; next = nextTimestamp(times, next)) shown.push(next);
  assert.deepStrictEqual(shown, times);
});

test('every language has the words of the play button', () => {
  for (const language of ['en', 'sv', 'nl', 'de', 'no', 'da', 'fr', 'es', 'it']) {
    const { ui } = require(`../locales/${language}.json`);
    assert.ok(ui.play.play && ui.play.pause && ui.play.speed, language);
  }
});
