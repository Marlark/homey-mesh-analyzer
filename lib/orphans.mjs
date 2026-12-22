/**
 * Nodes whose route points at a parent that does not work: the parent is gone
 * from the list, or it is a router that has been silent for a long time. The
 * radio cannot say why. When the node itself is silent too, the parent is the
 * likely cause. Only routes that the radio reports are used.
 *
 * @param {object} snapshot MeshSnapshot
 * @returns {{id: string, name: string, zone: string|null, parentId: string, parentName: string,
 *            reason: 'gone'|'silent', hoursSilent: number|null, selfSilent: boolean}[]}
 *          Nodes that are silent themselves first, then by name.
 */
export function orphans(snapshot) {
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const silent = new Map();
  for (const problem of snapshot.anomalies || []) {
    if (problem.type === 'silent_node' && !problem.ignored) silent.set(problem.nodeId, problem.details?.hoursSilent ?? null);
  }
  const found = [];
  for (const edge of snapshot.edges || []) {
    if (!edge.routeKnown) continue;
    const node = nodes.get(edge.source);
    if (!node || node.role === 'coordinator') continue;
    const parent = nodes.get(edge.target);
    let reason = null;
    if (!parent) reason = 'gone';
    else if (parent.role === 'coordinator') continue;
    else if (silent.has(parent.id)) reason = 'silent';
    if (!reason) continue;
    found.push({
      id: node.id,
      name: node.name,
      zone: node.zone || null,
      parentId: edge.target,
      parentName: parent ? parent.name : edge.target,
      reason,
      hoursSilent: parent ? silent.get(parent.id) : null,
      selfSilent: silent.has(node.id),
    });
  }
  return found.sort((a, b) => Number(b.selfSilent) - Number(a.selfSilent) || a.name.localeCompare(b.name));
}
