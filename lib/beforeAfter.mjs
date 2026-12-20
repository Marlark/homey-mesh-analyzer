const HOUR = 60 * 60 * 1000;
export const WINDOW_MS = 24 * HOUR;

const average = (values, digits) => {
  if (values.length === 0) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Number(mean.toFixed(digits));
};

const stats = (points) => ({
  scans: points.length,
  score: average(points.map((p) => p.score).filter((s) => typeof s === 'number'), 0),
  anomalies: average(points.map((p) => p.anomalies).filter((n) => typeof n === 'number'), 1),
});

/**
 * Health and problems in the 24 hours before a mark and in the 24 hours after.
 * The after part is cut off at now, and says how much of it has passed.
 *
 * @param {{timestamp: number, score: number|null, anomalies: number|null}[]} points
 * @returns {{before: object, after: object, afterHours: number, complete: boolean}}
 */
export function compareWindows(points, at, now = Date.now()) {
  const before = points.filter((p) => p.timestamp >= at - WINDOW_MS && p.timestamp < at);
  const after = points.filter((p) => p.timestamp >= at && p.timestamp <= at + WINDOW_MS);
  const passed = Math.max(0, Math.min(WINDOW_MS, now - at));
  return {
    before: stats(before),
    after: stats(after),
    afterHours: Math.floor(passed / HOUR),
    complete: passed >= WINDOW_MS,
  };
}
