/**
 * Numbers about a series of measurements.
 * @param {[number, number|null][]} points [time, ms], null: no answer
 * @returns {{count: number, missed: number, last: number|null, median: number|null, max: number|null}|null}
 *          Null without points. last is the latest answer.
 */
export function latencySummary(points) {
  if (!points.length) return null;
  const answers = points.map(([, ms]) => ms).filter((ms) => ms !== null);
  const sorted = [...answers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  let median = null;
  if (sorted.length) median = Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
  return {
    count: points.length,
    missed: points.length - answers.length,
    last: answers.length ? points.findLast(([, ms]) => ms !== null)[1] : null,
    median,
    max: sorted.length ? sorted.at(-1) : null,
  };
}

/** The key of the reason text for a node that cannot be pinged now. */
export const skippedKey = (reason) => (reason === 'unknown' || reason === 'sleepy' ? reason : 'other');
