'use strict';

const fs = require('fs/promises');
const path = require('path');
const { promisify } = require('util');
const zlib = require('zlib');

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);
const {
  compact, nodeHistory, routeStability, nodeSends, timeline, silenceStarts, modelStats, availability, chattiest, silentSuggestions, comebacks, problemDurations,
} = require('../history');
const { addPoint } = require('../latency');
const longHealth = require('../longHealth');
const monthly = require('../month');
const { addSolved } = require('../solvedLog');
const csv = require('../csv');
const { addHeal } = require('../healReport');
const backup = require('../historyBackup');
const { cleanPlan } = require('../floorPlan');
const {
  recordLevels, forecasts, falls, addReplacements, latestReplacements,
} = require('../batteryHistory');

// Kept much longer than the scans, so it has its own file.
const BATTERY_FILE = 'battery-history.json';
const REPLACED_FILE = 'battery-replaced.json';
const LATENCY_FILE = 'latency.json';
const LONG_HEALTH_FILE = 'health-long.json';
const HEALS_FILE = 'heals.json';
const MONTH_FILE = 'month.json';
const SOLVED_FILE = 'solved.json';
const FLOORPLAN_FILE = 'floorplan.json';
// Node id -> time: what was before it is left out of the history of that node.
const CLEARED_FILE = 'cleared.json';
const RECENT_COUNT = 8;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
// New snapshots are gzipped. Older plain .json files are still read.
const FILE_PATTERN = /^snapshot-(\d+)\.json(?:\.gz)?$/;
const LOAD_BATCH = 8;

/** Stores one JSON file per snapshot and removes files older than 7 days. */
class StorageManager {

  constructor({ dir = '/userdata', retentionMs = RETENTION_MS, log = () => {} } = {}) {
    this.dir = dir;
    this.retentionMs = retentionMs;
    this.log = log;
    this.points = new Map(); // timestamp -> metrics, so a file is read once
    this.states = new Map(); // timestamp -> what the node history needs
    this.batteries = null; // node id -> battery levels, read on first use
    this.monthState = undefined; // counts for the summary of the month, read on first use
    this.longList = null; // health per hour, read on first use
    this.replacements = null; // node id -> battery changes, read on first use
    this.times = null; // sorted timestamps on disk, read on first use
    this.recent = new Map(); // timestamp -> full snapshot, newest last
    this.latencies = null; // node id -> [time, ms|null], read on first use
    this.revision = 0; // changes when a stored scan is added, changed or removed
    this.results = new Map(); // finished analyses of the current revision
    this.writes = Promise.resolve(); // the end of the line of writes
    this.cleared = null; // read on first use
  }

  file(timestamp) {
    return path.join(this.dir, `snapshot-${timestamp}.json.gz`);
  }

  /** The file of a snapshot from before the files were gzipped. */
  plainFile(timestamp) {
    return path.join(this.dir, `snapshot-${timestamp}.json`);
  }

