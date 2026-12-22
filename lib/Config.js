'use strict';

const SETTING = 'config';

/** [default, lowest, highest] for each number the user can change. */
const NUMBERS = {
  maxChildren: [12, 1, 100],
  silentHours: [24, 1, 720],
  silentHoursSleepy: [72, 1, 720], // battery devices report less often
  flapChanges: [2, 1, 20],
  txErrorPercent: [50, 1, 99],
  batteryPercent: [20, 1, 90],
  quietFrom: [0, 0, 23], // the same hour as quietTo: no quiet hours
  quietTo: [0, 0, 23],
  // After the app starts, which Homey does when it restarts, nothing is announced for this long.
  startupGraceMinutes: [30, 0, 120], // 0: off
};

/** The user's thresholds, ignored nodes and notification choice. */
class Config {

  /** @param {{get: Function, set: Function}} settings homey.settings */
  constructor(settings) {
    this.settings = settings;
  }

  /** A missing or impossible value gives the default. */
  get() {
    const stored = this.settings.get(SETTING) || {};
    const numbers = Object.fromEntries(Object.entries(NUMBERS)
      .map(([key, [fallback, low, high]]) => {
        const value = Number(stored[key]);
        const valid = Number.isInteger(value) && value >= low && value <= high;
        return [key, valid ? value : fallback];
      }));
    const own = stored.silentHoursByNode && typeof stored.silentHoursByNode === 'object' ? stored.silentHoursByNode : {};
    const [, low, high] = NUMBERS.silentHours;
    return {
      ...numbers,
      silentHoursByNode: Object.fromEntries(Object.entries(own)
        .filter(([, hours]) => Number.isInteger(hours) && hours >= low && hours <= high)),
      notify: stored.notify !== false,
      weeklyReport: stored.weeklyReport !== false,
      ignored: Array.isArray(stored.ignored) ? stored.ignored.filter((id) => typeof id === 'string') : [],
    };
  }

  /** Changes the thresholds and the notification choice, not the ignored list. */
  set(changes = {}) {
    const next = this.get();
    for (const key of [...Object.keys(NUMBERS), 'notify', 'weeklyReport']) {
      if (changes[key] !== undefined) next[key] = changes[key];
    }
    this.settings.set(SETTING, next);
    return this.get();
  }

  setIgnored(nodeId, ignored) {
    const config = this.get();
    const ids = new Set(config.ignored);
    if (typeof nodeId === 'string' && nodeId) {
      if (ignored) ids.add(nodeId);
      else ids.delete(nodeId);
    }
    this.settings.set(SETTING, { ...config, ignored: [...ids] });
    return this.get();
  }

  /** Own silent time for one Zigbee node. Null removes it. */
  setSilentHours(nodeId, hours) {
    const config = this.get();
    const own = { ...config.silentHoursByNode };
    const [, low, high] = NUMBERS.silentHours;
    if (typeof nodeId === 'string' && nodeId) {
      if (hours === null) delete own[nodeId];
      else if (Number.isInteger(hours) && hours >= low && hours <= high) own[nodeId] = hours;
    }
    this.settings.set(SETTING, { ...config, silentHoursByNode: own });
    return this.get();
  }

  /** The thresholds in the form that AnomalyDetector uses. */
  detectorOptions() {
    const {
      maxChildren, silentHours, silentHoursSleepy, flapChanges, txErrorPercent, silentHoursByNode,
      batteryPercent,
    } = this.get();
    return {
      maxChildren,
      silentHours,
      silentHoursSleepy,
      flapChanges,
      silentHoursByNode,
      batteryPercent,
      maxTxErrorRate: txErrorPercent / 100,
    };
  }

}

module.exports = Config;
