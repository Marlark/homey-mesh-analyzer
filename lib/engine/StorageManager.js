'use strict';

const fs = require('fs/promises');
const path = require('path');
const { compact, nodeHistory } = require('../history');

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

  /** Silent periods and route changes of one node, see history.js. */
  async nodeHistory(id) {
    const timestamps = await this.cache();
    return nodeHistory(timestamps.map((t) => this.states.get(t)).filter(Boolean), id);
  }

  /** Health of each stored snapshot from a time on, oldest first. */
  async series(since) {
    const timestamps = await this.cache(since);
    return timestamps.map((t) => this.points.get(t)).filter(Boolean);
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
