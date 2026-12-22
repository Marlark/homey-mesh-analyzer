'use strict';

const test = require('node:test');
const assert = require('node:assert');

test('a node starts at A and loses points for each sign of trouble', async () => {
  const { nodeGrades, gradeOf } = await import('../lib/nodeGrade.mjs');
  assert.deepStrictEqual(['A', 'B', 'C', 'D', 'E'], [95, 80, 65, 45, 10].map(gradeOf));
  assert.deepStrictEqual([90, 89, 75, 74, 60, 59, 40, 39].map(gradeOf), ['A', 'B', 'B', 'C', 'C', 'D', 'D', 'E']);

  const snapshot = {
    nodes: [
      { id: 'hub', role: 'coordinator' },
      { id: 'ok', role: 'router', stats: { tx: 100, txError: 1 } },
      { id: 'flap', role: 'router' },
      { id: 'bad', role: 'router', unreachable: true, stats: { tx: 10, txError: 5 }, battery: { level: 30 } },
      { id: 'ign', role: 'router' },
    ],
    anomalies: [
      { type: 'route_flapping', nodeId: 'flap', details: { changes: 4 } },
      { type: 'route_flapping', nodeId: 'bad', details: { changes: 20 } },
      { type: 'tx_failure', nodeId: 'ign', ignored: true },
    ],
  };
  const grades = nodeGrades(snapshot);
  assert.strictEqual(grades.has('hub'), false, 'the coordinator has no grade');
  assert.deepStrictEqual(grades.get('ok'), { score: 100, grade: 'A', reasons: [] });
  assert.deepStrictEqual(grades.get('flap'), { score: 82, grade: 'B', reasons: [{ type: 'route_flapping', points: 18, changes: 4 }] });
  // 40 (silent) + 25 (flapping, capped) + 10 (failed sends over 20 %) + 5 (battery under 40 %) = 80 lost
  assert.strictEqual(grades.get('bad').score, 20);
  assert.strictEqual(grades.get('bad').grade, 'E');
  assert.strictEqual(grades.get('ign').grade, 'A', 'an ignored problem does not count');
});
