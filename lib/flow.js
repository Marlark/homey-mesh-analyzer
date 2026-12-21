'use strict';

/** For the run listener of the trigger "a certain kind of anomaly". */
async function matchesType(args, state) {
  return args.type === state.type;
}

/**
 * For the condition "the node is silent". An ignored node does not count. When
 * its radio was not read, what was known before still holds.
 *
 * @param {import('./types').MeshSnapshot|null} latest
 * @param {object|null|undefined} known The remembered anomalies, see changes.js
 */
function isSilent(latest, known, ignored, nodeId) {
  if (!latest || ignored.includes(nodeId)) return false;
  if (!latest.radios[nodeId.split(':')[0]]) return Boolean(known?.[`silent_node|${nodeId}`]);
  return latest.anomalies.some((a) => a.type === 'silent_node' && a.nodeId === nodeId);
}

module.exports = { matchesType, isSilent };
