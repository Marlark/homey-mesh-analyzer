// Invented data for development. It follows the MeshSnapshot type in lib/types.js.
const HOUR = 60 * 60 * 1000;

function node(protocol, address, name, role, extra = {}) {
  return {
    id: `${protocol}:${address}`,
    protocol,
    address,
    name,
    zone: null,
    deviceId: `mock-${protocol}-${address}`,
    role,
    sleepy: role === 'endDevice',
    unreachable: false,
    lastSeen: Date.now(),
    stats: null,
    ...extra,
  };
}

const edge = (source, target, routeKnown = true) => ({
  source, target, protocol: source.split(':')[0], routeKnown,
});

function snapshot(timestamp) {
  const nodes = [
    node('zigbee', 0, 'Homey', 'coordinator'),
    node('zigbee', 1, 'Hallway plug', 'router', { stats: { tx: 200, txError: 2 } }),
    node('zigbee', 2, 'Kitchen plug', 'router', { stats: { tx: 80, txError: 8 } }),
    node('zigbee', 30, 'Cellar sensor', 'endDevice', {
      lastSeen: timestamp - 96 * HOUR, battery: { level: 80, alarm: false, updatedAt: timestamp - 90 * 24 * HOUR, types: ['CR2032'] },
    }),
    node('zigbee', 31, 'Attic sensor', 'endDevice', { stats: { tx: 60, txError: 11 }, battery: { level: 12, alarm: false, updatedAt: timestamp, types: ['AAA', 'AAA'] } }),
    node('zwave', 1, 'Homey', 'coordinator'),
    node('zwave', 2, 'Porch dimmer', 'unknown'),
    node('zwave', 3, 'Garage door', 'endDevice', { battery: { level: 45, alarm: false, updatedAt: timestamp, types: ['CR123A'] } }),
    node('zwave', 4, 'Old socket', 'unknown', { unreachable: true, deviceId: null }),
    node('zwave', 5, 'Node 5', 'unknown', {
      deviceId: null, stats: { tx: 100, txError: 90 }, recent: { tx: 40, txError: 36, since: timestamp - 24 * HOUR },
    }),
  ];
  const edges = [
    edge('zigbee:1', 'zigbee:0'),
    edge('zigbee:2', 'zigbee:0'),
    edge('zigbee:30', 'zigbee:2'),
    edge('zigbee:31', 'zigbee:0'),
    edge('zwave:2', 'zwave:1', false),
    edge('zwave:3', 'zwave:1', false),
    edge('zwave:4', 'zwave:1', false),
    edge('zwave:5', 'zwave:1', false),
  ];
  // Garage door reaches Homey through Porch dimmer. The other routes are unknown.
  edges.splice(edges.findIndex((e) => e.source === 'zwave:2'), 2,
    edge('zwave:2', 'zwave:1'), edge('zwave:3', 'zwave:2'));
  Object.assign(nodes.find((n) => n.id === 'zwave:2'), { role: 'router', neighbors: 3 });
  const inRange = {
    1: [2, 5], 2: [1, 3, 5], 3: [2], 4: [], 5: [1, 2],
  };
  for (const n of nodes.filter((other) => other.protocol === 'zwave')) {
    n.neighborIds = inRange[n.address].map((a) => `zwave:${a}`);
    n.neighbors = n.neighborIds.length;
  }
  for (let i = 10; i < 23; i++) {
    nodes.push(node('zigbee', i, `Sensor ${i - 9}`, 'endDevice'));
    edges.push(edge(`zigbee:${i}`, 'zigbee:1'));
  }

  nodes.push(
    node('matter', 'homey', 'Homey', 'coordinator', { address: 0, deviceId: null }),
    node('matter', 'lock1', 'Front door lock', 'unknown', { network: 'thread', unreachable: true, address: 11 }),
    node('matter', 'lock2', 'Back door lock', 'unknown', { network: 'thread', address: 12 }),
  );
  edges.push(edge('matter:lock1', 'matter:homey', false), edge('matter:lock2', 'matter:homey', false));

  const anomaly = (type, severity, nodeId, details) => ({
    type, severity, nodeId, nodeName: nodes.find((n) => n.id === nodeId).name, timestamp, details,
  });
  const zones = {
    'Hallway plug': 'Hallway',
    'Kitchen plug': 'Kitchen',
    'Cellar sensor': 'Cellar',
    'Attic sensor': 'Attic',
    'Porch dimmer': 'Porch',
    'Garage door': 'Garage',
    'Old socket': 'Living room',
  };
  for (const n of nodes) {
    if (n.role !== 'coordinator') {
      // The sensors share two rooms, so that the zone boxes of the graph can be shown.
      const sensor = /^Sensor (\d+)$/.exec(n.name);
      n.zone = sensor ? (Number(sensor[1]) <= 6 ? 'Hallway' : 'Living room') : zones[n.name] ?? null; // Node 5 has no device, so no zone
    }
  }

  Object.assign(nodes.find((n) => n.id === 'zigbee:30'), { manufacturer: 'LUMI', model: 'lumi.sensor_ht.agl02', app: 'Aqara & Xiaomi', firmware: '0.0.0_0025' });

  const anomalies = [
    anomaly('overloaded_router', 'warning', 'zigbee:1', { children: 13 }),
    anomaly('silent_node', 'critical', 'zigbee:30', { reason: 'not_seen', hoursSilent: 96 }),
    anomaly('silent_node', 'critical', 'zwave:4', { reason: 'no_ack', hoursSilent: null }),
    anomaly('silent_node', 'critical', 'matter:lock1', { reason: 'no_ack', hoursSilent: null }),
    anomaly('tx_failure', 'warning', 'zwave:5', { failed: 36, sent: 40, since: timestamp - 24 * HOUR }),
    anomaly('low_battery', 'warning', 'zigbee:31', { level: 12, alarm: false, updatedAt: timestamp }),
  ];

  if (Date.now() - timestamp > 2 * HOUR) {
    edges.find((e) => e.source === 'zigbee:10').target = 'zigbee:2';
    anomalies.splice(1, 1);
  }

  return {
    timestamp,
    radios: { zigbee: true, zwave: true, matter: true },
    zigbeeChannel: 25,
    zwaveRoutes: true,
    nodes,
    edges,
    anomalies,
    metrics: {
      score: 70, zigbeeNodes: 17, zwaveNodes: 4, matterNodes: 2, anomalies: anomalies.length, radioScores: { zigbee: 75, zwave: 90, matter: 100 },
    },
  };
}

