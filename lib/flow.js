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

/**
 * For the condition "there is a problem of a type". Ignored problems do not count.
 * For a radio that was not read, what was known before still holds.
 *
 * @param {import('./types').MeshSnapshot|null} latest
 * @param {object|null|undefined} known The remembered anomalies, see changes.js
 * @param {string[]} ignored Nodes that are ignored, or ignore this type
 */
function hasProblem(latest, known, ignored, type) {
  if (!latest) return false;
  const counts = (p) => p.type === type && !p.ignored && !ignored.includes(p.nodeId);
  if (latest.anomalies.some(counts)) return true;
  return Object.values(known || {}).some((p) => counts(p) && !latest.radios[p.nodeId.split(':')[0]]);
}

/**
 * For the condition "the health of a zone is below". The same share as in the
 * list "Health per zone": nodes without a problem. A zone without nodes, and
 * a missing scan, are never below.
 *
 * @param {import('./types').MeshSnapshot|null} latest
 * @param {number} threshold 0 to 100
 */
async function zoneBelow(latest, zone, threshold) {
  if (!latest || typeof zone !== 'string' || !(threshold >= 0)) return false;
  const { zoneHealth } = await import('./zones.mjs');
  const found = zoneHealth(latest).find((z) => z.zone === zone);
  return Boolean(found) && found.share < threshold;
}

/** Choices for the zone picker of the condition: the zones that have nodes, by name. */
function zoneChoices(latest, query = '') {
  const wanted = String(query).trim().toLowerCase();
  const counts = new Map();
  for (const node of latest ? latest.nodes : []) {
    if (node.role === 'coordinator' || !node.zone) continue;
    counts.set(node.zone, (counts.get(node.zone) || 0) + 1);
  }
  return [...counts]
    .filter(([name]) => !wanted || name.toLowerCase().includes(wanted))
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 50)
    .map(([name, nodes]) => ({ name, description: String(nodes), id: name }));
}

module.exports = {
  matchesType, isSilent, hasProblem, zoneBelow, zoneChoices,
};
