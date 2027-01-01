'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { rememberZone, checkZones } = require('../lib/zoneReturn');

const HOUR = 3600000;
const node = (id, lastSeen, unreachable = false) => ({ id, lastSeen, unreachable });
const members = ['zigbee:a', 'zigbee:b'].map((nodeId) => ({ nodeId, time: 10 * HOUR }));
const zones = rememberZone({}, 'Garage', members, [node('zigbee:a', 10 * HOUR), node('zigbee:b', 10 * HOUR)]);
const radios = { zigbee: true };
const check = (nodes, { known = {}, now = 13 * HOUR, from = zones, read = radios } = {}) => checkZones(from, { nodes, radios: read }, known, now);
const both = [node('zigbee:a', 12 * HOUR), node('zigbee:b', 12 * HOUR)];

test('a zone is back when all its nodes have been heard again', () => {
  assert.deepStrictEqual(check(both).back, [{ zone: 'Garage', count: 2, hours: 3 }]);
  assert.deepStrictEqual(check([both[0], node('zigbee:b', 10 * HOUR)]).back, [], 'one is not heard again');
});

test('a problem that is only gone is not proof', () => {
  const quiet = [node('zigbee:a', 10 * HOUR), node('zigbee:b', 10 * HOUR)];
  assert.deepStrictEqual(check(quiet).back, [], 'planned silence or a changed limit');
  assert.deepStrictEqual(check([], { read: { zigbee: false } }).back, [], 'the radio is not read');
  assert.deepStrictEqual(check(both, { known: { x: { type: 'silent_node', nodeId: 'zigbee:a' } } }).back, []);
  assert.deepStrictEqual(check([both[0], node('zigbee:b', 12 * HOUR, true)]).back, [], 'no answer');
});

test('the length stops at the return, and a node that goes silent again starts over', () => {
  const first = check(both);
  assert.strictEqual(check(both, { from: first.zones, now: 30 * HOUR }).back[0].hours, 3);
  const again = check([both[0], node('zigbee:b', 12 * HOUR, true)], { from: first.zones });
  assert.strictEqual(again.zones.Garage.backAt, undefined);
});

test('nodes that left the mesh are dropped, and old records too', () => {
  assert.deepStrictEqual(check([both[0]]).back, [{ zone: 'Garage', count: 1, hours: 3 }]);
  assert.deepStrictEqual(check([]).zones, {});
  assert.deepStrictEqual(check(both, { now: 10 * HOUR + 8 * 24 * HOUR }).zones, {});
});
