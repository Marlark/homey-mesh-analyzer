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

/** The last battery reading of a device, or null if it reports none. */
function batteryOf(device) {
  const level = device?.capabilitiesObj?.measure_battery;
  const alarm = device?.capabilitiesObj?.alarm_battery;
  const hasLevel = typeof level?.value === 'number';
  const hasAlarm = typeof alarm?.value === 'boolean';
  if (!hasLevel && !hasAlarm) return null;
  const updated = (hasLevel ? level : alarm).lastUpdated;
  return {
    level: hasLevel ? Math.round(level.value) : null,
    alarm: hasAlarm ? alarm.value : false,
    updatedAt: (typeof updated === 'number' ? updated : Date.parse(updated)) || null,
  };
}

module.exports = {
  unavailable, getDevicesAndZones, zoneName, batteryOf,
};
