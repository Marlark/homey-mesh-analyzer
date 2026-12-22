'use strict';

const { routeOf } = require('./healReport');

const MIN = 60 * 1000;
const WATCH_MS = 30 * MIN; // how long the node is followed after the user starts
const GIVE_UP_MS = 3 * 60 * MIN; // a node that is not seen again in this time ends the guide
const MAX_AGE_MS = 24 * 60 * MIN; // a finished guide is forgotten after this long

/**
 * The guide for moving a node. The user starts it before the move. The app
 * notes the route of the node, and 30 minutes later (at the first scan after
 * that) compares it with the route then. It sends nothing to the radio.
 *
 * state: null, {nodeId, startedAt, before, status: 'watching'}
 *        or {…, status: 'done'|'not_seen'|'gone', finishedAt, after, silent}
 */

/** @returns {object|null} The new state, or null when the node is not in the scan */
function startGuide(latest, nodeId, now) {
  const node = latest && Array.isArray(latest.nodes) ? latest.nodes.find((n) => n.id === nodeId) : null;
  if (!node || node.role === 'coordinator' || typeof nodeId !== 'string') return null;
  return {
    nodeId, startedAt: now, before: routeOf(latest, nodeId), status: 'watching',
  };
}

/**
 * Looks at the state after a scan. A node that was heard after the guide started
 * and that the scan does not call silent ends the guide as done, once 30 minutes
 * have passed. A node that is not heard within 3 hours ends it as not seen, and
 * a node that left the scan ends it as gone.
 */
function checkGuide(state, latest, now) {
  if (!state || state.status !== 'watching' || !latest) return state;
  const node = (latest.nodes || []).find((n) => n.id === state.nodeId);
  if (!node) return { ...state, status: 'gone', finishedAt: now };
  const age = now - state.startedAt;
  if (age < WATCH_MS) return state;
  const silent = (latest.anomalies || []).some((a) => a.type === 'silent_node' && a.nodeId === state.nodeId && !a.ignored);
  const heard = typeof node.lastSeen === 'number' && node.lastSeen >= state.startedAt && !node.unreachable;
  if (!heard || silent) {
    return age >= GIVE_UP_MS ? { ...state, status: 'not_seen', finishedAt: now, silent } : state;
  }
  return {
    ...state, status: 'done', finishedAt: now, after: routeOf(latest, state.nodeId), silent: false,
  };
}

/** What the page shows. A finished guide is dropped after a day. */
function guideView(state, now) {
  if (!state) return null;
  if (state.status !== 'watching' && now - state.finishedAt > MAX_AGE_MS) return null;
  const view = {
    nodeId: state.nodeId,
    status: state.status,
    startedAt: state.startedAt,
    before: state.before,
    after: state.after ?? null,
    readyAt: state.startedAt + WATCH_MS,
  };
  if (state.finishedAt) view.finishedAt = state.finishedAt;
  if (state.status === 'done') {
    const [a, b] = [state.before, state.after];
    view.changed = Boolean(a && b && a.parentId !== b.parentId);
    view.hopsChange = a && b && a.hops !== null && b.hops !== null ? b.hops - a.hops : null;
  }
  return view;
}

module.exports = {
  startGuide, checkGuide, guideView, WATCH_MS, GIVE_UP_MS,
};
