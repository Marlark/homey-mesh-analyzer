/**
 * A place for nodes that have none yet, from the rooms of Homey. A node without
 * a place gets the middle of the nodes of the same room that stand on this floor.
 * A room without any placed node gives nothing.
 *
 * @param {{id: string, zone?: string}[]} nodes
 * @param {Record<string, {floor: string, x: number, y: number}>} positions
 * @param {string} floor The floor that is shown
 * @returns {Record<string, {floor: string, x: number, y: number}>} Only the new places
 */
export default function suggestPlaces(nodes, positions, floor) {
  const rooms = new Map();
  for (const node of nodes) {
    const at = positions[node.id];
    if (!node.zone || !at || at.floor !== floor) continue;
    const room = rooms.get(node.zone) || { x: 0, y: 0, count: 0 };
    room.x += at.x;
    room.y += at.y;
    room.count += 1;
    rooms.set(node.zone, room);
  }
  const added = {};
  const used = new Map();
  for (const node of nodes) {
    const room = rooms.get(node.zone);
    if (!room || positions[node.id]) continue;
    // A little step to the side, so the nodes of one room do not lie on each other.
    const n = used.get(node.zone) || 0;
    used.set(node.zone, n + 1);
    const x = Math.min(1, Math.max(0, room.x / room.count + (n % 3 - 1) * 0.04));
    const y = Math.min(1, Math.max(0, room.y / room.count + Math.floor(n / 3) * 0.05 + 0.04));
    added[node.id] = { floor, x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
  }
  return added;
}
