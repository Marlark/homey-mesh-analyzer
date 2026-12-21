'use strict';

const DAY = 24 * 60 * 60 * 1000;
const KEEP_MS = 180 * DAY;
// A rise larger than this is a new or charged battery. Smaller rises are noise.
const REPLACED_RISE = 10;
// Less than this says too little about how fast the level falls.
const MIN_SPAN_MS = 14 * DAY;
const MIN_FALL = 5;

/**
 * Adds the battery levels of a scan, at most one per node and day. A node that
 * is silent is left out, since Homey then only holds its old level.
 *
 * @param {Object<string, [number, number][]>} history Node id -> [time, level]
 * @param {import('./types').MeshSnapshot} snapshot
 * @returns {{history: object, changed: boolean}}
 */
function recordLevels(history, { timestamp, nodes = [], anomalies = [] }) {
  const silent = new Set(anomalies.filter((a) => a.type === 'silent_node').map((a) => a.nodeId));
  const next = { ...history };
  let changed = false;
  for (const { id, battery, unreachable } of nodes) {
    const level = battery?.level;
    if (typeof level !== 'number' || unreachable || silent.has(id)) continue;
    let series = next[id] || [];
    const last = series.at(-1);
    if (last && level - last[1] > REPLACED_RISE) series = [];
    const previous = series.at(-1);
    const sameDay = previous && Math.floor(previous[0] / DAY) === Math.floor(timestamp / DAY);
    if (sameDay && previous[1] === level) continue;
    next[id] = [...(sameDay ? series.slice(0, -1) : series), [timestamp, level]];
    changed = true;
  }
  for (const [id, series] of Object.entries(next)) {
    const kept = series.filter(([at]) => at >= timestamp - KEEP_MS);
    if (kept.length === series.length) continue;
    if (kept.length) next[id] = kept;
    else delete next[id];
    changed = true;
  }
  return { history: next, changed };
}

/**
 * Days until the battery is empty, from a straight line through the levels.
 * Null while the level has not fallen enough for long enough.
 */
function daysLeft(series = []) {
  if (series.length < 2) return null;
  const first = series[0][0];
  const span = series.at(-1)[0] - first;
  if (span < MIN_SPAN_MS) return null;
  const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const x = series.map(([at]) => (at - first) / DAY);
  const y = series.map(([, level]) => level);
  const [mx, my] = [mean(x), mean(y)];
  const spread = x.reduce((sum, v) => sum + (v - mx) ** 2, 0);
  const perDay = -x.reduce((sum, v, i) => sum + (v - mx) * (y[i] - my), 0) / spread;
  if (!(perDay * (span / DAY) >= MIN_FALL)) return null;
  return Math.round(series.at(-1)[1] / perDay);
}

/** @returns {Object<string, number>} Node id -> days left, only where known */
function forecasts(history) {
  return Object.fromEntries(Object.entries(history)
    .map(([id, series]) => [id, daysLeft(series)])
    .filter(([, days]) => days !== null));
}

module.exports = { recordLevels, daysLeft, forecasts };
