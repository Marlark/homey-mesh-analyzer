'use strict';

const test = require('node:test');
const assert = require('node:assert');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const BASE = 100 * DAY; // midnight UTC
// Everything is in UTC here, so the tests do not depend on the time zone.
const utc = (at) => ({ day: String(Math.floor(at / DAY)), hour: Math.floor((at % DAY) / HOUR) });
const at = (day, hour) => BASE + day * DAY + hour * HOUR;
const point = (day, hour, score) => ({ timestamp: at(day, hour), score });

async function compare(points) {
  const { compareWithTypical } = await import('../web-ui/src/typical.js');
  return compareWithTypical(points, utc);
}

test('a health lower than at the same time on other days is told', async () => {
  const points = [
    point(0, 14, 90), point(1, 14, 92), point(2, 14, 88), point(3, 14, 90), point(4, 14, 70),
  ];
  const result = await compare(points);
  assert.deepStrictEqual(
    [result.verdict, result.now, result.typical, result.low, result.high, result.days],
    ['lower', 70, 90, 88, 92, 4],
  );
});

test('the same, a little different and higher are told', async () => {
  const history = [point(0, 9, 80), point(1, 9, 80), point(2, 9, 80)];
  assert.strictEqual((await compare([...history, point(3, 9, 80)])).verdict, 'normal');
  assert.strictEqual((await compare([...history, point(3, 9, 71)])).verdict, 'normal');
  assert.strictEqual((await compare([...history, point(3, 9, 70)])).verdict, 'lower');
  assert.strictEqual((await compare([...history, point(3, 9, 90)])).verdict, 'higher');
});

test('only the same time of day counts, within one hour, once for each day', async () => {
  const points = [
    point(0, 8, 90), point(0, 10, 10), // 10:00 is two hours away
    point(1, 9, 90), point(1, 9.5, 90), point(1, 8.5, 90),
    point(2, 10, 90),
    point(3, 9, 50),
  ];
  const result = await compare(points);
  assert.deepStrictEqual([result.verdict, result.days, result.typical], ['lower', 3, 90]);
});

test('too few days, a null score and no scans', async () => {
  const two = await compare([point(0, 9, 80), point(1, 9, 80), point(2, 9, 50)]);
  assert.deepStrictEqual([two.verdict, two.days, two.typical], ['tooLittle', 2, null]);
  const scoreless = await compare([point(0, 9, 80), point(1, 9, 80), point(2, 9, 80), point(3, 9, 80), { timestamp: at(4, 9), score: null }]);
  assert.strictEqual(scoreless.now, 80, 'the latest scan with a score');
  assert.strictEqual(await compare([]), null);
  assert.strictEqual(await compare([{ timestamp: 1, score: null }]), null);
});

test('the hours wrap around midnight', async () => {
  const points = [point(0, 23, 90), point(1, 0, 90), point(2, 23, 90), point(3, 0, 60)];
  assert.strictEqual((await compare(points)).verdict, 'lower');
});
