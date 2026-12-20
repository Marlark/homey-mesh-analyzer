/** child id -> parent id, only for routes that the radio reports. */
function parentsOf({ edges }) {
  return new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
}

/** The nodes on the way to the controller. Old routes can form a loop. */
function ancestors(parents, id) {
  const seen = new Set([id]);
  const found = [];
  let next = parents.get(id);
  while (next && !seen.has(next)) {
    seen.add(next);
    found.push(next);
    next = parents.get(next);
  }
  return found;
}

/**
 * For each node (not the controllers): the ids of the nodes whose current
 * route passes through it. The mesh may find other routes if it disappears.
 */
export function dependents(snapshot) {
  const parents = parentsOf(snapshot);
  const roles = new Map(snapshot.nodes.map((n) => [n.id, n.role]));
  const result = new Map();
  for (const node of snapshot.nodes) {
    for (const via of ancestors(parents, node.id)) {
      if (!roles.has(via) || roles.get(via) === 'coordinator') continue;
      if (!result.has(via)) result.set(via, []);
      result.get(via).push(node.id);
    }
  }
  return result;
}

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
  const text = query.trim().toLocaleLowerCase('sv');
  if (!text) return [];
  return nodes.filter((n) => [n.name, n.zone, String(n.address)]
    .some((value) => value && value.toLocaleLowerCase('sv').includes(text)));
}
