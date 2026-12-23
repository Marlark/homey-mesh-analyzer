'use strict';

const {
  unavailable, zoneName, batteryOf, reportOf, productOf,
} = require('./common');

/**
 * Maps the Zigbee state to nodes and edges.
 *
 * state.controllerState.routes maps a destination network address (decimal
 * string) to a list of relays. An empty list means that the node talks directly
 * to the coordinator. A node without an entry has no known route.
 * ASSUMPTION: the first relay is the one closest to the destination (Zigbee
 * source route order). Only routes with 0 or 1 relay have been observed.
 *
 * @returns {import('../types').RadioResult}
 */
/**
 * The Zigbee channel (11 to 26), or null. Only this one field is read from the
 * controller state. The rest of that state holds network keys.
 */
function channelOf(state) {
  const channel = state && state.controllerState && state.controllerState.channel;
  return Number.isInteger(channel) && channel >= 11 && channel <= 26 ? channel : null;
}

/** The firmware version of a node (swBuildId), as short text, or null. */
function firmwareOf(raw) {
  const value = raw.swBuildId;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : null;
}

function mapZigbee(state, devices = {}, zones = {}, apps = {}) {
  if (!state || !state.zigbee_ready || !state.nodes) return unavailable();
  if (state.availability && state.availability.zigbee !== 'available') return unavailable();

  const byIeee = new Map();
  for (const device of Object.values(devices)) {
    const ieee = device.settings && device.settings.zb_ieee_address;
    if (ieee) byIeee.set(String(ieee).toLowerCase(), device);
  }

  const routes = (state.controllerState && state.controllerState.routes) || {};
  const relayAddresses = new Set(Object.values(routes).flat().map(Number));

  const nodes = [];
  const idByAddress = new Map();

  for (const [key, raw] of Object.entries(state.nodes)) {
    const ieee = String(raw.ieeeAddress || raw.ieeeAddr || key).toLowerCase();
    const address = Number(raw.networkAddress ?? raw.nwkAddr);
    const device = byIeee.get(ieee);
    const type = String(raw.type || (device && device.settings.zb_device_type) || '').toLowerCase();
    const mains = Boolean(raw.receiveWhenIdle || (raw.capabilities && raw.capabilities.powerSourceMains));

    let role = 'unknown';
    if (type === 'coordinator' || address === 0) role = 'coordinator';
    else if (type === 'router' || relayAddresses.has(address) || mains) role = 'router';
    else if (type === 'enddevice' || raw.receiveWhenIdle === false) role = 'endDevice';

    const id = `zigbee:${ieee}`;
    idByAddress.set(address, id);
    nodes.push({
      id,
      protocol: 'zigbee',
      address,
      name: (device && device.name) || raw.name || (role === 'coordinator' ? 'Homey' : ieee),
      zone: zoneName(device, zones),
      battery: batteryOf(device),
      report: reportOf(device),
      ...productOf(device, apps),
      deviceId: (device && device.id) || null,
      role,
      sleepy: raw.receiveWhenIdle === false,
      unreachable: false,
      lastSeen: typeof raw.lastSeen === 'number' ? raw.lastSeen : null,
      firmware: firmwareOf(raw),
      stats: raw.stats ? { tx: raw.stats.tx || 0, txError: raw.stats.txError || 0, rx: raw.stats.rx || 0 } : null,
    });
  }

  const edges = new Map();
  for (const [destination, relays] of Object.entries(routes)) {
    const path = [Number(destination), ...relays.map(Number), 0];
    for (let i = 0; i < path.length - 1; i++) {
      const source = idByAddress.get(path[i]);
      const target = idByAddress.get(path[i + 1]);
      // Each node gets one parent. Its own route entry wins over a relay path.
      if (!source || !target || source === target) continue;
      if (i === 0 || !edges.has(source)) {
        edges.set(source, { source, target, protocol: 'zigbee', routeKnown: true });
      }
    }
  }

  return {
    available: true, nodes, edges: [...edges.values()], channel: channelOf(state),
  };
}

/**
 * Only the names of the fields of a Zigbee node and of its statistics, never a
 * value, an address or a name. It shows in the diagnostics, to find out what
 * Homey gives (idea nr 104).
 */
function fieldNamesOf(state) {
  const node = new Set();
  const stats = new Set();
  for (const raw of Object.values((state && state.nodes) || {})) {
    if (!raw || typeof raw !== 'object') continue;
    Object.keys(raw).forEach((k) => node.add(k));
    Object.keys(raw.stats && typeof raw.stats === 'object' ? raw.stats : {}).forEach((k) => stats.add(k));
  }
  return { node: [...node].sort(), stats: [...stats].sort() };
}

const STATE_TIMEOUT_MS = 60 * 1000;

/** Rejects when a promise takes too long, so one slow radio cannot stop a scan. */
function withTimeout(promise, ms, what) {
  let timer;
  const limit = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

class ZigbeeCollector {

  constructor({ api, log = () => {} }) {
    this.api = api;
    this.log = log;
  }

  /** Never throws. A missing or disabled radio gives an unavailable result. */
  async collect({ devices, zones, apps }) {
    try {
      const started = Date.now();
      const state = await withTimeout(this.api.zigbee.getState({ $timeout: STATE_TIMEOUT_MS }), STATE_TIMEOUT_MS, 'Zigbee state');
      this.log(`Zigbee state read in ${Date.now() - started} ms`);
      this.fieldNames = fieldNamesOf(state);
      return mapZigbee(state, devices, zones, apps);
    } catch (err) {
      this.log('Zigbee state not available:', err.message);
      return unavailable();
    }
  }

}

module.exports = ZigbeeCollector;
module.exports.mapZigbee = mapZigbee;
module.exports.fieldNamesOf = fieldNamesOf;
