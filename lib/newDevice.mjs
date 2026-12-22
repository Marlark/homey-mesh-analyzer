/** Two or more repeaters between the node and Homey. */
const LONG_ROUTE_HOPS = 3;
/** A Z-Wave node with fewer neighbours in range has little to choose from. */
const FEW_NEIGHBORS = 2;

/**
 * A short judgement of how well a node sits in the mesh, for a device that was
 * just added. Homey does not know distances or walls, so this only reads what
 * the radio reports: the route, the neighbours, the sends and the answer.
 *
 * @param {object} snapshot MeshSnapshot
 * @param {string} id
 * @returns {{verdict: 'good'|'weak'|'noAnswer'|'unknown', parent: {id: string, name: string}|null,
 *            hops: number|null, neighbors: number|null, reasons: string[]}|null}
 *          verdict unknown: the routes of this radio are not known. Null for a node that is not there.
 */
export function checkPlacement(snapshot, id) {
  const nodes = new Map((snapshot.nodes || []).map((n) => [n.id, n]));
  const node = nodes.get(id);
  if (!node || node.role === 'coordinator') return null;

  const parents = new Map((snapshot.edges || []).filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  let hops = null;
  const seen = new Set();
  for (let next = id; parents.has(next) && !seen.has(next);) {
    seen.add(next);
    next = parents.get(next);
    if (nodes.get(next)?.role === 'coordinator') hops = seen.size;
  }
  const parentId = parents.get(id);
  const parent = parentId && nodes.get(parentId) && nodes.get(parentId).role !== 'coordinator'
    ? { id: parentId, name: nodes.get(parentId).name }
    : null;
  const neighbors = typeof node.neighbors === 'number' ? node.neighbors : null;

  const problems = new Map();
  for (const a of snapshot.anomalies || []) {
    if (!a.ignored) problems.set(`${a.type}|${a.nodeId}`, a);
  }
  const has = (type, nodeId) => problems.has(`${type}|${nodeId}`);

  const base = {
    parent, hops, neighbors, reasons: [],
  };
  if (node.unreachable || has('silent_node', id)) return { ...base, verdict: 'noAnswer' };

  const reasons = [];
  if (hops !== null && hops >= LONG_ROUTE_HOPS) reasons.push('longRoute');
  if (has('tx_failure', id)) reasons.push('sendFailures');
  if (has('route_flapping', id)) reasons.push('flapping');
  if (neighbors !== null && neighbors < FEW_NEIGHBORS) reasons.push('fewNeighbors');
  if (parentId && has('overloaded_router', parentId)) reasons.push('busyParent');
  if (reasons.length > 0) return { ...base, reasons, verdict: 'weak' };
  return { ...base, verdict: hops === null ? 'unknown' : 'good' };
}
