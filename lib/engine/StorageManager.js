'use strict';

const fs = require('fs/promises');
const path = require('path');
const {
  compact, nodeHistory, routeStability, nodeSends, timeline, silenceStarts, modelStats,
} = require('../history');
const { addPoint } = require('../latency');
const { addHeal } = require('../healReport');
const { cleanPlan } = require('../floorPlan');
const {
  recordLevels, forecasts, falls, addReplacements, latestReplacements,
} = require('../batteryHistory');

// Kept much longer than the scans, so it has its own file.
const BATTERY_FILE = 'battery-history.json';
const REPLACED_FILE = 'battery-replaced.json';
const LATENCY_FILE = 'latency.json';
const HEALS_FILE = 'heals.json';
const FLOORPLAN_FILE = 'floorplan.json';
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const FILE_PATTERN = /^snapshot-(\d+)\.json$/;

/** Stores one JSON file per snapshot and removes files older than 7 days. */
class StorageManager {

  constructor({ dir = '/userdata', retentionMs = RETENTION_MS, log = () => {} } = {}) {
    this.dir = dir;
    this.retentionMs = retentionMs;
    this.log = log;
    this.points = new Map(); // timestamp -> metrics, so a file is read once
    this.states = new Map(); // timestamp -> what the node history needs
    this.batteries = null; // node id -> battery levels, read on first use
    this.replacements = null; // node id -> battery changes, read on first use
    this.latencies = null; // node id -> [time, ms|null], read on first use
  }

  file(timestamp) {
    return path.join(this.dir, `snapshot-${timestamp}.json`);
  }

  /** @returns {Promise<number[]>} Stored timestamps, oldest first */
  async list() {
    let names = [];
    try {
      names = await fs.readdir(this.dir);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    return names
      .map((name) => FILE_PATTERN.exec(name))
      .filter(Boolean)
      .map((match) => Number(match[1]))
      .sort((a, b) => a - b);
  }

  /** @param {import('../types').MeshSnapshot} snapshot */
  async save(snapshot) {
    await fs.mkdir(this.dir, { recursive: true });
    const target = this.file(snapshot.timestamp);
    // Write and rename, so a restart never leaves a half written snapshot.
    await fs.writeFile(`${target}.tmp`, JSON.stringify(snapshot));
    await fs.rename(`${target}.tmp`, target);
    this.remember(snapshot);
  }

  /** @returns {Promise<import('../types').MeshSnapshot|null>} */
  async load(timestamp) {
    try {
      return JSON.parse(await fs.readFile(this.file(timestamp), 'utf8'));
    } catch (err) {
      this.log(`Could not read snapshot ${timestamp}:`, err.message);
      return null;
    }
  }

  async loadLatest(count = 1) {
    const timestamps = (await this.list()).slice(-count);
    const snapshots = await Promise.all(timestamps.map((t) => this.load(t)));
    return snapshots.filter(Boolean);
  }

  remember(snapshot) {
    const { timestamp, metrics } = snapshot;
    this.states.set(timestamp, compact(snapshot));
    this.points.set(timestamp, {
      timestamp,
      score: metrics?.score ?? null,
      anomalies: metrics?.anomalies ?? null,
    });
  }

  /** Reads the files from a time on that are not in memory yet. */
  async cache(since = 0) {
    const timestamps = (await this.list()).filter((t) => t >= since);
    for (const timestamp of timestamps.filter((t) => !this.points.has(t))) {
      const snapshot = await this.load(timestamp);
      if (snapshot) this.remember(snapshot);
    }
    return timestamps;
  }

  async allStates() {
    const timestamps = await this.cache();
    return timestamps.map((t) => this.states.get(t)).filter(Boolean);
  }

  /** Silent periods, route changes and sends of one node, see history.js. */
  async nodeHistory(id) {
    const states = await this.allStates();
    return { ...nodeHistory(states, id), sends: nodeSends(states, id) };
  }

  /** New problems and failed sends per hour, see history.js. */
  async timeline(ignored) {
    return timeline(await this.allStates(), ignored);
  }

  /** Silence and failed sends per model, see history.js. */
  async modelStats(models, ignored) {
    return modelStats(await this.allStates(), models, ignored);
  }

  /** When nodes became silent, see history.js. */
  async silenceStarts(ignored) {
    return silenceStarts(await this.allStates(), ignored);
  }

  /** How often each node has changed route, see history.js. */
  async routeStability() {
    return routeStability(await this.allStates());
  }

  /** Health of each stored snapshot from a time on, oldest first. */
  async series(since) {
    const timestamps = await this.cache(since);
    return timestamps.map((t) => this.points.get(t)).filter(Boolean);
  }

  async batteryHistory() {
    if (this.batteries) return this.batteries;
    try {
      this.batteries = JSON.parse(await fs.readFile(path.join(this.dir, BATTERY_FILE), 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') this.log('Could not read the battery history:', err.message);
      this.batteries = {};
    }
    return this.batteries;
  }

  async batteryReplacements() {
    if (this.replacements) return this.replacements;
    try {
      this.replacements = JSON.parse(await fs.readFile(path.join(this.dir, REPLACED_FILE), 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') this.log('Could not read the battery changes:', err.message);
      this.replacements = {};
    }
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

  async recordHeal(entry) {
    await this.writeJson(HEALS_FILE, addHeal(await this.heals(), entry));
  }

  /** The measured answer times, node id -> [[time, ms or null]]. */
  async latency() {
    if (this.latencies) return this.latencies;
    try {
      this.latencies = JSON.parse(await fs.readFile(path.join(this.dir, LATENCY_FILE), 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') this.log('Could not read the answer times:', err.message);
      this.latencies = {};
    }
    return this.latencies;
  }

  /** @param {number|null} ms Null: the node did not answer */
  async recordLatency(id, at, ms) {
    const next = { ...(await this.latency()), [id]: addPoint((await this.latency())[id], at, ms) };
    await this.writeJson(LATENCY_FILE, next);
    this.latencies = next;
  }

  /** Forgets the series of nodes that are not measured any more. */
  async keepLatency(ids) {
    const current = await this.latency();
    const kept = Object.fromEntries(Object.entries(current).filter(([id]) => ids.includes(id)));
    if (Object.keys(kept).length === Object.keys(current).length) return;
    await this.writeJson(LATENCY_FILE, kept);
    this.latencies = kept;
  }

  async writeJson(name, value) {
    await fs.mkdir(this.dir, { recursive: true });
    const target = path.join(this.dir, name);
    await fs.writeFile(`${target}.tmp`, JSON.stringify(value));
    await fs.rename(`${target}.tmp`, target);
  }

  /** @param {import('../types').MeshSnapshot} snapshot */
  async recordBatteries(snapshot) {
    const { history, changed, replaced } = recordLevels(await this.batteryHistory(), snapshot);
    if (!changed) return;
    // The changes are saved first, so a failure never loses a replacement.
    const added = addReplacements(await this.batteryReplacements(), replaced);
    if (added.changed) {
      await this.writeJson(REPLACED_FILE, added.saved);
      this.replacements = added.saved;
    }
    this.batteries = history;
    await this.writeJson(BATTERY_FILE, history);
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
    await Promise.all(old.map((t) => fs.rm(this.file(t), { force: true })));
    old.forEach((t) => {
      this.points.delete(t);
      this.states.delete(t);
    });
    return old.length;
  }

}

module.exports = StorageManager;
