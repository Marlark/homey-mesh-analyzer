'use strict';

const Homey = require('homey');
const { HomeyAPI } = require('homey-api');
const MeshService = require('./lib/MeshService');
const { markIgnored } = require('./lib/ignore');
const RouteAccess = require('./lib/RouteAccess');
const Pinger = require('./lib/Pinger');
const Config = require('./lib/Config');
const Marks = require('./lib/Marks');
const { nodeChoices } = require('./lib/widgetStatus');
const { updateKnown, knownFrom } = require('./lib/changes');
const {
  localTime, isReportDue, healthSummary, weekAverage, weekTrend,
} = require('./lib/report');
const {
  matchesType, isSilent, hasProblem, zoneBelow, zoneChoices,
} = require('./lib/flow');
const { watchNodes } = require('./lib/nodeWatch');
const { watchRadios } = require('./lib/radioWatch');
const { watchChannel } = require('./lib/channelWatch');
const { PROBLEM_TYPES } = require('./lib/problemTypes');
const { routeOf, healReport } = require('./lib/healReport');
const {
  startGuide, checkGuide, guideView,
} = require('./lib/moveGuide');
const { flowsUsing } = require('./lib/flowUse');
const { repairOrder } = require('./lib/repairOrder');
const { watchSlow } = require('./lib/slowWatch');
const { routeMoves, allowMoves } = require('./lib/routeMoves');
const { isMinor, summaryDue } = require('./lib/dailySummary');
const { batteryLifetimes, fastDrains } = require('./lib/batteryLife');
const { watchHealth, droppedBelow } = require('./lib/healthWatch');
const { isQuiet, holdProblems, stillThere } = require('./lib/quietHours');
const { splitOutage, splitZoneOutage } = require('./lib/outage');
const { rememberZone, checkZones } = require('./lib/zoneReturn');
const { unseen } = require('./lib/whatsNew');
const { summarize } = require('./lib/summary');
const monthly = require('./lib/month');
const { pingTarget } = require('./lib/Pinger');
const StorageManager = require('./lib/engine/StorageManager');
const historyBackup = require('./lib/historyBackup');
const Diagnostics = require('./lib/Diagnostics');
const { anonymousReport } = require('./lib/anonymize');

const SCAN_INTERVAL_MS = 15 * 60 * 1000;
const FIRST_SCAN_DELAY_MS = 30 * 1000;
// A problem is announced when a later scan, at least this much later, still has it.
const CONFIRM_MS = 10 * 60 * 1000;
// Silent nodes that were last heard within this time may share a cause, such as a power cut.
const OUTAGE_WINDOW_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// The answer time of the chosen Z-Wave nodes is measured this often.
// The problem types that a test alarm can use, and the least time between two test alarms.
const TEST_TYPES = PROBLEM_TYPES;
const TEST_GAP_MS = 10 * 1000;
const LATENCY_EVERY_MS = 60 * 60 * 1000;
// A ping is not sent again within 3 seconds of the one before, see Pinger.js.
const PING_GAP_MS = 3500;
// A device is offered as new for this long after the app saw it join.
const NEW_DEVICE_MS = 3 * DAY_MS;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// The flow card "scan now" does not scan again this soon after a scan.
const FLOW_SCAN_GAP_MS = 60 * 1000;
// The card "Send the weekly report" sends nothing this soon after a report, so a flow
// that starts on the report cannot send one after another.
const REPORT_GAP_MS = 60 * 1000;
// A new look at the latest scan is tried this many times when a scan comes in meanwhile.
const RESCORE_TRIES = 3;
// The pause of one node can be this many hours. 0 ends it.
const NODE_PAUSE_HOURS = [0, 1, 24, 168];
const MAX_PAUSED_NODES = 200;
const RADIO_NAMES = { zigbee: 'Zigbee', zwave: 'Z-Wave', matter: 'Matter' };

class MeshAnalyzerApp extends Homey.App {

  async onInit() {
    // How long the app has run. It does not use the wall clock, which can be wrong
    // or jump just after a restart of Homey. The app starts again when Homey
    // restarts or the app is updated.
    const startedAt = performance.now();
    this.uptimeMs = () => performance.now() - startedAt;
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
    this.pinger = new Pinger({
      access: this.routes,
      getLatest: () => this.latest,
      // Read the routes again, so the graph shows the result of a heal.
      onHealed: () => this.afterHeal().catch((err) => this.error('After the heal failed:', err)),
    });
    this.config = new Config(this.homey.settings);
    this.marksStore = new Marks(this.homey.settings);
    // A new install has nothing new to read about. This must run before the start
    // is noted, which leaves the first trace of an earlier run.
    const { settings, manifest } = this.homey;
    if (settings.get('seenVersion') == null && settings.get('homeyVersionSeen') == null
      && settings.get('knownAnomalies') == null && manifest?.version) {
      settings.set('seenVersion', manifest.version);
    }
    this.noteStart();
    this.lastTestAlarm = -Infinity;
    this.lastReport = -Infinity;
    this.homeyApi = api; // the Web API of the app, for reading flows
    this.service = new MeshService({
      api, storage: this.storage, routes: this.routes, config: this.config, log,
      healScope: () => this.pinger.takeHealScope(),
      settling: () => this.inStartupGuard(),
      timeZone: () => this.homey.clock.getTimezone(),
    });
    [this.latest = null] = await this.storage.loadLatest(1);
    this.published = this.latest;

    // One sentence about the mesh, for any flow. It is set after each scan.
    this.summaryToken = await this.homey.flow
      .createToken('mesh_summary', { type: 'string', title: this.homey.__('token.summary'), value: this.summaryText() })
      .catch((err) => { this.fail('Summary token failed:', err); return null; });

    this.anomalyTrigger = this.homey.flow.getTriggerCard('anomaly_detected');
    this.recoveredTrigger = this.homey.flow.getTriggerCard('node_recovered');
    this.solvedTrigger = this.homey.flow.getTriggerCard('problem_solved');
    this.typedTrigger = this.homey.flow.getTriggerCard('anomaly_of_type');
    this.typedTrigger.registerRunListener(matchesType);
    this.radioTrigger = this.homey.flow.getTriggerCard('radio_unreadable');
    this.reportTrigger = this.homey.flow.getTriggerCard('report_ready');
    this.noticeTrigger = this.homey.flow.getTriggerCard('notice_sent');
    this.channelTrigger = this.homey.flow.getTriggerCard('zigbee_channel_changed');
    this.slowTrigger = this.homey.flow.getTriggerCard('slow_answer');
    this.routeTrigger = this.homey.flow.getTriggerCard('node_route_changed');
    // The user chooses one node, or all important nodes.
    this.routeTrigger.registerRunListener(async (args, state) => MeshAnalyzerApp.routeCardMatches(args, state));
    this.routeTrigger.registerArgumentAutocompleteListener('node', async (query) => [
      { name: this.homey.__('routeMoves.allImportant'), description: '', id: 'important' },
      ...nodeChoices(this.latest, query),
    ].filter((c) => !String(query).trim() || c.id !== 'important'));
    this.healthTrigger = this.homey.flow.getTriggerCard('health_dropped');
    this.healthTrigger.registerRunListener(async ({ threshold }, state) => droppedBelow(threshold, state));
    this.homey.flow.getConditionCard('health_below')
      .registerRunListener(async ({ threshold }) => {
        const score = this.latest && this.latest.metrics.score;
        return typeof score === 'number' && score < threshold;
      });

    this.homey.flow.getConditionCard('alarms_paused').registerRunListener(async () => this.paused());
    this.homey.flow.getActionCard('pause_alarms').registerRunListener(async ({ hours }) => {
      this.pauseForHours(hours);
      return true;
    });
    this.homey.flow.getActionCard('resume_alarms').registerRunListener(async () => {
      this.setPause(0);
      return true;
    });
    this.homey.flow.getActionCard('mark_change').registerRunListener(async ({ note }) => {
      this.marksStore.add(note);
      return true;
    });

    const zoneCard = this.homey.flow.getConditionCard('zone_health_below');
    zoneCard.registerRunListener(async ({ zone, threshold }) => zoneBelow(this.latest, zone?.id, threshold));
    zoneCard.registerArgumentAutocompleteListener('zone', async (query) => zoneChoices(this.latest, query));

    this.addedTrigger = this.homey.flow.getTriggerCard('node_added');
    this.goneTrigger = this.homey.flow.getTriggerCard('node_gone');
    this.batteryTrigger = this.homey.flow.getTriggerCard('battery_replaced');
    const batteryCard = this.homey.flow.getConditionCard('battery_below');
    batteryCard.registerRunListener(async ({ node, threshold }) => {
      const level = this.latest?.nodes.find((n) => n.id === node.id)?.battery?.level;
      return typeof level === 'number' && level < threshold;
    });
    batteryCard.registerArgumentAutocompleteListener('node', async (query) => nodeChoices(
      this.latest, query, (n) => typeof n.battery?.level === 'number',
    ));
    this.homey.flow.getActionCard('scan_now')
      .registerRunListener(async () => {
        await this.scanIfOld();
        return true;
      });
    this.registerChoiceCards();
    const silentCard = this.homey.flow.getConditionCard('node_silent');
    silentCard.registerRunListener(async ({ node }) => isSilent(
      this.latest, this.homey.settings.get('knownAnomalies'), this.config.ignoredFor('silent_node'), node.id,
    ));
    silentCard.registerArgumentAutocompleteListener('node', async (query) => nodeChoices(this.latest, query));

    const scan = () => this.scanNow().catch((err) => this.error('Scan failed:', err));
    this.firstScan = this.homey.setTimeout(scan, FIRST_SCAN_DELAY_MS);
    this.interval = this.homey.setInterval(scan, SCAN_INTERVAL_MS);
    this.latencyTimer = this.homey.setInterval(
      () => this.measureLatency().catch((err) => this.fail('Answer time failed:', err)),
      LATENCY_EVERY_MS,
    );
    this.registerWidget();
    this.log('Mesh Analyzer started');
  }

