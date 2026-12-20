'use strict';

const Homey = require('homey');
const { HomeyAPI } = require('homey-api');
const MeshService = require('./lib/MeshService');
const RouteAccess = require('./lib/RouteAccess');
const Config = require('./lib/Config');
const { updateKnown, knownFrom } = require('./lib/changes');
const { localTime, isReportDue, healthSummary } = require('./lib/report');
const { matchesType } = require('./lib/flow');
const StorageManager = require('./lib/engine/StorageManager');
const Diagnostics = require('./lib/Diagnostics');

const SCAN_INTERVAL_MS = 15 * 60 * 1000;
const FIRST_SCAN_DELAY_MS = 30 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

class MeshAnalyzerApp extends Homey.App {

  async onInit() {
    this.diag = new Diagnostics({
      settings: this.homey.settings,
      getSecret: () => this.routes?.token(),
    });
    const log = (...args) => {
      this.diag.add('info', args);
      this.log(...args);
    };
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
    this.typedTrigger = this.homey.flow.getTriggerCard('anomaly_of_type');
    this.typedTrigger.registerRunListener(matchesType);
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
    const startedAt = Date.now();
    let snapshot;
    try {
      snapshot = await this.service.scanFresh();
    } catch (err) {
      this.diag.scanDone(startedAt, err);
      this.diag.add('error', ['Scan failed:', err]);
      throw err;
    }
    this.diag.scanDone(startedAt);
    // Two callers can share one scan. Publish each snapshot only once.
    if (snapshot !== this.published) {
      this.published = snapshot;
      const previous = this.homey.settings.get('knownAnomalies')
        || knownFrom(this.latest?.anomalies);
      const changes = updateKnown(previous, snapshot);
      this.homey.settings.set('knownAnomalies', changes.known);
      this.latest = snapshot;
      this.homey.emit('mesh:snapshot', snapshot);
      await this.announce(changes);
      await this.reportIfDue().catch((err) => this.fail('Weekly report failed:', err));
    }
    return snapshot;
  }

  fail(message, err) {
    this.diag.add('error', [message, err]);
    this.error(message, err);
  }

  /** How the app itself is doing. Counts and states only, no device names. */
  async diagnostics() {
    const times = await this.storage.list();
    const radio = (name) => ({
      available: this.latest?.radios?.[name] ?? null,
      nodes: this.latest?.nodes.filter((n) => n.protocol === name).length ?? 0,
    });
    return {
      appVersion: this.homey.manifest?.version ?? null,
      homeyVersion: this.homey.version ?? null,
      radios: { zigbee: radio('zigbee'), zwave: radio('zwave') },
      routes: this.routes.status(),
      history: { count: times.length, oldest: times[0] ?? null, newest: times.at(-1) ?? null },
      ...this.diag.report(),
    };
  }

  /** Sends the weekly report when a new week has begun. */
  async reportIfDue() {
    const now = Date.now();
    const timeZone = this.homey.clock.getTimezone();
    const last = this.homey.settings.get('reportWeek');
    const due = isReportDue(now, last, timeZone);
    if (last && !due) return;
    this.homey.settings.set('reportWeek', localTime(now, timeZone).week);
    if (due && this.config.get().weeklyReport) await this.sendReport();
  }

  /** One timeline notification about the last 7 days. */
  async sendReport() {
    const points = await this.storage.series(Date.now() - WEEK_MS);
    const newer = this.latest;
    const older = points.length ? await this.storage.load(points[0].timestamp) : null;
    if (!newer || !older) return { sent: false };

    const { diffSnapshots } = await import('./lib/compare.mjs');
    const ignored = new Set(this.config.get().ignored);
    const counted = (s) => ({ ...s, anomalies: (s.anomalies || []).filter((a) => !ignored.has(a.nodeId)) });
    const diff = diffSnapshots(counted(older), counted(newer));
    const { since, start, end, lowest } = healthSummary(points);
    const names = (list) => (list.length
      ? [...new Set(list.map((a) => a.nodeName))].slice(0, 5).join(', ')
      : this.homey.__('notification.none'));
    const date = new Intl.DateTimeFormat(this.homey.i18n.getLanguage(), {
      timeZone: this.homey.clock.getTimezone(), day: 'numeric', month: 'long',
    }).format(since);

    await this.homey.notifications.createNotification({
      excerpt: this.homey.__('notification.report', {
        date,
        start: start ?? '–',
        end: end ?? '–',
        lowest: lowest ?? '–',
        appeared: names(diff.appeared),
        cleared: names(diff.cleared),
      }),
    });
    return { sent: true };
  }

  /** Flow cards for each change, and one timeline notification per scan. */
  async announce({ appeared, recovered }) {
    const failed = (err) => this.fail('Announcement failed:', err);
    const zones = new Map(this.latest.nodes.map((n) => [n.id, n.zone]));
    for (const { type, nodeId, nodeName } of appeared) {
      await this.anomalyTrigger.trigger({ type, node: nodeName }).catch(failed);
      await this.typedTrigger
        .trigger({ node: nodeName, zone: zones.get(nodeId) || '' }, { type })
        .catch(failed);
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
