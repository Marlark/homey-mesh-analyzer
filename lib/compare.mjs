const keyOf = (a) => `${a.type}|${a.nodeId}`;

/**
 * What changed between two snapshots, in any argument order. A radio that was
 * not read in both is left out. A change between a known and an unknown route
 * is not a route change.
 */
export function diffSnapshots(first, second) {
  const [older, newer] = first.timestamp <= second.timestamp ? [first, second] : [second, first];
  const all = ['zigbee', 'zwave', 'matter'];
  const protocols = all.filter((p) => older.radios[p] && newer.radios[p]);
  // Matter is only mentioned when one of the scans has it. Older scans have no Matter.
  const skipped = all.filter((p) => !protocols.includes(p) && (p !== 'matter' || older.radios.matter || newer.radios.matter));
  const compared = (id) => protocols.includes(id.split(':')[0]);

  const before = new Map(older.nodes.map((n) => [n.id, n]));
  const after = new Map(newer.nodes.map((n) => [n.id, n]));
  const name = (id) => (after.get(id) || before.get(id))?.name ?? id;
  const parents = (s) => new Map(s.edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  const oldParents = parents(older);

  const routes = [...parents(newer)]
    .filter(([id, parent]) => compared(id) && oldParents.has(id) && oldParents.get(id) !== parent)
    .map(([id, parent]) => ({
      id, name: name(id), from: name(oldParents.get(id)), to: name(parent),
    }));

  const only = (map, other) => [...map.values()].filter((n) => compared(n.id) && !other.has(n.id));
  // Without routes in both scans, Z-Wave route problems cannot be compared.
  const routesSkipped = protocols.includes('zwave') && !(older.zwaveRoutes && newer.zwaveRoutes);
  const unchecked = (a) => routesSkipped && a.nodeId.startsWith('zwave:')
    && (a.type === 'overloaded_router' || a.type === 'route_flapping');
  const anomalies = (s) => new Map((s.anomalies || [])
    .filter((a) => compared(a.nodeId) && !unchecked(a))
    .map((a) => [keyOf(a), a]));
  const oldAnomalies = anomalies(older);
  const newAnomalies = anomalies(newer);

  return {
    older: older.timestamp,
    newer: newer.timestamp,
    skipped,
    routesSkipped,
    routes,
    added: only(after, before),
    removed: only(before, after),
    appeared: [...newAnomalies].filter(([key]) => !oldAnomalies.has(key)).map(([, a]) => a),
    cleared: [...oldAnomalies].filter(([key]) => !newAnomalies.has(key)).map(([, a]) => a),
  };
}
