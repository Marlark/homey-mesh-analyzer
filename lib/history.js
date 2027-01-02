'use strict';

const MAX_EVENTS = 50;
const MAX_SILENCE_EVENTS = 2000;
const HOUR = 60 * 60 * 1000;
// Two missed scans. After a longer pause it is not known when something happened.
const MAX_GAP_MS = 35 * 60 * 1000;
// low_battery is not a fault of the mesh. tx_failure counts a whole day, so the
// hour it starts says little. Failed sends are counted per hour instead.
const NOT_TIMED = ['low_battery', 'tx_failure'];

/** The part of a snapshot that the node history needs. */
function compact({
  timestamp, radios, nodes = [], edges = [], anomalies = [],
}) {
  const silent = new Set(anomalies.filter((a) => a.type === 'silent_node').map((a) => a.nodeId));
  // Placeholder edges (routeKnown false) say nothing about the real parent.
  const parents = new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  return {
    at: timestamp,
    radios: radios || {},
    nodes: new Map(nodes.map((n) => [n.id, {
      name: n.name, parent: parents.get(n.id) ?? null, silent: silent.has(n.id), stats: n.stats ?? null,
      lastSeen: typeof n.lastSeen === 'number' ? n.lastSeen : null,
      firmware: typeof n.firmware === 'string' ? n.firmware : null,
    }])),
    // 'type|node id' -> ignored
    problems: new Map(anomalies.filter((a) => !NOT_TIMED.includes(a.type))
      .map((a) => [`${a.type}|${a.nodeId}`, Boolean(a.ignored)])),
  };
}

/**
 * When a node was silent and when it changed route.
 * A scan that could not read the radio, or that has no route for the node,
 * changes nothing.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @returns {{since: number|null, scans: number, events: object[]}} Newest event first
 */
function nodeHistory(states, id) {
  const protocol = id.split(':')[0];
  const events = [];
  let since = null;
  let scans = 0;
  let silent = false;
  let parent = null;
  let routeChanges = 0;
  let firmware = null;
  for (const state of states) {
    const node = state.radios[protocol] && state.nodes.get(id);
    if (!node) continue;
    if (node.firmware) {
      if (firmware && firmware !== node.firmware) events.push({ at: state.at, type: 'firmware', from: firmware, to: node.firmware });
      firmware = node.firmware;
    }
    const { at } = state;
    scans += 1;
    if (since === null) {
      since = at;
      if (node.silent) events.push({ at, type: 'silentAtStart' });
    } else if (node.silent !== silent) {
      events.push({ at, type: node.silent ? 'silent' : 'answers' });
    }
    silent = node.silent;
    if (node.parent) {
      if (parent && parent !== node.parent) {
        routeChanges += 1;
        const name = (nodeId) => state.nodes.get(nodeId)?.name ?? nodeId;
        events.push({
          at, type: 'route', from: name(parent), to: name(node.parent),
        });
      }
      parent = node.parent;
    }
  }
  return {
    since,
    scans,
    // Null: no scan knew the route of the node.
    routeChanges: parent ? routeChanges : null,
    events: events.reverse().slice(0, MAX_EVENTS),
  };
}

/**
 * How often each node of the newest scan has changed route.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @returns {{since: number|null, known: number, nodes: object[]}} known: nodes
 *          with a known route. nodes: those that changed, most changes first.
 */
function routeStability(states) {
  const newest = states.at(-1);
  const found = (newest ? [...newest.nodes.keys()] : [])
    .map((id) => ({ id, name: newest.nodes.get(id).name, changes: nodeHistory(states, id).routeChanges }))
    .filter((n) => n.changes !== null);
  return {
    since: states[0]?.at ?? null,
    known: found.length,
    nodes: found.filter((n) => n.changes > 0)
      .sort((a, b) => b.changes - a.changes || a.name.localeCompare(b.name)),
  };
}

/**
 * Pairs each scan with the previous one that could read the same radio. Calls
 * `use` only when the two are close in time, with the hour between them.
 */
function eachInterval(states, protocol, use) {
  let previous = null;
  for (const state of states) {
    if (!state.radios[protocol]) continue;
    if (previous && state.at - previous.at <= MAX_GAP_MS) {
      use(previous, state, Math.floor((previous.at + state.at) / 2 / HOUR) * HOUR);
    }
    previous = state;
  }
}

/** Sends and failed sends between two readings of the counters, or null. */
function sendsBetween(before, after) {
  if (!before || !after) return null;
  // Lower counters mean that the radio restarted and counted from zero.
  const reset = after.tx < before.tx || after.txError < before.txError;
  return {
    tx: after.tx - (reset ? 0 : before.tx),
    failed: after.txError - (reset ? 0 : before.txError),
  };
}