  /** The flow cards for the choices of the user about problems, nodes and the report. */
  registerChoiceCards() {
    this.homey.flow.getConditionCard('problem_of_type').registerRunListener(async ({ type }) => hasProblem(
      this.latest, this.homey.settings.get('knownAnomalies'), this.config.ignoredFor(type), type,
    ));
    const nodeCard = (id, run) => {
      const card = this.homey.flow.getActionCard(id);
      card.registerArgumentAutocompleteListener('node', async (query) => nodeChoices(this.latest, query));
      card.registerRunListener(async (args) => {
        await run(args);
        return true;
      });
    };
    nodeCard('ignore_node', ({ node, state }) => this.chooseForNode('ignored', 'setIgnored', node.id, state === 'on'));
    nodeCard('important_node', ({ node, state }) => this.chooseForNode('important', 'setImportant', node.id, state === 'on'));
    nodeCard('pause_node', ({ node, hours }) => this.pauseNodeFromFlow(node.id, Number(hours)));
    this.homey.flow.getActionCard('send_report').registerRunListener(async () => {
      if (Date.now() - this.lastReport < REPORT_GAP_MS) return true;
      // A report that was not sent does not block the next try.
      let sent = false;
      try {
        ({ sent } = await this.sendReport());
      } finally {
        if (!sent) this.lastReport = -Infinity;
      }
      if (!sent) throw new Error(this.homey.__('ui.reportEmpty'));
      return true;
    });
  }

  /** Saves a choice about one node, and finds the problems again. Nothing is done when it already holds. */
  async chooseForNode(list, setter, nodeId, on) {
    if (this.config.get()[list].includes(nodeId) === on) return;
    this.config[setter](nodeId, on);
    // The choice is saved, so a failed new look does not fail the card. The next scan uses it.
    await this.rescore().catch((err) => this.fail('Rescore failed:', err));
  }

  /** A flow can end a pause, but not shorten one that already runs longer. */
  pauseNodeFromFlow(nodeId, hours) {
    if (hours && (this.ownPauses()[nodeId] ?? 0) >= Date.now() + hours * 60 * 60 * 1000) return;
    this.setNodePause(nodeId, hours);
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
  tellPause() {
    Promise.resolve()
      .then(() => this.homey.api.realtime('pause', this.pauseStatus()))
      .catch((err) => this.log('Could not tell the widgets:', err.message));
  }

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
    this.homey.clearInterval(this.latencyTimer);
  }

  /** Is the guard after the start still on? */
  inStartupGuard() {
    const guardMs = this.config.get().startupGraceMinutes * 60 * 1000;
    return Boolean(this.uptimeMs) && this.uptimeMs() < guardMs;
  }

  /**
   * One ping to each Z-Wave node that the user chose, and a note of the answer
   * time. It sends real radio commands, so it does nothing without a chosen node,
   * without a working route key, in the guard after a start, or while the user
   * pings by hand. A node that cannot be pinged now (gone, asleep) is skipped.
   * Errors and a missing key are not noted, only an answer or no answer.
   *
   * @param {(ms: number) => Promise<void>} [sleep] waits between two pings
   * @returns {Promise<number>} How many nodes were measured
   */
  async measureLatency(sleep = (ms) => new Promise((resolve) => { this.homey.setTimeout(resolve, ms); })) {
    const { latencyNodes } = this.config.get();
    await this.storage.keepLatency(latencyNodes);
    if (latencyNodes.length === 0 || !this.latest || this.inStartupGuard()) return 0;
    if (this.routes.status().state !== 'ok') return 0;
    let measured = 0;
    // The answer times are saved once at the end, not after each ping.
    try {
      for (const id of latencyNodes) {
        if (pingTarget(this.latest, id).refused) continue;
        if (this.pinger.busy) return measured;
        if (measured > 0) await sleep(PING_GAP_MS);
        const reply = await this.pinger.ping(id);
        if (reply.result === 'answered') {
          await this.storage.recordLatency(id, Date.now(), reply.ms, { defer: true });
          await this.watchSlowAnswer(id, reply.ms).catch((err) => this.fail('Slow answer check failed:', err));
        }
        else if (reply.result === 'no_answer') await this.storage.recordLatency(id, Date.now(), null, { defer: true });
        else continue;
        measured += 1;
      }
      return measured;
    } finally {
      await this.storage.flushLatency();
    }
  }

  /** The chosen nodes with their series, and why a node is skipped now. */
  /**
   * A flow card when a followed node answers slowly three times in a row (nr 95).
   * It waits during a pause and the guard after a start, as the other cards do.
   * There is no notice in the timeline, and muting problem types does not change it.
   */
  async watchSlowAnswer(id, ms) {
    const { slowAnswerMs, latencyNodes } = this.config.get();
    const old = this.homey.settings.get('slowState') || {};
    // Only followed nodes keep a state.
    const kept = Object.fromEntries(Object.entries(old).filter(([key]) => latencyNodes.includes(key)));
    const { state, fire } = watchSlow(kept, id, ms, slowAnswerMs, Date.now() < this.notBefore() || id in this.pausedNodes());
    this.homey.settings.set('slowState', state);
    if (!fire) return;
    const node = (this.latest?.nodes || []).find((n) => n.id === id);
    this.diag.add('info', ['A followed node answers slowly']);
    await this.slowTrigger.trigger({ node: node?.name || id, zone: node?.zone || '', ms }).catch((err) => this.fail('Announcement failed:', err));
  }

  async latencyReport() {
    const { latencyNodes } = this.config.get();
    const series = await this.storage.latency();
    const nodes = new Map((this.latest?.nodes || []).map((n) => [n.id, n]));
    return {
      nodes: latencyNodes.map((id) => ({
        id,
        name: nodes.get(id)?.name ?? id,
        skipped: pingTarget(this.latest, id).refused ?? null,
        points: series[id] || [],
      })),
    };
  }

  /** Frequent scans would fill the storage and shorten the time the route check covers. */
  async scanIfOld() {
    if (this.latest && Date.now() - this.latest.timestamp < FLOW_SCAN_GAP_MS) return;
    await this.scanNow();
  }

  /**
   * The earliest time at which a new problem, node change, lost radio or health
   * drop is announced: never while the guard after the start lasts or the user
   * has paused the alarms, then any time. After a start many nodes can look silent for a while. The scans go on
   * and the page shows everything, but a problem that is gone before the guard
   * ends is never announced, and one that is still there is announced once.
   * The device values are not held, so they do not go stale.
   *
   * @returns {number} Infinity during the guard or a pause, otherwise 0
   */
  notBefore() {
    if (this.paused()) return Infinity;
    const guardMs = this.config.get().startupGraceMinutes * 60 * 1000;
    return this.uptimeMs && this.uptimeMs() < guardMs ? Infinity : 0;
  }

  /** Has the user paused the alarms, and has the pause not ended yet? */
  paused() {
    return Date.now() < (Number(this.homey.settings.get('pausedUntil')) || 0);
  }

  /** @returns {{until: number|null}} When the pause ends, or null when there is none */
  pauseStatus() {
    return { until: this.paused() ? Number(this.homey.settings.get('pausedUntil')) : null };
  }

  /**
   * The flow card "Pause the alarms": a whole number of hours from 1 to 24. A pause
   * that already runs longer is kept, so a flow cannot shorten a day of pause.
   */
  pauseForHours(hours) {
    const h = Math.min(24, Math.max(1, Math.round(Number(hours)) || 1));
    const until = Math.max(Date.now() + h * 60 * 60 * 1000, Number(this.homey.settings.get('pausedUntil')) || 0);
    this.homey.settings.set('pausedUntil', until);
    this.tellPause();
    return this.pauseStatus();
  }

