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
