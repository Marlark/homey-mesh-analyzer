'use strict';

const Homey = require('homey');
const { HomeyAPI } = require('homey-api');
const MeshService = require('./lib/MeshService');
const RouteAccess = require('./lib/RouteAccess');
const Pinger = require('./lib/Pinger');
const Config = require('./lib/Config');
const Marks = require('./lib/Marks');
const { nodeChoices } = require('./lib/widgetStatus');
const { updateKnown, knownFrom } = require('./lib/changes');
const { localTime, isReportDue, healthSummary } = require('./lib/report');
const { matchesType } = require('./lib/flow');
const { watchRadios } = require('./lib/radioWatch');
const { watchHealth, droppedBelow } = require('./lib/healthWatch');
const StorageManager = require('./lib/engine/StorageManager');
const Diagnostics = require('./lib/Diagnostics');

const SCAN_INTERVAL_MS = 15 * 60 * 1000;
const FIRST_SCAN_DELAY_MS = 30 * 1000;
// A problem is announced when a later scan, at least this much later, still has it.
const CONFIRM_MS = 10 * 60 * 1000;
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
    this.pinger = new Pinger({ access: this.routes, getLatest: () => this.latest });
    this.config = new Config(this.homey.settings);
    this.marksStore = new Marks(this.homey.settings);
    this.service = new MeshService({
      api, storage: this.storage, routes: this.routes, config: this.config, log,
    });
    [this.latest = null] = await this.storage.loadLatest(1);
    this.published = this.latest;

    this.anomalyTrigger = this.homey.flow.getTriggerCard('anomaly_detected');
    this.recoveredTrigger = this.homey.flow.getTriggerCard('node_recovered');
    this.typedTrigger = this.homey.flow.getTriggerCard('anomaly_of_type');
    this.typedTrigger.registerRunListener(matchesType);
    this.radioTrigger = this.homey.flow.getTriggerCard('radio_unreadable');
    this.healthTrigger = this.homey.flow.getTriggerCard('health_dropped');
    this.healthTrigger.registerRunListener(async ({ threshold }, state) => droppedBelow(threshold, state));
    this.homey.flow.getConditionCard('health_below')
      .registerRunListener(async ({ threshold }) => {
        const score = this.latest && this.latest.metrics.score;
        return typeof score === 'number' && score < threshold;
      });

    const scan = () => this.scanNow().catch((err) => this.error('Scan failed:', err));
    this.firstScan = this.homey.setTimeout(scan, FIRST_SCAN_DELAY_MS);
    this.interval = this.homey.setInterval(scan, SCAN_INTERVAL_MS);
    this.registerWidget();
    this.log('Mesh Analyzer started');
  }

  /** The node picker in the settings of the widget. A failure must not stop the app. */
  registerWidget() {
    try {
      this.homey.dashboards.getWidget('mesh-health')
        .registerSettingAutocompleteListener('node', async (query) => nodeChoices(this.latest, query));
    } catch (err) {
      this.error('Widget settings not available:', err);
    }
  }

  /** Tells open widgets that there is a new scan. Never fails a scan. */
  async tellWidgets() {
    try {
      await this.homey.api.realtime('snapshot', { timestamp: this.latest.timestamp });
    } catch (err) {
      this.log('Could not tell the widgets:', err.message);
    }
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
        || knownFrom(this.latest?.anomalies, this.latest?.nodes);
      const changes = updateKnown(previous, snapshot, { confirmMs: CONFIRM_MS });
      this.homey.settings.set('knownAnomalies', changes.known);
      this.latest = snapshot;
      this.homey.emit('mesh:snapshot', snapshot);
      await this.tellWidgets();
      await this.announce(changes);
      await this.announceHealth().catch((err) => this.fail('Health trigger failed:', err));
      await this.announceRadios().catch((err) => this.fail('Radio warning failed:', err));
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
      radios: { zigbee: radio('zigbee'), zwave: radio('zwave'), matter: radio('matter') },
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

  /** A snapshot without the problems of ignored nodes. */
  counted(snapshot) {
    const ignored = new Set(this.config.get().ignored);
    return { ...snapshot, anomalies: (snapshot.anomalies || []).filter((a) => !ignored.has(a.nodeId)) };
  }

  /** The marks, each with the health before and after it. */
  async marks() {
    const list = this.marksStore.list();
    if (list.length === 0) return [];
    const { compareWindows, WINDOW_MS } = await import('./lib/beforeAfter.mjs');
    const { diffSnapshots } = await import('./lib/compare.mjs');
    const now = Date.now();
    const points = await this.storage.series(list.at(-1).at - WINDOW_MS);
    const times = await this.storage.list();
    const names = (items) => [...new Set(items.map((a) => a.nodeName))].slice(0, 10);
    const result = [];
    for (const { at, note } of list) {
      const olderAt = times.filter((t) => t < at).at(-1);
      const newerAt = times.filter((t) => t >= at && t <= at + WINDOW_MS).at(-1);
      const [older, newer] = olderAt !== undefined && newerAt !== undefined
        ? await Promise.all([this.storage.load(olderAt), this.storage.load(newerAt)])
        : [null, null];
      const diff = older && newer ? diffSnapshots(this.counted(older), this.counted(newer)) : null;
      result.push({
        at,
        note,
        ...compareWindows(points, at, now),
        problems: diff && { appeared: names(diff.appeared), cleared: names(diff.cleared) },
      });
    }
    return result;
  }

  /** One timeline notification about the last 7 days. */
  async sendReport() {
    const points = await this.storage.series(Date.now() - WEEK_MS);
    const newer = this.latest;
    const older = points.length ? await this.storage.load(points[0].timestamp) : null;
    if (!newer || !older) return { sent: false };

    const { diffSnapshots } = await import('./lib/compare.mjs');
    const diff = diffSnapshots(this.counted(older), this.counted(newer));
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

  /** The trigger for a health score that has stayed lower for a while. */
  async announceHealth() {
    const state = watchHealth(
      this.homey.settings.get('healthState'), this.latest.metrics.score, this.latest.timestamp, CONFIRM_MS,
    );
    const { points, settled, before } = state;
    this.homey.settings.set('healthState', { points, settled });
    if (typeof before !== 'number' || settled >= before) return;
    await this.healthTrigger.trigger({ score: settled }, { before, settled });
  }

  /** Warns once when Zigbee or Z-Wave can no longer be read. */
  async announceRadios() {
    const { state, lost } = watchRadios(
      this.homey.settings.get('radioState'), this.latest.radios, this.latest.timestamp, CONFIRM_MS,
    );
    this.homey.settings.set('radioState', state);
    for (const radio of lost) {
      const name = radio === 'zigbee' ? 'Zigbee' : 'Z-Wave';
      this.diag.add('error', [`${name} cannot be read`]);
      await this.radioTrigger.trigger({ radio: name }).catch((err) => this.fail('Announcement failed:', err));
      if (!this.config.get().notify) continue;
      await this.homey.notifications
        .createNotification({ excerpt: this.homey.__('notification.radio', { radio: name }) })
        .catch((err) => this.fail('Announcement failed:', err));
    }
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
