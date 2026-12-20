'use strict';

/**
 * The radio counters are totals since the radio started. This adds
 * node.recent: the sends and failed sends since the baseline snapshot.
 * recent is null without a baseline or without counters.
 *
 * @param {import('../types').MeshSnapshot} snapshot Changed in place
 * @param {import('../types').MeshSnapshot|null} baseline An older snapshot
 */
function addRecentStats(snapshot, baseline) {
  const before = new Map(((baseline && baseline.nodes) || []).map((n) => [n.id, n.stats]));
  for (const node of snapshot.nodes) {
    const { stats } = node;
    if (!baseline || !stats) {
      node.recent = null;
      continue;
    }
    // A node without counters in the baseline started counting after it.
    const old = before.get(node.id) || { tx: 0, txError: 0 };
    // Lower counters mean a restart: everything was counted after the baseline.
    const reset = stats.tx < old.tx || stats.txError < old.txError;
    node.recent = {
      tx: stats.tx - (reset ? 0 : old.tx),
      txError: stats.txError - (reset ? 0 : old.txError),
      since: baseline.timestamp,
    };
  }
  return snapshot;
}

module.exports = { addRecentStats };
