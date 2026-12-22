/**
 * A grade from A to E for each node. It starts at 100 points and loses points
 * for each sign of trouble, like the health score of the whole mesh. The points
 * are listed with the grade, so nothing is hidden.
 *
 *   silent or without answer   40     a route that changes a lot   10 + 2 per change, at most 25
 *   failed sends (problem)     20     failed sends (over 20 %)     10, if there is no problem
 *   overloaded router          10     low battery (problem)        15, under 40 %: 5
 *
 * A: 90 or more. B: 75. C: 60. D: 40. E: under 40.
 */
export const GRADE_POINTS = {
  silent: 40, tx_failure: 20, tx_rate: 10, overloaded_router: 10, low_battery: 15, battery_half: 5,
};

export const GRADES = ['A', 'B', 'C', 'D', 'E'];

export function gradeOf(score) {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 40) return 'D';
  return 'E';
}

/**
 * @param {{nodes: object[], anomalies?: object[]}} snapshot
 * @returns {Map<string, {score: number, grade: string, reasons: {type: string, points: number, changes?: number}[]}>}
 */
export function nodeGrades(snapshot) {
  const anomalies = (snapshot.anomalies || []).filter((a) => !a.ignored);
  const grades = new Map();
  for (const node of snapshot.nodes) {
    if (node.role === 'coordinator') continue;
    const own = anomalies.filter((a) => a.nodeId === node.id);
    const has = (type) => own.find((a) => a.type === type);
    const reasons = [];
    if (node.unreachable || has('silent_node')) reasons.push({ type: 'silent', points: GRADE_POINTS.silent });
    const flap = has('route_flapping');
    if (flap) {
      const changes = flap.details?.changes ?? 2;
      reasons.push({ type: 'route_flapping', points: Math.min(25, 10 + 2 * changes), changes });
    }
    const rate = node.stats && node.stats.tx > 0 ? node.stats.txError / node.stats.tx : null;
    if (has('tx_failure')) reasons.push({ type: 'tx_failure', points: GRADE_POINTS.tx_failure });
    else if (rate !== null && rate > 0.2) reasons.push({ type: 'tx_rate', points: GRADE_POINTS.tx_rate });
    if (has('overloaded_router')) reasons.push({ type: 'overloaded_router', points: GRADE_POINTS.overloaded_router });
    if (has('low_battery')) reasons.push({ type: 'low_battery', points: GRADE_POINTS.low_battery });
    else if (node.battery && typeof node.battery.level === 'number' && node.battery.level < 40) {
      reasons.push({ type: 'battery_half', points: GRADE_POINTS.battery_half });
    }
    const score = Math.max(0, 100 - reasons.reduce((sum, r) => sum + r.points, 0));
    grades.set(node.id, { score, grade: gradeOf(score), reasons });
  }
  return grades;
}
