'use strict';

const csv = require('./lib/csv');

const DEFAULT_HISTORY_HOURS = 24;

module.exports = {

  /** GET /latest: the latest MeshSnapshot, or null before the first scan. */
  async getLatest({ homey }) {
    return homey.app.latest;
  },

  /**
   * GET /history?hours=24: timestamps of stored snapshots.
   * GET /history?at=<timestamp>: that snapshot.
   * Full snapshots are sent one at a time to keep the responses small.
   */
  async getHistory({ homey, query }) {
    const { storage } = homey.app;
    const all = await storage.list();
    if (query.at !== undefined) {
      const at = Number(query.at);
      return all.includes(at) ? storage.load(at) : null;
    }
    const hours = Number(query.hours) || DEFAULT_HISTORY_HOURS;
    const since = Date.now() - hours * 60 * 60 * 1000;
    return { timestamps: all.filter((t) => t >= since) };
  },

  /** GET /anomalies: anomalies found in the latest scan. */
  async getAnomalies({ homey }) {
    return (homey.app.latest && homey.app.latest.anomalies) || [];
  },

  /** GET /node-history?id=: silent periods and route changes of one node. */
  async getNodeHistory({ homey, query }) {
    return homey.app.storage.nodeHistory(String(query.id || ''));
  },

  /** GET /route-stability: how often each node has changed route. */
  async getRouteStability({ homey }) {
    return homey.app.storage.routeStability();
  },

  /** GET /timeline: new problems and failed sends per hour. */
  async getTimeline({ homey }) {
    return homey.app.storage.timeline(homey.app.config.get().ignored);
  },

  /** PUT /planned-silence {nodeId, from, to}: the hours when a node is meant to be silent. from null removes it. */
  async setPlannedSilence({ homey, body }) {
    return homey.app.config.setPlannedSilence(body && body.nodeId, body ? body.from : null, body ? body.to : null, body ? body.days : undefined);
  },

  /** PUT /planned-period {nodeId, start, end}: the dates when a node is meant to be silent. start null removes them. */
  async setPlannedPeriod({ homey, body }) {
    return homey.app.config.setPlannedPeriod(body && body.nodeId, body ? body.start : null, body ? body.end : null);
  },

  /** PUT /silent-hours {nodeId, hours}: own silent time. hours null removes it. */
  async setSilentHours({ homey, body }) {
    return homey.app.config.setSilentHours(body && body.nodeId, body ? body.hours : null);
  },

  /** GET /marks: the marks, each with the health before and after. */
  async getMarks({ homey }) {
    return homey.app.marks();
  },

  /** POST /marks {note}: marks now. */
  async addMark({ homey, body }) {
    homey.app.marksStore.add(body && body.note);
    return homey.app.marks();
  },

  /** DELETE /marks?at= */
  async deleteMark({ homey, query }) {
    homey.app.marksStore.remove(query.at);
    return homey.app.marks();
  },

  /** GET /diagnostics: how the app is doing, for fault reports. */
  async getDiagnostics({ homey }) {
    return homey.app.diagnostics();
  },

  /** GET /report-anonymous: diagnostics and the latest scan without names. */
  async getAnonymousReport({ homey }) {
    return homey.app.anonymousReport();
  },

  /** GET /battery-forecast: days left per node, where it can be told. */
  async getBatteryForecast({ homey }) {
    return homey.app.storage.batteryForecasts();
  },

  /** GET /pause: {until} is when the pause of the alarms ends, or null. */
  async getPause({ homey }) {
    return homey.app.pauseStatus();
  },

  /** PUT /pause {minutes}: 60 or 1440 pauses the alarms, 0 ends the pause. */
  async setPause({ homey, body }) {
    return homey.app.setPause(Number(body && body.minutes));
  },

  /** GET /latency: the answer times of the chosen Z-Wave nodes. */
  async getLatency({ homey }) {
    return homey.app.latencyReport();
  },

  /** PUT /latency-nodes {nodeId, on}: starts or stops the hourly measurement of one node. */
  async setLatencyNode({ homey, body }) {
    return homey.app.config.setLatencyNode(body && body.nodeId, Boolean(body && body.on));
  },

  /** GET /model-stats: silence and failed sends per model. */
  async getModelStats({ homey }) {
    return homey.app.modelStats();
  },

  /** GET /silent-suggestions: Zigbee nodes that report less often than their silent time. */
  async getSilentSuggestions({ homey }) {
    return homey.app.silentSuggestions();
  },

  /** GET /comebacks: nodes that were silent and came back several times. */
  async getComebacks({ homey }) {
    return homey.app.storage.comebacks(homey.app.config.ignoredFor('silent_node'));
  },

  /** GET /problem-durations: how long problems lasted before they were gone. */
  async getProblemDurations({ homey }) {
    return homey.app.storage.problemDurations(homey.app.config.get().ignored);
  },

  /** GET /health-long: the health per hour for up to 90 days, [hour, average, lowest]. */
  async getHealthLong({ homey }) {
    return homey.app.storage.longHealth();
  },

  /** GET /export-csv?kind=health|problems|batteries: one table as CSV text, for a spreadsheet. */
  async getExportCsv({ homey, query }) {
    const { kind } = query;
    if (!csv.KINDS.includes(kind)) throw new Error('Unknown table');
    const { app } = homey;
    const delimiter = query.delimiter === 'semicolon' ? ';' : ',';
    const text = await app.storage.exportCsv(kind, { ignored: app.config.get().ignored, nodes: app.latest ? app.latest.nodes : [], delimiter });
    return { filename: `mesh-${kind}.csv`, csv: text };
  },

  /** GET /availability: the share of scans in which each node answered. */
  async getAvailability({ homey }) {
    return homey.app.storage.availability(homey.app.config.get().ignored);
  },

  /** GET /chatty-nodes: the Zigbee nodes that send the most messages per hour. */
  async getChattyNodes({ homey }) {
    return homey.app.storage.chattiest(homey.app.config.get().ignored);
  },

  /** GET /silence-times: when nodes became silent, for a pattern in the time of day. */
  async getSilenceTimes({ homey }) {
    return homey.app.storage.silenceStarts(homey.app.config.ignoredFor('silent_node'));
  },

  /** GET /new-devices: the nodes that joined in the last 3 days. */
  async getNewDevices({ homey }) {
    return homey.app.recentlyAdded();
  },

  /** GET /battery-replaced: the latest battery change per node. */
  async getBatteryReplaced({ homey }) {
    return homey.app.storage.batteryChanges();
  },

  /** GET /routes-token: whether a key is saved. Never returns the key. */
  async getRoutesToken({ homey }) {
    return homey.app.routes.status();
  },

  /** PUT /routes-token {token} */
  async setRoutesToken({ homey, body }) {
    return homey.app.routes.save(body && body.token);
  },

  /** DELETE /routes-token */
  async deleteRoutesToken({ homey }) {
    return homey.app.routes.remove();
  },

  /**
   * POST /ping {nodeId}: one ping to one Z-Wave node, when the user presses the
   * button. Only the node id is used from the body.
   */
  async pingNode({ homey, body }) {
    return homey.app.pinger.ping(body && body.nodeId);
  },

  /**
   * POST /heal {nodeId, confirm: true}: asks Homey to rebuild the routes of one
   * Z-Wave node. It returns at once; the heal runs in the background. Without
   * confirm: true nothing is sent. Only the node id is used from the body.
   */
  async healNode({ homey, body }) {
    if (!body || body.confirm !== true) return { result: 'unconfirmed' };
    return homey.app.pinger.heal(body.nodeId);
  },

  /** GET /move-guide, POST /move-guide {nodeId}, DELETE /move-guide: the guide for moving a node. */
  async getMoveGuide({ homey }) {
    return homey.app.moveGuide();
  },

  async startMoveGuide({ homey, body }) {
    return homey.app.startMoveGuide(body && body.nodeId);
  },

  async stopMoveGuide({ homey }) {
    return homey.app.stopMoveGuide();
  },

  /** GET /node-flows?nodeId=: the flows that use the device of a node. */
  async getNodeFlows({ homey, query }) {
    return homey.app.flowsForNode(query && query.nodeId);
  },

  /** GET /battery-lifetimes: how long batteries have lasted, per model. */
  async getBatteryLifetimes({ homey }) {
    return homey.app.batteryLifetimes();
  },

  /** GET /repair-order: Z-Wave nodes to look at first. The app does nothing by itself. */
  async getRepairOrder({ homey }) {
    return homey.app.repairOrder();
  },

  /** GET /battery-drain: batteries that fall much faster than others of the same model. */
  async getBatteryDrain({ homey }) {
    return homey.app.batteryDrain();
  },

  /** GET /floor-plan: {floors: [{id, name, image}], positions: {nodeId: {floor, x, y}}} */
  async getFloorPlan({ homey }) {
    return homey.app.floorPlan();
  },

  /** PUT /floor-plan: the same shape. A floor without "image" keeps its picture. */
  async setFloorPlan({ homey, body }) {
    return homey.app.saveFloorPlan(body);
  },

  /** GET /heals: the finished heals with the route before and after, newest first. */
  async getHeals({ homey }) {
    return homey.app.healReport();
  },

  /** GET /heal: the heal that runs now, and the result of the latest one. */
  async getHeal({ homey }) {
    return homey.app.pinger.healStatus();
  },

  /** GET /config: thresholds, ignored nodes and the notification choice. */
  async getConfig({ homey }) {
    return homey.app.config.get();
  },

  /** PUT /config {maxChildren?, silentHours?, flapChanges?, txErrorPercent?, notify?} */
  async setConfig({ homey, body }) {
    return homey.app.config.set(body || {});
  },

  /** GET /config-export: the settings of the user, to save in a file. Never holds the route key. */
  async getConfigExport({ homey }) {
    return homey.app.config.exportAll();
  },

  /** POST /config-import {data}: reads such a file. Answers with the config and the keys left out. */
  async importConfig({ homey, body }) {
    return homey.app.config.importAll(body && body.data);
  },

  /** PUT /important {nodeId, important}: marks a node such as a lock. */
  async setImportant({ homey, body }) {
    return homey.app.config.setImportant(body && body.nodeId, Boolean(body && body.important));
  },

  /**
   * POST /test-alarm {type, confirm: true}: a made-up alarm to the flow cards and
   * one notice, to try out flows. It is not a problem, and nothing is saved.
   * Without confirm: true nothing is sent.
   */
  async testAlarm({ homey, body }) {
    if (!body || body.confirm !== true) return { result: 'unconfirmed' };
    return homey.app.testAlarm(body.type);
  },

  /** PUT /node-note {nodeId, note}: a note about one node. Empty text removes it. */
  async setNodeNote({ homey, body }) {
    return homey.app.config.setNote(body && body.nodeId, body && body.note);
  },

  /** PUT /ignore {nodeId, ignored} */
  async setIgnore({ homey, body }) {
    return homey.app.config.setIgnored(body && body.nodeId, Boolean(body && body.ignored));
  },

  /** PUT /ignore-type {nodeId, type, ignored} */
  async setIgnoreType({ homey, body }) {
    return homey.app.config.setIgnoredType(body && body.nodeId, body && body.type, Boolean(body && body.ignored));
  },

  /** GET /node-pause: for each paused node when its pause ends. */
  async getNodePause({ homey }) {
    return homey.app.ownPauses();
  },

  /** PUT /node-pause {nodeId, hours}: 1, 24 or 168 pauses the alarms of the node, 0 ends the pause. */
  async setNodePause({ homey, body }) {
    return homey.app.setNodePause(body && body.nodeId, body && body.hours);
  },

  /** GET /zone-pause: for each paused zone when its pause ends. */
  async getZonePause({ homey }) {
    return homey.app.zonePauses();
  },

  /** PUT /zone-pause {zone, hours}: 1, 24 or 168 pauses the alarms of the zone, 0 ends the pause. */
  async setZonePause({ homey, body }) {
    return homey.app.setZonePause(body && body.zone, body && body.hours);
  },

  /** GET /ack: 'type|node id' of the acknowledged problems. */
  async getAck({ homey }) {
    return homey.app.acks();
  },

  /** PUT /ack {nodeId, type, acked} */
  async setAck({ homey, body }) {
    return homey.app.setAck(body && body.nodeId, body && body.type, Boolean(body && body.acked));
  },

  /** GET /solved: the problems that have been solved, oldest first. */
  async getSolved({ homey }) {
    return homey.app.storage.solvedList();
  },

  /** GET /todo: what waits to be done. */
  async getTodo({ homey }) {
    return homey.app.todo();
  },

  /** PUT /todo {key, done} */
  async setTodo({ homey, body }) {
    return homey.app.setTodo(body && body.key, Boolean(body && body.done));
  },

  /** POST /clear-history {confirm: true, nodeId?}: removes the history, or that of one node. */
  async clearHistory({ homey, body }) {
    if (!body || body.confirm !== true) return { result: 'unconfirmed' };
    const id = typeof body.nodeId === 'string' && body.nodeId.length <= 100 ? body.nodeId : undefined;
    if (body.nodeId !== undefined && !id) return { result: 'unknown_node' };
    return homey.app.clearHistory(id);
  },

  /** GET /history-export: the long history, to save in a file. */
  async exportHistory({ homey }) {
    return homey.app.exportHistory();
  },

  /** POST /history-import {part, value, devices}: merges one part of a history file. */
  async importHistory({ homey, body }) {
    return homey.app.importHistory(body && body.part, body && body.value, body && body.devices);
  },

  /** GET /gone-choices: nodes that have choices but are no longer in the mesh. */
  async getGoneChoices({ homey }) {
    return homey.app.goneChoices();
  },

  /** POST /move-choices {from, to}: moves the choices of a node that is gone to another. */
  async moveChoices({ homey, body }) {
    return homey.app.moveChoices(body && body.from, body && body.to);
  },

  /** GET /metrics?hours=168: health of the stored snapshots, oldest first. */
  async getMetrics({ homey, query }) {
    const hours = Number(query.hours) || 168;
    return homey.app.storage.series(Date.now() - hours * 60 * 60 * 1000);
  },

  /** GET /whats-new: the store texts of the versions the user has not seen. */
  async getWhatsNew({ homey }) {
    return homey.app.whatsNew();
  },

  /** PUT /whats-new: the box was closed. */
  async seeWhatsNew({ homey }) {
    return homey.app.seeWhatsNew();
  },

  /** GET /month: the summary of this month and the one before. */
  async getMonth({ homey }) {
    return homey.app.month();
  },

  /** POST /report: send the weekly report now. */
  async sendReport({ homey }) {
    return homey.app.sendReport();
  },

  /** POST /rescore: the settings changed, find the problems of the latest scan again. */
  async rescore({ homey }) {
    return homey.app.rescore();
  },

  /** POST /scan-now */
  async scanNow({ homey }) {
    return homey.app.scanNow();
  },

};
