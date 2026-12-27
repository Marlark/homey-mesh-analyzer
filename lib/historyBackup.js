'use strict';

/**
 * The history that is kept longer than the scans, as parts that can be saved in
 * a file and read back. Everything from a file is checked, and it is merged with
 * what is there: what this Homey already has wins.
 */

const longHealth = require('./longHealth');

const APP_ID = 'io.github.marlark.mesh.analyzer';
const DAY = 24 * 60 * 60 * 1000;
const BATTERY_KEEP_MS = 180 * DAY;
const PARTS = ['health', 'batteries', 'replaced', 'latency', 'heals', 'marks'];
const MAX_NODES = 500;
const MAX_POINTS = 2500;
const MAX_ID = 100;
// A battery that rose more than this at the join is another battery.
const SAME_BATTERY_RISE = 10;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const between = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;

/**
 * A Z-Wave node number can belong to another device on a new Homey, so its data
 * is only taken when the number still is the same device.
 *
 * @param {Object<string, string>} then Node id -> device id when the file was made
 * @param {Object<string, string>} now The same for the latest scan
 */
function sameNode(id, then, now) {
  if (typeof id !== 'string' || id.length > MAX_ID) return false;
  if (!id.startsWith('zwave:')) return true;
  return Boolean(now[id]) && then?.[id] === now[id];
}

/** The entries of a map of node id -> list, with only the valid rows. */
function lists(value, keep, valid) {
  if (!isObject(value)) return [];
  return Object.entries(value)
    .filter(([id, list]) => keep(id) && Array.isArray(list))
    .slice(0, MAX_NODES)
    .map(([id, list]) => [id, list.filter(valid).slice(-MAX_POINTS)])
    .filter(([, list]) => list.length > 0);
}

function mergeHealth(current, value, now) {
  const hours = new Set(current.map((p) => p[0]));
  const added = longHealth.clean(value).slice(-MAX_POINTS).filter(([hour, sum, count, lowest]) => (
    between(hour, now - longHealth.RETENTION_MS, now) && !hours.has(hour)
    && between(count, 1, 1000) && between(sum / count, 0, 100) && between(lowest, 0, 100)
  ));
  return [...current, ...added].sort((a, b) => a[0] - b[0]);
}

function mergeBatteries(current, value, keep, now) {
  const valid = (p) => Array.isArray(p) && p.length === 2 && between(p[0], now - BATTERY_KEEP_MS, now) && between(p[1], 0, 100);
  const next = { ...current };
  for (const [id, list] of lists(value, keep, valid)) {
    const own = next[id];
    const sorted = list.sort((a, b) => a[0] - b[0]);
    if (!own?.length) {
      next[id] = sorted;
      continue;
    }
    const older = sorted.filter(([at]) => at < own[0][0]);
    if (older.length && own[0][1] - older.at(-1)[1] <= SAME_BATTERY_RISE) next[id] = [...older, ...own];
  }
  return next;
}

/** Joins rows by their time, newest last, at most `max` per node. */
function mergeByTime(current, value, keep, valid, time, max) {
  const next = { ...current };
  for (const [id, list] of lists(value, keep, valid)) {
    const rows = new Map(list.map((row) => [time(row), row]));
    for (const row of next[id] || []) rows.set(time(row), row);
    next[id] = [...rows.values()].sort((a, b) => time(a) - time(b)).slice(-max);
  }
  return next;
}

// Only the known fields of a row from a file are kept.
const plain = (value) => (isObject(value) ? Object.fromEntries(Object.entries(value).map(([id, list]) => [id, Array.isArray(list)
  ? list.map((r) => (isObject(r) ? { at: r.at, followedDays: r.followedDays, whole: r.whole === true } : r))
  : list])) : value);

const mergeReplaced = (current, value, keep, now) => mergeByTime(current, plain(value), keep, (r) => (
  isObject(r) && between(r.at, 0, now) && (r.followedDays === null || between(r.followedDays, 0, 100000))
), (r) => r.at, 5);

const mergeLatency = (current, value, keep, now) => mergeByTime(current, value, keep, (p) => (
  Array.isArray(p) && p.length === 2 && between(p[0], 0, now) && (p[1] === null || between(p[1], 0, 600000))
), (p) => p[0], 200);

const ROUTE = (r) => (isObject(r) && typeof r.parentName === 'string'
  ? { parentId: String(r.parentId).slice(0, MAX_ID), parentName: r.parentName.slice(0, MAX_ID), hops: between(r.hops, 0, 100) ? r.hops : null }
  : null);

function mergeHeals(current, value, keep, now) {
  const added = (Array.isArray(value) ? value : []).filter((h) => (
    isObject(h) && keep(h.nodeId) && between(h.startedAt, 0, now) && between(h.at, 0, now)
  )).slice(0, 20).map((h) => ({
    nodeId: h.nodeId,
    name: String(h.name).slice(0, MAX_ID),
    startedAt: h.startedAt,
    at: h.at,
    result: String(h.result).slice(0, 20),
    before: ROUTE(h.before),
    after: ROUTE(h.after),
  }));
  const rows = new Map([...added, ...current].map((h) => [`${h.nodeId}|${h.at}`, h]));
  return [...rows.values()].sort((a, b) => b.at - a.at).slice(0, 20);
}

module.exports = {
  APP_ID, PARTS, sameNode, mergeHealth, mergeBatteries, mergeReplaced, mergeLatency, mergeHeals,
};
