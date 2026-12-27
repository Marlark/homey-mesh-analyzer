'use strict';

/** 0 -> A, 25 -> Z, 26 -> AA */
function letters(index) {
  const head = index >= 26 ? letters(Math.floor(index / 26) - 1) : '';
  return head + String.fromCharCode(65 + (index % 26));
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Addresses that can point to a person or a home, whatever text they stand in.
const PATTERNS = [
  /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, // e-mail
  /\bhttps?:\/\/\S+/gi,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, // Homey id
  /\b(?:[0-9a-f]{2}[:-]){5,}[0-9a-f]{2}\b/gi, // IEEE or MAC address
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, // IP address
];

/**
 * A report that can be shared. Only the fields listed here are copied, names and
 * zones become letters, and they are also removed from the log lines.
 *
 * @param {object} options
 * @param {object} options.diagnostics From app.diagnostics()
 * @param {import('./types').MeshSnapshot|null} options.snapshot
 * @param {string[]} [options.oldNames] Names from older scans
 * @param {{node: string, zone: string}} [options.words]
 */
function anonymousReport({
  diagnostics, snapshot, oldNames = [], words = { node: 'Node', zone: 'Zone' },
}) {
  const nodes = snapshot?.nodes ?? [];
  const replacements = new Map(); // lower case text -> what replaces it
  const alias = (text, label) => {
    const key = String(text || '').toLowerCase();
    // The coordinator is always called Homey, which names nobody.
    if (key && key !== 'homey' && !replacements.has(key)) replacements.set(key, label);
  };

  const zones = [...new Set(nodes.map((n) => n.zone).filter(Boolean))];
  const zoneLabel = new Map(zones.map((zone, i) => [zone, `${words.zone} ${letters(i)}`]));
  const labels = new Map(nodes.map((n, i) => [n.id, `${words.node} ${letters(i)}`]));
  for (const node of nodes) {
    const label = labels.get(node.id);
    alias(node.name, label);
    alias(node.id, label);
    // The IEEE address or Homey id alone. A short Z-Wave number is not replaced.
    const address = node.id.slice(node.id.indexOf(':') + 1);
    if (address.length > 6) alias(address, label);
    alias(node.deviceId, label);
  }
  for (const [zone, label] of zoneLabel) alias(zone, label);
  for (const name of oldNames) alias(name, words.node);

  // Longest first, so that "Lamp kitchen" goes before "Lamp".
  const known = [...replacements.keys()].sort((a, b) => b.length - a.length).map(escape);
  const names = known.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${known.join('|')})(?![\\p{L}\\p{N}])`, 'giu')
    : null;
  const clean = (value) => {
    if (typeof value !== 'string') return value ?? null;
    const text = names ? value.replace(names, (found) => replacements.get(found.toLowerCase())) : value;
    return PATTERNS.reduce((result, pattern) => result.replace(pattern, '***'), text);
  };

  const label = (id) => labels.get(id) ?? words.node;
  const pick = (source, keys) => Object.fromEntries(keys.filter((k) => source[k] !== undefined)
    .map((k) => [k, source[k]]));
  const { lastScan, lastError, log = [] } = diagnostics;

  return {
    appVersion: diagnostics.appVersion,
    homeyVersion: diagnostics.homeyVersion,
    nodeVersion: diagnostics.nodeVersion,
    radios: diagnostics.radios,
    routes: { state: diagnostics.routes?.state ?? null },
    history: diagnostics.history,
    lastScan: lastScan && { ...lastScan, error: clean(lastScan.error) },
    lastError: lastError && { ...lastError, text: clean(lastError.text) },
    log: log.map((e) => ({ ...e, text: clean(e.text) })),
    scan: snapshot && {
      ...pick(snapshot, ['timestamp', 'radios', 'zwaveRoutes', 'zigbeeChannel', 'devicesKnown', 'metrics']),
      nodes: nodes.map((n) => ({
        id: labels.get(n.id),
        zone: zoneLabel.get(n.zone) ?? null,
        hasDevice: Boolean(n.deviceId),
        ...pick(n, ['protocol', 'address', 'role', 'neighbors', 'manufacturer', 'model', 'app',
          'network', 'sleepy', 'unreachable', 'lastSeen', 'stats', 'recent', 'battery', 'report']),
        // A model can be a name the user has typed, for virtual devices.
        ...(n.model ? { model: clean(n.model) } : {}),
        ...(n.neighborIds ? { neighborIds: n.neighborIds.map(label) } : {}),
      })),
      edges: (snapshot.edges ?? []).map((e) => ({
        source: label(e.source), target: label(e.target), protocol: e.protocol, routeKnown: e.routeKnown,
      })),
      anomalies: (snapshot.anomalies ?? []).map((a) => ({
        ...pick(a, ['type', 'severity', 'timestamp', 'ignored', 'ignoredType']),
        node: label(a.nodeId),
        details: Object.fromEntries(Object.entries(a.details ?? {})
          .map(([key, value]) => [key, clean(value)])
          .filter(([, value]) => value === null || typeof value !== 'object')),
      })),
    },
  };
}

module.exports = { anonymousReport, letters };
