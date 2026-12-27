/**
 * How each zone is doing, the worst first: the share of its nodes without a
 * problem in the mesh. As in the health score, a low battery is not such a
 * problem, and ignored nodes are left out.
 *
 * @returns {{zone: string|null, nodes: number, ok: number, share: number,
 *            problems: {nodeId: string, name: string}[]}[]} share is 0 to 100
 */
export function zoneHealth({ nodes, anomalies = [] }) {
  const ignored = new Set(anomalies.filter((a) => a.ignored && !a.ignoredType).map((a) => a.nodeId));
  const bad = new Set(anomalies.filter((a) => !a.ignored && a.type !== 'low_battery').map((a) => a.nodeId));
  const zones = new Map();
  for (const node of nodes) {
    if (node.role === 'coordinator' || ignored.has(node.id)) continue;
    const zone = node.zone || null;
    if (!zones.has(zone)) zones.set(zone, { zone, nodes: 0, problems: [] });
    const entry = zones.get(zone);
    entry.nodes += 1;
    if (bad.has(node.id)) entry.problems.push({ nodeId: node.id, name: node.name });
  }
  return [...zones.values()]
    .map((z) => {
      const ok = z.nodes - z.problems.length;
      return { ...z, ok, share: Math.floor((ok / z.nodes) * 100) };
    })
    .sort((a, b) => a.share - b.share
      || b.problems.length - a.problems.length
      || String(a.zone).localeCompare(String(b.zone)));
}
