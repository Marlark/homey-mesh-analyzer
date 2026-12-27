const WEIGHTS = { tx_failure: 2, route_flapping: 2, silent_node: 1 };
/** A node silent for longer than this is probably gone, not out of range. */
const GONE_HOURS = 7 * 24;
/** Two or more repeaters between the node and Homey. */
const LONG_ROUTE_HOPS = 3;
const MIN_SCORE = 2;

/** Steps to the controller, or null when the route is not fully known. */
function hops(parents, roles, id) {
  const seen = new Set();
  let next = id;
  while (parents.has(next) && !seen.has(next)) {
    seen.add(next);
    next = parents.get(next);
  }
  return roles.get(next) === 'coordinator' ? seen.size : null;
}

/**
 * Zones where one more mains powered router could help, worst first. Homey does
 * not know distances or walls, so this only points to where to look.
 *
 * @returns {{zone: string, protocol: string, score: number, mains: number,
 *            reasons: {key: string, names: string[]}[]}[]}
 */
export function placementSuggestions({ nodes, edges, anomalies = [] }) {
  const roles = new Map(nodes.map((n) => [n.id, n.role]));
  const parents = new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  const active = anomalies.filter((a) => !a.ignored);
  const ignored = new Set(anomalies.filter((a) => a.ignored && !a.ignoredType).map((a) => a.nodeId));
  const overloaded = new Set(active.filter((a) => a.type === 'overloaded_router').map((a) => a.nodeId));

  const zones = new Map();
  for (const node of nodes) {
    // Matter has no known routes, so there is nothing to base a suggestion on.
    if (!node.zone || node.role === 'coordinator' || node.protocol === 'matter' || ignored.has(node.id)) continue;
    const key = `${node.protocol}|${node.zone}`;
    if (!zones.has(key)) {
      zones.set(key, {
        zone: node.zone, protocol: node.protocol, score: 0, mains: 0, reasons: new Map(),
      });
    }
    const entry = zones.get(key);
    if (!node.sleepy) entry.mains += 1;

    const found = new Map();
    for (const { type, nodeId, details } of active) {
      if (nodeId !== node.id || !WEIGHTS[type]) continue;
      if (type === 'silent_node' && details.hoursSilent > GONE_HOURS) continue;
      found.set(type, WEIGHTS[type]);
    }
    if (hops(parents, roles, node.id) >= LONG_ROUTE_HOPS) found.set('longRoute', 1);
    if (overloaded.has(parents.get(node.id))) found.set('busyParent', 1);

    for (const [reason, weight] of found) {
      entry.score += weight;
      if (!entry.reasons.has(reason)) entry.reasons.set(reason, []);
      entry.reasons.get(reason).push(node.name);
    }
  }

  return [...zones.values()]
    .filter((z) => z.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.mains - b.mains)
    .map((z) => ({ ...z, reasons: [...z.reasons].map(([key, names]) => ({ key, names })) }));
}
