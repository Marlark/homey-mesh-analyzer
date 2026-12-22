'use strict';

const {
  unavailable, zoneName, batteryOf, reportOf, productOf,
} = require('./common');

const HUB_ID = 'matter:homey';

/**
 * Maps the Matter devices of Homey to nodes.
 *
 * Only the device list is used. Homey does not give out Thread routes for
 * devices that sleep, and the calls for one node take longer than a scan can
 * wait. So every node gets a placeholder edge to Homey (routeKnown false).
 *
 * Only these fields are copied. The serial number, the unique id, the network
 * name and the addresses of the node are never stored.
 *
 * @param {boolean} devicesKnown false: the device list could not be read, so
 *        nothing is known about the nodes
 * @returns {import('../types').RadioResult}
 */
function mapMatter(devices = {}, zones = {}, devicesKnown = true, apps = {}) {
  if (!devicesKnown) return unavailable();

  const byNode = new Map();
  for (const device of Object.values(devices).sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const nodeId = device.settings && device.settings.mtr_node_id;
    if (nodeId === undefined || nodeId === null) continue;
    if (!byNode.has(String(nodeId))) byNode.set(String(nodeId), []);
    byNode.get(String(nodeId)).push(device);
  }
  if (byNode.size === 0) return unavailable();

  const nodes = [{
    id: HUB_ID,
    protocol: 'matter',
    address: 0,
    name: 'Homey',
    zone: null,
    deviceId: null,
    role: 'coordinator',
    sleepy: false,
    unreachable: false,
    lastSeen: null,
    stats: null,
  }];
  const edges = [];

  for (const [nodeId, group] of byNode) {
    const [device] = group;
    const battery = group.map(batteryOf).find(Boolean) || null;
    const times = group.map(reportOf).filter(Boolean).map((r) => r.updatedAt);
    const report = times.length ? { updatedAt: Math.max(...times) } : null;
    const id = `matter:${device.id}`;
    const seen = group.map((d) => Date.parse(d.lastSeenAt)).filter(Boolean);
    nodes.push({
      id,
      protocol: 'matter',
      address: Number(nodeId) || 0,
      name: device.name,
      zone: zoneName(device, zones),
      deviceId: device.id,
      role: 'unknown',
      sleepy: battery !== null,
      // Homey marks a node as unavailable when it does not answer.
      unreachable: group.every((d) => d.available === false),
      lastSeen: seen.length ? Math.max(...seen) : null,
      stats: null,
      battery,
      report,
      ...productOf(device, apps),
      network: typeof device.settings.mtr_network_type === 'string' ? device.settings.mtr_network_type.toLowerCase() : null,
    });
    edges.push({
      source: id, target: HUB_ID, protocol: 'matter', routeKnown: false,
    });
  }

  return { available: true, nodes, edges };
}

class MatterCollector {

  constructor({ log = () => {} } = {}) {
    this.log = log;
  }

  /** Never throws. No Matter device, or no device list, gives an unavailable result. */
  async collect({
    devices, zones, devicesKnown, apps,
  }) {
    try {
      return mapMatter(devices, zones, devicesKnown, apps);
    } catch (err) {
      this.log('Matter devices not available:', err.message);
      return unavailable();
    }
  }

}

module.exports = MatterCollector;
module.exports.mapMatter = mapMatter;
