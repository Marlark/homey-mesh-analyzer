'use strict';

const { isMeasurable, MAX_NODES } = require('./latency');
const { PROBLEM_TYPES } = require('./problemTypes');

const SETTING = 'config';
const APP_ID = 'io.github.marlark.mesh.analyzer';
// A file from outside is read only this far.
const MAX_IDS = 2000;
const MAX_ID_LENGTH = 100;
// A note of the user about one node. A file from outside is cut the same way.
const MAX_NOTES = 100;
const MAX_NOTE_LENGTH = 300;

/** @returns {string[]} The known problem types, once each. Anything else is dropped. */
const cleanTypes = (value) => (Array.isArray(value) ? PROBLEM_TYPES.filter((type) => value.includes(type)) : []);

/** @returns {Record<string, string>} Only text notes for ids of a sensible length, at most 100. */
function cleanNotes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .filter(([id, note]) => id.length <= MAX_ID_LENGTH && typeof note === 'string' && note.trim())
    .slice(0, MAX_NOTES)
    .map(([id, note]) => [id, note.trim().slice(0, MAX_NOTE_LENGTH)]));
}

const MAX_IGNORED_TYPES = 200;

/** @returns {Record<string, string[]>} Only known problem types, for ids of a sensible length. */
function cleanIgnoredTypes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .filter(([id]) => id.length <= MAX_ID_LENGTH)
    .map(([id, types]) => [id, cleanTypes(types)])
    .filter(([, types]) => types.length > 0)
    .slice(0, MAX_IGNORED_TYPES));
}

const MAX_WIFI_CHANNELS = 6;

/** @returns {number[]|null} The Wi-Fi channels 1 to 13, once each, at most 6. Null when the list is not valid. */
function wifiList(value) {
  if (!Array.isArray(value)) return null;
  if (!value.every((c) => Number.isInteger(c) && c >= 1 && c <= 13)) return null;
  const list = [...new Set(value)].sort((a, b) => a - b);
  return list.length <= MAX_WIFI_CHANNELS ? list : null;
}

const MAX_PLANNED = 200;

/** @returns {{from: number, to: number}|null} Hours 0 to 23 that differ, or null. */
function cleanWindow(value) {
  if (!value || typeof value !== 'object') return null;
  const { from, to } = value;
  const ok = (h) => Number.isInteger(h) && h >= 0 && h <= 23;
  if (!ok(from) || !ok(to)) return null;
  // Weekdays 1 (Monday) to 7. All seven, or none, is every day.
  const chosen = Array.isArray(value.days) ? [1, 2, 3, 4, 5, 6, 7].filter((d) => value.days.includes(d)) : [];
  const days = chosen.length > 0 && chosen.length < 7 ? chosen : null;
  // The same hour twice is the whole day, which only makes sense on chosen days.
  if (from === to && !days) return null;
  return days ? { from, to, days } : { from, to };
}

/** A date such as 2026-07-31 that exists. */
const isDate = (text) => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text)
  && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);

/** @returns {{start: string, end: string}|null} */
function cleanPeriod(value) {
  if (!value || typeof value !== 'object') return null;
  const { start, end } = value;
  return isDate(start) && isDate(end) && start <= end ? { start, end } : null;
}

/** @returns {Record<string, {start: string, end: string}>} Only valid periods, for ids of a sensible length. */
function cleanPeriods(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .filter(([id]) => id.length <= MAX_ID_LENGTH)
    .map(([id, period]) => [id, cleanPeriod(period)])
    .filter(([, period]) => period)
    .slice(0, MAX_PLANNED));
}

