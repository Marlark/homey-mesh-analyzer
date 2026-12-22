'use strict';

const MAX_FLOWS = 30;
const MAX_DEPTH = 12;
const MAX_NAME = 80;

/** True when anything inside value is the id, or a Homey uri that ends with it. */
function mentions(value, deviceId, depth = 0) {
  if (depth > MAX_DEPTH || value === null || value === undefined) return false;
  if (typeof value === 'string') return value === deviceId || value === `homey:device:${deviceId}`;
  if (Array.isArray(value)) return value.some((item) => mentions(item, deviceId, depth + 1));
  if (typeof value === 'object') return Object.values(value).some((item) => mentions(item, deviceId, depth + 1));
  return false;
}

/**
 * The flows that use one device, in any card: a trigger, a condition or an
 * action. Both normal flows and advanced flows. Only the name, whether it is on
 * and the kind are given on. Nothing else of a flow leaves this function.
 *
 * @param {Record<string, object>|object[]|null|undefined} flows Normal flows
 * @param {Record<string, object>|object[]|null|undefined} advanced Advanced flows
 * @param {string|null} deviceId The Homey device id of the node
 * @returns {{name: string, enabled: boolean, kind: 'flow'|'advanced'}[]} Flows that are on first, then by name
 */
function flowsUsing(flows, advanced, deviceId) {
  if (typeof deviceId !== 'string' || !deviceId) return [];
  const list = (source) => (Array.isArray(source) ? source : Object.values(source || {}));
  const pick = (source, kind) => list(source)
    .filter((flow) => flow && typeof flow === 'object' && mentions(flow, deviceId))
    .map((flow) => ({
      name: typeof flow.name === 'string' && flow.name ? flow.name.slice(0, MAX_NAME) : '?',
      enabled: flow.enabled !== false,
      kind,
    }));
  return [...pick(flows, 'flow'), ...pick(advanced, 'advanced')]
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name))
    .slice(0, MAX_FLOWS);
}

module.exports = { flowsUsing, MAX_FLOWS };
