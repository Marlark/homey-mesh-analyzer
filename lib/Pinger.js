'use strict';

const { routeOf } = require('./healReport');

const COOLDOWN_MS = 3 * 1000;

/**
 * Finds out if one node can be pinged, from the last scan. Everything is read
 * from the scan, nothing from the caller except the node id.
 * @param {import('./types').MeshSnapshot|null} latest
 * @param {unknown} nodeId
 * @returns {{number: number}|{refused: 'unknown'|'unsupported'|'hub'|'sleepy'}}
 */
function pingTarget(latest, nodeId) {
  if (typeof nodeId !== 'string') return { refused: 'unknown' };
  const node = ((latest && latest.nodes) || []).find((n) => n.id === nodeId);
  if (!node) return { refused: 'unknown' };
  if (node.protocol !== 'zwave') return { refused: 'unsupported' };
  if (node.role === 'coordinator') return { refused: 'hub' };
  if (node.sleepy) return { refused: 'sleepy' };
  const match = /^zwave:(\d+)$/.exec(node.id);
  if (!match) return { refused: 'unknown' };
  return { number: Number(match[1]) };
}

/**
 * One radio command at a time: a ping, or a heal (rebuild the routes of one
 * node). Both share one busy flag, so a heal blocks every ping, also the hourly
 * ones (see the measurement of the answer time in app.js), and the other way
 * round. A ping runs when the user presses the button, and once an hour for
 * the few nodes that the user chose to follow. A heal runs only when the user
 * presses the button and confirms. The scan, the flows, the widget and the
 * report never call it.
 */
class Pinger {

  constructor({ access, getLatest, now = Date.now, onHealed = () => {} }) {
    this.access = access; // RouteAccess
    this.getLatest = getLatest;
    this.now = now;
    this.busy = false;
    this.lastEnd = -Infinity;
    this.onHealed = onHealed; // called after a heal, to read the routes again
    this.healing = null; // {nodeId, startedAt} while a heal runs
    this.lastHeal = null; // {nodeId, result, at} of the latest heal
    this.healedUnscanned = new Set(); // healed nodes that no scan has marked yet
  }

  /**
   * The nodes whose routes a heal has changed or is changing. A scan calls this
   * when it starts and marks its snapshot with the answer, so that the route
   * changes of a heal do not count as flapping (see AnomalyDetector). A node
   * that is still healing stays on the list; a finished one is given out once.
   * @returns {string[]}
   */
  takeHealScope() {
    const ids = new Set(this.healedUnscanned);
    if (this.healing) ids.add(this.healing.nodeId);
    this.healedUnscanned.clear();
    return [...ids];
  }

  /**
   * Starts a heal of one node and returns at once. The heal itself runs in the
   * background and can take minutes. See healStatus() for the result.
   * @returns {{result: 'started'}|{result: string}} 'started', 'busy' or a refusal
   */
  heal(nodeId) {
    const target = pingTarget(this.getLatest(), nodeId);
    if (target.refused) return { result: target.refused };
    if (this.busy || this.now() - this.lastEnd < COOLDOWN_MS) return { result: 'busy' };
    this.busy = true;
    this.healing = { nodeId, startedAt: this.now(), before: routeOf(this.getLatest(), nodeId) };
    this.run(nodeId, target.number, this.healing).catch(() => {});
    return { result: 'started' };
  }

  async run(nodeId, number, started) {
    let result;
    try {
      const reply = await this.access.healZwave(number);
      result = reply.ok ? 'done' : reply.reason;
    } catch (err) {
      result = 'error';
    }
    this.busy = false;
    this.lastEnd = this.now();
    this.healing = null;
    this.lastHeal = {
      nodeId, result, at: this.now(), startedAt: started.startedAt, before: started.before,
    };
    // Only a heal that ran can have changed routes. A refusal needs no new scan.
    if (result !== 'done' && result !== 'timeout') return;
    this.healedUnscanned.add(nodeId);
    try { await this.onHealed(nodeId, result); } catch (err) { /* the result is kept */ }
  }

  healStatus() {
    const running = this.healing && { nodeId: this.healing.nodeId, startedAt: this.healing.startedAt };
    const last = this.lastHeal && { nodeId: this.lastHeal.nodeId, result: this.lastHeal.result, at: this.lastHeal.at };
    return { running, last };
  }

  /** @returns {Promise<{result: string, ms?: number}>} Never throws. */
  async ping(nodeId) {
    const target = pingTarget(this.getLatest(), nodeId);
    if (target.refused) return { result: target.refused };
    if (this.busy || this.now() - this.lastEnd < COOLDOWN_MS) return { result: 'busy' };
    this.busy = true;
    try {
      const reply = await this.access.pingZwave(target.number);
      return reply.ok ? { result: 'answered', ms: reply.ms } : { result: reply.reason === 'timeout' ? 'no_answer' : reply.reason };
    } catch (err) {
      return { result: 'error' };
    } finally {
      this.busy = false;
      this.lastEnd = this.now();
    }
  }

}

module.exports = Pinger;
module.exports.pingTarget = pingTarget;
