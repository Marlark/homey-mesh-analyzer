'use strict';

const ROUTE_TYPES = ['overloaded_router', 'route_flapping'];

const keyOf = (a) => `${a.type}|${a.nodeId}`;

/** The starting point when nothing has been remembered yet. */
function knownFrom(anomalies = []) {
  return Object.fromEntries(anomalies.map((a) => [keyOf(a), {
    type: a.type, nodeId: a.nodeId, ignored: Boolean(a.ignored),
  }]));
}

/**
 * Compares a new snapshot with the anomalies that were known before.
 * An anomaly that could not be checked (radio or routes not read) stays known,
 * so it is not reported as gone now and as new later.
 *
 * @returns {{known: object, appeared: object[], recovered: object[]}}
 *          appeared: new anomalies, without ignored ones.
 *          recovered: nodes that are no longer silent.
 */
function updateKnown(previous, snapshot) {
  const known = knownFrom(snapshot.anomalies);
  const appeared = snapshot.anomalies.filter((a) => !a.ignored && !previous[keyOf(a)]);
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const recovered = [];

  for (const [key, old] of Object.entries(previous)) {
    if (known[key]) continue;
    const protocol = old.nodeId.split(':')[0];
    const unchecked = !snapshot.radios[protocol]
      || (protocol === 'zwave' && ROUTE_TYPES.includes(old.type) && !snapshot.zwaveRoutes);
    if (unchecked) known[key] = old;
    else if (old.type === 'silent_node' && !old.ignored && nodes.has(old.nodeId)) recovered.push(nodes.get(old.nodeId));
  }

  return { known, appeared, recovered };
}

module.exports = { updateKnown, knownFrom };
