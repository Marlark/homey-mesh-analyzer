'use strict';

/**
 * The summary of a month. The scans are kept only 7 days, so each scan is added
 * to the counts of its month. Only when the user has turned the summary on.
 */

const { sendsBetween, MAX_GAP_MS } = require('./history');

// About one day of scans. A node with less says too little to be the best or the worst.
const MIN_SCANS = 96;
// Fewer sends than this say nothing about the share that fails.
const MIN_SENDS = 20;

/**
 * Adds one scan.
 *
 * @param {object|null} state {month, since, nodes, previous} or null
 * @param {import('./types').MeshSnapshot} snapshot
 * @param {string} month 'YYYY-MM' of the scan
 * @returns {object} A new state. When a new month begins, the counts of the old
 *          one are in `previous`, with sent: false.
 */
function addScan(state, snapshot, month) {
  const {
    timestamp, radios = {}, nodes = [], anomalies = [],
  } = snapshot;
  const same = state?.month === month;
  let previous = state?.previous ?? null;
  if (state && !same) {
    previous = {
      month: state.month, since: state.since, nodes: state.nodes, sent: false,
    };
  }
  const counts = { ...(same ? state.nodes : {}) };
  const silent = new Set(anomalies.filter((a) => a.type === 'silent_node').map((a) => a.nodeId));
  for (const node of nodes) {
    if (node.role === 'coordinator' || !radios[node.protocol]) continue;
    const old = counts[node.id] ?? {
      scans: 0, silent: 0, tx: 0, failed: 0,
    };
    // The counters of the radio, from the last scan. Also from the month before.
    const last = state?.nodes[node.id]?.last;
    const sends = last && timestamp - last.at <= MAX_GAP_MS ? sendsBetween(last, node.stats) : null;
    counts[node.id] = {
      name: node.name,
      scans: old.scans + 1,
      silent: old.silent + (silent.has(node.id) ? 1 : 0),
      tx: old.tx + (sends?.tx ?? 0),
      failed: old.failed + (sends?.failed ?? 0),
      ...(typeof node.stats?.tx === 'number' ? { last: { at: timestamp, tx: node.stats.tx, txError: node.stats.txError } } : {}),
    };
  }
  return {
    month, since: same ? state.since : timestamp, nodes: counts, previous,
  };
}

/** The state without one node. */
function withoutNode(state, id) {
  const without = (nodes) => Object.fromEntries(Object.entries(nodes).filter(([key]) => key !== id));
  return {
    ...state,
    nodes: without(state.nodes),
    previous: state.previous && { ...state.previous, nodes: without(state.previous.nodes) },
  };
}

/**
 * The health of one month, from the points per hour (see longHealth.js).
 * @param {[number, number, number][]} hours [hour, average, lowest]
 * @param {(at: number) => string} monthOf
 */
function monthHealth(hours, month, monthOf) {
  const found = hours.filter(([at]) => monthOf(at) === month);
  if (found.length === 0) return null;
  return {
    average: Math.round(found.reduce((sum, [, average]) => sum + average, 0) / found.length),
    lowest: Math.min(...found.map(([, , lowest]) => lowest)),
  };
}

/**
 * The best and the worst node of the counts of one month. The node that answered
 * most often is the best, then the one with the smallest share of failed sends.
 * There is no worst node when every node answered all the time and no node had
 * failed sends.
 *
 * @param {{month: string, since: number, nodes: object}} counts
 * @param {Set<string>} ignored Nodes that are left out
 * @param {Set<string>} ignoredSilent Nodes whose silence is not counted
 */
function summarize({ month, since, nodes }, ignored = new Set(), ignoredSilent = new Set()) {
  const list = Object.entries(nodes)
    .filter(([id, n]) => !ignored.has(id) && n.scans >= MIN_SCANS)
    .map(([id, n]) => ({
      id,
      name: n.name,
      answered: ignoredSilent.has(id) ? 100 : Math.floor(((n.scans - n.silent) / n.scans) * 1000) / 10,
      failed: n.tx >= MIN_SENDS ? Math.round((n.failed / n.tx) * 100) : null,
      tx: n.tx,
    }));
  // A node without sends says nothing about them: it comes after one with none that failed.
  list.sort((a, b) => b.answered - a.answered
    || (a.failed ?? 0.5) - (b.failed ?? 0.5)
    || b.tx - a.tx
    || a.name.localeCompare(b.name));
  const pick = (n) => (n ? {
    id: n.id, name: n.name, answered: n.answered, failed: n.failed,
  } : null);
  const bad = list.filter((n) => n.answered < 100 || n.failed >= 1);
  const worst = bad.at(-1) ?? null;
  const best = list[0] && list[0].id !== worst?.id ? list[0] : null;
  return {
    month, since, best: pick(best), worst: pick(worst), counted: list.length,
  };
}

module.exports = {
  addScan, withoutNode, monthHealth, summarize, MIN_SCANS,
};
