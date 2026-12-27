const DAY = 24 * 60 * 60 * 1000;

/**
 * Nodes that answer in the mesh but have reported no measured value (such as
 * temperature) for days. The radio is fine, but the sensor or its app may be
 * stuck. A node that is silent is not listed, since it has its own problem.
 * Ignored nodes are left out.
 *
 * @param {object} snapshot MeshSnapshot
 * @param {number} days 0 turns the list off
 * @returns {{id: string, name: string, zone: string|null, days: number}[]} The longest without a report first
 */
export function staleReporters(snapshot, days) {
  if (!(days > 0)) return [];
  const skip = new Set((snapshot.anomalies || [])
    .filter((a) => (a.ignored && !a.ignoredType) || a.type === 'silent_node').map((a) => a.nodeId));
  return (snapshot.nodes || [])
    .filter((n) => n.role !== 'coordinator' && !n.unreachable && !skip.has(n.id)
      && typeof n.report?.updatedAt === 'number' && snapshot.timestamp - n.report.updatedAt >= days * DAY)
    .map((n) => ({
      id: n.id, name: n.name, zone: n.zone || null, days: Math.floor((snapshot.timestamp - n.report.updatedAt) / DAY),
    }))
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}
