'use strict';

const NAMES_SHOWN = 3;
// The order in which the problems are told: the ones that cost most health first.
const ORDER = ['overloaded_router', 'silent_node', 'route_flapping', 'tx_failure', 'low_battery'];

/**
 * One sentence about the mesh for a flow, for example "Health is 87. Two nodes
 * are silent: Hall and Garage." Ignored nodes are left out, as in the health.
 *
 * @param {object} snapshot MeshSnapshot
 * @param {(key: string, tokens?: object) => string} tr The translator of the app, keys under "summary."
 * @returns {string}
 */
function summarize(snapshot, tr) {
  const score = snapshot?.metrics?.score;
  const parts = [typeof score === 'number' ? tr('summary.score', { score }) : tr('summary.noScore')];

  const anomalies = (snapshot?.anomalies || []).filter((a) => !a.ignored);
  for (const type of ORDER) {
    const names = [...new Set(anomalies.filter((a) => a.type === type).map((a) => a.nodeName))];
    if (names.length === 0) continue;
    parts.push(tr(`summary.${type}.${names.length === 1 ? 'one' : 'many'}`, {
      count: names.length, list: listOf(names, tr),
    }));
  }
  if (parts.length === 1 && typeof score === 'number') parts.push(tr('summary.clean'));
  return parts.join(' ');
}

/** "Hall", "Hall and Garage", "Hall, Garage, Kitchen and 2 more". */
function listOf(names, tr) {
  const shown = names.slice(0, NAMES_SHOWN);
  if (names.length > NAMES_SHOWN) return `${shown.join(', ')} ${tr('summary.more', { count: names.length - NAMES_SHOWN })}`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} ${tr('summary.and')} ${shown.at(-1)}`;
}

module.exports = { summarize };
