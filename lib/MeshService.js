'use strict';

const ZigbeeCollector = require('./collectors/ZigbeeCollector');
const { markIgnored } = require('./ignore');
const ZwaveCollector = require('./collectors/ZwaveCollector');
const MatterCollector = require('./collectors/MatterCollector');
const { getDevicesAndZones } = require('./collectors/common');
const { buildSnapshot } = require('./engine/TopologyBuilder');
const AnomalyDetector = require('./engine/AnomalyDetector');
const Config = require('./Config');
const { localTime } = require('./report');
const { addRecentStats } = require('./engine/recentStats');

const { healthMetrics } = AnomalyDetector;

/** Runs one scan: collect, build, detect, store. Independent of Homey. */
class MeshService {

  constructor({
    api, storage, routes, config = new Config({ get: () => null, set: () => {} }), log = () => {},
    healScope = () => [], timeZone = () => 'UTC', settling = () => false,
  }) {
    this.settling = settling; // true while the guard after the start of the app is on
    this.timeZone = timeZone; // for the hours of planned silence
    this.healScope = healScope; // nodes whose routes a heal is changing
    this.config = config;
    this.api = api;
    this.storage = storage;
    this.log = log;
    this.zigbee = new ZigbeeCollector({ api, log });
    this.zwave = new ZwaveCollector({ api, routes, log });
    this.matter = new MatterCollector({ log });
    this.detector = new AnomalyDetector();
    this.running = null;
  }

  /** A call made while a scan runs gets the result of that scan. */
  scan() {
    if (!this.running) {
      this.running = this.runScan().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  /** Like scan(), but never returns a scan that started before this call. */
  async scanFresh() {
    if (this.running) await this.running.catch(() => {});
    return this.scan();
  }

  /** The thresholds can change between scans. */
  makeDetector() {
    this.detector = new AnomalyDetector({
      ...this.config.detectorOptions(),
      localHour: (at) => localTime(at, this.timeZone()).hour,
      localDay: (at) => localTime(at, this.timeZone()),
      toldSilent: this.config.settings?.get('toldSilent') || {},
    });
  }

  /**
   * Finds the problems of a stored scan again with the settings that apply now
   * (ignored nodes, silent hours, planned silence). Nothing is read from the radios
   * and no new scan is stored: the same scan is saved again with the new result.
   * @param {import('./types').MeshSnapshot} snapshot
   * @returns {Promise<import('./types').MeshSnapshot>} A new object
   */
  async redetect(snapshot) {
    if (this.running) await this.running.catch(() => {});
    this.makeDetector();
    const window = this.detector.options.flapWindow;
    const history = (await this.storage.loadLatest(window))
      .filter((s) => s.timestamp < snapshot.timestamp).slice(-(window - 1));
    const next = { ...snapshot };
    next.anomalies = markIgnored(this.detector.detect(next, history), this.config.get());
    next.metrics = healthMetrics(next, next.anomalies);
    await this.storage.save(next);
    return next;
  }

  async runScan() {
    this.makeDetector();
    const choices = this.config.get();
    const context = await getDevicesAndZones(this.api, this.log);
    const [zigbee, zwave, matter] = await Promise.all([
      this.zigbee.collect(context),
      this.zwave.collect(context),
      this.matter.collect(context),
    ]);
    const snapshot = buildSnapshot({ zigbee, zwave, matter });
    snapshot.devicesKnown = context.devicesKnown;
    const healed = this.healScope();
    if (healed.length) snapshot.healed = healed;
    // Right after a start the mesh builds its routes again: those changes are not flapping.
    if (this.settling()) snapshot.settling = true;
    const history = await this.storage.loadLatest(this.detector.options.flapWindow - 1);
    addRecentStats(snapshot, await this.loadBaseline(snapshot.timestamp));
    // Ignored nodes are still checked, so the history shows what was ignored.
    snapshot.anomalies = markIgnored(this.detector.detect(snapshot, history), choices);
    snapshot.metrics = healthMetrics(snapshot, snapshot.anomalies);
    await this.storage.save(snapshot);
    // Old files that cannot be removed now are tried again at the next scan.
    await this.storage.prune().catch((err) => this.log('Could not remove old scans:', err.message));
    return snapshot;
  }

  /** The oldest stored snapshot inside the time window, or null. */
  async loadBaseline(now) {
    const from = now - this.detector.options.txWindowHours * 60 * 60 * 1000;
    const oldest = (await this.storage.list()).find((t) => t >= from && t < now);
    return oldest === undefined ? null : this.storage.baseline(oldest);
  }

}

module.exports = MeshService;