function bucket(hours, at) {
  if (!hours.has(at)) {
    hours.set(at, {
      at, tx: 0, failed: 0, problems: 0,
    });
  }
  return hours.get(at);
}

const oldestFirst = (hours) => [...hours.values()].sort((a, b) => a.at - b.at);

/**
 * Sends and failed sends of one node per hour. Hours without two close scans are
 * left out.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @returns {{at: number, tx: number, failed: number}[]}
 */
function nodeSends(states, id) {
  const hours = new Map();
  eachInterval(states, id.split(':')[0], (before, after, at) => {
    const sends = sendsBetween(before.nodes.get(id)?.stats, after.nodes.get(id)?.stats);
    if (!sends) return;
    const hour = bucket(hours, at);
    hour.tx += sends.tx;
    hour.failed += sends.failed;
  });
  return oldestFirst(hours).map(({ at, tx, failed }) => ({ at, tx, failed }));
}

/**
 * When problems start and when sends fail, per hour, for the whole mesh. The
 * page turns the hours into times of day, since it knows the time zone.
 * Ignored problems are left out. So are the sends of nodes ignored right now.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {string[]} [ignored] Ignored node ids
 * @returns {{since: number|null, hours: {at: number, tx: number, failed: number,
 *            problems: number}[]}}
 */
function timeline(states, ignored = []) {
  const hours = new Map();
  const skip = new Set(ignored);
  for (const protocol of ['zigbee', 'zwave', 'matter']) {
    eachInterval(states, protocol, (before, after, at) => {
      const hour = bucket(hours, at);
      for (const [id, node] of after.nodes) {
        if (!id.startsWith(`${protocol}:`) || skip.has(id)) continue;
        const sends = sendsBetween(before.nodes.get(id)?.stats, node.stats);
        if (!sends) continue;
        hour.tx += sends.tx;
        hour.failed += sends.failed;
      }
      for (const [key, isIgnored] of after.problems) {
        const id = key.slice(key.indexOf('|') + 1);
        if (isIgnored || !id.startsWith(`${protocol}:`) || !before.nodes.has(id)) continue;
        if (!before.problems.has(key)) hour.problems += 1;
      }
    });
  }
  return { since: states[0]?.at ?? null, hours: oldestFirst(hours) };
}

/**
 * The times at which a node became silent, oldest first. Only a change between
 * two close scans counts, since after a long pause it is not known when it
 * happened. The first scan of a node says nothing. Ignored nodes are left out.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {string[]} [ignored] node ids
 * @returns {{since: number|null, events: {id: string, name: string, at: number}[]}}
 */
function silenceStarts(states, ignored = []) {
  const skip = new Set(ignored);
  const events = [];
  for (const protocol of ['zigbee', 'zwave', 'matter']) {
    eachInterval(states, protocol, (before, after) => {
      for (const [id, node] of after.nodes) {
        if (!id.startsWith(`${protocol}:`) || skip.has(id) || !node.silent) continue;
        const was = before.nodes.get(id);
        if (was && !was.silent) events.push({ id, name: node.name, at: after.at });
      }
    });
  }
  return { since: states[0]?.at ?? null, events: events.sort((a, b) => a.at - b.at).slice(-MAX_SILENCE_EVENTS) };
}

// Fewer sends than this say nothing about the share that fails.
const MIN_MODEL_SENDS = 20;

/**
 * How often each model was silent and how many of its sends failed, over the
 * stored scans. A node counts as it is now: a node that has been removed, or
 * that has no model, is left out. Ignored nodes are left out too.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {Map<string, {manufacturer: string|null, model: string}>} models Node id -> product
 * @param {string[]} [ignored] node ids
 * @returns {{since: number|null, models: {manufacturer: string|null, model: string, nodes: number,
 *            scans: number, silentShare: number, tx: number, failed: number,
 *            failedShare: number|null}[]}} The models that were silent most often first
 */
function modelStats(states, models, ignored = []) {
  const skip = new Set(ignored);
  const found = new Map();
  for (const protocol of ['zigbee', 'zwave', 'matter']) {
    eachInterval(states, protocol, (before, after) => {
      for (const [id, node] of after.nodes) {
        const product = models.get(id);
        if (!product || skip.has(id) || !id.startsWith(`${protocol}:`)) continue;
        const key = `${product.manufacturer ?? ''}|${product.model}`;
        if (!found.has(key)) {
          found.set(key, {
            manufacturer: product.manufacturer ?? null, model: product.model, ids: new Set(), scans: 0, silent: 0, tx: 0, failed: 0,
          });
        }
        const entry = found.get(key);
        entry.ids.add(id);
        entry.scans += 1;
        if (node.silent) entry.silent += 1;
        const sends = sendsBetween(before.nodes.get(id)?.stats, node.stats);
        if (sends) {
          entry.tx += sends.tx;
          entry.failed += sends.failed;
        }
      }
    });
  }
  const list = [...found.values()].map((e) => ({
    manufacturer: e.manufacturer,
    model: e.model,
    nodes: e.ids.size,
    scans: e.scans,
    silentShare: Math.round((e.silent / e.scans) * 1000) / 10,
    tx: e.tx,
    failed: e.failed,
    failedShare: e.tx >= MIN_MODEL_SENDS ? Math.round((e.failed / e.tx) * 100) : null,
  }));
  list.sort((a, b) => b.silentShare - a.silentShare
    || (b.failedShare ?? -1) - (a.failedShare ?? -1)
    || b.nodes - a.nodes
    || a.model.localeCompare(b.model));
  return { since: states[0]?.at ?? null, models: list };
}

