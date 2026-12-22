'use strict';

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
 * One ping at a time, with a short pause between them. It runs when the user
 * presses the button in the settings page, and once an hour for the few nodes
 * that the user chose to follow (see the measurement of the answer time in
 * app.js). The scan, the flows, the widget and the report never call it.
 */
class Pinger {

  constructor({ access, getLatest, now = Date.now }) {
    this.access = access; // RouteAccess
    this.getLatest = getLatest;
    this.now = now;
    this.busy = false;
    this.lastEnd = -Infinity;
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
