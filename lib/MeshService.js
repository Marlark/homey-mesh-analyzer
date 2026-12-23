'use strict';

const ZigbeeCollector = require('./collectors/ZigbeeCollector');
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
    healScope = () => [], timeZone = () => 'UTC',
  }) {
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

  async runScan() {
    // The thresholds can change between scans.
    this.detector = new AnomalyDetector({
      ...this.config.detectorOptions(),
      localHour: (at) => localTime(at, this.timeZone()).hour,
    });
    const ignored = new Set(this.config.get().ignored);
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
    const history = await this.storage.loadLatest(this.detector.options.flapWindow - 1);
    addRecentStats(snapshot, await this.loadBaseline(snapshot.timestamp));
    // Ignored nodes are still checked, so the history shows what was ignored.
    snapshot.anomalies = this.detector.detect(snapshot, history)
      .map((a) => (ignored.has(a.nodeId) ? { ...a, ignored: true } : a));
    snapshot.metrics = healthMetrics(snapshot, snapshot.anomalies);
    await this.storage.save(snapshot);
    await this.storage.prune();
    return snapshot;
  }

  /** The oldest stored snapshot inside the time window, or null. */
  async loadBaseline(now) {
    const from = now - this.detector.options.txWindowHours * 60 * 60 * 1000;
    const oldest = (await this.storage.list()).find((t) => t >= from && t < now);
    return oldest === undefined ? null : this.storage.load(oldest);
  }

}

module.exports = MeshService;
