/** Types that are not a battery to buy. */
const NOT_BOUGHT = new Set(['INTERNAL', 'OTHER']);

/** Does this node need a new battery soon? */
export function batterySoon(node, forecast = {}, { days = 30, percent = 20 } = {}) {
  const { battery } = node;
  return Boolean(battery) && (Boolean(battery.alarm)
    || (typeof battery.level === 'number' && battery.level <= percent)
    || (typeof forecast[node.id] === 'number' && forecast[node.id] <= days));
}

/**
 * The batteries to buy soon: for each type, how many and for which nodes. A
 * node needs a new battery soon when its battery alarm is on, when its level is
 * at or below the limit, or when the forecast says it is empty within the days.
 * Nodes that use no battery to buy, or whose type is not known, are listed apart.
 *
 * @param {object} snapshot MeshSnapshot
 * @param {Object<string, number>} forecast node id -> days left, only where known
 * @param {{days?: number, percent?: number, ignored?: string[]}} [options]
 * @returns {{items: {type: string, count: number, nodes: {id: string, name: string}[]}[],
 *            unknown: {id: string, name: string}[], nodes: number}}
 *          items: the type with the most batteries first. nodes: how many nodes need one.
 */
export function shoppingList(snapshot, forecast = {}, { days = 30, percent = 20, ignored = [] } = {}) {
  const skip = new Set(ignored);
  const byType = new Map();
  const unknown = [];
  let nodes = 0;
  for (const node of snapshot.nodes || []) {
    const { battery } = node;
    if (!battery || node.role === 'coordinator' || skip.has(node.id)) continue;
    if (!batterySoon(node, forecast, { days, percent })) continue;
    nodes += 1;
    const entry = { id: node.id, name: node.name };
    const types = (battery.types || []).filter((type) => !NOT_BOUGHT.has(type));
    if (types.length === 0) {
      if (!(battery.types || []).length) unknown.push(entry);
      continue;
    }
    for (const type of types) {
      if (!byType.has(type)) byType.set(type, { type, count: 0, nodes: [] });
      const item = byType.get(type);
      item.count += 1;
      if (!item.nodes.some((n) => n.id === node.id)) item.nodes.push(entry);
    }
  }
  const items = [...byType.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return { items, unknown, nodes };
}
