'use strict';

const DEFAULT_HISTORY_HOURS = 24;

module.exports = {

  /** GET /latest: the latest MeshSnapshot, or null before the first scan. */
  async getLatest({ homey }) {
    return homey.app.latest;
  },

  /**
   * GET /history?hours=24: timestamps of stored snapshots.
   * GET /history?at=<timestamp>: that snapshot.
   * Full snapshots are sent one at a time to keep the responses small.
   */
  async getHistory({ homey, query }) {
    const { storage } = homey.app;
    const all = await storage.list();
    if (query.at !== undefined) {
      const at = Number(query.at);
      return all.includes(at) ? storage.load(at) : null;
    }
    const hours = Number(query.hours) || DEFAULT_HISTORY_HOURS;
    const since = Date.now() - hours * 60 * 60 * 1000;
    return { timestamps: all.filter((t) => t >= since) };
  },

  /** GET /anomalies: anomalies found in the latest scan. */
  async getAnomalies({ homey }) {
    return (homey.app.latest && homey.app.latest.anomalies) || [];
  },

  /** GET /routes-token: whether a key is saved. Never returns the key. */
  async getRoutesToken({ homey }) {
    return homey.app.routes.status();
  },

  /** PUT /routes-token {token} */
  async setRoutesToken({ homey, body }) {
    return homey.app.routes.save(body && body.token);
  },

  /** DELETE /routes-token */
  async deleteRoutesToken({ homey }) {
    return homey.app.routes.remove();
  },

  /** POST /scan-now */
  async scanNow({ homey }) {
    return homey.app.scanNow();
  },

};
