import { parentsOf, ancestors, dependents } from '../../lib/routes.mjs';

export { dependents };

export const NO_ZONE = '__none__';

/**
 * The part of the snapshot to draw. Controllers and the route from each shown
 * node to its controller are kept, so the graph stays connected.
 *
 * @param {{radio: string, zone: string, problemsOnly: boolean}} filter
 */
export function filterSnapshot(snapshot, { radio, zone, problemsOnly }) {
  if (radio === 'all' && zone === 'all' && !problemsOnly) return snapshot;
  const problems = new Set((snapshot.anomalies || []).filter((a) => !a.ignored).map((a) => a.nodeId));
  const inRadio = (n) => radio === 'all' || n.protocol === radio;
  const matches = snapshot.nodes.filter((n) => inRadio(n)
    && (zone === 'all' || (zone === NO_ZONE ? !n.zone : n.zone === zone))
    && (!problemsOnly || problems.has(n.id)));

  const parents = parentsOf(snapshot);
  const keep = new Set(snapshot.nodes
    .filter((n) => n.role === 'coordinator' && inRadio(n))
    .map((n) => n.id));
  for (const node of matches) {
    keep.add(node.id);
    ancestors(parents, node.id).forEach((id) => keep.add(id));
  }

  return {
    ...snapshot,
    nodes: snapshot.nodes.filter((n) => keep.has(n.id)),
    edges: snapshot.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
  };
}

export function searchNodes(nodes, query) {
  const text = query.trim().toLocaleLowerCase();
  if (!text) return [];
  return nodes.filter((n) => [n.name, n.zone, String(n.address)]
    .some((value) => value && value.toLocaleLowerCase().includes(text)));
}
