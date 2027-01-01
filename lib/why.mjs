/**
 * Why a problem is told, and what ends it, with the limits that apply to the
 * node (nr 159). The same rules as in engine/AnomalyDetector.js.
 *
 * @returns {{why: [string, object], off: [string, object]}} keys under ui.why and their tokens
 */

// The same as the detector, for a value that the settings do not hold.
export const LIMITS = {
  maxChildren: 12, flapWindow: 8, flapChanges: 2, silentHours: 24, silentHoursSleepy: 72, minTx: 20, txErrorPercent: 50, batteryPercent: 20,
};
// A low battery ends first when the level is this much above the limit.
export const BATTERY_MARGIN = 5;

/** The hours without a report after which this node is silent. */
export function silentLimit(node, config = {}) {
  const own = config.silentHoursByNode?.[node.id];
  const limit = own ?? (node.sleepy ? config.silentHoursSleepy ?? LIMITS.silentHoursSleepy : config.silentHours ?? LIMITS.silentHours);
  // An important node gets half the time, if it has no time of its own.
  return own === undefined && config.important?.includes(node.id) ? Math.max(1, Math.ceil(limit / 2)) : limit;
}

export default function why({ type, details }, node, config = {}) {
  const limit = (name) => config?.[name] ?? LIMITS[name];
  if (type === 'overloaded_router') {
    const max = limit('maxChildren');
    return { why: ['children', { children: details.children, max }], off: ['childrenOff', { max }] };
  }
  if (type === 'route_flapping') {
    const tokens = { changes: details.changes, min: limit('flapChanges'), scans: LIMITS.flapWindow };
    return { why: ['flapping', tokens], off: ['flappingOff', tokens] };
  }
  if (type === 'tx_failure') {
    const percent = limit('txErrorPercent');
    return {
      why: ['sends', { share: Math.round((100 * details.failed) / details.sent), percent }],
      off: ['sendsOff', { percent, min: LIMITS.minTx }],
    };
  }
  if (type === 'low_battery') {
    if (details.alarm || details.level === null) return { why: ['batteryAlarm', {}], off: ['batteryAlarmOff', {}] };
    const percent = limit('batteryPercent');
    return { why: ['battery', { level: details.level, percent }], off: ['batteryOff', { percent: percent + BATTERY_MARGIN }] };
  }
  if (details.reason === 'no_ack') return { why: ['noAnswer', {}], off: ['noAnswerOff', {}] };
  const planned = Boolean(config?.plannedSilence?.[node.id] || config?.plannedPeriods?.[node.id]);
  return {
    why: [planned ? 'notSeenPlanned' : 'notSeen', { hours: silentLimit(node, config ?? {}) }],
    off: ['notSeenOff', {}],
  };
}
