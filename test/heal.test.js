'use strict';

const test = require('node:test');
const assert = require('node:assert');
const RouteAccess = require('../lib/RouteAccess');
const Pinger = require('../lib/Pinger');

const node = (id, extra = {}) => ({
  id, protocol: 'zwave', role: 'router', sleepy: false, ...extra,
});
const latest = {
  nodes: [
    node('zwave:1', { role: 'coordinator' }),
    node('zwave:115', { role: 'endDevice' }),
    node('zwave:116'),
    node('zwave:7', { sleepy: true }),
    node('zigbee:00aa', { protocol: 'zigbee' }),
  ],
};

function setup({ key = 'SECRET-KEY', behave = async () => ({}), time = 1000 } = {}) {
  const sent = [];
  const logged = [];
  const healed = [];
  const stored = new Map(key ? [['routesToken', key]] : []);
  const access = new RouteAccess({
    settings: { get: (k) => stored.get(k), set: (k, v) => stored.set(k, v), unset: (k) => stored.delete(k) },
    getAddress: async () => 'http://homey',
    createApi: async () => ({ zwave: { runCommand: async (call) => { sent.push(call); return behave(call); } } }),
    log: (...args) => logged.push(args.join(' ')),
  });
  const clock = { now: time };
  const pinger = new Pinger({
    access, getLatest: () => latest, now: () => clock.now, onHealed: (id, result) => healed.push([id, result]),
  });
  return {
    access, pinger, sent, logged, clock, healed,
  };
}

/** Lets the background heal finish. */
const settle = () => new Promise((resolve) => { setImmediate(resolve); });

test('a heal sends exactly the command of the Homey developer tool, for one node', async () => {
  const { pinger, sent, healed } = setup();
  assert.deepStrictEqual(pinger.heal('zwave:115'), { result: 'started' });
  await settle();
  assert.strictEqual(sent.length, 1);
  assert.deepStrictEqual(sent[0], { command: 'heal', opts: { nodeId: 115 }, $timeout: 300000 });
  assert.deepStrictEqual(healed, [['zwave:115', 'done']]);
  assert.deepStrictEqual(pinger.healStatus().running, null);
  assert.strictEqual(pinger.healStatus().last.result, 'done');
});

test('refused nodes send nothing, and nothing from a caller reaches the command', async () => {
  const { pinger, sent, access } = setup();
  for (const id of ['zwave:1', 'zwave:7', 'zigbee:00aa', 'zwave:99', { id: 'zwave:115' }, undefined]) {
    assert.notStrictEqual(pinger.heal(id).result, 'started', String(id));
  }
  await settle();
  assert.strictEqual(sent.length, 0);
  await access.healZwave(115, { command: 'removeNode' });
  assert.strictEqual(sent[0].command, 'heal');
  assert.strictEqual((await access.healZwave('115; 1')).ok, false);
  assert.strictEqual((await access.healZwave(1)).ok, false);
  assert.strictEqual((await access.healZwave(233)).ok, false);
  assert.strictEqual(sent.length, 1);
});

test('without a saved key no heal is sent', async () => {
  const { pinger, sent, healed } = setup({ key: null });
  assert.deepStrictEqual(pinger.heal('zwave:115'), { result: 'started' });
  await settle();
  assert.strictEqual(sent.length, 0);
  assert.deepStrictEqual(healed, []);
});

test('a heal blocks pings and other heals until it ends, and the pinger is free again after', async () => {
  let release;
  let first = true;
  const slow = () => (first ? new Promise((resolve) => { first = false; release = resolve; }) : Promise.resolve({}));
  const { pinger, sent, clock } = setup({ behave: slow });
  assert.deepStrictEqual(pinger.heal('zwave:115'), { result: 'started' });
  await settle();
  assert.strictEqual(pinger.busy, true);
  assert.deepStrictEqual(pinger.healStatus().running, { nodeId: 'zwave:115', startedAt: 1000 });
  assert.deepStrictEqual(pinger.heal('zwave:115'), { result: 'busy' }, 'a double click');
  assert.deepStrictEqual(pinger.heal('zwave:116'), { result: 'busy' });
  assert.deepStrictEqual(await pinger.ping('zwave:116'), { result: 'busy' });
  assert.strictEqual(sent.length, 1);
  release({});
  await settle();
  assert.strictEqual(pinger.busy, false);
  clock.now += 10000;
  assert.strictEqual((await pinger.ping('zwave:116')).result, 'answered');
});

test('a heal is refused while a ping runs', async () => {
  let release;
  const slow = () => new Promise((resolve) => { release = resolve; });
  const { pinger, sent } = setup({ behave: slow });
  const ping = pinger.ping('zwave:115');
  await settle();
  assert.deepStrictEqual(pinger.heal('zwave:116'), { result: 'busy' });
  release({});
  await ping;
  assert.strictEqual(sent.length, 1);
});

