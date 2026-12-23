/**
 * Models where the nodes run different firmware versions. Only nodes that tell
 * their version are used. In each group the most common version comes first.
 *
 * @param {{id: string, name: string, manufacturer?: string|null, model?: string|null, firmware?: string|null}[]} nodes
 * @returns {{manufacturer: string|null, model: string, versions: {version: string, nodes: {id: string, name: string}[]}[]}[]}
 */
export function firmwareMix(nodes) {
  const models = new Map();
  for (const node of nodes) {
    if (!node.firmware || !node.model) continue;
    const key = `${node.manufacturer || ''}|${node.model}`;
    const group = models.get(key) || { manufacturer: node.manufacturer || null, model: node.model, byVersion: new Map() };
    const list = group.byVersion.get(node.firmware) || [];
    list.push({ id: node.id, name: node.name });
    group.byVersion.set(node.firmware, list);
    models.set(key, group);
  }
  return [...models.values()]
    .filter((g) => g.byVersion.size > 1)
    .map((g) => ({
      manufacturer: g.manufacturer,
      model: g.model,
      versions: [...g.byVersion].map(([version, list]) => ({ version, nodes: list }))
        .sort((a, b) => b.nodes.length - a.nodes.length || a.version.localeCompare(b.version)),
    }))
    .sort((a, b) => a.model.localeCompare(b.model));
}
