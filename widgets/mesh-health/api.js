'use strict';

module.exports = {

  /** null before the first scan. */
  async getStatus({ homey }) {
    const { latest } = homey.app;
    if (!latest) return null;
    const { timestamp, metrics } = latest;
    return { timestamp, score: metrics.score, anomalies: metrics.anomalies };
  },

};
