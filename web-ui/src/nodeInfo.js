/** Facts about one node in a snapshot. Null if the node is not in it. */
export function nodeDetails({
  nodes, edges, anomalies = [], zwaveRoutes,
}, id) {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  // A placeholder edge (routeKnown false) says nothing about the real parent.
  const up = edges.find((e) => e.source === id && e.routeKnown);
  const { stats, recent } = node;
  const rate = (counts) => (counts && counts.tx > 0 ? counts.txError / counts.tx : null);
  return {
    node,
    parent: (up && nodes.find((n) => n.id === up.target)) || null,
    // null: the routes were not read, so the number is not known.
    children: (node.protocol === 'zwave' && !zwaveRoutes) || node.protocol === 'matter'
      ? null
      : edges.filter((e) => e.target === id && e.routeKnown).length,
    failureRate: rate(stats),
    recentRate: rate(recent),
    anomalies: anomalies.filter((a) => a.nodeId === id),
  };
}

export function nodesWithoutDevice({ nodes, devicesKnown }) {
  if (devicesKnown === false) return [];
  return nodes.filter((n) => !n.deviceId && n.role !== 'coordinator');
}