/** Five days of hours, with more trouble in the evenings. */
function hourly() {
  const now = Math.floor(Date.now() / HOUR) * HOUR;
  return Array.from({ length: 120 }, (_, i) => {
    const at = now - (119 - i) * HOUR;
    const evening = [18, 19, 20, 21].includes(new Date(at).getHours());
    return {
      at, tx: 40, failed: evening ? 9 + (i % 5) : (i % 7 === 0 ? 2 : 0), problems: evening && i % 3 === 0 ? 2 : 0,
    };
  });
}

/** Answers the same paths as api.js. */
export function createMockApi() {
  let timestamps = Array.from({ length: 12 }, (_, i) => Date.now() - (11 - i) * HOUR);
  const latest = () => snapshot(timestamps.at(-1));

  let saved = false;
  let config = {
    maxChildren: 12,
    silentHours: 24,
    silentHoursSleepy: 72,
    flapChanges: 2,
    txErrorPercent: 50,
    batteryPercent: 20,
    quietFrom: 22,
    quietTo: 7,
    startupGraceMinutes: 30,
    outageNodes: 5,
    zoneOutageNodes: 3,
    slowAnswerMs: 0,
    staleReportDays: 3,
    reminderDays: 3,
    wifiChannel: 11,
    notify: true,
    weeklyReport: true,
    monthlyReport: false,
    timeline: true,
    dailySummary: false,
    important: [],
    nodeNotes: { 'zigbee:31': 'Behind the fridge in the kitchen' },
    mutedTypes: [],
    latencyNodes: ['zwave:3'],
    ignored: [],
    ignoredTypes: {},
    silentHoursByNode: { 'zigbee:30': 90 },
    plannedSilence: {},
    plannedPeriods: {},
  };
  const mark = (note, at) => ({
    at,
    note,
    before: { scans: 96, score: 70, anomalies: 3.1 },
    after: { scans: 12, score: 85, anomalies: 1.2 },
    afterHours: 3,
    complete: false,
    problems: { appeared: [], cleared: ['Old socket'] },
  });
  let pausedUntil = null;
  let seenNews = false;
  let pausedNodes = {};
  let pausedZones = {};
  let acked = [];
  let ticked = [];
  let marks = [
    mark('Moved the router in the hallway', Date.now() - 3 * 60 * 60 * 1000),
    { ...mark('', Date.now() - 30 * 60 * 60 * 1000), note: undefined, kind: 'homey_update', from: '13.5.2', to: '13.6.0' },
  ];
  let healing = null;
  let guide = null;
  let plan = { floors: [{ id: 'f1', name: 'Plan 1', image: null }, { id: 'f2', name: 'Plan 2', image: null }], positions: {} };
  let healed = null;

  return async (method, path, body) => {
    const [route, query] = path.split('?');
    if (route === '/routes-token') {
      if (method !== 'GET') saved = method === 'PUT';
      return { saved, state: saved ? 'ok' : 'no_token' };
    }
    if (method === 'POST' && route === '/rescore') return latest();
    if (method === 'POST' && route === '/scan-now') {
      timestamps = [...timestamps, Date.now()];
      return latest();
    }
    if (route === '/config') {
      if (method === 'PUT') config = { ...config, ...body };
      return config;
    }
    if (route === '/config-export') return { app: 'io.github.marlark.mesh.analyzer', format: 1, config };
    if (route === '/config-import') {
      config = { ...config, ...body.data.config };
      return { config, skipped: [] };
    }
    if (route === '/floor-plan') {
      if (method === 'GET' && !plan.touched && Object.keys(plan.positions).length === 0) {
        // The demo starts with the nodes spread over the two floors.
        const list = latest().nodes;
        const positions = {};
        list.forEach((n, i) => {
          const half = Math.ceil(list.length / 2);
          const k = i < half ? i : i - half;
          const cols = 5;
          positions[n.id] = { floor: i < half ? 'f1' : 'f2', x: 0.12 + (k % cols) * 0.19, y: 0.12 + Math.floor(k / cols) * 0.18 };
        });
        plan = { ...plan, positions };
      }
      if (method === 'PUT') {
        plan.touched = true;
        const kept = new Map(plan.floors.map((f) => [f.id, f.image]));
        plan = {
          floors: body.floors.map((f) => ({ id: f.id, name: f.name, image: 'image' in f ? f.image : kept.get(f.id) ?? null })),
          positions: body.positions || {},
        };
      }
      return plan;
    }
    if (route === '/heals') {
      // The result is saved a little after the heal ends, as in the app.
      return healed && Date.now() - healed.at > 3000 ? [{
        nodeId: healed.nodeId,
        name: 'Node',
        startedAt: healed.at - 8000,
        at: healed.at,
        result: 'done',
        before: { parentId: 'zwave:5', parentName: 'Hall lamp', hops: 3 },
        after: { parentId: 'zwave:1', parentName: 'Homey', hops: 1 },
        changed: true,
        latency: { before: 140, after: 60 },
      }] : [];
    }
    if (route === '/node-flows') {
      return { available: true, flows: [{ name: 'Hall light when the door opens', enabled: true, kind: 'flow' }, { name: 'Night alarm', enabled: false, kind: 'advanced' }] };
    }
    if (route === '/move-guide') {
      if (method === 'POST') {
        guide = {
          nodeId: body.nodeId, status: 'watching', startedAt: Date.now(), readyAt: Date.now() + 20000, before: { parentId: 'zwave:5', parentName: 'Hall lamp', hops: 3 }, after: null,
        };
        setTimeout(() => {
          guide = {
            ...guide, status: 'done', finishedAt: Date.now(), after: { parentId: 'zwave:1', parentName: 'Homey', hops: 1 }, changed: true, hopsChange: -2, latency: { before: 140, after: 60 },
          };
        }, 20000);
        return guide;
      }
      if (method === 'DELETE') guide = null;
      return guide;
    }
    if (route === '/battery-lifetimes') {
      return [{ manufacturer: 'Acme', model: 'Door sensor', batteries: 3, nodes: 2, averageDays: 410, shortestDays: 380, longestDays: 450 }];
    }
    if (route === '/repair-order') {
      return [
        { nodeId: 'zwave:3', name: 'Garage door', score: 13, reasons: [{ type: 'route_flapping', changes: 8 }, { type: 'slow', recent: 310, base: 52 }] },
        { nodeId: 'zwave:5', name: 'Node 5', score: 5, reasons: [{ type: 'tx_failure' }] },
      ];
    }
    if (route === '/battery-drain') {
      return [{ id: 'zigbee:31', name: 'Hallway sensor', model: 'Door sensor', perDay: 1.4, normalPerDay: 0.3, times: 4.7 }];
    }
    if (route === '/test-alarm') return { result: 'sent' };
    if (route === '/node-note') {
      const notes = { ...config.nodeNotes };
      if (String(body.note || '').trim()) notes[body.nodeId] = String(body.note).trim().slice(0, 300);
      else delete notes[body.nodeId];
      config = { ...config, nodeNotes: notes };
      return config;
    }
    if (route === '/ignore') {
      const others = config.ignored.filter((id) => id !== body.nodeId);
      config = { ...config, ignored: body.ignored ? [...others, body.nodeId] : others };
      return config;
    }
    if (route === '/month') {
      const node = (name, answered, failed) => ({
        id: name, name, answered, failed,
      });
      return {
        enabled: config.monthlyReport,
        current: {
          month: '2027-01', since: Date.UTC(2027, 0, 1), counted: 12, health: { average: 91, lowest: 74 }, best: node('Hallway plug', 100, 0), worst: node('Garden sensor', 82.4, 12),
        },
        previous: {
          month: '2026-12', since: Date.UTC(2026, 11, 1), counted: 12, health: { average: 88, lowest: 61 }, best: node('Kitchen plug', 100, 0), worst: node('Garage lamp', 76.1, null),
        },
      };
    }
    if (route === '/whats-new') {
      if (method === 'PUT') seenNews = true;
      return { entries: seenNews ? [] : [{ version: '0.3.13', en: 'Example of the text about a new version.', sv: 'Exempel på texten om en ny version.' }] };
    }
    if (route === '/important') {
      const rest = config.important.filter((id) => id !== body.nodeId);
      config = { ...config, important: body.important ? [...rest, body.nodeId] : rest };
      return config;
    }
    if (route === '/ignore-type') {
      const types = (config.ignoredTypes[body.nodeId] || []).filter((type) => type !== body.type);
      if (body.ignored) types.push(body.type);
      const all = { ...config.ignoredTypes, [body.nodeId]: types };
      if (types.length === 0) delete all[body.nodeId];
      config = { ...config, ignoredTypes: all };
      return config;
    }
    if (route === '/node-pause') {
      if (method === 'PUT') {
        const next = { ...pausedNodes };
        if (body.hours) next[body.nodeId] = Date.now() + body.hours * 60 * 60 * 1000;
        else delete next[body.nodeId];
        pausedNodes = next;
      }
      return pausedNodes;
    }
    if (route === '/route-stability') {
      return {
        since: Date.now() - 6 * 24 * 60 * 60 * 1000,
        known: 9,
        nodes: latest().nodes.filter((n) => n.role !== 'coordinator').slice(0, 3)
          .map((n, i) => ({ id: n.id, name: n.name, changes: 7 - i * 3 })),
      };
    }
    if (route === '/timeline') return { since: hourly()[0].at, hours: hourly() };
    if (route === '/node-history') {
      const at = Date.now();
      return {
        since: at - 3 * 60 * 60 * 1000,
        scans: 12,
        routeChanges: 1,
        sends: hourly().slice(-48).map(({ at: hour, tx, failed }) => ({ at: hour, tx, failed })),
        events: [
          { at: at - 30 * 60 * 1000, type: 'answers' },
          { at: at - 90 * 60 * 1000, type: 'silent' },
          { at: at - 120 * 60 * 1000, type: 'route', from: 'Homey', to: 'Node 2' },
        ],
      };
    }
    if (route === '/heal') {
      if (method === 'GET') return { running: healing, last: healed };
      healing = { nodeId: body.nodeId, startedAt: Date.now() };
      setTimeout(() => { healed = { nodeId: body.nodeId, result: 'done', at: Date.now() }; healing = null; }, 8000);
      return { result: 'started' };
    }
    if (route === '/ping') {
      return new Promise((resolve) => { setTimeout(() => resolve({ result: 'answered', ms: 48 }), 600); });
    }
    if (route === '/planned-silence') {
      const planned = { ...config.plannedSilence };
      if (body.from === null) delete planned[body.nodeId];
      else planned[body.nodeId] = { from: body.from, to: body.to, ...(body.days?.length < 7 ? { days: body.days } : {}) };
      config = { ...config, plannedSilence: planned };
      return config;
    }
    if (route === '/gone-choices') return [{ id: 'zwave:99', name: 'Old plug', note: null }];
    if (route === '/move-choices') return { moved: ['nodeNotes'], kept: [], config, paused: pausedNodes };
    if (route === '/clear-history') return { cleared: true };
    if (route === '/history-export') return { app: 'io.github.marlark.mesh.analyzer', format: 1, kind: 'history', health: [], marks: [] };
    if (route === '/history-import') return { imported: body.part };
    if (route === '/planned-period') {
      const periods = { ...config.plannedPeriods };
      if (body.start === null) delete periods[body.nodeId];
      else periods[body.nodeId] = { start: body.start, end: body.end };
      config = { ...config, plannedPeriods: periods };
      return config;
    }
    if (route === '/silent-suggestions') {
      return { since: Date.now() - 6 * 24 * 60 * 60 * 1000, nodes: [{ id: 'zigbee:30', name: 'Bathroom sensor', limit: 24, suggested: 60, gaps: 3 }] };
    }
    if (route === '/silent-hours') {
      const own = { ...config.silentHoursByNode };
      if (body.hours === null) delete own[body.nodeId];
      else own[body.nodeId] = body.hours;
      config = { ...config, silentHoursByNode: own };
      return config;
    }
    if (route === '/marks') {
      if (method === 'POST') marks = [mark(body.note, Date.now()), ...marks];
      if (method === 'DELETE') marks = marks.filter((m) => m.at !== Number(query.split('=')[1]));
      return marks;
    }
    if (route === '/diagnostics') {
      const at = Date.now();
      return {
        appVersion: '0.1.0',
        homeyVersion: '13.6.0',
        nodeVersion: 'v22.12.0',
        lastScan: { at, ms: 420, ok: true, error: null },
        radios: { zigbee: { available: true, nodes: 8 }, zwave: { available: true, nodes: 6 }, matter: { available: true, nodes: 2 } },
        routes: { saved, state: saved ? 'ok' : 'no_token' },
        history: { count: 12, oldest: at - 3 * 60 * 60 * 1000, newest: at },
        lastError: null,
        log: [{ at, level: 'info', text: 'Mesh Analyzer started' }],
      };
    }
    if (route === '/zone-pause') {
      if (method === 'PUT') {
        const others = Object.entries(pausedZones).filter(([zone]) => zone !== body.zone);
        pausedZones = Object.fromEntries(body.hours ? [...others, [body.zone, Date.now() + body.hours * 3600000]] : others);
      }
      return pausedZones;
    }
    if (route === '/solved') {
      const at = Date.now();
      const entry = (hours, type, name) => ({
        at: at - hours * 3600000, type, nodeId: name, name, since: at - (hours + 5) * 3600000,
      });
      return [entry(60, 'silent_node', 'Garden sensor'), entry(30, 'tx_failure', 'Node 5'), entry(4, 'silent_node', 'Garden sensor')];
    }
    if (route === '/todo') {
      if (method === 'PUT') ticked = body.done ? [...ticked, body.key] : ticked.filter((k) => k !== body.key);
      return [
        {
          key: 'silent_node|a', type: 'silent_node', nodeId: 'a', name: 'Old socket', zone: 'Living room',
        },
        {
          key: 'battery|b', type: 'battery', nodeId: 'b', name: 'Cellar sensor', zone: 'Cellar', level: 12, batteries: ['CR2032'],
        },
      ].map((row) => ({ ...row, done: ticked.includes(row.key) }));
    }
    if (route === '/ack') {
      if (method === 'PUT') {
        const key = `${body.type}|${body.nodeId}`;
        acked = acked.filter((k) => k !== key);
        if (body.acked) acked = [...acked, key];
      }
      return acked;
    }
    if (route === '/pause') {
      if (method === 'PUT') pausedUntil = body.minutes ? Date.now() + body.minutes * 60000 : null;
      return { until: pausedUntil };
    }
    if (route === '/latency') {
      const hour = 60 * 60 * 1000;
      const points = Array.from({ length: 48 }, (_, i) => [Date.now() - (47 - i) * hour, i === 20 || i === 21 ? null : 40 + ((i * 7) % 25) + (i > 35 ? 30 : 0)]);
      return { nodes: config.latencyNodes.length ? [{ id: 'zwave:3', name: 'Garage door', skipped: null, points }] : [] };
    }
    if (route === '/latency-nodes') {
      const on = new Set(config.latencyNodes);
      if (body.on) on.add(body.nodeId); else on.delete(body.nodeId);
      config = { ...config, latencyNodes: [...on].slice(0, 3) };
      return config;
    }
    if (route === '/health-long') {
      const now = Math.floor(Date.now() / HOUR) * HOUR;
      return {
        hours: Array.from({ length: 90 * 24 }, (_, i) => {
          const at = now - (90 * 24 - 1 - i) * HOUR;
          const base = 96 - (i / (90 * 24)) * 14;
          return [at, Math.round(base * 10) / 10, Math.round(base - 6)];
        }),
      };
    }
    if (route === '/comebacks') {
      return { since: Date.now() - 6 * 24 * 60 * 60 * 1000, nodes: [{ id: 'zigbee:a', name: 'Bathroom sensor', comebacks: 4, last: Date.now() - 5 * 60 * 60 * 1000 }] };
    }
    if (route === '/problem-durations') {
      return {
        since: Date.now() - 6 * 24 * 60 * 60 * 1000,
        types: [
          { type: 'silent_node', count: 9, median: 1.5, longest: 30.2, buckets: [3, 4, 1, 1] },
          { type: 'route_flapping', count: 5, median: 0.5, longest: 2, buckets: [4, 1, 0, 0] },
        ],
      };
    }
    if (route === '/export-csv') {
      const kind = new URLSearchParams(query).get('kind');
      return { filename: `mesh-${kind}.csv`, csv: 'time_utc,value\r\n2026-01-01T00:00:00.000Z,90\r\n' };
    }
    if (route === '/availability') {
      return {
        since: Date.now() - 6 * 24 * 60 * 60 * 1000,
        nodes: [
          { id: 'zigbee:a', name: 'Bathroom sensor', scans: 500, percent: 91.4 },
          { id: 'zigbee:b', name: 'Hall lamp', scans: 500, percent: 99.2 },
          { id: 'zigbee:c', name: 'Kitchen lamp', scans: 500, percent: 100 },
        ],
      };
    }
    if (route === '/chatty-nodes') {
      return {
        since: Date.now() - 24 * 60 * 60 * 1000,
        nodes: [
          { id: 'zigbee:a', name: 'Bathroom sensor', perHour: 412.5, hours: 23.5 },
          { id: 'zigbee:b', name: 'Hall lamp', perHour: 38, hours: 23.5 },
        ],
      };
    }
    if (route === '/model-stats') {
      return {
        since: Date.now() - 6 * 24 * 60 * 60 * 1000,
        models: [
          { manufacturer: 'LUMI', model: 'lumi.sensor_ht.agl02', nodes: 2, scans: 800, silentShare: 6.5, tx: 400, failed: 120, failedShare: 30 },
          { manufacturer: 'IKEA of Sweden', model: 'TRADFRI bulb E27', nodes: 5, scans: 2000, silentShare: 0.4, tx: 3000, failed: 90, failedShare: 3 },
          { manufacturer: null, model: 'fibaro-door-window', nodes: 1, scans: 400, silentShare: 0, tx: 5, failed: 0, failedShare: null },
        ],
      };
    }
    if (route === '/silence-times') {
      const day = 24 * 60 * 60 * 1000;
      const events = [];
      for (let d = 1; d <= 5; d += 1) {
        const night = new Date(Date.now() - d * day);
        night.setHours(3, 20, 0, 0);
        events.push({ id: 'zigbee:31', name: 'Attic sensor', at: night.getTime() });
        if (d % 2) events.push({ id: 'zigbee:30', name: 'Garage sensor', at: night.getTime() + 600000 });
      }
      return { since: Date.now() - 6 * day, events };
    }
    if (route === '/new-devices') return [{ id: 'zigbee:31', addedAt: Date.now() - 20 * 60 * 60 * 1000 }];
    if (route === '/battery-replaced') {
      return { 'zigbee:31': { at: Date.now() - 40 * 86400000, followedDays: 410, whole: true } };
    }
    if (route === '/battery-forecast') return { 'zigbee:31': 24, 'zwave:3': 210 };
    if (route === '/report-anonymous') {
      return {
        appVersion: '0.1.0',
        homeyVersion: '12.4.0',
        scan: {
          radios: { zigbee: true, zwave: true },
          zigbeeChannel: 25,
          zwaveRoutes: true,
          metrics: { score: 75 },
          nodes: [
            { id: 'Node A', zone: 'Zone A', protocol: 'zigbee', role: 'router' },
            { id: 'Node B', zone: 'Zone A', protocol: 'zigbee', role: 'endDevice', battery: { level: 12 } },
            { id: 'Node C', zone: null, protocol: 'zwave', role: 'router', unreachable: true },
          ],
          anomalies: [{ type: 'silent_node', node: 'Node C' }, { type: 'low_battery', node: 'Node B' }],
        },
      };
    }
    if (route === '/report') return { sent: true };
    if (route === '/metrics') {
      // Scans every 15 minutes, with one pause while the app was stopped.
      const scores = [90, 90, 90, 85, 85, 85, 70, 70, 75, 80, 80, 75];
      return scores.map((score, i) => ({
        timestamp: timestamps.at(-1) - ((11 - i) * 15 + (i < 4 ? 90 : 0)) * 60 * 1000, score, anomalies: 4,
      }));
    }
    if (route === '/latest') return latest();
    if (route === '/anomalies') return latest().anomalies;
    if (route === '/history') {
      const at = new URLSearchParams(query).get('at');
      return at ? snapshot(Number(at)) : { timestamps };
    }
    throw new Error(`Unknown path ${path}`);
  };
}
