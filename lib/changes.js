'use strict';

const ROUTE_TYPES = ['overloaded_router', 'route_flapping'];

const keyOf = (a) => `${a.type}|${a.nodeId}`;

/**
 * The starting point when nothing has been remembered yet. A silent node also
 * keeps why and when it was last heard, to tell later if it has answered.
 */
function knownFrom(anomalies = [], nodes = []) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return Object.fromEntries(anomalies.map((a) => {
    const entry = { type: a.type, nodeId: a.nodeId, ignored: Boolean(a.ignored) };
    if (a.type === 'silent_node') {
      entry.reason = a.details?.reason ?? null;
      entry.lastSeen = byId.get(a.nodeId)?.lastSeen ?? null;
    }
    return [keyOf(a), entry];
  }));
}

/**
 * Has a node that was silent answered? A node that is no longer silent because
 * the user raised the limit has not. An entry from an earlier version cannot
 * tell, and counts as answered.
 */
function hasAnswered(old, node) {
  if (old.reason === undefined) return true;
  if (old.reason === 'no_ack') return !node.unreachable;
  return old.lastSeen === null || (node.lastSeen ?? 0) > old.lastSeen;
}

/**
 * Compares a new snapshot with the anomalies that were known before.
 * An anomaly that could not be checked (radio or routes not read) stays known,
 * so it is not reported as gone now and as new later.
 *
 * A new anomaly is announced when it is still there confirmMs after it was
 * first seen, and the scan is not before notBefore. Until then it stays
 * pending with its first time, so one that is still there afterwards is
 * announced once, and one that has gone is never announced. Entries without
 * `confirmed` come from an earlier version and have been announced already.
 *
 * @returns {{known: object, appeared: object[], recovered: object[]}}
 *          appeared: newly confirmed anomalies, without ignored ones.
 *          recovered: nodes whose announced silence has ended.
 */
function updateKnown(previous, snapshot, { confirmMs = 0, notBefore = 0 } = {}) {
  const known = knownFrom(snapshot.anomalies, snapshot.nodes);
  const appeared = [];
  for (const anomaly of snapshot.anomalies) {
    const key = keyOf(anomaly);
    const old = previous[key];
    if (anomaly.ignored || (old && old.confirmed !== false)) continue;
    const firstSeen = old?.firstSeen ?? snapshot.timestamp;
    if (snapshot.timestamp - firstSeen >= confirmMs && snapshot.timestamp >= notBefore) appeared.push(anomaly);
    else Object.assign(known[key], { confirmed: false, firstSeen });
  }

  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const recovered = [];
  for (const [key, old] of Object.entries(previous)) {
    if (known[key]) continue;
    const protocol = old.nodeId.split(':')[0];
    const unchecked = !snapshot.radios[protocol]
      || (protocol === 'zwave' && ROUTE_TYPES.includes(old.type) && !snapshot.zwaveRoutes);
    const announced = old.confirmed !== false && !old.ignored;
    if (unchecked) known[key] = old;
    else if (old.type === 'silent_node' && announced && nodes.has(old.nodeId) && hasAnswered(old, nodes.get(old.nodeId))) recovered.push(nodes.get(old.nodeId));
  }

  return { known, appeared, recovered };
}

module.exports = { updateKnown, knownFrom };
