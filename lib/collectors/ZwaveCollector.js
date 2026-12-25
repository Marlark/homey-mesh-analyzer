'use strict';

const {
  unavailable, zoneName, batteryOf, reportOf, productOf, withTimeout, READ_TIMEOUT_MS,
} = require('./common');

const CC_WAKE_UP = 0x84;

/**
 * The node ids from a node towards the controller, or null if unknown.
 * topology[id].props.route lists the repeaters from the controller outwards,
 * padded with zeros. priority false means that the route is not known.
 */
function pathToController(topology, address, controllerId, nodeIds) {
  const entry = topology && topology[address];
  const props = entry && !entry.base && entry.props;
  if (!props || !props.priority || !Array.isArray(props.route)) return null;
  const repeaters = props.route.map(Number).filter(Boolean).reverse();
  if (!repeaters.every((id) => nodeIds.has(id))) return null;
  return [address, ...repeaters, controllerId];
}

/**
 * Maps the Z-Wave state to nodes and edges.
 *
 * The state has no route data. Routes come from the optional topology (see
 * pathToController). A node without a known route gets a placeholder edge to
 * the controller with routeKnown: false.
 *
 * @returns {import('../types').RadioResult}
 */
function mapZwave(state, devices = {}, zones = {}, topology = null, apps = {}) {
  const zw = state && state.zw_state;
  if (!zw || !state.zw_ready || !Array.isArray(zw.nodes)) return unavailable();
  if (state.availability && state.availability.zwave !== 'available') return unavailable();

  // A multichannel node has several devices. The root device names the node.
  const byNodeId = new Map();
  for (const device of Object.values(devices)) {
    const nodeId = device.settings && device.settings.zw_node_id;
    if (nodeId === undefined || nodeId === null) continue;
    const isRoot = (device.flags || []).includes('zwaveRoot');
    if (isRoot || !byNodeId.has(Number(nodeId))) byNodeId.set(Number(nodeId), device);
  }

  const controllerId = Number(zw.nodeId);
  const noAck = new Set((zw.noAckNodes || []).map(Number));
  const nodes = [];
  const nodeIds = new Set(zw.nodes.map(Number));
  const paths = new Map();
  for (const address of nodeIds) {
    const path = address !== controllerId
      && pathToController(topology, address, controllerId, nodeIds);
    if (path) paths.set(address, path);
  }
  const repeaters = new Set([...paths.values()].flatMap((path) => path.slice(1, -1)));

  for (const rawId of zw.nodes) {
    const address = Number(rawId);
    const info = (zw.nodeSettings && zw.nodeSettings[address]) || {};
    const stats = zw.stats && zw.stats[`node_${address}_network`];
    const device = byNodeId.get(address);
    const sleepy = (info.commandClassSupported || []).some((cc) => cc.id === CC_WAKE_UP);

    let role = 'unknown';
    if (address === controllerId) role = 'coordinator';
    else if (repeaters.has(address)) role = 'router';
    else if (sleepy) role = 'endDevice';

    const id = `zwave:${address}`;
    const inRange = topology?.[address]?.props?.neighbors;
    nodes.push({
      id,
      protocol: 'zwave',
      address,
      name: (device && device.name) || (role === 'coordinator' ? 'Homey' : `Node ${address}`),
      zone: zoneName(device, zones),
      battery: batteryOf(device),
      report: reportOf(device),
      ...productOf(device, apps),
      deviceId: (device && device.id) || null,
      role,
      sleepy,
      unreachable: noAck.has(address),
      lastSeen: (device && Date.parse(device.lastSeenAt)) || null,
      stats: stats ? { tx: stats.tx || 0, txError: stats.tx_err || 0 } : null,
      neighbors: inRange?.length ?? null,
      neighborIds: inRange
        ? inRange.map(Number).filter((n) => n !== address && nodeIds.has(n)).map((n) => `zwave:${n}`)
        : null,
    });

  }

  // One parent per node: the next step on its own route.
  const edges = nodes
    .filter((node) => node.address !== controllerId)
    .map(({ id, address }) => {
      const path = paths.get(address);
      return {
        source: id,
        target: `zwave:${path ? path[1] : controllerId}`,
        protocol: 'zwave',
        routeKnown: Boolean(path),
      };
    });

  return {
    available: true, routesRead: topology !== null, nodes, edges,
  };
}

class ZwaveCollector {

  /** @param {{read: () => Promise<object|null>}} [routes] see RouteAccess */
  constructor({ api, routes = null, log = () => {} }) {
    this.api = api;
    this.routes = routes;
    this.log = log;
  }

  /** Never throws. A missing or disabled radio gives an unavailable result. */
  async collect({ devices, zones, apps }) {
    try {
      const [state, topology] = await Promise.all([
        withTimeout(this.api.zwave.getState(), READ_TIMEOUT_MS, 'Z-Wave state'),
        // The routes are optional: a slow read gives no routes and the state is still used.
        this.routes ? withTimeout(this.routes.read(), READ_TIMEOUT_MS, 'Z-Wave routes').catch((err) => {
          this.log('Z-Wave routes not read:', err.message);
          return null;
        }) : null,
      ]);
      return mapZwave(state, devices, zones, topology, apps);
    } catch (err) {
      this.log('Z-Wave state not available:', err.message);
      return unavailable();
    }
  }

}

module.exports = ZwaveCollector;
module.exports.mapZwave = mapZwave;
