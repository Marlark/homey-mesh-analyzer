'use strict';

const MAX_EVENTS = 50;

/** The part of a snapshot that the node history needs. */
function compact({
  timestamp, radios, nodes = [], edges = [], anomalies = [],
}) {
  const silent = new Set(anomalies.filter((a) => a.type === 'silent_node').map((a) => a.nodeId));
  // Placeholder edges (routeKnown false) say nothing about the real parent.
  const parents = new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  return {
    at: timestamp,
    radios: radios || {},
    nodes: new Map(nodes.map((n) => [n.id, {
      name: n.name, parent: parents.get(n.id) ?? null, silent: silent.has(n.id),
    }])),
  };
}

/**
 * When a node was silent and when it changed route.
 * A scan that could not read the radio, or that has no route for the node,
 * changes nothing.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @returns {{since: number|null, scans: number, events: object[]}} Newest event first
 */
function nodeHistory(states, id) {
  const protocol = id.split(':')[0];
  const events = [];
  let since = null;
  let scans = 0;
  let silent = false;
  let parent = null;
  for (const state of states) {
    const node = state.radios[protocol] && state.nodes.get(id);
    if (!node) continue;
    const { at } = state;
    scans += 1;
    if (since === null) {
      since = at;
      if (node.silent) events.push({ at, type: 'silentAtStart' });
    } else if (node.silent !== silent) {
      events.push({ at, type: node.silent ? 'silent' : 'answers' });
    }
    silent = node.silent;
    if (node.parent) {
      if (parent && parent !== node.parent) {
        const name = (nodeId) => state.nodes.get(nodeId)?.name ?? nodeId;
        events.push({
          at, type: 'route', from: name(parent), to: name(node.parent),
        });
      }
      parent = node.parent;
    }
  }
  return { since, scans, events: events.reverse().slice(0, MAX_EVENTS) };
}

module.exports = { compact, nodeHistory };
