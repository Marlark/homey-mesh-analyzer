'use strict';

const MAX_LIST = 5;

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Which Z-Wave nodes to look at first. A node gets points for each sign that
 * its routes are bad: many route changes, failed sends, a slow answer, or no
 * answer. Only nodes where a rebuild of the routes can help are listed: mains
 * powered Z-Wave nodes. The list is advice. The app does nothing by itself.
 *
 * @param {{nodes: object[], anomalies?: object[]}} snapshot
 * @param {Record<string, [number, number|null][]>} latency Measured answer times per node id
 * @returns {{nodeId: string, name: string, score: number, reasons: {type: string}[]}[]}
 */
function repairOrder(snapshot, latency = {}) {
  const anomalies = (snapshot.anomalies || []).filter((a) => !a.ignored);
  const list = [];
  for (const node of snapshot.nodes) {
    if (node.protocol !== 'zwave' || node.role === 'coordinator' || node.sleepy) continue;
    const reasons = [];
    let score = 0;
    const own = anomalies.filter((a) => a.nodeId === node.id);
    const flap = own.find((a) => a.type === 'route_flapping');
    if (flap) {
      reasons.push({ type: 'route_flapping', changes: flap.details?.changes ?? null });
      score += Math.min(10, flap.details?.changes ?? 3);
    }
    if (own.some((a) => a.type === 'tx_failure')) {
      reasons.push({ type: 'tx_failure' });
      score += 5;
    }
    const values = (latency[node.id] || []).map((p) => p[1]).filter((v) => typeof v === 'number');
    if (values.length >= 6) {
      const recent = median(values.slice(-3));
      const base = median(values);
      if (recent >= 2 * base && recent - base >= 100) {
        reasons.push({ type: 'slow', recent: Math.round(recent), base: Math.round(base) });
        score += 5;
      }
    }
    if (node.unreachable || own.some((a) => a.type === 'silent_node')) {
      reasons.push({ type: 'silent' });
      score += 3;
    }
    if (score > 0) list.push({ nodeId: node.id, name: node.name, score, reasons });
  }
  return list.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, MAX_LIST);
}

module.exports = { repairOrder, MAX_LIST };
