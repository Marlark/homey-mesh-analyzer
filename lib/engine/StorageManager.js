'use strict';

const fs = require('fs/promises');
const path = require('path');

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const FILE_PATTERN = /^snapshot-(\d+)\.json$/;

/** Stores one JSON file per snapshot and removes files older than 7 days. */
class StorageManager {

  constructor({ dir = '/userdata', retentionMs = RETENTION_MS, log = () => {} } = {}) {
    this.dir = dir;
    this.retentionMs = retentionMs;
    this.log = log;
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

  async prune(now = Date.now()) {
    const old = (await this.list()).filter((t) => t < now - this.retentionMs);
    await Promise.all(old.map((t) => fs.rm(this.file(t), { force: true })));
    return old.length;
  }

}

module.exports = StorageManager;
