'use strict';

/**
 * Placeholder for latency measurement. The app does not use it yet.
 * A real probe must send a command to a device, so it needs its own design
 * decision: which devices, how often, and without changing their state.
 */
class LatencyProbe {

  /** @returns {Promise<number|null>} Round trip time in ms, null if unknown */
  async measure() {
    return null;
  }

}

module.exports = LatencyProbe;
