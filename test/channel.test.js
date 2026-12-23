'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { mapZigbee } = require('../lib/collectors/ZigbeeCollector');
const { unavailable } = require('../lib/collectors/common');
const { buildSnapshot } = require('../lib/engine/TopologyBuilder');

const state = (controllerState) => ({ zigbee_ready: true, nodes: {}, controllerState });

test('the Zigbee channel is read, and nothing else from the controller state', () => {
  const result = mapZigbee(state({ channel: 25, networkKey: 'SECRET-KEY', panId: 123, routes: {} }));
  assert.strictEqual(result.channel, 25);
  const snapshot = buildSnapshot({ zigbee: result, zwave: unavailable() });
  assert.strictEqual(snapshot.zigbeeChannel, 25);
  assert.doesNotMatch(JSON.stringify(snapshot), /SECRET-KEY|panId/);
});

test('a channel that is not a whole number from 11 to 26 is left out', () => {
  for (const channel of ['25', 10, 27, 12.5, null, undefined, NaN]) {
    assert.strictEqual(mapZigbee(state({ channel })).channel, null, String(channel));
  }
  assert.strictEqual(mapZigbee(state(undefined)).channel, null);
});

test('without Zigbee the snapshot has no channel', () => {
  assert.strictEqual(buildSnapshot({ zigbee: unavailable(), zwave: unavailable() }).zigbeeChannel, null);
});

test('Wi-Fi channels that a Zigbee channel can overlap', async () => {
  const { wifiOverlap, range } = await import('../web-ui/src/zigbeeChannel.js');
  assert.deepStrictEqual(wifiOverlap(25), { overlaps: [12, 13], clear: true });
  assert.deepStrictEqual(wifiOverlap(26), { overlaps: [13], clear: true });
  assert.strictEqual(wifiOverlap(15).clear, true);
  assert.strictEqual(wifiOverlap(20).clear, true);
  assert.strictEqual(wifiOverlap(11).clear, false);
  assert.strictEqual(wifiOverlap(14).clear, false);
  assert.strictEqual(wifiOverlap(10), null);
  assert.strictEqual(wifiOverlap('25'), null);
  assert.strictEqual(range([12, 13]), '12–13');
  assert.strictEqual(range([13]), '13');
  assert.strictEqual(range([]), null);
});

test('the Wi-Fi channel of the user is compared with the Zigbee channel', async () => {
  const { wifiConflict } = await import('../web-ui/src/zigbeeChannel.js');
  assert.strictEqual(wifiConflict(25, 6), false);
  assert.strictEqual(wifiConflict(17, 6), true); // Zigbee 17 sits in the middle of Wi-Fi 6
  assert.strictEqual(wifiConflict(22, 11), true);
  assert.strictEqual(wifiConflict(25, 11), false);
  for (const wifi of [0, undefined, null, 14, 2.5]) assert.strictEqual(wifiConflict(17, wifi), null, String(wifi));
  assert.strictEqual(wifiConflict(undefined, 6), null);
  const Config = require('../lib/Config');
  const config = (stored) => new Config({ get: () => stored, set() {} }).get().wifiChannel;
  assert.deepStrictEqual([config({}), config({ wifiChannel: 6 }), config({ wifiChannel: 14 })], [0, 6, 0]);
});

test('several Wi-Fi channels are checked one by one', async () => {
  const { wifiConflicts } = await import('../web-ui/src/zigbeeChannel.js');
  assert.deepStrictEqual(wifiConflicts(25, [1, 4, 7]), { overlapping: [], given: [1, 4, 7] });
  assert.deepStrictEqual(wifiConflicts(25, [1, 13]).overlapping, [13]);
  assert.deepStrictEqual(wifiConflicts(25, [0, 14, 'x', 7]).given, [7]);
  assert.strictEqual(wifiConflicts(25, []), null);
  assert.strictEqual(wifiConflicts(undefined, [1]), null);
  const { parseChannels } = await import('../web-ui/src/components/SettingsForm.jsx').catch(() => ({}));
  if (parseChannels) assert.deepStrictEqual(parseChannels('7, 1 4;4 99'), [1, 4, 7]);
});

test('Config keeps a list of Wi-Fi channels and still reads the old single number', () => {
  const Config = require('../lib/Config');
  const make = (stored) => {
    let data = stored;
    return new Config({ get: () => data, set: (_k, v) => { data = v; } });
  };
  assert.deepStrictEqual(make({}).get().wifiChannels, []);
  assert.deepStrictEqual(make({ wifiChannel: 6 }).get().wifiChannels, [6]);
  const config = make({});
  assert.deepStrictEqual(config.set({ wifiChannels: [7, 1, 4, 4] }).wifiChannels, [1, 4, 7]);
  assert.strictEqual(config.get().wifiChannel, 1);
  assert.deepStrictEqual(config.set({ wifiChannels: [1, 99] }).wifiChannels, [1, 4, 7]); // not valid: unchanged
  assert.deepStrictEqual(config.set({ wifiChannels: [] }).wifiChannels, []);
  assert.deepStrictEqual(config.set({ wifiChannel: 11 }).wifiChannels, [11]);
  const imported = make({});
  const { skipped } = imported.importAll({ app: 'io.github.marlark.mesh.analyzer', config: { wifiChannels: [2, 9] } });
  assert.deepStrictEqual([imported.get().wifiChannels, skipped], [[2, 9], []]);
});
