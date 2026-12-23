'use strict';

const HOUR = 60 * 60 * 1000;
const RETENTION_MS = 90 * 24 * HOUR;

/**
 * The health of the mesh, one point per hour, for 90 days. A point is
 * [hour, sum of the scores, number of scans, lowest score]. The scans themselves
 * are kept only 7 days, so this is how a slow change over months can be seen.
 */

/**
 * Adds one score. A score without a number changes nothing. Points older than 90 days are dropped.
 * @param {number[][]} list Oldest first
 * @returns {number[][]} A new list
 */
function addScore(list, at, score) {
  if (!Number.isFinite(at) || !Number.isFinite(score)) return list;
  const hour = Math.floor(at / HOUR) * HOUR;
  const next = list.filter((p) => p[0] > at - RETENTION_MS);
  const found = next.findIndex((p) => p[0] === hour);
  if (found >= 0) {
    const [, sum, count, lowest] = next[found];
    next[found] = [hour, sum + score, count + 1, Math.min(lowest, score)];
  } else {
    next.push([hour, score, 1, score]);
    next.sort((a, b) => a[0] - b[0]);
  }
  return next;
}

/** The points as [hour, average, lowest], the average with one decimal. */
function view(list) {
  return list.map(([hour, sum, count, lowest]) => [hour, Math.round((sum / count) * 10) / 10, lowest]);
}

/** Reads a saved list. Anything that is not a list of such points gives an empty list. */
function clean(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((p) => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite) && p[2] > 0);
}

module.exports = {
  addScore, view, clean, RETENTION_MS,
};
