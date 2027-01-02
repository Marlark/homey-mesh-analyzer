'use strict';

const ROUTE_TYPES = ['overloaded_router', 'route_flapping'];

// Failed sends are judged only when at least this many were sent, as in AnomalyDetector.
const { MIN_TX } = require('./engine/AnomalyDetector');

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
 * Can this scan tell that a problem of a node is gone? Without the data behind a
 * problem it disappears too, and that does not make it solved.
 */
function isSolved(old, node) {
  if (old.type === 'silent_node') return hasAnswered(old, node);
  if (old.type === 'low_battery') return Boolean(node.battery);
  if (old.type === 'tx_failure') return (node.recent?.tx ?? 0) >= MIN_TX;
  return true;
}

/**
 * Compares a new snapshot with the anomalies that were known before.
 * An anomaly that could not be checked (radio or routes not read) stays known,
 * so it is not reported as gone now and as new later.
 *
 * A new anomaly is announced when it is still there confirmMs after it was
 * first seen, and the scan is not before notBefore. Until then it stays
 * pending with its first time, so one that is still there afterwards is
 * announced once, and one that has gone is never announced. The nodes in
 * immediate (the important ones) do not wait for confirmMs. Entries without
 * `confirmed` come from an earlier version and have been announced already.
 *
 * @returns {{known: object, appeared: object[], recovered: object[], reminders: object[], solved: object[]}}
 *          appeared: newly confirmed anomalies, without ignored ones.
 *          reminders: announced anomalies that have lasted remindMs, each once.
 *          recovered: nodes whose announced silence has ended.
 *          solved: announced problems that are gone, as {type, node}. None while
 *          settling, the time after a start when data is still missing.
 */
function updateKnown(previous, snapshot, {
  confirmMs = 0, notBefore = 0, remindMs = 0, canRemind = false, immediate = [], settling = false, paused = [],
} = {}) {
  const direct = new Set(immediate);
  // Nodes whose alarms the user has paused. Their new problems wait, also for important nodes.
  const held = new Set(paused);
  const known = knownFrom(snapshot.anomalies, snapshot.nodes);
  // The user has acknowledged these. That lasts until the problem is solved.
  for (const [key, entry] of Object.entries(known)) {
    if (previous[key]?.acked) entry.acked = true;
  }
  const appeared = [];
  for (const anomaly of snapshot.anomalies) {
    const key = keyOf(anomaly);
    const old = previous[key];
    if (anomaly.ignored || (old && old.confirmed !== false)) continue;
    const firstSeen = old?.firstSeen ?? snapshot.timestamp;
    const wait = direct.has(anomaly.nodeId) ? 0 : confirmMs;
    // An acknowledged problem that was never told stays waiting.
    if (!old?.acked && snapshot.timestamp - firstSeen >= wait && snapshot.timestamp >= notBefore && !held.has(anomaly.nodeId)) appeared.push(anomaly);
    else Object.assign(known[key], { confirmed: false, firstSeen });
  }

  // A problem that stays longer than remindMs is told once more. The caller says
  // with canRemind that a notice can be sent now, so a reminder is never used up
  // in quiet hours, in a pause or when notices are off.
  const reminders = [];
  for (const anomaly of snapshot.anomalies) {
    const key = keyOf(anomaly);
    const entry = known[key];
    if (anomaly.ignored || entry.confirmed === false) continue;
    const old = previous[key];
    entry.since = old?.since ?? snapshot.timestamp;
    if (old?.reminded) entry.reminded = true;
    if (remindMs > 0 && canRemind && !entry.acked && !held.has(anomaly.nodeId) && !entry.reminded && snapshot.timestamp - entry.since >= remindMs) {
      entry.reminded = true;
      reminders.push(anomaly);
    }
  }

  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const recovered = [];
  const solved = [];
  // Acknowledged before it was told: for the log only, no card.
  const quiet = [];
  for (const [key, old] of Object.entries(previous)) {
    if (known[key]) continue;
    const protocol = old.nodeId.split(':')[0];
    // Battery levels come from the device list: when it could not be read, a low battery is not checked.
    // Matter is read from the device list: with a known list and no Matter node, the nodes are gone.
    const radioDown = protocol === 'matter' ? snapshot.devicesKnown !== true : !snapshot.radios[protocol];
    const unchecked = radioDown
      || (old.type === 'low_battery' && snapshot.devicesKnown === false)
      || (protocol === 'zwave' && ROUTE_TYPES.includes(old.type) && !snapshot.zwaveRoutes);
    const announced = old.confirmed !== false && !old.ignored;
    // Gone only because its data is missing: an acknowledgement stays.
    const noData = old.acked && (old.type === 'tx_failure' || old.type === 'low_battery')
      && nodes.has(old.nodeId) && !isSolved(old, nodes.get(old.nodeId));
    if (unchecked || noData) known[key] = old;
    else if (announced && nodes.has(old.nodeId) && isSolved(old, nodes.get(old.nodeId))) {
      const node = nodes.get(old.nodeId);
      if (old.type === 'silent_node') recovered.push(node);
      if (!settling) solved.push({ type: old.type, node, since: old.since ?? null });
    } else if (old.acked && old.confirmed === false && !settling && nodes.has(old.nodeId) && isSolved(old, nodes.get(old.nodeId))) {
      quiet.push({ type: old.type, node: nodes.get(old.nodeId), since: old.firstSeen ?? null });
    }
  }

  return {
    known, appeared, recovered, reminders, solved, quiet,
  };
}

module.exports = { updateKnown, knownFrom };