/**
 * How often each node answered: the share of the scans, where its radio could be
 * read, in which the node was not silent. Lowest first.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {string[]} ignored Node ids that are left out
 * @returns {{since: number|null, nodes: {id: string, name: string, scans: number, percent: number}[]}}
 */
function availability(states, ignored = []) {
  const skip = new Set(ignored);
  const counts = new Map();
  for (const state of states) {
    for (const [id, node] of state.nodes) {
      if (skip.has(id) || !state.radios[id.split(':')[0]]) continue;
      const count = counts.get(id) || { id, name: node.name, scans: 0, up: 0 };
      count.name = node.name;
      count.scans += 1;
      if (!node.silent) count.up += 1;
      counts.set(id, count);
    }
  }
  const newest = states.at(-1);
  const list = [...counts.values()]
    .filter((c) => newest && newest.nodes.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, scans: c.scans, percent: Math.round((c.up / c.scans) * 1000) / 10 }))
    .sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));
  return { since: states[0]?.at ?? null, nodes: list };
}

// A node needs at least this many hours of counters before its rate says anything.
const MIN_CHATTY_HOURS = 2;

/**
 * The nodes that send the most messages to Homey, in messages per hour. It uses
 * the received counter (rx) of Zigbee between scans that are close in time. A
 * counter that went down means a restart and counts from zero. Scans from before
 * the counter was saved are not used.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {string[]} ignored Node ids that are left out
 * @param {number} limit
 * @returns {{since: number|null, nodes: {id: string, name: string, perHour: number, hours: number}[]}}
 */
function chattiest(states, ignored = [], limit = 10) {
  const skip = new Set(ignored);
  const totals = new Map();
  let since = null;
  eachInterval(states, 'zigbee', (before, after) => {
    const hours = (after.at - before.at) / HOUR;
    for (const [id, node] of after.nodes) {
      const old = before.nodes.get(id);
      if (skip.has(id) || !id.startsWith('zigbee:') || !old) continue;
      if (typeof node.stats?.rx !== 'number' || typeof old.stats?.rx !== 'number') continue;
      // Lower means a restart: all the messages were counted after it.
      const rx = node.stats.rx < old.stats.rx ? node.stats.rx : node.stats.rx - old.stats.rx;
      const total = totals.get(id) || { id, name: node.name, rx: 0, hours: 0 };
      total.name = node.name;
      total.rx += rx;
      total.hours += hours;
      totals.set(id, total);
      since = since === null ? before.at : Math.min(since, before.at);
    }
  });
  const nodes = [...totals.values()]
    .filter((n) => n.hours >= MIN_CHATTY_HOURS)
    .map((n) => ({
      id: n.id, name: n.name, perHour: Math.round((n.rx / n.hours) * 10) / 10, hours: Math.round(n.hours * 10) / 10,
    }))
    .sort((a, b) => b.perHour - a.perHour || a.name.localeCompare(b.name))
    .slice(0, limit);
  return { since, nodes };
}

// A node needs two gaps longer than its silent time before the app suggests a longer one.
const MIN_LONG_GAPS = 2;
const MAX_SILENT_HOURS = 720;

/**
 * Zigbee nodes that report less often than their silent time allows. The gaps are
 * the times between the different values of lastSeen in the stored scans. A node
 * that had at least two gaps longer than its silent time gets a suggestion: the
 * second longest gap plus a quarter, in whole hours. One long gap is not enough,
 * since it can be a real fault.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {Map<string, number>} limits The silent time in hours that now applies to each node
 * @param {string[]} ignored Node ids that are left out
 * @returns {{since: number|null, nodes: {id: string, name: string, limit: number, suggested: number, gaps: number}[]}}
 */
