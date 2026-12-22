'use strict';

const MAX_HEALS = 20;
const MAX_HOPS = 30;

/**
 * Where the route of one node goes now: the parent, and how many hops it is to
 * the controller. Only routes that the radio reports are used. Null where the
 * node, or its route, is not known.
 * @param {{nodes?: object[], edges?: object[]}|null} snapshot
 * @param {string} nodeId
 * @returns {{parentId: string, parentName: string, hops: number|null}|null}
 */
function routeOf(snapshot, nodeId) {
  if (!snapshot || !Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.edges)) return null;
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  if (!nodes.has(nodeId)) return null;
  const parents = new Map(snapshot.edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  const parentId = parents.get(nodeId);
  if (!parentId) return null;
  // Count the hops. An old route can form a loop, and a parent can be gone from the list.
  let hops = 0;
  let at = nodeId;
  const seen = new Set([nodeId]);
  let complete = false;
  while (hops < MAX_HOPS) {
    const next = parents.get(at);
    if (!next || seen.has(next)) break;
    hops += 1;
    seen.add(next);
    const node = nodes.get(next);
    if (node && node.role === 'coordinator') { complete = true; break; }
    at = next;
  }
  return { parentId, parentName: nodes.get(parentId)?.name ?? parentId, hops: complete ? hops : null };
}

/** @returns {boolean} true when the parent is another one. Unknown routes count as not changed. */
function routeChanged(before, after) {
  return Boolean(before && after && before.parentId !== after.parentId);
}

const valid = (route) => route && typeof route.parentId === 'string'
  && typeof route.parentName === 'string' && (route.hops === null || Number.isInteger(route.hops));

/**
 * Adds one finished heal to the saved list, newest first, at most 20.
 * @returns {object[]}
 */
function addHeal(list, entry) {
  const clean = {
    nodeId: String(entry.nodeId).slice(0, 100),
    name: String(entry.name ?? entry.nodeId).slice(0, 100),
    startedAt: Number(entry.startedAt),
    at: Number(entry.at),
    result: String(entry.result).slice(0, 20),
    before: valid(entry.before) ? entry.before : null,
    after: valid(entry.after) ? entry.after : null,
  };
  if (!Number.isFinite(clean.startedAt) || !Number.isFinite(clean.at)) return list;
  return [clean, ...(Array.isArray(list) ? list : [])].slice(0, MAX_HEALS);
}

/**
 * The saved heals with the answer time before and after, where the node is one
 * that the user follows. Before: the last measurement that answered before the
 * heal. After: the first measurement that answered after it. Nothing is
 * measured for this, so the values may be missing.
 * @param {object[]} heals
 * @param {Record<string, [number, number|null][]>} series
 */
function healReport(heals, series = {}) {
  return (Array.isArray(heals) ? heals : []).map((heal) => {
    const points = Array.isArray(series[heal.nodeId]) ? series[heal.nodeId] : [];
    const answered = points.filter(([, ms]) => typeof ms === 'number');
    const before = answered.filter(([at]) => at <= heal.startedAt).at(-1);
    const after = answered.find(([at]) => at >= heal.at);
    return {
      ...heal,
      changed: routeChanged(heal.before, heal.after),
      latency: { before: before ? before[1] : null, after: after ? after[1] : null },
    };
  });
}

module.exports = {
  routeOf, routeChanged, addHeal, healReport, MAX_HEALS,
};
