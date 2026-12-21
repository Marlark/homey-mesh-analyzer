'use strict';

const test = require('node:test');
const assert = require('node:assert');
const RouteAccess = require('../lib/RouteAccess');
const Pinger = require('../lib/Pinger');
const { pingTarget } = require('../lib/Pinger');

const node = (id, extra = {}) => ({
  id, protocol: 'zwave', role: 'router', sleepy: false, ...extra,
});
const latest = {
  nodes: [
    node('zwave:1', { role: 'coordinator' }),
    node('zwave:115', { role: 'endDevice' }),
    node('zwave:7', { sleepy: true }),
    node('zigbee:00aa', { protocol: 'zigbee' }),
    node('matter:abc', { protocol: 'matter' }),
    node('zwave:x1'),
  ],
};

/** A RouteAccess with a fake Homey. `behave` decides what each command does. */
function setup({ key = 'SECRET-KEY', behave = async () => ({}), time = 1000 } = {}) {
  const sent = [];
  const logged = [];
  const stored = new Map(key ? [['routesToken', key]] : []);
  const access = new RouteAccess({
    settings: { get: (k) => stored.get(k), set: (k, v) => stored.set(k, v), unset: (k) => stored.delete(k) },
    getAddress: async () => 'http://homey',
    createApi: async () => ({ zwave: { runCommand: async (call) => { sent.push(call); return behave(call); } } }),
    log: (...args) => logged.push(args.join(' ')),
  });
  const clock = { now: time };
  const pinger = new Pinger({ access, getLatest: () => latest, now: () => clock.now });
  return {
    access, pinger, sent, logged, clock,
  };
}

test('the guard accepts one ordinary Z-Wave node and refuses everything else', () => {
  assert.deepStrictEqual(pingTarget(latest, 'zwave:115'), { number: 115 });
  assert.deepStrictEqual(pingTarget(latest, 'zwave:1'), { refused: 'hub' });
  assert.deepStrictEqual(pingTarget(latest, 'zwave:7'), { refused: 'sleepy' });
  assert.deepStrictEqual(pingTarget(latest, 'zigbee:00aa'), { refused: 'unsupported' });
  assert.deepStrictEqual(pingTarget(latest, 'matter:abc'), { refused: 'unsupported' });
  assert.deepStrictEqual(pingTarget(latest, 'zwave:99'), { refused: 'unknown' });
  assert.deepStrictEqual(pingTarget(latest, 'zwave:x1'), { refused: 'unknown' });
  assert.deepStrictEqual(pingTarget(latest, { id: 'zwave:115' }), { refused: 'unknown' });
  assert.deepStrictEqual(pingTarget(null, 'zwave:115'), { refused: 'unknown' });
});

test('a ping sends exactly one fixed command and times the answer', async () => {
  const { pinger, sent } = setup();
  const reply = await pinger.ping('zwave:115');
  assert.strictEqual(reply.result, 'answered');
  assert.ok(reply.ms >= 0);
  assert.strictEqual(sent.length, 1);
  assert.deepStrictEqual(sent[0], {
    command: 'sendCommand',
    opts: { nodeId: 115, command: [0], flags: { supervision: false } },
    $timeout: 15000,
  });
});

test('nothing from the caller reaches the command, and refused nodes send nothing', async () => {
  const { pinger, sent } = setup();
  await pinger.ping('zwave:115');
  for (const id of ['zwave:1', 'zwave:7', 'zigbee:00aa', 'matter:abc', 'zwave:99']) {
    assert.notStrictEqual((await pinger.ping(id)).result, 'answered', id);
  }
  assert.strictEqual(sent.length, 1);
  // The access object does not take a command from a caller either.
  const { access, sent: sentRaw } = setup();
  await access.pingZwave(115, { command: 'removeNode' });
  assert.strictEqual(sentRaw[0].command, 'sendCommand');
  assert.deepStrictEqual(sentRaw[0].opts.command, [0]);
  assert.strictEqual((await access.pingZwave('115; 1')).ok, false);
  assert.strictEqual((await access.pingZwave(1)).ok, false);
  assert.strictEqual(sentRaw.length, 1);
});

test('without a saved key no command is sent', async () => {
  const { pinger, sent } = setup({ key: null });
  assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'no_token' });
  assert.strictEqual(sent.length, 0);
});

test('a timeout means no answer, and it does not change the route state', async () => {
  const timeout = async () => { throw Object.assign(new Error('Timeout after 15000ms'), { statusCode: 408 }); };
  const { access, pinger, clock } = setup({ behave: timeout });
  assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'no_answer' });
  assert.deepStrictEqual(access.status(), { saved: true, state: 'untested' });
  // The key still works afterwards.
  clock.now += 10000;
  assert.strictEqual(access.client !== null, true);
});

test('a refused key is reported and stops later use, and the key is never in the output', async () => {
  const denied = async () => { throw new Error('Missing Scopes for SECRET-KEY'); };
  const { access, pinger, logged, clock } = setup({ behave: denied });
  const reply = await pinger.ping('zwave:115');
  assert.deepStrictEqual(reply, { result: 'missing_scope' });
  assert.strictEqual(access.status().state, 'missing_scope');
  assert.doesNotMatch(JSON.stringify([reply, access.status(), logged]), /SECRET-KEY/);
  clock.now += 10000;
  assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'missing_scope' });
});

test('a radio that says the node did not confirm counts as no answer', async () => {
  for (const message of ['TRANSMIT_COMPLETE_NO_ACK', 'TRANSMIT_COMPLETE_FAIL']) {
    const { pinger } = setup({ behave: async () => { throw new Error(message); } });
    assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'no_answer' }, message);
  }
});

test('other errors are reported as an error', async () => {
  const { pinger } = setup({ behave: async () => { throw new Error('boom'); } });
  assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'error' });
});

test('one ping at a time, and a short pause after each', async () => {
  let release;
  const slow = () => new Promise((resolve) => { release = resolve; });
  const { pinger, sent, clock } = setup({ behave: slow });
  const first = pinger.ping('zwave:115');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'busy' });
  release({});
  assert.strictEqual((await first).result, 'answered');
  assert.deepStrictEqual(await pinger.ping('zwave:115'), { result: 'busy' });
  clock.now += 3001;
  const again = pinger.ping('zwave:115');
  await new Promise((r) => setImmediate(r));
  release({});
  assert.strictEqual((await again).result, 'answered');
  assert.strictEqual(sent.length, 2);
});
