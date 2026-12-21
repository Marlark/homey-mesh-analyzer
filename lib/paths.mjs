// What the neighbour lists say about other ways through the mesh. Only Z-Wave
// reports neighbours, and only when the API key is saved.

// A Z-Wave route has at most 4 repeaters, so a node is at most 5 hops away.
const MAX_HOPS = 5;

/** node id -> the ids within radio range. A link counts in both directions. */
function links(nodes) {
  const result = new Map(nodes.map((n) => [n.id, new Set()]));
  for (const node of nodes) {
    for (const other of node.neighborIds || []) {
      if (!result.has(other)) continue;
      result.get(node.id).add(other);
      result.get(other).add(node.id);
    }
  }
  return result;
}

/** The Z-Wave nodes that the controller can reach without the node `removed`. */
function reachable(nodes, removed) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const graph = links(nodes);
  let edge = nodes.filter((n) => n.role === 'coordinator').map((n) => n.id);
  const found = new Set(edge);
  for (let hop = 0; hop < MAX_HOPS && edge.length; hop++) {
    const next = [];
    for (const id of edge) {
      const node = byId.get(id);
      // Sleeping and silent nodes do not pass messages on.
      if (node.role !== 'coordinator' && (node.sleepy || node.unreachable)) continue;
      for (const other of graph.get(id)) {
        if (other === removed || found.has(other)) continue;
        found.add(other);
        next.push(other);
      }
    }
    edge = next;
  }
  return found;
}

/**
 * Z-Wave nodes with at most one node in range.
 *
 * @returns {{total: number, known: number, nodes: {id: string, name: string,
 *            count: number, neighbor: string|null}[]}} total: Z-Wave nodes. known: those with a
 *          neighbour list. neighbor: the name of the only one, or null if there is
 *          none or an older scan did not save which one it is.
 */
export function singlePaths({ nodes }) {
  const zwave = nodes.filter((n) => n.protocol === 'zwave' && n.role !== 'coordinator');
  const known = zwave.filter((n) => typeof n.neighbors === 'number');
  const names = new Map(nodes.map((n) => [n.id, n.name]));
  return {
    total: zwave.length,
    known: known.length,
    nodes: known.filter((n) => n.neighbors <= 1)
      .map((n) => ({
        id: n.id, name: n.name, count: n.neighbors, neighbor: names.get(n.neighborIds?.[0]) ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv')),
  };
}

/**
 * The nodes worth removing in the "what if" test: those that others go through,
 * and those that could pass messages on.
 *
 * @param {Map<string, string[]>} dependents node id -> nodes whose route goes through it
 */
export function removable({ nodes }, dependents) {
  const inRange = new Set(nodes.flatMap((n) => n.neighborIds || []));
  return nodes.filter((n) => n.role !== 'coordinator'
    && (dependents.has(n.id) || (!n.sleepy && (n.role === 'router' || inRange.has(n.id)))))
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

/**
 * What happens to other nodes if the node is removed. Affected are the nodes
 * that go through it now, and those that only reach Homey through it.
 *
 * @returns {{none: object[], other: object[], unknown: object[]}} none: no other
 *          way found. other: has another way. unknown: cannot be told.
 */
export function whatIf(snapshot, id, dependents) {
  const result = { none: [], other: [], unknown: [] };
  const removed = snapshot.nodes.find((n) => n.id === id);
  if (!removed) return result;
  const mesh = snapshot.nodes.filter((n) => n.protocol === removed.protocol);
  const hasLists = mesh.some((n) => n.neighborIds);
  const before = hasLists ? reachable(mesh, null) : new Set();
  const after = hasLists ? reachable(mesh, id) : new Set();
  const via = new Set(dependents.get(id) || []);
  for (const node of mesh) {
    if (node.id === id || node.role === 'coordinator') continue;
    if (!via.has(node.id) && !(before.has(node.id) && !after.has(node.id))) continue;
    let answer = 'unknown';
    if (before.has(node.id)) answer = after.has(node.id) ? 'other' : 'none';
    result[answer].push(node);
  }
  return result;
}
