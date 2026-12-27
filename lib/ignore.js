'use strict';

/**
 * Marks the problems that the user has chosen not to count: all of an ignored
 * node, or one type of a node. ignoredType tells the second case apart, since
 * the node itself is then still part of the lists.
 */
function markIgnored(anomalies, { ignored, ignoredTypes }) {
  const nodes = new Set(ignored);
  return anomalies.map((a) => {
    if (nodes.has(a.nodeId)) return { ...a, ignored: true };
    if (ignoredTypes[a.nodeId]?.includes(a.type)) return { ...a, ignored: true, ignoredType: true };
    return a;
  });
}

module.exports = { markIgnored };
