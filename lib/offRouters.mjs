/**
 * Routers that do not answer. Many routers are smart plugs and lamps, and one
 * that someone switched off or unplugged takes a path out of the mesh. The
 * nodes whose route goes through it must find another way. The radio cannot
 * say why a router is silent, so the list only says that it may be switched off.
 *
 * @param {object} snapshot MeshSnapshot
 * @param {Map<string, string[]>} dependents node id -> nodes whose route goes through it
 * @returns {{id: string, name: string, zone: string|null, hoursSilent: number|null,
 *            behind: {id: string, name: string}[]|null}[]} The most nodes behind first.
 *            behind is null where the routes are not known.
 */
export function offRouters(snapshot, dependents) {
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const routesKnown = (id) => id.startsWith('zigbee:') || (id.startsWith('zwave:') && Boolean(snapshot.zwaveRoutes));
  const found = [];
  for (const problem of snapshot.anomalies || []) {
    const node = nodes.get(problem.nodeId);
    if (problem.type !== 'silent_node' || problem.ignored || !node) continue;
    if (node.role !== 'router' || node.sleepy) continue;
    const behind = routesKnown(node.id)
      ? (dependents.get(node.id) || []).map((id) => ({ id, name: nodes.get(id)?.name ?? id }))
      : null;
    found.push({
      id: node.id, name: node.name, zone: node.zone || null, hoursSilent: problem.details?.hoursSilent ?? null, behind,
    });
  }
  return found.sort((a, b) => (b.behind?.length ?? 0) - (a.behind?.length ?? 0) || a.name.localeCompare(b.name));
}
