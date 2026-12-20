'use strict';

const Homey = require('homey');
const { HomeyAPI } = require('homey-api');
const MeshService = require('./lib/MeshService');
const RouteAccess = require('./lib/RouteAccess');
const StorageManager = require('./lib/engine/StorageManager');

const SCAN_INTERVAL_MS = 15 * 60 * 1000;
const FIRST_SCAN_DELAY_MS = 30 * 1000;

class MeshAnalyzerApp extends Homey.App {

  async onInit() {
    const log = (...args) => this.log(...args);
    this.storage = new StorageManager({ log });
    const api = await HomeyAPI.createAppAPI({ homey: this.homey });
    this.routes = new RouteAccess({
      settings: this.homey.settings,
      getAddress: () => this.homey.api.getLocalUrl(),
      createApi: (options) => HomeyAPI.createLocalAPI(options),
      log,
    });
    this.service = new MeshService({
      api, storage: this.storage, routes: this.routes, log,
    });
    [this.latest = null] = await this.storage.loadLatest(1);
    this.published = this.latest;

    this.anomalyTrigger = this.homey.flow.getTriggerCard('anomaly_detected');
    this.homey.flow.getConditionCard('health_below')
      .registerRunListener(async ({ threshold }) => {
        const score = this.latest && this.latest.metrics.score;
        return typeof score === 'number' && score < threshold;
      });

    const scan = () => this.scanNow().catch((err) => this.error('Scan failed:', err));
    this.firstScan = this.homey.setTimeout(scan, FIRST_SCAN_DELAY_MS);
    this.interval = this.homey.setInterval(scan, SCAN_INTERVAL_MS);
    this.log('Mesh Analyzer started');
  }

  async onUninit() {
    this.homey.clearTimeout(this.firstScan);
    this.homey.clearInterval(this.interval);
  }

  /** @returns {Promise<import('./lib/types').MeshSnapshot>} */
  async scanNow() {
    const snapshot = await this.service.scan();
    // Two callers can share one scan. Publish each snapshot only once.
    if (snapshot !== this.published) {
      this.published = snapshot;
      const previous = this.latest;
      this.latest = snapshot;
      this.homey.emit('mesh:snapshot', snapshot);
      await this.triggerNewAnomalies(previous, snapshot);
    }
    return snapshot;
  }

  /** Triggers the flow card once per anomaly, when it first appears. */
  async triggerNewAnomalies(previous, snapshot) {
    const key = (a) => `${a.type}|${a.nodeId}`;
    const known = new Set(((previous && previous.anomalies) || []).map(key));
    for (const anomaly of snapshot.anomalies.filter((a) => !known.has(key(a)))) {
      await this.anomalyTrigger
        .trigger({ type: anomaly.type, node: anomaly.nodeName })
        .catch((err) => this.error(err));
    }
  }

}

module.exports = MeshAnalyzerApp;
