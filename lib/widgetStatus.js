'use strict';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TOP = 3;
const MAX_CHOICES = 20;

/** 90 and above is good, 70 and above is worth a look, below is bad. */
function levelOf(score) {
  if (typeof score !== 'number') return 'none';
  if (score >= 90) return 'ok';
  return score >= 70 ? 'warn' : 'bad';
}

/** The three worst problems. Critical first. Ignored nodes are left out. */
function topProblems(anomalies = [], text) {
  return anomalies
    .filter((a) => !a.ignored)
    .map((a, index) => ({ a, index }))
    .sort((x, y) => (y.a.severity === 'critical') - (x.a.severity === 'critical') || x.index - y.index)
    .slice(0, TOP)
    .map(({ a }) => ({ name: a.nodeName, type: text(a.type), severity: a.severity }));
}

/** Score now minus the score nearest to 24 hours ago. Null when there is none. */
function trendOf(points, latest) {
  const now = latest.metrics.score;
  const old = points.filter((p) => typeof p.score === 'number' && latest.timestamp - p.timestamp >= DAY - HOUR);
  if (typeof now !== 'number' || old.length === 0) return null;
  const target = latest.timestamp - DAY;
  const nearest = old.reduce((best, p) => (Math.abs(p.timestamp - target) < Math.abs(best.timestamp - target) ? p : best));
  return now - nearest.score;
}

/** Facts about one node for the widget, or null if it is not in the scan. */
function nodeStatus(latest, nodeId) {
  const node = latest.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const silent = (latest.anomalies || []).some((a) => a.type === 'silent_node' && a.nodeId === nodeId && !a.ignored);
  return {
    name: node.name,
    zone: node.zone,
    lastSeen: node.lastSeen,
    battery: node.battery || null,
    unreachable: node.unreachable,
    silent,
  };
}

/**
 * The battery node that is expected to run out first, from the forecast in days.
 * Ignored nodes and nodes without a forecast are left out.
 * @returns {{name: string, zone: string|null, days: number, level: number|null}|null}
 */
function nextBattery(latest, forecasts = {}, ignored = []) {
  const skip = new Set(ignored);
  let best = null;
  for (const node of latest.nodes) {
    const days = forecasts[node.id];
    if (node.role === 'coordinator' || skip.has(node.id) || !Number.isFinite(days) || !node.battery) continue;
    if (!best || days < best.days) {
      best = {
        name: node.name, zone: node.zone || null, days, level: typeof node.battery.level === 'number' ? node.battery.level : null,
      };
    }
  }
  return best;
}

/**
 * What the widget shows. It never returns the snapshot itself.
 *
 * @param {object} input
 * @param {import('./types').MeshSnapshot|null} input.latest
 * @param {{timestamp: number, score: number|null}[]} input.points Stored scans, oldest first
 * @param {string|null} input.nodeId The node to watch
 * @param {Record<string, number>|null} [input.forecasts] Days left per node. Null: the view does not need it.
 * @param {string[]} [input.ignored] Ignored node ids
 * @param {(type: string) => string} input.text Short text for an anomaly type
 */
function widgetStatus({
  latest, points = [], nodeId = null, text = (type) => type, forecasts = null, ignored = [],
}) {
  if (!latest) return null;
  const { timestamp, metrics } = latest;
  const since = timestamp - DAY;
  return {
    timestamp,
    score: metrics.score,
    level: levelOf(metrics.score),
    anomalies: metrics.anomalies,
    problems: topProblems(latest.anomalies, text),
    trend: trendOf(points, latest),
    points: points.filter((p) => p.timestamp >= since).map((p) => ({ timestamp: p.timestamp, score: p.score })),
    node: nodeId ? nodeStatus(latest, nodeId) : null,
    ...(forecasts ? { nextBattery: nextBattery(latest, forecasts, ignored) } : {}),
  };
}

/** Choices for the node picker in the widget settings. */
function nodeChoices(latest, query = '', keep = () => true) {
  const wanted = String(query).trim().toLowerCase();
  return (latest ? latest.nodes : [])
    .filter((n) => n.role !== 'coordinator' && keep(n))
    .filter((n) => !wanted || `${n.name} ${n.zone || ''}`.toLowerCase().includes(wanted))
    .slice(0, MAX_CHOICES)
    .map((n) => ({ name: n.name, description: n.zone || '', id: n.id }));
}

module.exports = {
  widgetStatus, nodeChoices, levelOf, nextBattery,
};
