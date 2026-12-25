/**
 * Help for people who cannot use the graph with a mouse or by sight: the nodes as a table, and
 * the arrow keys that move from one node to the next one in a direction.
 */

const ORDER = { coordinator: 0, router: 1, endDevice: 2, unknown: 3 };

/**
 * One row per node: name, zone, radio, role, the parent that the radio reports and the problems.
 * The controller comes first, then routers, then the others, each group by name.
 *
 * @param {object} snapshot MeshSnapshot
 * @returns {{id: string, name: string, zone: string|null, protocol: string, role: string,
 *            parentId: string|null, parentName: string|null, silent: boolean, problems: string[]}[]}
 */
export function nodeTable(snapshot) {
  const byId = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const parents = new Map();
  for (const edge of snapshot.edges || []) if (edge.routeKnown) parents.set(edge.source, edge.target);
  const problems = new Map();
  for (const a of snapshot.anomalies || []) {
    if (a.ignored) continue;
    problems.set(a.nodeId, [...(problems.get(a.nodeId) || []), a.type]);
  }
  return snapshot.nodes
    .map((n) => {
      const list = problems.get(n.id) || [];
      const parentId = parents.get(n.id) ?? null;
      return {
        id: n.id,
        name: n.name,
        zone: n.zone ?? null,
        protocol: n.protocol,
        role: n.role,
        parentId,
        parentName: parentId ? (byId.get(parentId)?.name ?? null) : null,
        silent: list.includes('silent_node'),
        problems: [...new Set(list)],
      };
    })
    .sort((a, b) => (ORDER[a.role] ?? 3) - (ORDER[b.role] ?? 3) || a.name.localeCompare(b.name));
}

/**
 * The node to go to when an arrow key is pressed. Only nodes in that direction count. A node
 * straight ahead wins over one that is far to the side.
 *
 * @param {{id: string, x: number, y: number}[]} points Where each node is drawn (y grows downwards)
 * @param {string|null} fromId The node that is chosen now, or null
 * @param {'ArrowLeft'|'ArrowRight'|'ArrowUp'|'ArrowDown'} key
 * @returns {string|null} The id to choose, or null when there is no node that way
 */
export function nextNode(points, fromId, key) {
  if (points.length === 0) return null;
  const from = points.find((p) => p.id === fromId);
  if (!from) {
    // Nothing chosen yet: start at the left and, in a tie, the top.
    return [...points].sort((a, b) => a.x - b.x || a.y - b.y)[0].id;
  }
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  let best = null;
  let bestScore = Infinity;
  for (const p of points) {
    if (p.id === from.id) continue;
    const along = ((horizontal ? p.x - from.x : p.y - from.y)) * sign;
    const across = Math.abs(horizontal ? p.y - from.y : p.x - from.x);
    if (along <= 0) continue;
    const score = along + 2 * across;
    if (score < bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best ? best.id : null;
}
