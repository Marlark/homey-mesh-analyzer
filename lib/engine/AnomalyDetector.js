'use strict';

const {
  inWindow, inPeriod, unplannedHours, plannedBetween,
} = require('../planned');

const HOUR = 60 * 60 * 1000;

const DEFAULTS = {
  maxChildren: 12, // a router with more direct children is overloaded
  flapWindow: 8, // number of snapshots to compare (8 x 15 min = 2 h)
  flapChanges: 2, // parent changes in the window that count as flapping
  silentHours: 24, // no report for this long counts as silent
  silentHoursSleepy: 72, // the same for nodes that sleep (battery)
  txWindowHours: 24, // failed sends are counted over this time
  minTx: 20, // too few sends say nothing about the failure rate
  maxTxErrorRate: 0.5, // a higher share of failed sends gives a warning
  batteryPercent: 20, // this level or lower is low
};

// A battery level jumps up and down. Once low, it must rise this far above the limit.
const BATTERY_MARGIN = 5;

class AnomalyDetector {

  constructor(options = {}) {
    this.options = { ...DEFAULTS, ...options };
  }

  /**
   * @param {import('../types').MeshSnapshot} current
   * @param {import('../types').MeshSnapshot[]} history Older snapshots, oldest first
   * @returns {import('../types').AnomalyReport[]}
   */
  detect(current, history = []) {
    const names = new Map(current.nodes.map((node) => [node.id, node.name]));
    const report = (type, severity, nodeId, details) => ({
      type, severity, nodeId, nodeName: names.get(nodeId), timestamp: current.timestamp, details,
    });
    return [
      ...this.overloadedRouters(current, report),
      ...this.flappingRoutes(current, history, report),
      ...this.silentNodes(current, report),
      ...this.failingSends(current, report),
      ...this.lowBatteries(current, history, report),
    ];
  }

  overloadedRouters(current, report) {
    const roles = new Map(current.nodes.map((node) => [node.id, node.role]));
    const children = new Map();
    for (const edge of current.edges) {
      if (!edge.routeKnown || roles.get(edge.target) === 'coordinator') continue;
      children.set(edge.target, (children.get(edge.target) || 0) + 1);
    }
    return [...children]
      .filter(([, count]) => count > this.options.maxChildren)
      .map(([nodeId, count]) => report('overloaded_router', 'warning', nodeId, { children: count }));
  }

  flappingRoutes(current, history, report) {
    const window = [...history, current].slice(-this.options.flapWindow);
    const last = new Map();
    const changes = new Map();
    for (const snapshot of window) {
      // A heal changes routes on purpose. Those changes are not flapping.
      const healed = new Set(snapshot.healed || []);
      // The same for the scans in the guard after a start of the app.
      const settling = snapshot.settling === true;
      for (const edge of snapshot.edges) {
        if (!edge.routeKnown) continue;
        if (last.has(edge.source) && last.get(edge.source) !== edge.target && !healed.has(edge.source) && !settling) {
          changes.set(edge.source, (changes.get(edge.source) || 0) + 1);
        }
        last.set(edge.source, edge.target);
      }
    }
    const present = new Set(current.nodes.map((node) => node.id));
    return [...changes]
      .filter(([nodeId, count]) => present.has(nodeId) && count >= this.options.flapChanges)
      .map(([nodeId, count]) => report('route_flapping', 'warning', nodeId, { changes: count }));
  }

  /** Uses node.recent (see recentStats.js), so old failures are forgotten. */
  failingSends(current, report) {
    const { minTx, maxTxErrorRate } = this.options;
    return current.nodes
      .filter(({ role, recent }) => role !== 'coordinator' && recent
        && recent.tx >= minTx && recent.txError / recent.tx > maxTxErrorRate)
      .map(({ id, recent }) => report('tx_failure', 'warning', id, {
        failed: recent.txError, sent: recent.tx, since: recent.since,
      }));
  }

  lowBatteries(current, history, report) {
    const { batteryPercent } = this.options;
    const wasLow = new Set((history.at(-1)?.anomalies || [])
      .filter((a) => a.type === 'low_battery').map((a) => a.nodeId));
    return current.nodes
      .filter(({ id, role, battery }) => {
        if (role === 'coordinator' || !battery) return false;
        if (battery.alarm) return true;
        const limit = wasLow.has(id) ? batteryPercent + BATTERY_MARGIN - 1 : batteryPercent;
        return typeof battery.level === 'number' && battery.level <= limit;
      })
      .map(({ id, battery }) => report('low_battery', 'warning', id, {
        level: battery.level, alarm: battery.alarm, updatedAt: battery.updatedAt,
      }));
  }

  /** Is this node meant to be silent at this time? */
  plannedAt(nodeId, at) {
    const window = this.options.plannedSilence?.[nodeId];
    const period = this.options.plannedPeriods?.[nodeId];
    const local = (window?.days || period) && this.options.localDay ? this.options.localDay(at) : null;
    if (period && local && inPeriod(period, local)) return true;
    if (!window) return false;
    if (window.days) return Boolean(local) && inWindow(window, local);
    return Boolean(this.options.localHour) && inWindow(window, { hour: this.options.localHour(at) });
  }

