'use strict';

const { widgetStatus } = require('../../lib/widgetStatus');

const DAY_MS = 24 * 60 * 60 * 1000;

module.exports = {

  /** GET /?node=<id>. Null before the first scan. */
  async getStatus({ homey, query }) {
    const { latest, storage } = homey.app;
    if (!latest) return null;
    return widgetStatus({
      latest,
      points: await storage.series(Date.now() - DAY_MS - 60 * 60 * 1000),
      nodeId: (query && query.node) || null,
      text: (type) => homey.__(`notification.${type}`),
    });
  },

};
