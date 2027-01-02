'use strict';

/** Is this hour (0-23) quiet? The same start and end means no quiet hours. */
function isQuiet(hour, from, to) {
  if (from === to) return false;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

const keyOf = (p) => `${p.type}|${p.nodeId}`;

/** Adds new problems to those already waiting. Each problem waits only once. */
function holdProblems(held, appeared) {
  const all = new Map(held.map((p) => [keyOf(p), p]));
  for (const { type, nodeId, nodeName } of appeared) {
    all.set(keyOf({ type, nodeId }), { type, nodeId, nodeName });
  }
  return [...all.values()];
}

/**
 * The waiting problems that are still there and not acknowledged.
 * @param {object} known The problems known after the latest scan, see changes.js
 */
function stillThere(held, known) {
  return held.filter((p) => known[keyOf(p)] && !known[keyOf(p)].ignored && !known[keyOf(p)].acked);
}

module.exports = { isQuiet, holdProblems, stillThere };
