'use strict';

/**
 * Remembers the zones that were told as silent, and finds when all their nodes
 * answer again (nr 155). A node is only back with proof: it is not reported
 * silent, it answers, and it was heard after the time it was last heard before.
 */

const HOUR = 60 * 60 * 1000;
// A node that never comes back does not keep its zone waiting for ever.
const MAX_AGE_MS = 7 * 24 * HOUR;

/** Adds a zone that was just told. members: from splitZoneOutage. */
function rememberZone(zones, zone, members, nodes) {
  const seen = new Map(nodes.map((n) => [n.id, n.lastSeen]));
  const old = zones[zone];
  const all = new Map((old?.members || []).map((m) => [m.nodeId, m]));
  for (const { nodeId } of members) all.set(nodeId, { nodeId, seen: seen.get(nodeId) ?? null });
  const since = Math.min(...members.map((m) => m.time), old?.since ?? Infinity);
  return { ...zones, [zone]: { since, members: [...all.values()] } };
}

/**
 * @returns {{zones: object, back: {zone: string, count: number, hours: number}[]}}
 *          zones: what to remember. A zone in back stays there until its notice is sent.
 */
function checkZones(zones, { nodes, radios, anomalies = [] }, known, now) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const silent = new Set([...Object.values(known || {}), ...anomalies]
    .filter((a) => a.type === 'silent_node').map((a) => a.nodeId));
  const kept = {};
  const back = [];
  for (const [zone, record] of Object.entries(zones)) {
    if (now - record.since > MAX_AGE_MS) continue;
    // A node that is gone from a radio that was read has left the mesh.
    const members = record.members.filter((m) => byId.has(m.nodeId) || !radios[m.nodeId.split(':')[0]]);
    if (members.length === 0) continue;
    const returned = members.every(({ nodeId, seen }) => {
      const node = byId.get(nodeId);
      return Boolean(node) && !node.unreachable && !silent.has(nodeId)
        && (seen === null || node.lastSeen > seen);
    });
    // The time it came back is kept, so quiet hours do not make the outage longer.
    const backAt = returned ? record.backAt ?? now : undefined;
    kept[zone] = { since: record.since, members, ...(backAt ? { backAt } : {}) };
    if (backAt) {
      back.push({ zone, count: members.length, hours: Math.max(1, Math.round((backAt - record.since) / HOUR)) });
    }
  }
  return { zones: kept, back };
}

module.exports = { rememberZone, checkZones };