  /**
   * Pauses the alarms for a time, or ends the pause. The pause is kept over a
   * restart. Problems that start in the pause wait, and one that is still there
   * afterwards is announced once. Flow cards for a node that answers again are
   * not paused, since a flow can wait for them.
   *
   * @param {number} minutes 60 or 1440 to pause, 0 to end the pause
   */
  setPause(minutes) {
    if (![0, 60, 1440].includes(minutes)) throw new Error('The pause must be 0, 60 or 1440 minutes.');
    this.homey.settings.set('pausedUntil', minutes ? Date.now() + minutes * 60 * 1000 : 0);
    this.tellPause();
    return this.pauseStatus();
  }

  /**
   * Has a limit for the problems changed since the last scan? A problem that is
   * gone for that reason is not solved. The limits are remembered for next time.
   */
  limitsChanged() {
    const {
      maxChildren, batteryPercent, txErrorPercent, flapChanges,
    } = this.config.get();
    const limits = JSON.stringify([maxChildren, batteryPercent, txErrorPercent, flapChanges]);
    const before = this.homey.settings.get('solvedLimits');
    this.homey.settings.set('solvedLimits', limits);
    return Boolean(before) && before !== limits;
  }

  /** @returns {Record<string, number>} The pauses that were set for single nodes, with their end. */
  ownPauses() {
    const stored = this.homey.settings.get('pausedNodes') || {};
    return Object.fromEntries(Object.entries(stored).filter(([, until]) => Date.now() < until));
  }

  /** @returns {Record<string, number>} For each paused zone when its pause ends. */
  zonePauses() {
    const stored = this.homey.settings.get('pausedZones') || {};
    return Object.fromEntries(Object.entries(stored).filter(([, until]) => Date.now() < until));
  }

  /**
   * Every node whose alarms are paused now, by its own pause or by that of its
   * zone. The later end counts. Never save this: a zone pause would stay on the node.
   *
   * @param {object} [snapshot] Says which nodes are in a zone
   */
  pausedNodes(snapshot = this.latest) {
    const result = this.ownPauses();
    const zones = this.zonePauses();
    for (const { id, zone, role } of snapshot?.nodes || []) {
      if (role !== 'coordinator' && zone && Object.hasOwn(zones, zone)) result[id] = Math.max(result[id] ?? 0, zones[zone]);
    }
    return result;
  }

  /**
   * Pauses the alarms of all nodes in a zone, or ends the pause (nr 156). A node
   * that moves into the zone is paused too. Pauses of single nodes are not changed.
   *
   * @param {string} zone
   * @param {number} hours 1, 24 or 168 to pause, 0 to end the pause
   */
  setZonePause(zone, hours) {
    if (typeof zone !== 'string' || !zone || zone.length > 100 || !NODE_PAUSE_HOURS.includes(hours)) {
      throw new Error('The pause of a zone must be 0, 1, 24 or 168 hours.');
    }
    const paused = new Map(Object.entries(this.zonePauses()));
    if (!hours) paused.delete(zone);
    else if (paused.has(zone) || paused.size < MAX_PAUSED_NODES) paused.set(zone, Date.now() + hours * 60 * 60 * 1000);
    const result = Object.fromEntries(paused);
    this.homey.settings.set('pausedZones', result);
    return result;
  }

  /** @returns {string[]} 'type|node id' of the problems that are acknowledged (nr 161). */
  acks() {
    return Object.entries(this.homey.settings.get('knownAnomalies') || {})
      .filter(([, entry]) => entry.acked).map(([key]) => key);
  }

  /**
   * Acknowledges one problem, or takes that back (nr 161). It is still shown and
   * counted, but gives no more notices or cards for being new until it is solved.
   */
  setAck(nodeId, type, acked) {
    const anomaly = this.latest?.anomalies.find((x) => x.nodeId === nodeId && x.type === type && !x.ignored);
    if (!anomaly) throw new Error('That problem is not there now.');
    const known = this.homey.settings.get('knownAnomalies') || knownFrom(this.latest.anomalies, this.latest.nodes);
    const key = `${type}|${nodeId}`;
    // Not in the list yet: it waits there like a new problem.
    const entry = { ...(known[key] ?? { ...knownFrom([anomaly], this.latest.nodes)[key], confirmed: false, firstSeen: this.latest.timestamp }) };
    if (acked) entry.acked = true;
    else delete entry.acked;
    this.homey.settings.set('knownAnomalies', { ...known, [key]: entry });
    return this.acks();
  }

  /**
   * Pauses the alarms of one node, or ends the pause. The problems are still
   * shown and counted. One that is still there afterwards is announced once.
   *
   * @param {string} nodeId
   * @param {number} hours 1, 24 or 168 to pause, 0 to end the pause
   */
  setNodePause(nodeId, hours) {
    if (typeof nodeId !== 'string' || !nodeId || nodeId.length > 100 || !NODE_PAUSE_HOURS.includes(hours)) {
      throw new Error('The pause of a node must be 0, 1, 24 or 168 hours.');
    }
    const paused = this.ownPauses();
    if (!hours) delete paused[nodeId];
    else if (nodeId in paused || Object.keys(paused).length < MAX_PAUSED_NODES) paused[nodeId] = Date.now() + hours * 60 * 60 * 1000;
    this.homey.settings.set('pausedNodes', paused);
    return paused;
  }

  /** @returns {Promise<import('./lib/types').MeshSnapshot>} */
  /**
   * Applies changed settings to the latest scan without a new scan: the problems
   * are found again and the same scan is saved again. Notices are not sent, the next
   * scan does that. Without a scan, or when the scan is old, a real scan runs.
   */
  async rescore() {
    // One at a time: several flow cards can change choices at the same moment.
    const run = () => this.rescoreOnce();
    this.rescoring = (this.rescoring || Promise.resolve()).then(run, run);
    return this.rescoring;
  }

  /**
   * Removes the history, or that of one node. Alarms that are known stay known,
   * so nothing is announced again. It waits its turn with rescore(), which would
   * otherwise save a removed scan again.
   *
   * @param {string} [nodeId]
   */
  async clearHistory(nodeId) {
    const run = async () => {
      if (nodeId) {
        await this.storage.clearNode(nodeId);
      } else {
        await this.storage.clearAll();
        this.marksStore.clear();
      }
      this.markProblems?.clear();
      await this.tellWidgets();
      return { cleared: true };
    };
    const result = (this.rescoring || Promise.resolve()).then(run, run);
    this.rescoring = result.catch(() => {}).then(() => this.latest);
    return result;
  }

  /** Node id -> device id of the latest scan, to tell a node from another with the same number. */
  deviceIds() {
    return Object.fromEntries((this.latest?.nodes || []).filter((n) => n.deviceId).map((n) => [n.id, n.deviceId]));
  }

  /** The long history as one object to save in a file. No scans and no key. */
  async exportHistory() {
    return {
      app: historyBackup.APP_ID,
      format: 1,
      kind: 'history',
      devices: this.deviceIds(),
      ...await this.storage.exportHistory(),
      marks: this.marksStore.list(),
    };
  }

  /** Merges one part of a history file, see historyBackup.js. */
  async importHistory(part, value, devices) {
    if (!historyBackup.PARTS.includes(part)) throw new Error('Unknown part of the history.');
    if (part === 'marks') {
      this.marksStore.merge(value);
      this.markProblems?.clear();
    } else {
      const now = this.deviceIds();
      await this.storage.importPart(part, value, (id) => historyBackup.sameNode(id, devices, now));
    }
    return { imported: part };
  }

  /**
   * Nodes that have choices but are no longer in the mesh. A radio that was not
   * read says nothing about its nodes.
   * @returns {Promise<{id: string, name: string|null, note: string|null}[]>}
   */
  async goneChoices() {
    if (!this.latest) return [];
    const present = new Set(this.latest.nodes.map((n) => n.id));
    const ids = [...new Set([...this.config.chosenIds(), ...Object.keys(this.ownPauses())])]
      .filter((id) => !present.has(id) && this.latest.radios[id.split(':')[0]]);
    const names = await this.storage.namesOf(ids);
    const { nodeNotes } = this.config.get();
    return ids.map((id) => ({ id, name: names[id] ?? null, note: nodeNotes[id] ?? null }));
  }

