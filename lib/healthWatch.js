'use strict';

/**
 * The health score that has held for confirmMs: the best score seen in that
 * time. A dip that is shorter than that does not count. Before notBefore the
 * settled score does not change, so a drop that is still there afterwards is
 * seen then, and a dip that has gone by then is never seen.
 *
 * @param {{points?: {at: number, score: number}[], settled?: number|null}|null} previous
 * @param {number|null} score From the new scan
 * @returns {{points: object[], settled: number|null, before: number|null}}
 *          before: the settled score of the last call.
 */
function watchHealth(previous, score, now, confirmMs = 0, notBefore = 0) {
  const before = previous?.settled ?? null;
  let points = previous?.points || [];
  if (typeof score !== 'number') return { points, settled: before, before };
  points = [...points, { at: now, score }];
  const cutoff = now - confirmMs;
  // Keep everything inside the window, and the newest point from before it.
  const start = points.map((p) => p.at <= cutoff).lastIndexOf(true);
  if (start < 0) return { points, settled: before, before };
  points = points.slice(start);
  if (now < notBefore) return { points, settled: before, before };
  return { points, settled: Math.max(...points.map((p) => p.score)), before };
}

/** For the run listener of the trigger "health dropped below". */
function droppedBelow(threshold, { before, settled }) {
  return typeof before === 'number' && typeof settled === 'number'
    && before >= threshold && settled < threshold;
}

module.exports = { watchHealth, droppedBelow };
