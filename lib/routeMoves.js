'use strict';

const { routeOf } = require('./healReport');

const COOLDOWN_MS = 60 * 60 * 1000; // a node is told at most once per hour
const MAX_KEPT = 200;

/**
 * The nodes that talk through another parent than in the scan before. Only a
 * route that the radio reports in both scans counts. A node that was healed in
 * the new scan is left out, since a heal changes routes on purpose.
 *
 * @param {object|null} before The scan before
 * @param {object} after The new scan
 * @returns {{nodeId: string, name: string, zone: string, from: string, to: string}[]}
 */
function routeMoves(before, after) {
  if (!before || !after) return [];
  const healed = new Set(after.healed || []);
  const moves = [];
  for (const node of after.nodes) {
    if (node.role === 'coordinator' || healed.has(node.id)) continue;
    const was = routeOf(before, node.id);
    const now = routeOf(after, node.id);
    if (!was || !now || was.parentId === now.parentId) continue;
    moves.push({
      nodeId: node.id, name: node.name, zone: node.zone || '', from: was.parentName, to: now.parentName,
    });
  }
  return moves;
}

/**
 * Which moves may start a flow now. The same node is not told again within an hour,
 * and nothing is told for an ignored node.
 *
 * @param {object[]} moves
 * @param {Record<string, number>} told Node id -> time of the latest card
 * @param {{now: number, ignored: string[]}} options
 * @returns {{send: object[], told: Record<string, number>}}
 */
function allowMoves(moves, told, { now, ignored }) {
  const send = moves.filter((m) => !ignored.includes(m.nodeId) && !(told[m.nodeId] > now - COOLDOWN_MS));
  const next = { ...told };
  for (const m of send) next[m.nodeId] = now;
  const kept = Object.entries(next)
    .filter(([, at]) => at > now - COOLDOWN_MS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_KEPT);
  return { send, told: Object.fromEntries(kept) };
}

module.exports = { routeMoves, allowMoves, COOLDOWN_MS };
