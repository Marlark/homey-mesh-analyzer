'use strict';

const DAY = 24 * 60 * 60 * 1000;
const KEEP_MS = 7 * DAY;
const MAX_POINTS = 200;
/** At most this many nodes are measured. Each costs one radio command an hour. */
const MAX_NODES = 3;
const ID = /^zwave:\d+$/;

/** Is this the id of a Z-Wave node? Only those are measured. */
const isMeasurable = (id) => typeof id === 'string' && id.length <= 20 && ID.test(id);

/**
 * Adds one measurement to the series of a node, newest last. Older than a week,
 * or more than 200, are dropped.
 *
 * @param {[number, number|null][]} series [time, milliseconds], null: no answer
 * @returns {[number, number|null][]}
 */
function addPoint(series = [], at, ms) {
  const value = Number.isFinite(ms) ? Math.round(ms) : null;
  return [...series, [at, value]].filter(([time]) => time >= at - KEEP_MS).slice(-MAX_POINTS);
}

module.exports = {
  addPoint, isMeasurable, MAX_NODES, KEEP_MS,
};
