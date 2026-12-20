'use strict';

/** Result for a radio that is missing, disabled or cannot be read. */
function unavailable() {
  return { available: false, nodes: [], edges: [] };
}

/**
 * Reads the devices and zones used to name the nodes.
 * A failure here must not stop the scan, so it returns empty objects.
 */
async function getDevicesAndZones(api, log = () => {}) {
  let devicesKnown = true;
  const read = async (fn, onError = () => {}) => {
    try {
      return await fn();
    } catch (err) {
      onError();
      log('Could not read devices or zones:', err.message);
      return {};
    }
  };
  const [devices, zones] = await Promise.all([
    read(() => api.devices.getDevices(), () => {
      devicesKnown = false;
    }),
    read(() => api.zones.getZones()),
  ]);
  return { devices, zones, devicesKnown };
}

function zoneName(device, zones) {
  return (device && zones[device.zone] && zones[device.zone].name) || null;
}

module.exports = { unavailable, getDevicesAndZones, zoneName };