function silentSuggestions(states, limits, ignored = []) {
  const skip = new Set(ignored);
  const seen = new Map();
  let previousAt = null;
  let part = 0; // A new part starts after a gap in the scans: gaps are not counted across it.
  for (const state of states) {
    if (previousAt !== null && state.at - previousAt > MAX_GAP_MS) part += 1;
    previousAt = state.at;
    if (!state.radios.zigbee) continue;
    for (const [id, node] of state.nodes) {
      if (!limits.has(id) || skip.has(id) || typeof node.lastSeen !== 'number') continue;
      const list = seen.get(id) || { name: node.name, parts: new Map() };
      list.name = node.name;
      const values = list.parts.get(part) || [];
      if (values.at(-1) !== node.lastSeen) values.push(node.lastSeen);
      list.parts.set(part, values);
      seen.set(id, list);
    }
  }
  const nodes = [];
  for (const [id, { name, parts }] of seen) {
    const limit = limits.get(id);
    const gaps = [...parts.values()]
      .flatMap((values) => values.slice(1).map((v, i) => v - values[i]))
      .filter((g) => g > 0).sort((a, b) => b - a);
    const long = gaps.filter((g) => g > limit * HOUR);
    if (long.length < MIN_LONG_GAPS) continue;
    const suggested = Math.min(MAX_SILENT_HOURS, Math.ceil((gaps[1] / HOUR) * 1.25));
    if (suggested > limit) nodes.push({ id, name, limit, suggested, gaps: long.length });
  }
  nodes.sort((a, b) => b.suggested - a.suggested || a.name.localeCompare(b.name));
  return { since: states[0]?.at ?? null, nodes };
}

// A node is listed when it came back this many times.
const MIN_COMEBACKS = 2;

/**
 * Nodes that answer now but were silent and came back at least twice in the stored
 * scans: an early sign of trouble that the list of silent nodes does not show.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {string[]} ignored Node ids that are left out
 * @returns {{since: number|null, nodes: {id: string, name: string, comebacks: number, last: number}[]}}
 */
function comebacks(states, ignored = []) {
  const skip = new Set(ignored);
  const newest = states.at(-1);
  const nodes = [];
  for (const [id, node] of newest ? newest.nodes : []) {
    if (skip.has(id) || node.silent) continue;
    const answers = nodeHistory(states, id).events.filter((e) => e.type === 'answers');
    if (answers.length >= MIN_COMEBACKS) {
      nodes.push({
        id, name: node.name, comebacks: answers.length, last: answers[0].at,
      });
    }
  }
  nodes.sort((a, b) => b.comebacks - a.comebacks || b.last - a.last || a.name.localeCompare(b.name));
  return { since: states[0]?.at ?? null, nodes };
}

/** The hours that a problem lasted, from the middle value. */
const median = (sorted) => {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * How long problems lasted before they were gone, for each type that is timed
 * (not low_battery or tx_failure). Only problems seen to start and to end are
 * counted: one that was there in the first scan, still is, or began or ended
 * during a gap in the scans says nothing about its length.
 *
 * @param {ReturnType<typeof compact>[]} states Oldest first
 * @param {string[]} ignored Node ids that are left out
 * @returns {{since: number|null, types: {type: string, count: number, median: number, longest: number,
 *            buckets: number[]}[]}} buckets: under 1 h, 1 to 6 h, 6 to 24 h, over 24 h
 */
function problemDurations(states, ignored = []) {
  const skip = new Set(ignored);
  const found = new Map();
  let open = new Map(); // key -> start
  let previous = null;
  for (const state of states) {
    const here = new Set([...state.problems].filter(([key, isIgnored]) => !isIgnored && !skip.has(key.slice(key.indexOf('|') + 1))).map(([key]) => key));
    if (previous && state.at - previous.at <= MAX_GAP_MS) {
      for (const [key, start] of open) {
        if (here.has(key)) continue;
        const type = key.slice(0, key.indexOf('|'));
        const list = found.get(type) || [];
        // A null start means the problem began before the scans or during a gap.
        if (start !== null) {
          list.push((state.at - start) / HOUR);
          found.set(type, list);
        }
        open.delete(key);
      }
      for (const key of here) if (!open.has(key)) open.set(key, state.at);
    } else {
      // The first scan, or after a gap: what is there now began at an unknown time.
      open = new Map([...here].map((key) => [key, null]));
    }
    previous = state;
  }
  const types = [...found].map(([type, hours]) => {
    const sorted = [...hours].sort((a, b) => a - b);
    const round = (v) => Math.round(v * 10) / 10;
    return {
      type,
      count: sorted.length,
      median: round(median(sorted)),
      longest: round(sorted.at(-1)),
      buckets: [
        sorted.filter((h) => h < 1).length,
        sorted.filter((h) => h >= 1 && h < 6).length,
        sorted.filter((h) => h >= 6 && h < 24).length,
        sorted.filter((h) => h >= 24).length,
      ],
    };
  }).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return { since: states[0]?.at ?? null, types };
}

module.exports = {
  comebacks,
  problemDurations,
  silentSuggestions,
  sendsBetween, MAX_GAP_MS, compact, nodeHistory, routeStability, nodeSends, timeline, silenceStarts, modelStats, availability, chattiest,
};
