/**
 * The steps to try for a silent node, in the order to try them. Only what the
 * latest scan says is used, and nothing is sent to the radio.
 *
 * @returns {{key: string, tokens?: object}[]}
 */
export function troubleshootSteps(snapshot, nodeId) {
  const byId = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const node = byId.get(nodeId);
  if (!node) return [];
  const silent = new Set((snapshot.anomalies || []).filter((a) => a.type === 'silent_node').map((a) => a.nodeId));
  const steps = [];
  const level = node.battery?.level;
  if (!node.sleepy) steps.push({ key: 'power' });
  else if (typeof level === 'number') steps.push({ key: 'batteryLevel', tokens: { level } });
  else steps.push({ key: 'battery' });
  const edge = snapshot.edges.find((e) => e.source === nodeId && e.routeKnown);
  const parent = edge && byId.get(edge.target);
  if (parent && silent.has(parent.id)) steps.push({ key: 'parent', tokens: { name: parent.name } });
  const others = node.zone
    ? snapshot.nodes.filter((n) => n.id !== nodeId && n.zone === node.zone && silent.has(n.id)).length
    : 0;
  if (others > 0) steps.push({ key: 'zone', tokens: { count: others, zone: node.zone } });
  if (node.sleepy) steps.push({ key: 'wake' });
  steps.push({ key: 'scan' }, { key: 'last' });
  return steps;
}

/** Has the node answered since before? A problem that is only hidden does not count. */
export function answered(before, node) {
  if (!node || node.unreachable) return false;
  if (before.unreachable) return true;
  return typeof node.lastSeen === 'number' && node.lastSeen > (before.lastSeen ?? 0);
}