  /** @returns {Promise<number[]>} Stored timestamps, oldest first */
  async list() {
    if (this.times) return [...this.times];
    let names = [];
    try {
      names = await fs.readdir(this.dir);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    const found = new Set(names.map((name) => FILE_PATTERN.exec(name)).filter(Boolean).map((match) => Number(match[1])));
    this.times = [...found].sort((a, b) => a - b);
    return [...this.times];
  }

  /** Keeps the newest full snapshots in memory, so a scan does not read them again. */
  keep(snapshot) {
    this.recent.delete(snapshot.timestamp);
    this.recent.set(snapshot.timestamp, snapshot);
    while (this.recent.size > RECENT_COUNT) this.recent.delete(this.recent.keys().next().value);
  }

  /** @param {import('../types').MeshSnapshot} snapshot */
  async saveNow(snapshot) {
    await fs.mkdir(this.dir, { recursive: true });
    const target = this.file(snapshot.timestamp);
    // Write and rename, so a restart never leaves a half written snapshot.
    await fs.writeFile(`${target}.tmp`, await gzip(JSON.stringify(snapshot)));
    await fs.rename(`${target}.tmp`, target);
    await fs.rm(this.plainFile(snapshot.timestamp), { force: true });
    if (this.times && !this.times.includes(snapshot.timestamp)) {
      this.times.push(snapshot.timestamp);
      this.times.sort((a, b) => a - b);
    }
    this.keep(snapshot);
    this.remember(snapshot);
  }

  /** @returns {Promise<import('../types').MeshSnapshot|null>} */
  async load(timestamp) {
    if (this.recent.has(timestamp)) return this.recent.get(timestamp);
    try {
      return JSON.parse(await this.readSnapshotText(timestamp));
    } catch (err) {
      this.log(`Could not read snapshot ${timestamp}:`, err.message);
      return null;
    }
  }

  async readSnapshotText(timestamp) {
    try {
      return (await gunzip(await fs.readFile(this.file(timestamp)))).toString('utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      return fs.readFile(this.plainFile(timestamp), 'utf8');
    }
  }

  async loadLatest(count = 1) {
    const timestamps = (await this.list()).slice(-count);
    const snapshots = await Promise.all(timestamps.map((t) => this.load(t)));
    return snapshots.filter(Boolean);
  }

  remember(snapshot) {
    const { timestamp, metrics } = snapshot;
    this.revision += 1;
    this.states.set(timestamp, compact(snapshot));
    this.points.set(timestamp, {
      timestamp,
      score: metrics?.score ?? null,
      anomalies: metrics?.anomalies ?? null,
    });
  }

  /** Reads the files from a time on that are not in memory yet. */
  async cache(since = 0) {
    // Several calls at once (the Analysis tab) share one read of the files.
    const timestamps = (await this.list()).filter((t) => t >= since);
    // No await between this check and the start of the read, so only one call reads.
    while (this.loading) await this.loading.catch(() => {});
    const missing = timestamps.filter((t) => !this.points.has(t));
    if (!missing.length) return timestamps;
    this.loading = (async () => {
      // A few files at a time: faster than one by one, and gentle on memory.
      for (let i = 0; i < missing.length; i += LOAD_BATCH) {
        const batch = await Promise.all(missing.slice(i, i + LOAD_BATCH).map((t) => this.load(t)));
        batch.forEach((snapshot) => { if (snapshot) this.remember(snapshot); });
      }
    })();
    try {
      await this.loading;
    } finally {
      this.loading = null;
    }
    return timestamps;
  }

  /**
   * The scan that the recent counters are compared with: only the time and the
   * counters of each node are needed, so a scan in memory is not read again.
   */
  async baseline(timestamp) {
    const state = this.states.get(timestamp);
    if (!state) return this.load(timestamp);
    return { timestamp: state.at, nodes: [...state.nodes].map(([id, node]) => ({ id, stats: node.stats })) };
  }

  async allStates() {
    const timestamps = await this.cache();
    const states = timestamps.map((t) => this.states.get(t)).filter(Boolean);
    const cleared = Object.entries(await this.clearedNodes());
    if (cleared.length === 0) return states;
    return states.map((state) => {
      const gone = cleared.filter(([id, at]) => state.at < at && state.nodes.has(id)).map(([id]) => id);
      if (gone.length === 0) return state;
      const nodes = new Map(state.nodes);
      gone.forEach((id) => nodes.delete(id));
      const problems = new Map([...state.problems].filter(([key]) => !gone.includes(key.slice(key.indexOf('|') + 1))));
      return { ...state, nodes, problems };
    });
  }

  /** @returns {Promise<Record<string, number>>} When the history of single nodes was cleared. */
  async clearedNodes() {
    if (!this.cleared) this.cleared = await this.readJson(CLEARED_FILE, {});
    return this.cleared;
  }

  /** Runs one write after the ones before it. A failed write does not stop the line. */
  queued(write) {
    const run = this.writes.then(write);
    this.writes = run.catch(() => {});
    return run;
  }

  save(snapshot) {
    return this.queued(() => this.saveNow(snapshot));
  }

  recordHealth(snapshot) {
    return this.queued(() => this.recordHealthNow(snapshot));
  }

  recordBatteries(snapshot) {
    return this.queued(() => this.recordBatteriesNow(snapshot));
  }

  recordHeal(entry) {
    return this.queued(() => this.recordHealNow(entry));
  }

  recordLatency(id, at, ms, options) {
    return this.queued(() => this.recordLatencyNow(id, at, ms, options));
  }

  flushLatency(force) {
    return this.queued(() => this.flushLatencyNow(force));
  }

  keepLatency(ids) {
    return this.queued(() => this.keepLatencyNow(ids));
  }

  /** The problems that have been solved, oldest first (see solvedLog.js). */
  async solvedList() {
    const list = await this.readJson(SOLVED_FILE, []);
    return Array.isArray(list) ? list : [];
  }

  recordSolved(solved, now = Date.now()) {
    return this.queued(async () => this.writeJson(SOLVED_FILE, addSolved(await this.solvedList(), solved, now)));
  }

  /** The counts for the summary of the month (see month.js), or null. */
  async month() {
    if (this.monthState === undefined) this.monthState = await this.readJson(MONTH_FILE, null);
    return this.monthState;
  }

  async writeMonth(state) {
    await this.writeJson(MONTH_FILE, state);
    this.monthState = state;
  }

  addMonthScan(snapshot, month) {
    return this.queued(async () => this.writeMonth(monthly.addScan(await this.month(), snapshot, month)));
  }

  /** The finished month has been told. */
  markMonthSent() {
    return this.queued(async () => {
      const state = await this.month();
      if (state?.previous) await this.writeMonth({ ...state, previous: { ...state.previous, sent: true } });
    });
  }

  /** The summary is turned off: nothing is kept. */
  forgetMonth() {
    return this.queued(async () => {
      if (this.monthState === null) return;
      await fs.rm(path.join(this.dir, MONTH_FILE), { force: true });
      this.monthState = null;
    });
  }

  /** Removes all history except the newest scan. Settings and the floor plan are not here. */
  clearAll() {
    return this.queued(async () => {
      const times = await this.list();
      const old = times.slice(0, -1);
      await Promise.all(old.flatMap((t) => [fs.rm(this.file(t), { force: true }), fs.rm(this.plainFile(t), { force: true })]));
      const names = [BATTERY_FILE, REPLACED_FILE, LATENCY_FILE, LONG_HEALTH_FILE, HEALS_FILE, CLEARED_FILE, MONTH_FILE, SOLVED_FILE];
      await Promise.all(names.flatMap((name) => [name, `${name}.bad`])
        .map((name) => fs.rm(path.join(this.dir, name), { force: true })));
      this.times = times.slice(-1);
      for (const map of [this.recent, this.points, this.states]) {
        for (const t of old) map.delete(t);
      }
      this.batteries = {};
      this.replacements = {};
      this.latencies = {};
      this.latencyDirty = false;
      this.longList = null;
      this.monthState = null;
      this.cleared = {};
      this.revision += 1;
    });
  }

  /** Forgets the history of one node. The health of the whole mesh is not changed. */
  clearNode(id, now = Date.now()) {
    return this.queued(async () => {
      const without = (map) => Object.fromEntries(Object.entries(map).filter(([key]) => key !== id));
      this.batteries = without(await this.batteryHistory());
      await this.writeJson(BATTERY_FILE, this.batteries);
      this.replacements = without(await this.batteryReplacements());
      await this.writeJson(REPLACED_FILE, this.replacements);
      this.latencies = without(await this.latency());
      await this.writeJson(LATENCY_FILE, this.latencies);
      await this.writeJson(HEALS_FILE, (await this.heals()).filter((h) => h.nodeId !== id));
      await this.writeJson(SOLVED_FILE, (await this.solvedList()).filter((e) => e.nodeId !== id));
      const month = await this.month();
      if (month) await this.writeMonth(monthly.withoutNode(month, id));
      // Scans are kept only so long, so older notes are not needed.
      const cleared = Object.fromEntries(Object.entries(await this.clearedNodes())
        .filter(([, at]) => at > now - this.retentionMs));
      this.cleared = { ...cleared, [id]: now };
      await this.writeJson(CLEARED_FILE, this.cleared);
      this.revision += 1;
    });
  }

  /** The long history as it is stored, for a backup. */
  async exportHistory() {
    const health = this.longList || longHealth.clean(await this.readJson(LONG_HEALTH_FILE, []));
    return {
      health,
      batteries: await this.batteryHistory(),
      replaced: await this.batteryReplacements(),
      latency: await this.latency(),
      heals: await this.heals(),
    };
  }

  /**
   * Merges one part of a backup into the history.
   * @param {string} part One of historyBackup.PARTS except marks
   * @param {(id: string) => boolean} keep Whether a node id from the file still is the same node
   */
  importPart(part, value, keep, now = Date.now()) {
    return this.queued(async () => {
      if (part === 'health') {
        this.longList = backup.mergeHealth(longHealth.clean(await this.readJson(LONG_HEALTH_FILE, [])), value, now);
        await this.writeJson(LONG_HEALTH_FILE, this.longList);
      } else if (part === 'batteries') {
        this.batteries = backup.mergeBatteries(await this.batteryHistory(), value, keep, now);
        await this.writeJson(BATTERY_FILE, this.batteries);
      } else if (part === 'replaced') {
        this.replacements = backup.mergeReplaced(await this.batteryReplacements(), value, keep, now);
        await this.writeJson(REPLACED_FILE, this.replacements);
      } else if (part === 'latency') {
        this.latencies = backup.mergeLatency(await this.latency(), value, keep, now);
        await this.writeJson(LATENCY_FILE, this.latencies);
      } else if (part === 'heals') {
        await this.writeJson(HEALS_FILE, backup.mergeHeals(await this.heals(), value, keep, now));
      } else {
        throw new Error('Unknown part of the history.');
      }
    });
  }

  /**
   * One analysis of all stored scans. The answer is kept until a scan is added,
   * changed or removed, so the Analysis tab does not count everything again each
   * time it is opened. A copy is returned, so a caller cannot change what is kept.
   */
  async derived(name, args, compute) {
    const states = await this.allStates();
    const replacer = (key, value) => (value instanceof Map ? [...value] : value);
    const key = `${name}:${JSON.stringify(args ?? null, replacer)}`;
    if (this.resultsRevision !== this.revision) {
      this.results.clear();
      this.resultsRevision = this.revision;
    }
    if (!this.results.has(key)) this.results.set(key, compute(states));
    return structuredClone(this.results.get(key));
  }

  /** The latest name that each of the ids had in the stored scans. */
  async namesOf(ids) {
    const names = {};
    for (const state of await this.allStates()) {
      for (const id of ids) {
        if (state.nodes.has(id)) names[id] = state.nodes.get(id).name;
      }
    }
    return names;
  }

  /** Silent periods, route changes and sends of one node, see history.js. */
  async nodeHistory(id) {
    const states = await this.allStates();
    return { ...nodeHistory(states, id), sends: nodeSends(states, id) };
  }

  /** New problems and failed sends per hour, see history.js. */
  async timeline(ignored) {
    return this.derived('timeline', ignored, (states) => timeline(states, ignored));
  }

  /** Silence and failed sends per model, see history.js. */
  async modelStats(models, ignored) {
    return this.derived('modelStats', [models, ignored], (states) => modelStats(states, models, ignored));
  }

  /** When nodes became silent, see history.js. */
  async silenceStarts(ignored) {
    return this.derived('silenceStarts', ignored, (states) => silenceStarts(states, ignored));
  }

  /** Nodes that were silent and came back several times, see history.js. */
  async comebacks(ignored) {
    return this.derived('comebacks', ignored, (states) => comebacks(states, ignored));
  }

  /** How long problems lasted, see history.js. */
  async problemDurations(ignored) {
    return this.derived('problemDurations', ignored, (states) => problemDurations(states, ignored));
  }

  /** Nodes that report less often than their silent time, see history.js. */
  async silentSuggestions(limits, ignored) {
    return this.derived('silentSuggestions', [limits, ignored], (states) => silentSuggestions(states, limits, ignored));
  }

  /** The share of scans in which each node answered, see history.js. */
  async availability(ignored) {
    return this.derived('availability', ignored, (states) => availability(states, ignored));
  }

  /** The nodes that send the most messages per hour, see history.js. */
  async chattiest(ignored) {
    return this.derived('chattiest', ignored, (states) => chattiest(states, ignored));
  }

  /**
   * The room the files of the app take: the scans, and every other file in the
   * folder (battery history, latency, floor plan, repair notes).
   * @returns {Promise<{snapshots: {count: number, bytes: number}, other: {name: string, bytes: number}[], bytes: number}>}
   */
  async usage() {
    let names = [];
    try {
      names = await fs.readdir(this.dir);
    } catch (err) {
      if (err.code !== 'ENOENT') this.log('Could not list the folder:', err.message);
    }
    const snapshots = { count: 0, bytes: 0 };
    const other = [];
    for (const name of names) {
      let size = 0;
      try {
        size = (await fs.stat(path.join(this.dir, name))).size;
      } catch {
        continue; // removed while counting
      }
      if (FILE_PATTERN.test(name)) {
        snapshots.count += 1;
        snapshots.bytes += size;
      } else {
        other.push({ name, bytes: size });
      }
    }
    other.sort((a, b) => b.bytes - a.bytes);
    return { snapshots, other, bytes: snapshots.bytes + other.reduce((sum, f) => sum + f.bytes, 0) };
  }

  /** How often each node has changed route, see history.js. */
  async routeStability() {
    return this.derived('routeStability', null, (states) => routeStability(states));
  }

  /** Health of each stored snapshot from a time on, oldest first. */
  async series(since) {
    const timestamps = await this.cache(since);
    return timestamps.map((t) => this.points.get(t)).filter(Boolean);
  }

  /**
   * Keeps the health of this scan in the list of one point per hour for 90 days.
   * The first time, the list starts from the scans that are stored.
   */
  async recordHealthNow(snapshot) {
    const score = snapshot.metrics?.score;
    if (typeof score !== 'number') return;
    if (!this.longList) {
      const stored = await this.readJson(LONG_HEALTH_FILE, null);
      if (stored) {
        this.longList = longHealth.clean(stored);
      } else {
        // Nothing is saved yet: start from the stored scans (not the one that is being saved).
        let list = [];
        for (const point of await this.series(0)) {
          if (point.timestamp !== snapshot.timestamp) list = longHealth.addScore(list, point.timestamp, point.score);
        }
        this.longList = list;
      }
    }
    this.longList = longHealth.addScore(this.longList, snapshot.timestamp, score);
    await this.writeJson(LONG_HEALTH_FILE, this.longList);
  }

  /** The health per hour for up to 90 days, as [hour, average, lowest] points. */
  async longHealth() {
    if (!this.longList) {
      // Not kept when empty: recordHealth then starts the list from the stored scans.
      const stored = await this.readJson(LONG_HEALTH_FILE, null).catch((err) => {
        this.log('Could not read the long health history:', err.message);
        return null;
      });
      if (!stored) return { hours: longHealth.view([]) };
      this.longList = longHealth.clean(stored);
    }
    return { hours: longHealth.view(this.longList) };
  }

  /**
   * One table as CSV text, see csv.js.
   * @param {'health'|'problems'|'batteries'} kind
   * @param {{ignored?: string[], nodes?: object[], delimiter?: string}} [options]
   */
  async exportCsv(kind, { ignored = [], nodes = [], delimiter = ',' } = {}) {
    if (kind === 'health') return csv.healthCsv((await this.longHealth()).hours, delimiter);
    if (kind === 'problems') return csv.problemsCsv((await this.timeline(ignored)).hours, delimiter);
    if (kind === 'batteries') return csv.batteriesCsv(await this.batteryHistory(), nodes, delimiter);
    throw new Error('Unknown table');
  }

  async batteryHistory() {
    if (this.batteries) return this.batteries;
    this.batteries = await this.readJson(BATTERY_FILE, {});
    return this.batteries;
  }

  async batteryReplacements() {
    if (this.replacements) return this.replacements;
    this.replacements = await this.readJson(REPLACED_FILE, {});
    return this.replacements;
  }

  /** The finished heals of routes, newest first, see healReport.js. */
  async heals() {
    try {
      const list = JSON.parse(await fs.readFile(path.join(this.dir, HEALS_FILE), 'utf8'));
      return Array.isArray(list) ? list : [];
    } catch (err) {
      if (err.code !== 'ENOENT') this.log('Could not read the heals:', err.message);
      return [];
    }
  }

  /** The floors with their pictures, and the place of each node. Only on this Homey. */
  async floorPlan() {
    try {
      return cleanPlan(JSON.parse(await fs.readFile(path.join(this.dir, FLOORPLAN_FILE), 'utf8')), { floors: [] });
    } catch (err) {
      if (err.code !== 'ENOENT') this.log('Could not read the floor plan:', err.message);
      return { floors: [], positions: {} };
    }
  }

  /** Saves what the page sends. Pictures that are not sent stay as they are. */
  async saveFloorPlan(input) {
    const plan = cleanPlan(input, await this.floorPlan());
    await this.writeJson(FLOORPLAN_FILE, plan);
    return plan;
  }

  async recordHealNow(entry) {
    await this.writeJson(HEALS_FILE, addHeal(await this.heals(), entry));
  }

  /** The measured answer times, node id -> [[time, ms or null]]. */
  async latency() {
    if (this.latencies) return this.latencies;
    this.latencies = await this.readJson(LATENCY_FILE, {});
    return this.latencies;
  }

  /** @param {number|null} ms Null: the node did not answer */
  async recordLatencyNow(id, at, ms, { defer = false } = {}) {
    const current = await this.latency();
    this.latencies = { ...current, [id]: addPoint(current[id], at, ms) };
    if (defer) this.latencyDirty = true;
    else await this.flushLatencyNow(true);
  }

  /** Writes the answer times once, after a round of pings that used defer. */
  async flushLatencyNow(force = false) {
    if (!force && !this.latencyDirty) return;
    this.latencyDirty = false;
    await this.writeJson(LATENCY_FILE, this.latencies);
  }

  /** Forgets the series of nodes that are not measured any more. */
  async keepLatencyNow(ids) {
    const current = await this.latency();
    const kept = Object.fromEntries(Object.entries(current).filter(([id]) => ids.includes(id)));
    if (Object.keys(kept).length === Object.keys(current).length) return;
    await this.writeJson(LATENCY_FILE, kept);
    this.latencies = kept;
  }

  /**
   * Reads one JSON file. A missing file gives the fallback. A file that is not valid
   * JSON is renamed to name.bad (so the next write does not destroy it) and gives the
   * fallback. Any other error is thrown, so nothing writes over a file that could not be read.
   */
  async readJson(name, fallback) {
    const target = path.join(this.dir, name);
    let text;
    try {
      text = await fs.readFile(target, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
    try {
      return JSON.parse(text);
    } catch (err) {
      this.log(`${name} is damaged, kept as ${name}.bad:`, err.message);
      await fs.rename(target, `${target}.bad`).catch(() => {});
      return fallback;
    }
  }

  async writeJson(name, value) {
    await fs.mkdir(this.dir, { recursive: true });
    const target = path.join(this.dir, name);
    await fs.writeFile(`${target}.tmp`, JSON.stringify(value));
    await fs.rename(`${target}.tmp`, target);
  }

  /** @param {import('../types').MeshSnapshot} snapshot */
  async recordBatteriesNow(snapshot) {
    const { history, changed, replaced } = recordLevels(await this.batteryHistory(), snapshot);
    if (!changed) return [];
    // The changes are saved first, so a failure never loses a replacement.
    const added = addReplacements(await this.batteryReplacements(), replaced);
    if (added.changed) {
      await this.writeJson(REPLACED_FILE, added.saved);
      this.replacements = added.saved;
    }
    this.batteries = history;
    await this.writeJson(BATTERY_FILE, history);
    // The new changes, with how long the old battery lasted (null: not known).
    return replaced.map(({ id }) => ({ id, followedDays: added.saved[id]?.at(-1)?.followedDays ?? null }));
  }

  /** The latest battery change per node, see batteryHistory.js. */
  async batteryChanges() {
    return latestReplacements(await this.batteryReplacements());
  }

  /** Points a day that each battery falls, where it can be told, see batteryHistory.js. */
  async batteryFalls() {
    return falls(await this.batteryHistory());
  }

  /** Days left for the nodes where it can be told, see batteryHistory.js. */
  async batteryForecasts() {
    return forecasts(await this.batteryHistory());
  }

  async prune(now = Date.now()) {
    const old = (await this.list()).filter((t) => t < now - this.retentionMs);
    await Promise.all(old.flatMap((t) => [fs.rm(this.file(t), { force: true }), fs.rm(this.plainFile(t), { force: true })]));
    if (this.times) this.times = this.times.filter((t) => !old.includes(t));
    if (old.length) this.revision += 1;
    old.forEach((t) => {
      this.recent.delete(t);
      this.points.delete(t);
      this.states.delete(t);
    });
    return old.length;
  }

}

module.exports = StorageManager;
