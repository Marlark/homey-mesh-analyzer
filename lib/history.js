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
  for (const state of states) {
    const node = state.radios[protocol] && state.nodes.get(id);
    if (!node) continue;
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

module.exports = {
  compact, nodeHistory, routeStability, nodeSends, timeline, silenceStarts, modelStats, availability, chattiest,
};
