'use strict';

const READ_TIMEOUT_MS = 60 * 1000;

/** Rejects when a promise takes too long, so one slow call cannot stop a scan. */
function withTimeout(promise, ms, what) {
  let timer;
  const limit = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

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
  const [devices, zones, apps] = await Promise.all([
    read(() => withTimeout(api.devices.getDevices(), READ_TIMEOUT_MS, 'The device list'), () => {
      devicesKnown = false;
    }),
    read(() => withTimeout(api.zones.getZones(), READ_TIMEOUT_MS, 'The zone list')),
    // Only for the app names. Without them the app id is shown.
    api.apps ? read(() => withTimeout(api.apps.getApps(), READ_TIMEOUT_MS, 'The app list')) : {},
  ]);
  return {
    devices, zones, apps, devicesKnown,
  };
}

function zoneName(device, zones) {
  return (device && zones[device.zone] && zones[device.zone].name) || null;
}

/**
 * The battery types the driver says the device uses, for example ['AAA', 'AAA'].
 * Read from device.energy.batteries. Only short codes of capital letters and
 * digits are kept, so nothing else from the device is copied.
 */
function batteryTypesOf(device) {
  const list = device?.energy?.batteries;
  return Array.isArray(list) ? list.filter((type) => typeof type === 'string' && /^[A-Z0-9]{1,10}$/.test(type)) : [];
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
    types: batteryTypesOf(device),
  };
}

/**
 * When the device last reported a measured value, such as temperature or power.
 * Null if it has no such value. The battery is not counted, since it says more
 * about the battery than about the sensor.
 */
function reportOf(device) {
  const times = Object.entries(device?.capabilitiesObj || {})
    .filter(([id]) => id.startsWith('measure_') && id !== 'measure_battery')
    .map(([, capability]) => capability?.lastUpdated)
    .map((updated) => (typeof updated === 'number' ? updated : Date.parse(updated)))
    .filter(Number.isFinite);
  return times.length ? { updatedAt: Math.max(...times) } : null;
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * Who made the device, which model it is and which Homey app runs it. Only
 * these fields of the settings are read. Z-Wave only has number codes there, so
 * the model is the name of the Homey driver.
 */
function productOf(device, apps = {}) {
  if (!device) return { manufacturer: null, model: null, app: null };
  const { settings = {} } = device;
  const appId = String(device.ownerUri || '').replace('homey:app:', '') || null;
  // 'homey:app:<app id>:<driver>'
  const driver = String(device.driverId || '').split(':').slice(3).join(':');
  const appName = apps[appId]?.name;
  return {
    manufacturer: text(settings.zb_manufacturer_name) || text(settings.mtr_vendor_name),
    model: text(settings.zb_product_id) || text(settings.mtr_product_name) || text(driver),
    app: text(appName) || text(appName?.en) || appId,
  };
}

module.exports = {
  unavailable, withTimeout, READ_TIMEOUT_MS, getDevicesAndZones, zoneName, batteryOf, reportOf, productOf,
};
