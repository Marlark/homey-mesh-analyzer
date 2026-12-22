const HOUR = 60 * 60 * 1000;

/**
 * The silence level of a node. Only Zigbee keeps the time of the last report up
 * to date. For Z-Wave and Matter the app knows only when a value last changed,
 * which can be old on a node that is fine. Those nodes get no ring.
 */
export function silenceOf(node, now) {
  return node.protocol === 'zigbee' ? silenceLevel(node.lastSeen, now) : 0;
}

/**
 * How long a node has been quiet, in four steps for the ring in the graph:
 * 0 under 1 hour or unknown, 1 under 6 hours, 2 under 24 hours, 3 24 hours or more.
 * "now" is the time of the scan that is shown, so a replay of the history is right.
 *
 * @param {number|null|undefined} lastSeen Time of the last report, in milliseconds
 * @param {number} now
 * @returns {0|1|2|3}
 */
export function silenceLevel(lastSeen, now) {
  if (typeof lastSeen !== 'number' || typeof now !== 'number') return 0;
  const age = now - lastSeen;
  if (age < HOUR) return 0;
  if (age < 6 * HOUR) return 1;
  if (age < 24 * HOUR) return 2;
  return 3;
}
