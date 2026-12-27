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
      // Only the battery view needs the forecast, which is read from a file.
      forecasts: query && query.battery ? await storage.batteryForecasts() : null,
      ignored: homey.app.config.ignoredFor('low_battery'),
      text: (type) => homey.__(`notification.${type}`),
    });
  },

};
