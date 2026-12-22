/**
 * Which node to fix first. The points are the same as in healthMetrics()
 * (AnomalyDetector.js). A test keeps the two equal.
 */
export const POINTS = {
  overloaded_router: 10, route_flapping: 5, silent_node: 5, tx_failure: 5, low_battery: 0,
};

/**
 * One entry per node with a problem, the important nodes first, then the one that affects the mesh most:
 * the most health points, then the most nodes behind it, then critical first.
 * Ignored nodes are left out.
 *
 * @param {object} snapshot MeshSnapshot
 * @param {Map<string, string[]>} dependents node id -> nodes whose route goes through it
 * @param {string[]} [important] ids that are shown first
 * @returns {{nodeId: string, nodeName: string, problems: object[], points: number,
 *            dependents: number|null}[]} dependents null: the routes are not known
 */
export function priorities(snapshot, dependents, important = []) {
  const first = new Set(important);
  const byNode = new Map();
  for (const problem of snapshot.anomalies || []) {
    if (problem.ignored) continue;
    if (!byNode.has(problem.nodeId)) byNode.set(problem.nodeId, []);
    byNode.get(problem.nodeId).push(problem);
  }
  // Matter has no routes. Z-Wave has them only when they could be read.
  const routesKnown = (id) => id.startsWith('zigbee:') || (id.startsWith('zwave:') && Boolean(snapshot.zwaveRoutes));
  const critical = (entry) => Number(entry.problems.some((p) => p.severity === 'critical'));

  return [...byNode]
    .map(([nodeId, problems]) => {
      const sorted = [...problems].sort((a, b) => POINTS[b.type] - POINTS[a.type]);
      return {
        nodeId,
        nodeName: sorted[0].nodeName,
        problems: sorted,
        points: sorted.reduce((sum, p) => sum + (POINTS[p.type] || 0), 0),
        dependents: routesKnown(nodeId) ? (dependents.get(nodeId)?.length ?? 0) : null,
      };
    })
    .sort((a, b) => Number(first.has(b.nodeId)) - Number(first.has(a.nodeId))
      || b.points - a.points
      || (b.dependents ?? 0) - (a.dependents ?? 0)
      || critical(b) - critical(a)
      || a.nodeName.localeCompare(b.nodeName));
}
