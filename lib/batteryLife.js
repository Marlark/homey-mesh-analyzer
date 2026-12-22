'use strict';

const MIN_LIFETIME_DAYS = 14; // a "lifetime" shorter than this is more likely a false change
const MIN_NODES_TO_COMPARE = 3;
const FAST_FACTOR = 3;
const MIN_EXTRA_PER_DAY = 0.2; // percentage points per day above the normal

const modelKey = (node) => (node.model ? `${node.manufacturer || ''}|${node.model}` : null);

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * How long the batteries have lasted per model, from the changes that the app
 * saw. Only a change that has an earlier change before it tells the lifetime
 * (the days between the two). A node without a model is left out, as is a
 * lifetime shorter than 14 days.
 *
 * @param {Object<string, {at: number, followedDays: number|null, whole: boolean}[]>} saved
 * @param {object[]} nodes Nodes of the latest scan
 * @returns {{manufacturer: string|null, model: string, batteries: number, nodes: number,
 *            averageDays: number, shortestDays: number, longestDays: number}[]} The shortest average first
 */
function batteryLifetimes(saved, nodes) {
  const byModel = new Map();
  for (const node of nodes || []) {
    const key = modelKey(node);
    const list = saved && Array.isArray(saved[node.id]) ? saved[node.id] : [];
    if (!key || node.role === 'coordinator') continue;
    const days = list
      .filter((entry) => entry && entry.whole && Number.isFinite(entry.followedDays) && entry.followedDays >= MIN_LIFETIME_DAYS)
      .map((entry) => entry.followedDays);
    if (days.length === 0) continue;
    const group = byModel.get(key) || {
      manufacturer: node.manufacturer ?? null, model: node.model, days: [], nodes: 0,
    };
    group.days.push(...days);
    group.nodes += 1;
    byModel.set(key, group);
  }
  return [...byModel.values()]
    .map((g) => ({
      manufacturer: g.manufacturer,
      model: g.model,
      batteries: g.days.length,
      nodes: g.nodes,
      averageDays: Math.round(g.days.reduce((s, d) => s + d, 0) / g.days.length),
      shortestDays: Math.min(...g.days),
      longestDays: Math.max(...g.days),
    }))
    .sort((a, b) => a.averageDays - b.averageDays || a.model.localeCompare(b.model));
}

/**
 * Nodes whose battery level falls much faster than that of other nodes of the
 * same model: at least 3 times the middle value of the model, and at least 0.2
 * points a day more. A model needs 3 nodes with a known fall to be compared.
 * It only says that the fall is faster. A sensor that reports often, a weak
 * signal or an old battery can all be the cause.
 *
 * @param {object[]} nodes Nodes of the latest scan
 * @param {Object<string, number>} falls Node id -> points per day, see fallPerDay in batteryHistory.js
 * @param {string[]} [ignored]
 */
function fastDrains(nodes, falls, ignored = []) {
  const skip = new Set(ignored);
  const groups = new Map();
  for (const node of nodes || []) {
    const key = modelKey(node);
    const rate = falls ? falls[node.id] : undefined;
    if (!key || node.role === 'coordinator' || !node.battery || !(rate > 0)) continue;
    const group = groups.get(key) || [];
    group.push({ node, rate });
    groups.set(key, group);
  }
  const found = [];
  for (const group of groups.values()) {
    if (group.length < MIN_NODES_TO_COMPARE) continue;
    const normal = median(group.map((g) => g.rate));
    for (const { node, rate } of group) {
      if (skip.has(node.id) || rate < normal * FAST_FACTOR || rate - normal < MIN_EXTRA_PER_DAY) continue;
      found.push({
        id: node.id,
        name: node.name,
        model: node.model,
        perDay: Math.round(rate * 10) / 10,
        normalPerDay: Math.round(normal * 10) / 10,
        times: Math.round((rate / normal) * 10) / 10,
      });
    }
  }
  return found.sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
}

module.exports = { batteryLifetimes, fastDrains };