  silentNodes(current, report) {
    const reports = [];
    for (const node of current.nodes) {
      if (node.role === 'coordinator') continue;
      // Only the Zigbee radio maintains lastSeen itself.
      const age = node.protocol === 'zigbee' && node.lastSeen
        ? current.timestamp - node.lastSeen
        : null;
      const own = this.options.silentHoursByNode?.[node.id];
      let limit = own ?? (node.sleepy ? this.options.silentHoursSleepy : this.options.silentHours);
      // An important node, such as a lock, is not left silent as long as the others.
      if (own === undefined && this.options.important?.includes(node.id)) limit = Math.max(1, Math.ceil(limit / 2));
      let stale = age !== null && age > limit * HOUR;
      if (!node.unreachable && !stale) continue;
      // The user said this node is meant to be silent at this time.
      if (this.plannedAt(node.id, current.timestamp)) continue;
      // Only the time outside the planned silence counts towards the limit.
      // Otherwise a node would alarm the moment a night or a holiday ends.
      let noAck = Boolean(node.unreachable);
      // The age above is only for Zigbee, but a Z-Wave node has a last contact too.
      const heard = typeof node.lastSeen === 'number';
      if (heard && (this.options.plannedPeriods?.[node.id] || this.options.plannedSilence?.[node.id])) {
        const planned = (at) => this.plannedAt(node.id, at);
        if (stale) stale = unplannedHours(node.lastSeen, current.timestamp, limit, planned) > limit;
        // A node that was off on purpose often has no answer until it is heard again. It gets
        // the same time as a silent one. One that was heard since is a real fault at once,
        // and so is one that was already told as silent and has not been heard since.
        const told = this.options.toldSilent?.[node.id];
        const alreadyTold = typeof told === 'number' && node.lastSeen <= told;
        if (noAck && !stale && !alreadyTold && plannedBetween(node.lastSeen, current.timestamp, planned)
          && unplannedHours(node.lastSeen, current.timestamp, limit, planned) <= limit) noAck = false;
        if (!noAck && !stale) continue;
      }
      reports.push(report('silent_node', 'critical', node.id, {
        reason: noAck ? 'no_ack' : 'not_seen',
        hoursSilent: age === null ? null : Math.round(age / HOUR),
      }));
    }
    return reports;
  }

}

/**
 * @param {import('../types').MeshSnapshot} snapshot
 * @param {import('../types').AnomalyReport[]} anomalies
 * @returns {import('../types').HealthMetrics}
 */
/** The lowest battery level (0 to 100) of all nodes that report one, or null. */
function lowestBattery(nodes) {
  const levels = nodes.map((n) => n.battery?.level).filter((level) => typeof level === 'number');
  return levels.length ? Math.min(...levels) : null;
}

function healthMetrics(snapshot, all) {
  const anomalies = all.filter((a) => !a.ignored);
  // low_battery takes no points: it is not a fault of the mesh.
  const penalty = {
    overloaded_router: 10, route_flapping: 5, silent_node: 5, tx_failure: 5,
  };
  // Failed sends are common for battery devices, so their total loss is capped.
  const maxLoss = { tx_failure: 15 };
  const lostOf = (list) => Object.entries(penalty).reduce((sum, [type, points]) => {
    const total = list.filter((a) => a.type === type).length * points;
    return sum + Math.min(total, maxLoss[type] ?? total);
  }, 0);
  const lost = lostOf(anomalies);
  const anyRadio = snapshot.radios.zigbee || snapshot.radios.zwave || snapshot.radios.matter;
  const count = (protocol) => snapshot.nodes
    .filter((n) => n.protocol === protocol && n.role !== 'coordinator').length;
  // The same rules for the problems of one radio. Null when the radio is not read or has no nodes.
  const radioScore = (protocol) => (snapshot.radios[protocol] && count(protocol) > 0
    ? Math.max(0, 100 - lostOf(anomalies.filter((a) => a.nodeId?.startsWith(`${protocol}:`))))
    : null);
  return {
    score: anyRadio ? Math.max(0, 100 - lost) : null,
    // A score for each radio, so you can see which one pulls the whole down.
    radioScores: { zigbee: radioScore('zigbee'), zwave: radioScore('zwave'), matter: radioScore('matter') },
    zigbeeNodes: count('zigbee'),
    zwaveNodes: count('zwave'),
    matterNodes: count('matter'),
    anomalies: anomalies.length,
    // Problems of the mesh itself: a low battery is not one, so it does not set the alarm.
    meshProblems: anomalies.filter((a) => a.type !== 'low_battery').length,
    silentNodes: anomalies.filter((a) => a.type === 'silent_node').length,
    lowestBattery: lowestBattery(snapshot.nodes),
  };
}

AnomalyDetector.MIN_TX = DEFAULTS.minTx;

module.exports = AnomalyDetector;
module.exports.healthMetrics = healthMetrics;
