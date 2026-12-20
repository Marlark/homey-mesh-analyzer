'use strict';

const Homey = require('homey');
const { HomeyAPI } = require('homey-api');
const MeshService = require('./lib/MeshService');
const RouteAccess = require('./lib/RouteAccess');
const Config = require('./lib/Config');
const { updateKnown, knownFrom } = require('./lib/changes');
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
    this.config = new Config(this.homey.settings);
    this.service = new MeshService({
      api, storage: this.storage, routes: this.routes, config: this.config, log,
    });
    [this.latest = null] = await this.storage.loadLatest(1);
    this.published = this.latest;

    this.anomalyTrigger = this.homey.flow.getTriggerCard('anomaly_detected');
    this.recoveredTrigger = this.homey.flow.getTriggerCard('node_recovered');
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
    const snapshot = await this.service.scanFresh();
    // Two callers can share one scan. Publish each snapshot only once.
    if (snapshot !== this.published) {
      this.published = snapshot;
      const previous = this.homey.settings.get('knownAnomalies')
        || knownFrom(this.latest && this.latest.anomalies);
      const changes = updateKnown(previous, snapshot);
      this.homey.settings.set('knownAnomalies', changes.known);
      this.latest = snapshot;
      this.homey.emit('mesh:snapshot', snapshot);
      await this.announce(changes);
    }
    return snapshot;
  }

  /** Flow cards for each change, and one timeline notification per scan. */
  async announce({ appeared, recovered }) {
    const failed = (err) => this.error(err);
    for (const { type, nodeName } of appeared) {
      await this.anomalyTrigger.trigger({ type, node: nodeName }).catch(failed);
    }
    for (const { name, zone } of recovered) {
      await this.recoveredTrigger.trigger({ node: name, zone: zone || '' }).catch(failed);
    }
    if (appeared.length === 0 || !this.config.get().notify) return;

    const shown = appeared.slice(0, 5)
      .map((a) => `${a.nodeName} (${this.homey.__(`notification.${a.type}`)})`);
    if (appeared.length > shown.length) shown.push('…');
    await this.homey.notifications
      .createNotification({
        excerpt: this.homey.__('notification.new', { count: appeared.length, list: shown.join(', ') }),
      })
      .catch(failed);
  }

}

module.exports = MeshAnalyzerApp;
