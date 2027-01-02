// Who a node talks through, from the routes of one scan. Used by the app and the page.

/** child id -> parent id, only for routes that the radio reports. */
export function parentsOf({ edges = [] }) {
  return new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
}

/** The nodes on the way to the controller. Old routes can form a loop. */
export function ancestors(parents, id) {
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