test('a timeout, a refused key and other errors end the heal with a result and no crash', async () => {
  const cases = [
    [Object.assign(new Error('Timeout after 300000ms'), { statusCode: 408 }), 'timeout'],
    [new Error('Missing Scopes for SECRET-KEY'), 'missing_scope'],
    [new Error('boom'), 'error'],
  ];
  for (const [err, result] of cases) {
    const { pinger, healed, logged, access } = setup({ behave: async () => { throw err; } });
    pinger.heal('zwave:115');
    await settle();
    assert.strictEqual(pinger.healStatus().last.result, result);
    assert.deepStrictEqual(healed, result === 'timeout' ? [['zwave:115', result]] : [], 'only a heal that ran starts a scan');
    assert.strictEqual(pinger.busy, false);
    assert.doesNotMatch(JSON.stringify([logged, access.status(), pinger.healStatus()]), /SECRET-KEY/);
  }
});

test('a failing follow-up after the heal does not leave the pinger stuck', async () => {
  const { access } = setup();
  const pinger = new Pinger({
    access, getLatest: () => latest, onHealed: async () => { throw new Error('scan failed'); },
  });
  pinger.heal('zwave:115');
  await settle();
  assert.strictEqual(pinger.busy, false);
  assert.strictEqual(pinger.healStatus().last.result, 'done');
});

test('the route needs confirm: true, and the hourly round and the scan never heal', async () => {
  const api = require('../api');
  const calls = [];
  const homey = { app: { pinger: { heal: (id) => { calls.push(id); return { result: 'started' }; }, healStatus: () => ({ running: null, last: null }) } } };
  assert.deepStrictEqual(await api.healNode({ homey, body: { nodeId: 'zwave:115' } }), { result: 'unconfirmed' });
  assert.deepStrictEqual(await api.healNode({ homey, body: { nodeId: 'zwave:115', confirm: 'true' } }), { result: 'unconfirmed' });
  assert.deepStrictEqual(await api.healNode({ homey, body: null }), { result: 'unconfirmed' });
  assert.deepStrictEqual(calls, []);
  assert.deepStrictEqual(await api.healNode({ homey, body: { nodeId: 'zwave:115', confirm: true } }), { result: 'started' });
  assert.deepStrictEqual(calls, ['zwave:115']);
  const fs = require('node:fs');
  for (const file of ['app.js', 'lib/MeshService.js', 'lib/flow.js', 'lib/widgetStatus.js', 'lib/report.js']) {
    assert.doesNotMatch(fs.readFileSync(require('node:path').join(__dirname, '..', file), 'utf8'), /\.heal\(|healZwave/, file);
  }
});

test('a heal in the app reads the routes again when it ends', async () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(source, /onHealed: \(\) => this\.afterHeal\(\)/);
});

test('route changes of a healed node are not flapping, those of other nodes still are', () => {
  const AnomalyDetector = require('../lib/engine/AnomalyDetector');
  const snap = (a, b, healed) => ({
    timestamp: Date.now(),
    nodes: [{ id: 'x', name: 'x', role: 'endDevice' }, { id: 'y', name: 'y', role: 'endDevice' }],
    edges: [{ source: 'x', target: a, routeKnown: true }, { source: 'y', target: b, routeKnown: true }],
    ...(healed ? { healed } : {}),
  });
  const detector = new AnomalyDetector();
  // x and y both change parent twice; the scans in between were taken during a heal of x.
  const history = [snap('a', 'a'), snap('b', 'b', ['x'])];
  const found = detector.detect(snap('a', 'a', ['x']), history);
  assert.deepStrictEqual(found.filter((f) => f.type === 'route_flapping').map((f) => f.nodeId), ['y']);
  // Without the mark both would be flapping, so the mark is what removes x.
  const plain = detector.detect(snap('a', 'a'), [snap('a', 'a'), snap('b', 'b')]);
  assert.deepStrictEqual(plain.filter((f) => f.type === 'route_flapping').map((f) => f.nodeId).sort(), ['x', 'y']);
});

test('a scan is marked with the node that is healing or has just been healed, once', async () => {
  let release;
  let first = true;
  const { pinger, healed } = setup({ behave: () => (first ? new Promise((resolve) => { first = false; release = resolve; }) : Promise.resolve({})) });
  assert.deepStrictEqual(pinger.takeHealScope(), []);
  pinger.heal('zwave:115');
  await settle();
  assert.deepStrictEqual(pinger.takeHealScope(), ['zwave:115'], 'during the heal');
  assert.deepStrictEqual(pinger.takeHealScope(), ['zwave:115'], 'still healing');
  release({});
  await settle();
  assert.deepStrictEqual(healed, [['zwave:115', 'done']]);
  assert.deepStrictEqual(pinger.takeHealScope(), ['zwave:115'], 'the scan after the heal');
  assert.deepStrictEqual(pinger.takeHealScope(), [], 'given out once');
});

test('a refused heal marks nothing and starts no scan', async () => {
  const { pinger, healed } = setup({ key: null });
  pinger.heal('zwave:115');
  await settle();
  assert.deepStrictEqual(healed, []);
  assert.deepStrictEqual(pinger.takeHealScope(), []);
});