  /** Moves the choices and the place on the floor plan of a node that is gone to one that is there. */
  async moveChoices(from, to) {
    const gone = await this.goneChoices();
    if (!gone.some((g) => g.id === from) || !this.latest.nodes.some((n) => n.id === to && n.role !== 'coordinator')) {
      throw new Error('The choices can only move from a node that is gone to one in the mesh.');
    }
    const result = this.config.moveChoices(from, to);
    const paused = this.ownPauses();
    if (paused[from]) {
      paused[to] = Math.max(paused[from], paused[to] ?? 0);
      delete paused[from];
      this.homey.settings.set('pausedNodes', paused);
      result.moved.push('pausedNodes');
    }
    const plan = await this.storage.floorPlan();
    if (plan.positions[from] && !plan.positions[to]) {
      const positions = { ...plan.positions, [to]: plan.positions[from] };
      delete positions[from];
      await this.storage.saveFloorPlan({ floors: plan.floors.map(({ id, name }) => ({ id, name })), positions });
      result.moved.push('floorPlan');
    }
    await this.rescore().catch((err) => this.fail('Rescore failed:', err));
    return { ...result, config: this.config.get(), paused: this.ownPauses() };
  }

  async rescoreOnce(tries = RESCORE_TRIES) {
    const old = this.latest;
    if (!old || Date.now() - old.timestamp > 2 * 60 * 60 * 1000) return this.scanNow();
    const snapshot = await this.service.redetect(old);
    this.markProblems?.clear(); // the stored scan changed
    // A scan that ran meanwhile read the choices when it started, so it is looked at again.
    if (this.latest !== old) return tries > 1 ? this.rescoreOnce(tries - 1) : this.latest;
    this.latest = snapshot;
    this.published = snapshot;
    this.homey.emit('mesh:snapshot', snapshot);
    await this.tellWidgets();
    await this.updateSummary().catch((err) => this.fail('Summary token failed:', err));
    return snapshot;
  }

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
      const { reminderDays, notify, important } = this.config.get();
      const changes = updateKnown(previous, snapshot, {
        confirmMs: CONFIRM_MS,
        notBefore: this.notBefore(),
        immediate: important,
        paused: Object.keys(this.pausedNodes(snapshot)),
        settling: this.inStartupGuard() || this.limitsChanged(),
        remindMs: reminderDays * DAY_MS,
        // notBefore() is 0 only outside the startup guard and a pause.
        canRemind: notify && !this.quiet() && this.notBefore() === 0,
      });
      this.homey.settings.set('knownAnomalies', changes.known);
      this.rememberToldSilent(changes.known);
      const scanBefore = this.latest;
      this.latest = snapshot;
      this.homey.emit('mesh:snapshot', snapshot);
      // Before the widgets are told, so a page that reloads gets the new forecast.
      const replaced = await this.storage.recordBatteries(snapshot)
        .catch((err) => { this.fail('Battery history failed:', err); return []; });
      await this.tellWidgets();
      await this.updateSummary().catch((err) => this.fail('Summary token failed:', err));
      await this.announce(changes);
      const done = [...changes.solved, ...changes.quiet];
      if (done.length > 0) await this.storage.recordSolved(done).catch((err) => this.fail('Solved log failed:', err));
      await this.pruneTodo(changes.known).catch((err) => this.fail('To-do list failed:', err));
      await this.announceNodes().catch((err) => this.fail('Node trigger failed:', err));
      await this.storage.recordHealth(snapshot).catch((err) => this.fail('Long health history failed:', err));
      await this.markFirmware(scanBefore).catch((err) => this.fail('Firmware mark failed:', err));
      await this.announceBatteries(replaced).catch((err) => this.fail('Battery card failed:', err));
      await this.announceHealth().catch((err) => this.fail('Health trigger failed:', err));
      await this.announceRadios().catch((err) => this.fail('Radio warning failed:', err));
      await this.announceChannel().catch((err) => this.fail('Channel warning failed:', err));
      await this.announceRouteMoves(scanBefore).catch((err) => this.fail('Route change card failed:', err));
      const guideBefore = this.homey.settings.get('moveGuide') ?? null;
      const guide = checkGuide(guideBefore, this.latest, Date.now()) ?? null;
      if (JSON.stringify(guide) !== JSON.stringify(guideBefore)) this.homey.settings.set('moveGuide', guide);
      await this.keepPaused('problems', () => this.notifyHeld(changes)).catch((err) => this.fail('Notification failed:', err));
      await this.announceZoneReturns(changes.known).catch((err) => this.fail('Zone return notice failed:', err));
      await this.announceOutageReturns(changes.known).catch((err) => this.fail('Outage return notice failed:', err));
      await this.keepPaused('minor', () => this.dailyNotice(changes.known)).catch((err) => this.fail('Daily summary failed:', err));
      await this.remind(changes.reminders).catch((err) => this.fail('Reminder failed:', err));
      await this.logHealth().catch((err) => this.fail('Insights log failed:', err));
      await this.reportIfDue().catch((err) => this.fail('Weekly report failed:', err));
      await this.updateMonth(snapshot).catch((err) => this.fail('Monthly summary failed:', err));
    }
    return snapshot;
  }

  /**
   * When each silent node was last heard as it was told. A planned silence takes
   * the problem away for a while, so this is kept apart from the known ones.
   */
  rememberToldSilent(known) {
    const told = { ...(this.homey.settings.get('toldSilent') || {}) };
    let changed = false;
    for (const entry of Object.values(known)) {
      if (entry.type !== 'silent_node' || entry.confirmed === false) continue;
      if (typeof entry.lastSeen !== 'number' || told[entry.nodeId] === entry.lastSeen) continue;
      told[entry.nodeId] = entry.lastSeen;
      changed = true;
    }
    if (changed) this.homey.settings.set('toldSilent', told);
  }

  fail(message, err) {
    this.diag.add('error', [message, err]);
    // The same cleaning as the diagnostics, so a key never reaches the log of Homey. The stack is kept.
    this.error(message, this.diag.clean(err instanceof Error ? err.stack || err.message : err));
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
      nodeVersion: process.version,
      radios: { zigbee: radio('zigbee'), zwave: radio('zwave'), matter: radio('matter') },
      routes: this.routes.status(),
      zwaveRouteFields: this.routes.fieldNames || null,
      zigbeeFields: this.service.zigbee.fieldNames || null,
      history: { count: times.length, oldest: times[0] ?? null, newest: times.at(-1) ?? null },
      storage: {
        ...await this.storage.usage(),
        // The notes of the user are kept in the settings, not in the folder.
        notesBytes: JSON.stringify(this.config.get().nodeNotes).length,
      },
      ...this.diag.report(),
    };
  }

  /** The diagnostics and the latest scan without names, to share with others. */
  async anonymousReport() {
    const states = await this.storage.allStates();
    return anonymousReport({
      diagnostics: await this.diagnostics(),
      snapshot: this.latest,
      oldNames: states.flatMap((s) => [...s.nodes.values()].map((n) => n.name)),
      words: { node: this.homey.__('report.node'), zone: this.homey.__('report.zone') },
    });
  }

  /** Zigbee nodes that report less often than their silent time. The user can accept each suggestion. */
  async silentSuggestions() {
    const {
      silentHours, silentHoursSleepy, silentHoursByNode,
    } = this.config.get();
    const limits = new Map((this.latest?.nodes || [])
      .filter((n) => n.protocol === 'zigbee' && n.role !== 'coordinator')
      .map((n) => [n.id, silentHoursByNode[n.id] ?? (n.sleepy ? silentHoursSleepy : silentHours)]));
    return this.storage.silentSuggestions(limits, this.config.ignoredFor('silent_node'));
  }

  /** Sends the weekly report when a new week has begun. */
  async reportIfDue() {
    const now = Date.now();
    const timeZone = this.homey.clock.getTimezone();
    const last = this.homey.settings.get('reportWeek');
    const due = isReportDue(now, last, timeZone);
    if (last && !due) return;
    // Wait for the quiet hours to end. The week is not marked, so it stays due.
    if (due && (this.quiet() || this.paused())) return;
    const { week } = localTime(now, timeZone);
    // The week is marked after the report is sent, so a failed report is tried again at the next scan.
    if (due && this.config.get().weeklyReport) await this.sendReport();
    this.homey.settings.set('reportWeek', week);
    // After the report, which compares with the week before.
    const average = weekAverage(await this.storage.series(now - WEEK_MS), now);
    if (average !== null) this.homey.settings.set('reportAverage', { week, average });
  }

  /** 'YYYY-MM' in the time zone of Homey. */
  monthOf(at) {
    return localTime(at, this.homey.clock.getTimezone()).date.slice(0, 7);
  }

  /** Counts the scan for its month and tells about the month that ended. Nothing is kept when off. */
  async updateMonth(snapshot) {
    if (!this.config.get().monthlyReport) {
      await this.storage.forgetMonth();
      return;
    }
    await this.storage.addMonthScan(snapshot, this.monthOf(snapshot.timestamp));
    const { previous } = await this.storage.month();
    // Waits for the quiet hours to end. It is marked after it is sent, so a failed one is tried again.
    if (!previous || previous.sent || this.quiet() || this.paused()) return;
    if (this.config.get().timeline) {
      const excerpt = this.monthText(await this.monthSummary(previous));
      if (excerpt) await this.homey.notifications.createNotification({ excerpt });
    }
    await this.storage.markMonthSent();
  }

  async monthSummary(counts) {
    const { ignored } = this.config.get();
    const { hours } = await this.storage.longHealth();
    return {
      ...monthly.summarize(counts, new Set(ignored), new Set(this.config.ignoredFor('silent_node'))),
      health: monthly.monthHealth(hours, counts.month, (at) => this.monthOf(at)),
    };
  }

  /** The month that is going on and the one before, for the settings page. */
  async month() {
    const enabled = this.config.get().monthlyReport;
    const state = enabled ? await this.storage.month() : null;
    return {
      enabled,
      current: state ? await this.monthSummary(state) : null,
      previous: state?.previous ? await this.monthSummary(state.previous) : null,
    };
  }

  /** The notice about one month, or null when there is nothing to tell. */
  monthText({
    month, best, worst, health,
  }) {
    if (!health && !best && !worst) return null;
    const name = new Intl.DateTimeFormat(this.homey.i18n.getLanguage(), { timeZone: 'UTC', month: 'long' })
      .format(Date.parse(`${month}-01T00:00:00Z`));
    return [
      this.homey.__('notification.month', { month: name }),
      health && this.homey.__('notification.monthHealth', health),
      best && this.homey.__('notification.monthBest', { name: best.name }),
      worst && this.homey.__('notification.monthWorst', { name: worst.name, answered: worst.answered }),
    ].filter(Boolean).join(' ');
  }

  /** A snapshot without the problems of ignored nodes. */
  counted(snapshot) {
    return { ...snapshot, anomalies: markIgnored(snapshot.anomalies || [], this.config.get()).filter((a) => !a.ignored) };
  }

  /**
   * Marks this start in the timeline: a new Homey version, or else a start of
   * the app (Homey restarted, or the app was updated or crashed). The last
   * Homey version that was seen is kept in the settings.
   */
  noteStart() {
    try {
      const version = typeof this.homey.version === 'string' ? this.homey.version : null;
      const before = this.homey.settings.get('homeyVersionSeen');
      if (version && version !== before) this.homey.settings.set('homeyVersionSeen', version);
      if (version && typeof before === 'string' && before !== version) {
        this.marksStore.addAuto('homey_update', { from: before, to: version });
      } else {
        this.marksStore.addAuto('app_start');
      }
    } catch (err) {
      this.error('Start mark failed:', err);
    }
  }

  /** The marks, each with the health before and after it. */
  async marks() {
    const list = [...this.marksStore.list(), ...this.marksStore.listAuto()].sort((a, b) => b.at - a.at);
    if (list.length === 0) return [];
    const { compareWindows, WINDOW_MS } = await import('./lib/beforeAfter.mjs');
    const { diffSnapshots } = await import('./lib/compare.mjs');
    const now = Date.now();
    const points = await this.storage.series(list.at(-1).at - WINDOW_MS);
    const times = await this.storage.list();
    const names = (items) => [...new Set(items.map((a) => a.nodeName))].slice(0, 10);
    const { ignored, ignoredTypes } = this.config.get();
    const ignoredKey = JSON.stringify([[...ignored].sort(), ignoredTypes]);
    this.markProblems ??= new Map();
    const result = [];
    for (const {
      at, note, kind, from, to, node, count,
    } of list) {
      const olderAt = times.filter((t) => t < at).at(-1);
      const newerAt = times.filter((t) => t >= at && t <= at + WINDOW_MS).at(-1);
      // The same pair of scans gives the same answer, so it is read from the files once.
      const key = `${olderAt}|${newerAt}|${ignoredKey}`;
      let problems = null;
      if (olderAt !== undefined && newerAt !== undefined) {
        problems = this.markProblems.get(key) ?? null;
        if (!problems) {
          const [older, newer] = await Promise.all([this.storage.load(olderAt), this.storage.load(newerAt)]);
          if (older && newer) {
            const diff = diffSnapshots(this.counted(older), this.counted(newer));
            problems = { appeared: names(diff.appeared), cleared: names(diff.cleared) };
            this.markProblems.set(key, problems);
            if (this.markProblems.size > 300) this.markProblems.delete(this.markProblems.keys().next().value);
          }
        }
      }
      result.push({
        at,
        ...(kind ? {
          kind,
          ...(from !== undefined ? { from, to } : {}),
          ...(node !== undefined ? { node } : {}),
          ...(count !== undefined ? { count } : {}),
        } : { note }),
        ...compareWindows(points, at, now),
        problems,
      });
    }
    return result;
  }

  /** One timeline notification about the last 7 days. */
  async sendReport() {
    this.lastReport = Date.now(); // before the first await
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

    const now = Date.now();
    const change = weekTrend(
      this.homey.settings.get('reportAverage'), weekAverage(points, now), now, this.homey.clock.getTimezone(),
    );
    const excerpt = this.homey.__('notification.report', {
      date,
      start: start ?? '–',
      end: end ?? '–',
      lowest: lowest ?? '–',
      appeared: names(diff.appeared),
      cleared: names(diff.cleared),
    });
    const trend = change
      ? ` ${this.homey.__(`notification.trend_${change.trend}`, { now: change.now, before: change.before })}`
      : '';

    const report = excerpt + trend;
    if (this.config.get().timeline) await this.homey.notifications.createNotification({ excerpt: report });
    await this.reportTrigger.trigger({
      report,
      start: String(start ?? '–'),
      end: String(end ?? '–'),
      lowest: String(lowest ?? '–'),
      appeared: names(diff.appeared),
      cleared: names(diff.cleared),
    }).catch((err) => this.fail('Announcement failed:', err));
    return { sent: true };
  }

  /**
   * A notice for the user. It goes to the timeline, unless the user turned that off,
   * and always to the flow card "A notice was sent". A failure of the timeline throws,
   * so the notice is tried again and the card is not sent twice.
   */
  async notice(kind, text) {
    if (this.config.get().timeline) await this.homey.notifications.createNotification({ excerpt: text });
    await this.noticeTrigger.trigger({ kind, text }).catch((err) => this.fail('Announcement failed:', err));
  }

  /** The trigger for a health score that has stayed lower for a while. */
  async announceHealth() {
    const state = watchHealth(
      this.homey.settings.get('healthState'), this.latest.metrics.score, this.latest.timestamp, CONFIRM_MS,
      this.notBefore(),
    );
    const { points, settled, before } = state;
    this.homey.settings.set('healthState', { points, settled });
    if (typeof before !== 'number' || settled >= before) return;
    await this.healthTrigger.trigger({ score: settled }, { before, settled });
  }

  /** Flow cards for nodes that have joined or left the mesh. */
  async announceNodes() {
    const { state, added, gone } = watchNodes(
      this.homey.settings.get('nodeState'), this.latest, { confirmMs: CONFIRM_MS, notBefore: this.notBefore(), paused: Object.keys(this.pausedNodes()) },
    );
    this.homey.settings.set('nodeState', state);
    const ignored = new Set(this.config.get().ignored);
    const send = async (card, nodes) => {
      for (const { id, name, zone, protocol } of nodes) {
        if (ignored.has(id)) continue;
        await card.trigger({ node: name, zone: zone || '', radio: RADIO_NAMES[protocol] })
          .catch((err) => this.fail('Announcement failed:', err));
      }
    };
    await send(this.addedTrigger, added);
    await send(this.goneTrigger, gone);
  }

  /**
   * Marks a change of firmware in the timeline of "Before and after". One node gives
   * a mark with its name and the versions. Several nodes in one scan give one mark
   * with their number. A node that had no version before says nothing.
   */
  async markFirmware(before) {
    const old = new Map((before?.nodes || []).map((n) => [n.id, n.firmware]));
    const changed = this.latest.nodes.filter((n) => n.firmware && old.get(n.id) && old.get(n.id) !== n.firmware);
    if (changed.length === 1) {
      const [n] = changed;
      this.marksStore.addAuto('firmware', { node: n.name, from: old.get(n.id), to: n.firmware }, this.latest.timestamp);
    } else if (changed.length > 1) {
      this.marksStore.addAuto('firmware_many', { count: changed.length }, this.latest.timestamp);
    }
  }

  /** The flow card for each battery that was replaced in the last scan. */
  async announceBatteries(replaced) {
    const ignored = new Set(this.config.get().ignored);
    for (const { id, followedDays } of replaced) {
      const node = this.latest.nodes.find((n) => n.id === id);
      if (!node || ignored.has(id)) continue;
      await this.batteryTrigger
        .trigger({
          node: node.name, zone: node.zone || '', radio: RADIO_NAMES[node.protocol] || '', days: followedDays ?? 0,
        })
        .catch((err) => this.fail('Announcement failed:', err));
    }
  }

  /** Warns once when Zigbee or Z-Wave can no longer be read. */
  async announceRadios() {
    const { state, lost } = watchRadios(
      this.homey.settings.get('radioState'), this.latest.radios, this.latest.timestamp, CONFIRM_MS,
      this.notBefore(),
    );
    this.homey.settings.set('radioState', state);
    for (const radio of lost) {
      const name = radio === 'zigbee' ? 'Zigbee' : 'Z-Wave';
      this.diag.add('error', [`${name} cannot be read`]);
      await this.radioTrigger.trigger({ radio: name }).catch((err) => this.fail('Announcement failed:', err));
      if (!this.config.get().notify) continue;
      const held = this.held();
      this.hold({ ...held, radios: [...new Set([...held.radios, radio])] });
    }
  }

  /**
   * After a heal: reads the routes again, and saves where the route of the node
   * went before and after. The save does not depend on the scan.
   */
  async afterHeal() {
    const last = this.pinger.lastHeal;
    if (!last) return;
    let scanned = true;
    await this.scanNow().catch((err) => { scanned = false; this.fail('Scan after heal failed:', err); });
    await this.storage.recordHeal({
      nodeId: last.nodeId,
      name: this.latest?.nodes.find((n) => n.id === last.nodeId)?.name ?? last.nodeId,
      startedAt: last.startedAt,
      at: last.at,
      result: last.result,
      before: last.before,
      // Without a new scan the old routes would be told as the routes after the heal.
      after: scanned ? routeOf(this.latest, last.nodeId) : null,
    });
  }

  /** The guide for moving a node: its state and the answer time before and after, if followed. */
  async moveGuide() {
    const view = guideView(this.homey.settings.get('moveGuide'), Date.now());
    if (!view || !view.finishedAt) return view;
    const { latency } = healReport([{
      nodeId: view.nodeId, startedAt: view.startedAt, at: view.finishedAt, before: null, after: null,
    }], await this.storage.latency())[0];
    return { ...view, latency };
  }

  /** Starts the guide for one node. A guide that runs is replaced. Null: the node is not in the scan. */
  startMoveGuide(nodeId) {
    const state = startGuide(this.latest, nodeId, Date.now());
    if (!state) return null;
    this.homey.settings.set('moveGuide', state);
    return this.moveGuide();
  }

  stopMoveGuide() {
    this.homey.settings.unset('moveGuide');
    return null;
  }

  /**
   * The flows that use the device of one node, to show what stops working when
   * the node is silent. The flow list is read when asked, from the Web API of the
   * app. Only name, state and kind are given on.
   * @returns {Promise<{available: boolean, flows: object[]}>}
   */
  async flowsForNode(nodeId) {
    const node = (this.latest?.nodes || []).find((n) => n.id === nodeId);
    if (!node || !node.deviceId) return { available: true, flows: [] };
    const flowApi = this.homeyApi && this.homeyApi.flow;
    if (!flowApi) return { available: false, flows: [] };
    const read = async (name) => {
      try {
        return await flowApi[name]();
      } catch (err) {
        this.log(`Could not read the flows (${name}):`, err.message);
        return null;
      }
    };
    const [normal, advanced] = await Promise.all([read('getFlows'), read('getAdvancedFlows')]);
    if (normal === null && advanced === null) return { available: false, flows: [] };
    return { available: true, flows: flowsUsing(normal, advanced, node.deviceId) };
  }

  /** Z-Wave nodes to look at first, with the signs that their routes are bad. Advice only. */
  async repairOrder() {
    if (!this.latest) return [];
    return repairOrder(this.latest, await this.storage.latency());
  }

  /** The floor plan: floors with pictures and the place of each node. */
  async floorPlan() {
    return this.storage.floorPlan();
  }

  async saveFloorPlan(input) {
    return this.storage.saveFloorPlan(input);
  }

  /** The batteries that have lasted a known time, per model. */
  async batteryLifetimes() {
    return batteryLifetimes(await this.storage.batteryReplacements(), this.latest?.nodes || []);
  }

  /** Nodes whose battery falls much faster than others of the same model. */
  async batteryDrain() {
    return fastDrains(this.latest?.nodes || [], await this.storage.batteryFalls(), this.config.ignoredFor('low_battery'));
  }

  /** The saved heals with the answer times before and after. */
  async healReport() {
    return healReport(await this.storage.heals(), await this.storage.latency());
  }

  /**
   * A made-up alarm, so the user can try out flows. It fires the two flow cards
   * for a problem (the node is called "Test node") and sends one notice at once.
   * It ignores quiet hours and a pause, because the user asked for it. It saves
   * nothing: not a problem, not the health, not the history. Two in 10 seconds
   * are refused.
   * @param {unknown} type One of the problem types
   * @returns {Promise<{result: 'sent'|'busy'|'error'|'unknown_type'}>}
   */
  async testAlarm(type, now = Date.now()) {
    if (!TEST_TYPES.includes(type)) return { result: 'unknown_type' };
    if (now - this.lastTestAlarm < TEST_GAP_MS) return { result: 'busy' };
    this.lastTestAlarm = now;
    try {
      const node = this.homey.__('notification.testNode');
      // Every tag that the cards declare gets a value.
      const tokens = {
        type,
        node,
        zone: '',
        severity: type === 'silent_node' ? 'critical' : 'warning',
        radio: '',
        text: `${node} (${this.homey.__(`notification.${type}`)})`,
      };
      await this.anomalyTrigger.trigger({ ...tokens });
      await this.typedTrigger.trigger({ ...tokens }, { type });
      await this.homey.notifications.createNotification({
        excerpt: this.homey.__('notification.test', { type: this.homey.__(`notification.${type}`) }),
      });
      this.diag.add('info', [`A test alarm was sent: ${type}`]);
      return { result: 'sent' };
    } catch (err) {
      this.fail('Test alarm failed:', err);
      return { result: 'error' };
    }
  }

  /**
   * A flow card when a node talks through another parent than in the scan before
   * (nr 105). It is not sent during a pause or the guard after a start, and not
   * for a node that was healed. A node starts it once per hour at most. There is no notice.
   */
  static routeCardMatches({ node }, state) {
    return node.id === 'important' ? state.important === true : node.id === state.nodeId;
  }

  async announceRouteMoves(before) {
    if (Date.now() < this.notBefore()) return;
    const paused = this.pausedNodes();
    // Left out before the hourly limit, so a paused node does not use it up.
    const moves = routeMoves(before, this.latest).filter((m) => !(m.nodeId in paused));
    if (moves.length === 0) return;
    const { ignored, important } = this.config.get();
    const { send, told } = allowMoves(moves, this.homey.settings.get('routeMoveAt') || {}, { now: Date.now(), ignored });
    this.homey.settings.set('routeMoveAt', told);
    for (const m of send) {
      await this.routeTrigger
        .trigger({
          node: m.name, zone: m.zone, from: m.from, to: m.to,
        }, { nodeId: m.nodeId, important: important.includes(m.nodeId) })
        .catch((err) => this.fail('Announcement failed:', err));
    }
  }

  /**
   * Tells once when the Zigbee channel has changed: a flow card at once, and a
   * notice that waits for quiet hours and a pause like the other notices. A
   * change is not told during a pause or the guard after a start (watchChannel).
   */
  async announceChannel() {
    const { state, change } = watchChannel(
      this.homey.settings.get('channelState'), this.latest.zigbeeChannel, this.latest.timestamp, this.notBefore(),
    );
    this.homey.settings.set('channelState', state);
    if (!change) return;
    this.diag.add('info', [`The Zigbee channel changed from ${change.from} to ${change.to}`]);
    await this.channelTrigger.trigger({ from: change.from, to: change.to }).catch((err) => this.fail('Announcement failed:', err));
    if (!this.config.get().notify) return;
    this.hold({ channels: [...this.held().channels, change].slice(-3) });
  }

  /**
   * The nodes that were announced as new in the last days, to offer a check of
   * their place. Only nodes that are still in the latest scan.
   */
  recentlyAdded() {
    const { nodes = {} } = this.homey.settings.get('nodeState') || {};
    const present = new Set((this.latest?.nodes || []).map((n) => n.id));
    return Object.entries(nodes)
      .filter(([id, node]) => typeof node.addedAt === 'number' && Date.now() - node.addedAt < NEW_DEVICE_MS && present.has(id))
      .map(([id, node]) => ({ id, addedAt: node.addedAt }));
  }

  /** How often each model of the home was silent or failed, over the stored scans. */
  async modelStats() {
    const models = new Map((this.latest?.nodes || [])
      .filter((n) => n.model && n.role !== 'coordinator')
      .map((n) => [n.id, { manufacturer: n.manufacturer ?? null, model: n.model }]));
    return this.storage.modelStats(models, this.config.get().ignored);
  }

  /** The sentence about the latest scan, in the language of Homey. Empty before the first scan. */
  summaryText() {
    return this.latest ? summarize(this.latest, (key, tokens) => this.homey.__(key, tokens)) : '';
  }

  async updateSummary() {
    if (this.summaryToken) await this.summaryToken.setValue(this.summaryText());
  }

  /** Is it quiet hours now, in the time zone of Homey? */
  quiet() {
    const { quietFrom, quietTo } = this.config.get();
    if (quietFrom === quietTo) return false;
    const { hour } = localTime(Date.now(), this.homey.clock.getTimezone());
    return isQuiet(hour, quietFrom, quietTo);
  }

  /** The notifications that wait to be sent. Stored, so a restart keeps them. */
  held() {
    const {
      problems = [], radios = [], channels = [], minor = [],
    } = this.homey.settings.get('heldNotices') || {};
    return {
      problems, radios, channels, minor,
    };
  }

  /** Changes the parts that are given. The other parts stay as they are. */
  hold(held) {
    this.homey.settings.set('heldNotices', { ...this.held(), ...held });
  }

  /**
   * Runs a step that sends waiting notices, without those of paused nodes. They
   * are put back afterwards and wait until the pause of the node ends.
   * @param {'problems'|'minor'} part
   */
  async keepPaused(part, step) {
    const paused = this.pausedNodes();
    const waiting = this.held()[part].filter((p) => p.nodeId in paused);
    if (waiting.length === 0) return step();
    this.hold({ [part]: this.held()[part].filter((p) => !(p.nodeId in paused)) });
    try {
      return await step();
    } finally {
      this.hold({ [part]: holdProblems(this.held()[part], waiting) });
    }
  }

  /**
   * Timeline notifications for new problems and lost radios. During quiet hours
   * they wait. Afterwards only what is still wrong is sent.
   */
  async notifyHeld({ appeared, known }) {
    const held = this.held();
    // A muted type gives no notice. The flow cards and the report are not changed.
    const { mutedTypes, dailySummary, important } = this.config.get();
    const muted = new Set(mutedTypes);
    // An important node, such as a lock, is not part of the daily delay.
    const delayed = (p) => dailySummary && isMinor(p.type) && !important.includes(p.nodeId);
    if (dailySummary) {
      // The smaller problems wait for the daily summary. They are not told one by one.
      // Those that already wait for the end of quiet hours move over.
      const minorNew = holdProblems(held.problems, appeared).filter((p) => delayed(p) && !muted.has(p.type));
      if (minorNew.length > 0) this.hold({ minor: holdProblems(held.minor, minorNew) });
    }
    // Silent nodes stay in until the outage check, so a power cut is told also when single silent nodes are muted.
    const problems = holdProblems(held.problems, appeared)
      .filter((p) => !muted.has(p.type) || p.type === 'silent_node')
      .filter((p) => !delayed(p));
    const { radios, channels } = held;
    if (problems.length === 0 && radios.length === 0 && channels.length === 0) {
      if (held.problems.length > 0) this.hold({ problems: [] });
      return;
    }
    if (!this.config.get().notify) {
      this.hold({ problems: [], radios: [], channels: [] });
      return;
    }
    if (this.quiet() || this.paused()) {
      this.hold({ problems, radios });
      return;
    }

    // A radio that can be read again needs no warning. What could not be sent
    // stays for the next scan.
    const lost = radios.filter((radio) => !this.latest.radios[radio]);
    const waiting = stillThere(problems, known);
    this.hold({ problems: waiting, radios: lost });
    for (const radio of lost) {
      const name = radio === 'zigbee' ? 'Zigbee' : 'Z-Wave';
      await this.notice('radio', this.homey.__('notification.radio', { radio: name }));
      this.hold({ problems: waiting, radios: this.held().radios.filter((r) => r !== radio) });
    }
    // A change of the Zigbee channel is told once, also if the problems are all gone.
    for (const change of channels) {
      await this.notice('channel', this.homey.__('notification.channel', { from: change.from, to: change.to }));
      this.hold({ channels: this.held().channels.filter((c) => c.from !== change.from || c.to !== change.to) });
    }
    if (waiting.length === 0) return;

    // Many silent nodes that were last heard together are told as one possible power cut.
    const split = splitOutage(waiting, this.latest.nodes, {
      minNodes: this.config.get().outageNodes, windowMs: OUTAGE_WINDOW_MS,
    });
    const { outage } = split;
    if (outage.length > 0) {
      const names = outage.slice(0, 5).map((w) => w.nodeName);
      if (outage.length > names.length) names.push('…');
      await this.notice('outage', this.homey.__('notification.outage', { count: outage.length, list: names.join(', ') }));
      // So that it can be told when they answer again (nr 176).
      const seen = new Map(this.latest.nodes.map((n) => [n.id, n.lastSeen]));
      const members = outage.map((p) => ({ nodeId: p.nodeId, time: seen.get(p.nodeId) }));
      const since = String(Math.min(...members.map((m) => m.time)));
      this.homey.settings.set('silentOutages', rememberZone(this.homey.settings.get('silentOutages') || {}, since, members, this.latest.nodes));
      // Sent, so a failure of the next notice does not send this one again.
      this.hold({ problems: split.rest, radios: this.held().radios });
    }
    // Before the muted types are left out, like the check for a power cut.
    const zoned = splitZoneOutage(split.rest, known, this.latest.nodes, {
      minNodes: this.config.get().zoneOutageNodes,
      windowMs: OUTAGE_WINDOW_MS,
      // An acknowledged silent node is not part of a new outage of its zone.
      paused: [...Object.keys(this.pausedNodes()), ...this.latest.nodes.filter((n) => known[`silent_node|${n.id}`]?.acked).map((n) => n.id)],
    });
    let left = split.rest;
    for (const { zone, members } of zoned.groups) {
      const names = members.slice(0, 5).map((m) => m.nodeName);
      if (members.length > names.length) names.push('…');
      await this.notice('zone', this.homey.__('notification.zone', { count: members.length, zone, list: names.join(', ') }));
      const sent = new Set(members.map((m) => m.nodeId));
      left = left.filter((p) => !(p.type === 'silent_node' && sent.has(p.nodeId)));
      this.hold({ problems: left, radios: this.held().radios });
      // So that it can be told when the zone answers again.
      this.homey.settings.set('silentZones', rememberZone(this.homey.settings.get('silentZones') || {}, zone, members, this.latest.nodes));
    }
    const rest = zoned.rest.filter((p) => !muted.has(p.type));
    if (rest.length > 0) {
      const { dependents } = await import('./lib/routes.mjs');
      const behind = dependents(this.latest);
      const shown = rest.slice(0, 5).map((w) => this.problemText(w, behind));
      if (rest.length > shown.length) shown.push('…');
      await this.notice('new', this.homey.__('notification.new', { count: rest.length, list: shown.join(', ') }));
    }
    this.hold({ problems: [], radios: this.held().radios });
  }

  /**
   * Tells that a zone which was told as silent answers again (nr 155). It waits
   * for quiet hours, a pause and the guard after a start.
   */
  async announceZoneReturns(known) {
    const stored = this.homey.settings.get('silentZones');
    if (!stored || Object.keys(stored).length === 0) return;
    // With the notices off, an old outage must not be told weeks later.
    const { notify, zoneOutageNodes } = this.config.get();
    if (!notify || !zoneOutageNodes) {
      this.homey.settings.set('silentZones', {});
      return;
    }
    // Just after a start the radios do not know yet who answers.
    if (this.inStartupGuard()) return;
    const { zones, back } = checkZones(stored, this.latest, known, Date.now());
    this.homey.settings.set('silentZones', zones);
    if (this.quiet() || this.paused()) return;
    const resting = this.zonePauses();
    for (const { zone, count, hours } of back) {
      // A paused zone is told when the pause has ended.
      if (Object.hasOwn(resting, zone)) continue;
      await this.notice('zone_back', this.homey.__('notification.zoneBack', { zone, count, hours }));
      delete zones[zone];
      this.homey.settings.set('silentZones', zones);
    }
  }

  /** Tells that the nodes of a larger outage answer again (nr 176). Like announceZoneReturns. */
  async announceOutageReturns(known) {
    const stored = this.homey.settings.get('silentOutages');
    if (!stored || Object.keys(stored).length === 0) return;
    const { notify, outageNodes, ignored } = this.config.get();
    if (!notify || !outageNodes) {
      this.homey.settings.set('silentOutages', {});
      return;
    }
    if (this.inStartupGuard()) return;
    // A node that is ignored now must not hold the notice back.
    const skip = new Set([...ignored, ...this.config.ignoredFor('silent_node')]);
    const watched = Object.fromEntries(Object.entries(stored)
      .map(([key, record]) => [key, { ...record, members: record.members.filter((m) => !skip.has(m.nodeId)) }]));
    const { zones: outages, back } = checkZones(watched, this.latest, known, Date.now());
    this.homey.settings.set('silentOutages', outages);
    if (this.quiet() || this.paused()) return;
    for (const { zone: key, count, hours } of back) {
      await this.notice('outage_back', this.homey.__('notification.outageBack', { count, hours }));
      delete outages[key];
      this.homey.settings.set('silentOutages', outages);
    }
  }

  /**
   * What waits to be done (nr 162): the problems and the batteries that run out
   * soon, one row for each. Ticking a row off changes no alarm.
   */
  async todo() {
    if (!this.latest) return [];
    const { batterySoon } = await import('./lib/shopping.mjs');
    const done = this.homey.settings.get('todoDone') || {};
    const nodes = new Map(this.latest.nodes.map((n) => [n.id, n]));
    const problems = markIgnored(this.latest.anomalies, this.config.get()).filter((a) => !a.ignored);
    const rows = problems.filter((a) => a.type !== 'low_battery')
      .map((a) => ({ key: `${a.type}|${a.nodeId}`, type: a.type, nodeId: a.nodeId }));
    const days = await this.storage.batteryForecasts();
    const low = new Set(problems.filter((a) => a.type === 'low_battery').map((a) => a.nodeId));
    const skip = new Set(this.config.ignoredFor('low_battery'));
    for (const node of this.latest.nodes) {
      if (node.role === 'coordinator' || skip.has(node.id)) continue;
      if (low.has(node.id) || batterySoon(node, days)) rows.push({ key: `battery|${node.id}`, type: 'battery', nodeId: node.id });
    }
    return rows.map((row) => {
      const node = nodes.get(row.nodeId);
      return {
        ...row,
        name: node?.name ?? row.nodeId,
        zone: node?.zone ?? null,
        ...(row.type === 'battery' ? { level: node?.battery?.level ?? null, batteries: node?.battery?.types ?? [] } : {}),
        done: Boolean(done[row.key]),
      };
    });
  }

  async setTodo(key, done) {
    if (!(await this.todo()).some((row) => row.key === key)) throw new Error('That is not on the list now.');
    const ticked = { ...(this.homey.settings.get('todoDone') || {}) };
    if (done) ticked[key] = Date.now();
    else delete ticked[key];
    this.homey.settings.set('todoDone', ticked);
    return this.todo();
  }

  /** A tick ends when its problem is solved, or its battery has been changed. */
  async pruneTodo(known) {
    const ticked = this.homey.settings.get('todoDone');
    if (!ticked || Object.keys(ticked).length === 0) return;
    const rows = new Set((await this.todo()).map((row) => row.key));
    const changed = await this.storage.batteryChanges();
    const kept = Object.fromEntries(Object.entries(ticked).filter(([key, at]) => {
      const [type, nodeId] = key.split('|');
      if (type !== 'battery') return Boolean(known[key]);
      if (changed[nodeId]?.at > at) return false;
      // Without the device list nothing is known about the batteries.
      return rows.has(key) || this.latest.devicesKnown === false;
    }));
    this.homey.settings.set('todoDone', kept);
  }

  /** The store texts of the versions that the user has not seen (nr 160). */
  whatsNew() {
    return { entries: unseen(this.homey.manifest?.version, this.homey.settings.get('seenVersion')) };
  }

  /** The user has closed the box about the new version. */
  seeWhatsNew() {
    this.homey.settings.set('seenVersion', this.homey.manifest?.version ?? null);
    return this.whatsNew();
  }

  /**
   * One notice per day for the smaller problems that came since the last one
   * (nr 111). It waits for quiet hours, a pause and the guard after a start, and
   * it is not sent before 08:00. Only problems that are still there are told.
   * A silent node, a busy router and a power cut are not part of it.
   */
  async dailyNotice(known) {
    const held = this.held();
    const { dailySummary, notify } = this.config.get();
    if (held.minor.length === 0) return;
    if (!notify) {
      this.hold({ minor: [] });
      return;
    }
    if (!dailySummary) {
      // The summary was turned off: what waited is told one by one at the next scan.
      this.hold({ problems: holdProblems(held.problems, held.minor), minor: [] });
      return;
    }
    if (this.quiet() || this.paused() || Date.now() < this.notBefore()) return;
    const timeZone = this.homey.clock.getTimezone();
    const { hour } = localTime(Date.now(), timeZone);
    const { due, day } = summaryDue(Date.now(), timeZone, hour, this.homey.settings.get('dailySent'));
    if (!due) return;
    const muted = new Set(this.config.get().mutedTypes);
    const list = stillThere(held.minor, known).filter((p) => !muted.has(p.type));
    this.homey.settings.set('dailySent', day);
    this.hold({ minor: [] });
    if (list.length === 0) return;
    const shown = list.slice(0, 5)
      .map((w) => `${w.nodeName} (${this.homey.__(`notification.${w.type}`)})`);
    if (list.length > shown.length) shown.push('…');
    await this.notice('daily', this.homey.__('notification.daily', { count: list.length, list: shown.join(', ') }));
  }

  /**
   * One problem in the list of a notice. For a silent node that others go through,
   * their names are given too (nr 168), so the user sees how urgent it is.
   * @param {Map<string, string[]>} behind from dependents()
   */
  problemText({ type, nodeId, nodeName }, behind) {
    const problem = this.homey.__(`notification.${type}`);
    const ids = type === 'silent_node' ? behind.get(nodeId) : null;
    if (!ids) return `${nodeName} (${problem})`;
    const names = new Map(this.latest.nodes.map((n) => [n.id, n.name]));
    const list = ids.slice(0, 3).map((id) => names.get(id) ?? id);
    if (ids.length > list.length) list.push('…');
    return `${nodeName} (${this.homey.__('notification.via', { problem, count: ids.length, list: list.join(', ') })})`;
  }

  /** One notice for the problems that have lasted a long time. No flow card is sent. */
  async remind(all) {
    const muted = new Set(this.config.get().mutedTypes);
    const problems = all.filter((p) => !muted.has(p.type));
    if (problems.length === 0) return;
    const { dependents } = await import('./lib/routes.mjs');
    const behind = dependents(this.latest);
    const shown = problems.slice(0, 5).map((p) => this.problemText(p, behind));
    if (problems.length > shown.length) shown.push('…');
    await this.notice('reminder', this.homey.__('notification.reminder', { count: problems.length, days: this.config.get().reminderDays, list: shown.join(', ') }));
  }

  /**
   * The health in Insights. The mesh monitor device already logs it there, so
   * the app keeps its own log only when there is no such device.
   */
  async logHealth() {
    const { score } = this.latest.metrics;
    if (typeof score !== 'number') return;
    if (this.homey.drivers.getDriver('mesh-monitor').getDevices().length > 0) return;
    const log = await this.homey.insights.getLog('meshhealth')
      .catch(() => this.homey.insights.createLog('meshhealth', {
        title: this.homey.__('insights.health'), type: 'number', units: '%', decimals: 0,
      }));
    await log.createEntry(score);
  }

  /** Flow cards for each change. The notification is sent by notifyHeld. */
  async announce({ appeared, recovered, solved = [] }) {
    const failed = (err) => this.fail('Announcement failed:', err);
    const zones = new Map(this.latest.nodes.map((n) => [n.id, n.zone]));
    const radios = new Map(this.latest.nodes.map((n) => [n.id, RADIO_NAMES[n.protocol] || '']));
    for (const { type, nodeId, nodeName, severity } of appeared) {
      // The same extra tags on both cards, so one flow can send by severity or by radio.
      const extra = {
        severity: severity || 'warning',
        radio: radios.get(nodeId) || '',
        text: `${nodeName} (${this.homey.__(`notification.${type}`)})`,
      };
      await this.anomalyTrigger.trigger({
          type, node: nodeName, zone: zones.get(nodeId) || '', ...extra,
        }).catch(failed);
      await this.typedTrigger
        .trigger({
          type, node: nodeName, zone: zones.get(nodeId) || '', ...extra,
        }, { type })
        .catch(failed);
    }
    for (const { name, zone, protocol } of recovered) {
      await this.recoveredTrigger
        .trigger({ node: name, zone: zone || '', radio: RADIO_NAMES[protocol] || '' })
        .catch(failed);
    }
    for (const { type, node } of solved) {
      await this.solvedTrigger.trigger({
        type,
        node: node.name,
        zone: node.zone || '',
        radio: RADIO_NAMES[node.protocol] || '',
        text: `${node.name} (${this.homey.__(`notification.${type}`)})`,
      }).catch(failed);
    }
  }

}

module.exports = MeshAnalyzerApp;
