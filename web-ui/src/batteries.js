/**
 * The nodes that report a battery, the lowest first. A node with the battery
 * alarm on comes before all levels.
 */
export function batteryNodes(nodes) {
  const rank = ({ battery }) => (battery.alarm ? -1 : battery.level ?? 101);
  return nodes
    .filter((n) => n.battery && n.role !== 'coordinator')
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