/** @returns {Record<string, {from: number, to: number}>} Only valid windows, for ids of a sensible length. */
function cleanPlanned(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .filter(([id]) => id.length <= MAX_ID_LENGTH)
    .map(([id, window]) => [id, cleanWindow(window)])
    .filter(([, window]) => window)
    .slice(0, MAX_PLANNED));
}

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
  // This many silent nodes, last heard at about the same time, are told as one possible power cut.
  outageNodes: [5, 0, 50], // 0: off
  // This many mains powered nodes of one zone, silent at about the same time, are told as one. 0: off.
  zoneOutageNodes: [3, 0, 20],
  // A node that answers but has reported no measured value for this many days is listed.
  staleReportDays: [3, 0, 30], // 0: off
  // A problem that has lasted this many days is told once more.
  reminderDays: [3, 0, 30], // 0: off
  // The first Wi-Fi channel (2.4 GHz) of the user. The app cannot read it, so the user tells it.
  // The full list is wifiChannels. This number stays for older settings and files.
  wifiChannel: [0, 0, 13], // 0: not given
  // A followed Z-Wave node that answers slower than this many milliseconds three times in a row is told by a flow card.
  slowAnswerMs: [0, 0, 5000], // 0: off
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
    // Several access points can use several channels. An old setting has one number.
    const listed = wifiList(stored.wifiChannels);
    const wifiChannels = listed || (numbers.wifiChannel > 0 ? [numbers.wifiChannel] : []);
    numbers.wifiChannel = wifiChannels[0] || 0;
    return {
      ...numbers,
      wifiChannels,
      // Hours when a node is meant to be silent, for example a garden lamp that is off at night.
      plannedSilence: cleanPlanned(stored.plannedSilence),
      // Dates when a node is meant to be silent, for example a holiday.
      plannedPeriods: cleanPeriods(stored.plannedPeriods),
      silentHoursByNode: Object.fromEntries(Object.entries(own)
        .filter(([, hours]) => Number.isInteger(hours) && hours >= low && hours <= high)),
      notify: stored.notify !== false,
      weeklyReport: stored.weeklyReport !== false,
      // A summary of each month with the best and worst node. Off until the user turns it on.
      monthlyReport: stored.monthlyReport === true,
      // Notices and the weekly report on the timeline. Off: only the flow cards 'A notice was sent' and 'The weekly report is ready'.
      timeline: stored.timeline !== false,
      // The smaller problems are told in one notice per day (see dailySummary.js).
      dailySummary: stored.dailySummary === true,
      ignored: Array.isArray(stored.ignored) ? stored.ignored.filter((id) => typeof id === 'string') : [],
      // Problem types that are not counted for one node.
      ignoredTypes: cleanIgnoredTypes(stored.ignoredTypes),
      // Z-Wave nodes whose answer time is measured once an hour. Off when empty, at most 3.
      latencyNodes: Array.isArray(stored.latencyNodes)
        ? [...new Set(stored.latencyNodes.filter(isMeasurable))].slice(0, MAX_NODES)
        : [],
      // Problem types that give no notice and no reminder. Flow cards and the report are not changed.
      mutedTypes: cleanTypes(stored.mutedTypes),
      // Free text per node, for example where it sits. Not part of any report.
      nodeNotes: cleanNotes(stored.nodeNotes),
      // Nodes such as locks and smoke alarms: no wait before an alarm, half the silent time, shown first.
      important: Array.isArray(stored.important) ? stored.important.filter((id) => typeof id === 'string') : [],
    };
  }

  /** Changes the thresholds and the notification choice, not the ignored list. */
  set(changes = {}) {
    const next = this.get();
    for (const key of [...Object.keys(NUMBERS), 'notify', 'weeklyReport', 'monthlyReport', 'dailySummary', 'timeline']) {
      if (changes[key] !== undefined) next[key] = changes[key];
    }
    if (changes.wifiChannels !== undefined) {
      next.wifiChannels = wifiList(changes.wifiChannels) || next.wifiChannels;
    } else if (changes.wifiChannel !== undefined) {
      const one = Number(changes.wifiChannel);
      next.wifiChannels = Number.isInteger(one) && one >= 1 && one <= 13 ? [one] : [];
    }
    next.wifiChannel = next.wifiChannels[0] || 0;
    if (Array.isArray(changes.mutedTypes)) next.mutedTypes = cleanTypes(changes.mutedTypes);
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

  /** Starts or stops ignoring one problem type of one node. */
  setIgnoredType(nodeId, type, ignored) {
    const config = this.get();
    const all = { ...config.ignoredTypes };
    if (typeof nodeId === 'string' && nodeId && nodeId.length <= MAX_ID_LENGTH && PROBLEM_TYPES.includes(type)) {
      const types = new Set(all[nodeId]);
      if (ignored) types.add(type);
      else types.delete(type);
      if (types.size === 0) delete all[nodeId];
      else if (nodeId in all || Object.keys(all).length < MAX_IGNORED_TYPES) all[nodeId] = cleanTypes([...types]);
    }
    this.settings.set(SETTING, { ...config, ignoredTypes: all });
    return this.get();
  }

  /** The nodes whose problems of this type are not counted. */
  ignoredFor(type) {
    const { ignored, ignoredTypes } = this.get();
    return [...new Set([...ignored, ...Object.keys(ignoredTypes).filter((id) => ignoredTypes[id].includes(type))])];
  }

  /** The node ids that have a choice of the user. */
  chosenIds() {
    const c = this.get();
    return [...new Set([
      ...c.ignored, ...c.important, ...c.latencyNodes,
      ...[c.ignoredTypes, c.nodeNotes, c.silentHoursByNode, c.plannedSilence, c.plannedPeriods].flatMap(Object.keys),
    ])];
  }

  /**
   * Moves the choices of one node to another, for a device that got a new id.
   * A choice that the target already has is kept, and the old one stays where it
   * was. A silent time is only for Zigbee and an answer time only for Z-Wave.
   *
   * @returns {{moved: string[], kept: string[]}} The names of the choices
   */
  moveChoices(from, to) {
    const config = this.get();
    const moved = [];
    const kept = [];
    if (typeof from !== 'string' || typeof to !== 'string' || !from || !to || from === to || to.length > MAX_ID_LENGTH) {
      return { moved, kept };
    }
    const next = { ...config };
    for (const key of ['ignored', 'important', 'latencyNodes']) {
      if (!config[key].includes(from) || (key === 'latencyNodes' && !isMeasurable(to))) continue;
      next[key] = [...new Set(config[key].map((id) => (id === from ? to : id)))];
      moved.push(key);
    }
    for (const key of ['ignoredTypes', 'nodeNotes', 'silentHoursByNode', 'plannedSilence', 'plannedPeriods']) {
      if (!(from in config[key]) || (key === 'silentHoursByNode' && !to.startsWith('zigbee:'))) continue;
      if (to in config[key]) {
        kept.push(key);
        continue;
      }
      const map = { ...config[key], [to]: config[key][from] };
      delete map[from];
      next[key] = map;
      moved.push(key);
    }
    this.settings.set(SETTING, next);
    return { moved, kept };
  }

  setImportant(nodeId, important) {
    const config = this.get();
    const ids = new Set(config.important);
    if (typeof nodeId === 'string' && nodeId) {
      if (important) ids.add(nodeId);
      else ids.delete(nodeId);
    }
    this.settings.set(SETTING, { ...config, important: [...ids] });
    return this.get();
  }

  /**
   * Starts or stops the hourly measurement of one Z-Wave node. A fourth node, or
   * an id that is not a Z-Wave node, changes nothing.
   */
  setLatencyNode(nodeId, on) {
    const config = this.get();
    const ids = new Set(config.latencyNodes);
    if (isMeasurable(nodeId)) {
      if (!on) ids.delete(nodeId);
      else if (ids.size < MAX_NODES) ids.add(nodeId);
    }
    this.settings.set(SETTING, { ...config, latencyNodes: [...ids] });
    return this.get();
  }

  /** A note about one node. Empty text removes it. The 101st note changes nothing. */
  setNote(nodeId, note) {
    const config = this.get();
    const notes = { ...config.nodeNotes };
    if (typeof nodeId === 'string' && nodeId && nodeId.length <= MAX_ID_LENGTH) {
      const text = typeof note === 'string' ? note.trim().slice(0, MAX_NOTE_LENGTH) : '';
      if (!text) delete notes[nodeId];
      else if (nodeId in notes || Object.keys(notes).length < MAX_NOTES) notes[nodeId] = text;
    }
    this.settings.set(SETTING, { ...config, nodeNotes: notes });
    return this.get();
  }

  /**
   * The hours (local time, 0 to 23) when one node is meant to be silent. The window
   * can pass midnight. A null window, or the same hour twice, removes it.
   */
  setPlannedSilence(nodeId, from, to, days) {
    const config = this.get();
    const planned = { ...config.plannedSilence };
    if (typeof nodeId === 'string' && nodeId && nodeId.length <= MAX_ID_LENGTH) {
      const window = cleanWindow({ from, to, days });
      if (window && (nodeId in planned || Object.keys(planned).length < MAX_PLANNED)) planned[nodeId] = window;
      else if (!window && (from === null || from === to)) delete planned[nodeId];
    }
    this.settings.set(SETTING, { ...config, plannedSilence: planned });
    return this.get();
  }

  /** Dates when one node is meant to be silent. start null removes them. */
  setPlannedPeriod(nodeId, start, end) {
    const config = this.get();
    const periods = { ...config.plannedPeriods };
    if (typeof nodeId === 'string' && nodeId && nodeId.length <= MAX_ID_LENGTH) {
      const period = cleanPeriod({ start, end });
      if (period && (nodeId in periods || Object.keys(periods).length < MAX_PLANNED)) periods[nodeId] = period;
      else if (start === null) delete periods[nodeId];
    }
    this.settings.set(SETTING, { ...config, plannedPeriods: periods });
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

  /**
   * All the settings of the user as one object to save in a file. It holds only
   * the settings above. The key for the route check and other data of the app
   * are never part of it.
   */
  exportAll() {
    return { app: APP_ID, format: 1, config: this.get() };
  }

  /**
   * Reads settings saved by exportAll(). Each value is checked as when the
   * settings are read, and a value that is not valid or not known is left out
   * and named in the answer. Ignored nodes and the own silent times are
   * replaced, so ids that do not exist on this Homey stay unused.
   *
   * @param {unknown} data
   * @returns {{config: object, skipped: string[]}}
   * @throws {Error} when data is not a file from exportAll()
   */
  importAll(data) {
    if (!data || typeof data !== 'object' || data.app !== APP_ID || !data.config || typeof data.config !== 'object') {
      throw new Error('This is not a settings file from Mesh Analyzer.');
    }
    const given = data.config;
    const next = this.get();
    const skipped = [];
    for (const [key, [, low, high]] of Object.entries(NUMBERS)) {
      if (given[key] === undefined) continue;
      if (Number.isInteger(given[key]) && given[key] >= low && given[key] <= high) next[key] = given[key];
      else skipped.push(key);
    }
    if (given.wifiChannels !== undefined) {
      const list = wifiList(given.wifiChannels);
      if (list) next.wifiChannels = list;
      else skipped.push('wifiChannels');
    } else if (given.wifiChannel !== undefined && !skipped.includes('wifiChannel')) {
      next.wifiChannels = next.wifiChannel > 0 ? [next.wifiChannel] : [];
    }
    next.wifiChannel = next.wifiChannels[0] || 0;
    for (const key of ['notify', 'weeklyReport', 'monthlyReport', 'dailySummary', 'timeline']) {
      if (given[key] === undefined) continue;
      if (typeof given[key] === 'boolean') next[key] = given[key];
      else skipped.push(key);
    }
    for (const key of ['ignored', 'important']) {
      if (given[key] === undefined) continue;
      const ok = Array.isArray(given[key]) && given[key].length <= MAX_IDS
        && given[key].every((id) => typeof id === 'string' && id.length <= MAX_ID_LENGTH);
      if (ok) next[key] = [...new Set(given[key])];
      else skipped.push(key);
    }
    if (given.latencyNodes !== undefined) {
      const list = given.latencyNodes;
      if (Array.isArray(list) && list.length <= MAX_NODES && list.every(isMeasurable)) next.latencyNodes = [...new Set(list)];
      else skipped.push('latencyNodes');
    }
    if (given.mutedTypes !== undefined) {
      const list = given.mutedTypes;
      if (Array.isArray(list) && list.every((type) => PROBLEM_TYPES.includes(type))) next.mutedTypes = cleanTypes(list);
      else skipped.push('mutedTypes');
    }
    if (given.nodeNotes !== undefined) {
      const clean = cleanNotes(given.nodeNotes);
      const count = given.nodeNotes && typeof given.nodeNotes === 'object' && !Array.isArray(given.nodeNotes)
        ? Object.keys(given.nodeNotes).length : -1;
      next.nodeNotes = clean;
      if (count !== Object.keys(clean).length) skipped.push('nodeNotes');
    }
    if (given.ignoredTypes !== undefined) {
      const clean = cleanIgnoredTypes(given.ignoredTypes);
      const count = given.ignoredTypes && typeof given.ignoredTypes === 'object' && !Array.isArray(given.ignoredTypes)
        ? Object.keys(given.ignoredTypes).length : -1;
      next.ignoredTypes = clean;
      if (count !== Object.keys(clean).length) skipped.push('ignoredTypes');
    }
    if (given.plannedSilence !== undefined) {
      const clean = cleanPlanned(given.plannedSilence);
      const count = given.plannedSilence && typeof given.plannedSilence === 'object' && !Array.isArray(given.plannedSilence)
        ? Object.keys(given.plannedSilence).length : -1;
      next.plannedSilence = clean;
      if (count !== Object.keys(clean).length) skipped.push('plannedSilence');
    }
    if (given.plannedPeriods !== undefined) {
      const clean = cleanPeriods(given.plannedPeriods);
      const count = given.plannedPeriods && typeof given.plannedPeriods === 'object' && !Array.isArray(given.plannedPeriods)
        ? Object.keys(given.plannedPeriods).length : -1;
      next.plannedPeriods = clean;
      if (count !== Object.keys(clean).length) skipped.push('plannedPeriods');
    }
    if (given.silentHoursByNode !== undefined) {
      const own = given.silentHoursByNode;
      const [, low, high] = NUMBERS.silentHours;
      if (own && typeof own === 'object' && !Array.isArray(own)) {
        const entries = Object.entries(own).slice(0, MAX_IDS);
        next.silentHoursByNode = Object.fromEntries(entries
          .filter(([id, hours]) => id.length <= MAX_ID_LENGTH && Number.isInteger(hours) && hours >= low && hours <= high));
        if (next.silentHoursByNode && Object.keys(next.silentHoursByNode).length !== Object.keys(own).length) skipped.push('silentHoursByNode');
      } else skipped.push('silentHoursByNode');
    }
    this.settings.set(SETTING, next);
    return { config: this.get(), skipped };
  }

  /** The thresholds in the form that AnomalyDetector uses. */
  detectorOptions() {
    const {
      maxChildren, silentHours, silentHoursSleepy, flapChanges, txErrorPercent, silentHoursByNode,
      batteryPercent, important, plannedSilence, plannedPeriods,
    } = this.get();
    return {
      maxChildren,
      silentHours,
      silentHoursSleepy,
      flapChanges,
      silentHoursByNode,
      batteryPercent,
      important,
      plannedSilence,
      plannedPeriods,
      maxTxErrorRate: txErrorPercent / 100,
    };
  }

}

module.exports = Config;
