'use strict';

/**
 * Many nodes that fell silent at about the same time most likely share one
 * cause, such as a power cut or a router that is off. This finds them, so that
 * one notice can tell it instead of a long list.
 *
 * A node counts as silent at its last contact. A node without one is left out.
 *
 * @param {{type: string, nodeId: string, nodeName: string}[]} problems Problems waiting to be told
 * @param {{id: string, lastSeen: number|null}[]} nodes
 * @param {{minNodes: number, windowMs: number}} options minNodes 0 turns this off
 * @returns {{outage: object[], rest: object[]}} outage: the largest group of silent nodes that were
 *          last heard within the window, if it has at least minNodes. rest: everything else.
 */
function splitOutage(problems, nodes, { minNodes, windowMs }) {
  const none = { outage: [], rest: problems };
  if (!minNodes || minNodes < 2) return none;
  const seen = new Map(nodes.map((n) => [n.id, n.lastSeen]));
  const silent = problems
    .filter((p) => p.type === 'silent_node' && typeof seen.get(p.nodeId) === 'number')
    .sort((a, b) => seen.get(a.nodeId) - seen.get(b.nodeId));
  let best = [];
  let from = 0;
  for (let to = 0; to < silent.length; to += 1) {
    while (seen.get(silent[to].nodeId) - seen.get(silent[from].nodeId) > windowMs) from += 1;
    if (to - from + 1 > best.length) best = silent.slice(from, to + 1);
  }
  if (best.length < minNodes) return none;
  const chosen = new Set(best);
  return { outage: best, rest: problems.filter((p) => !chosen.has(p)) };
}

/**
 * The largest group of values that lie within windowMs of each other.
 * @param {object[]} items
 * @param {(item: object) => number} time
 */
function largestGroup(items, time, windowMs, accept) {
  const sorted = [...items].sort((a, b) => time(a) - time(b));
  let best = [];
  let from = 0;
  for (let to = 0; to < sorted.length; to += 1) {
    while (time(sorted[to]) - time(sorted[from]) > windowMs) from += 1;
    if (to - from + 1 > best.length) {
      const group = sorted.slice(from, to + 1);
      if (group.some(accept)) best = group;
    }
  }
  return best;
}

/**
 * Several mains powered nodes in one zone that fell silent at about the same
 * time point to a fuse or a power strip. All silent nodes of the zone count,
 * also those that were told in an earlier scan, but at least one must be new.
 *
 * A node with a last contact is compared by that time, another one by when it
 * was first found silent. The two are not mixed.
 *
 * @param {object[]} waiting Problems waiting to be told
 * @param {object} known The remembered problems, see changes.js
 * @param {object[]} nodes
 * @returns {{groups: {zone: string, members: object[]}[], rest: object[]}} rest: what is told as before
 */
function splitZoneOutage(waiting, known, nodes, { minNodes, windowMs, paused = [] }) {
  const none = { groups: [], rest: waiting };
  if (!minNodes || minNodes < 2) return none;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const fresh = new Set(waiting.filter((p) => p.type === 'silent_node').map((p) => p.nodeId));
  const held = new Set(paused);
  const zones = new Map();
  for (const entry of Object.values(known || {})) {
    const node = byId.get(entry.nodeId);
    if (entry.type !== 'silent_node' || entry.ignored || entry.confirmed === false
      || !node?.zone || node.sleepy || held.has(node.id)) continue;
    const seen = typeof node.lastSeen === 'number';
    const time = seen ? node.lastSeen : entry.since;
    if (typeof time !== 'number') continue;
    if (!zones.has(node.zone)) zones.set(node.zone, [[], []]);
    zones.get(node.zone)[seen ? 0 : 1].push({ nodeId: node.id, nodeName: node.name, time });
  }
  const groups = [];
  for (const [zone, lists] of zones) {
    const members = lists
      .map((list) => largestGroup(list, (m) => m.time, windowMs, (m) => fresh.has(m.nodeId)))
      .find((group) => group.length >= minNodes);
    if (members) groups.push({ zone, members });
  }
  const told = new Set(groups.flatMap((g) => g.members.map((m) => m.nodeId)));
  return { groups, rest: waiting.filter((p) => !(p.type === 'silent_node' && told.has(p.nodeId))) };
}

module.exports = { splitOutage, splitZoneOutage };
