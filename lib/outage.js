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

module.exports = { splitOutage };
