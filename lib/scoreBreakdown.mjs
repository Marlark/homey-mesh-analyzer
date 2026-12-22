import { POINTS } from './priorities.mjs';

/**
 * The most points that one kind of problem can take. The same as maxLoss in
 * healthMetrics() (AnomalyDetector.js). A test keeps the two equal.
 */
export const MAX_LOSS = { tx_failure: 15 };

/** The kinds of problem in the order the page lists them. */
export const TYPES = ['overloaded_router', 'silent_node', 'route_flapping', 'tx_failure', 'low_battery'];

/**
 * Why the health is what it is: the points that each kind of problem takes.
 * Ignored nodes are left out, as in the score.
 *
 * @param {object} snapshot MeshSnapshot
 * @returns {{score: number|null, lost: number, floor: boolean,
 *            items: {type: string, count: number, points: number, loss: number, max: number|null, capped: boolean}[]}}
 *          score: null when no radio could be read. floor: the health stopped at 0.
 */
export function scoreBreakdown(snapshot) {
  const counted = (snapshot.anomalies || []).filter((a) => !a.ignored);
  const items = TYPES.map((type) => {
    const count = counted.filter((a) => a.type === type).length;
    const points = POINTS[type];
    const total = count * points;
    const max = MAX_LOSS[type] ?? null;
    const loss = max === null ? total : Math.min(total, max);
    return {
      type, count, points, loss, max, capped: loss < total,
    };
  }).filter((item) => item.count > 0);
  const lost = items.reduce((sum, item) => sum + item.loss, 0);
  const anyRadio = snapshot.radios.zigbee || snapshot.radios.zwave || snapshot.radios.matter;
  return {
    score: anyRadio ? Math.max(0, 100 - lost) : null,
    lost,
    floor: lost > 100,
    items,
  };
}
