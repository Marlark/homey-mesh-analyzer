'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { flowsUsing, MAX_FLOWS } = require('../lib/flowUse');

const ID = 'd1a2b3c4-0000-4000-8000-000000000001';
const flows = {
  f1: { id: 'f1', name: 'Hall light', enabled: true, trigger: { uri: `homey:device:${ID}`, id: 'x', args: { device: { id: ID, name: 'Sensor' } } }, actions: [] },
  f2: { id: 'f2', name: 'Alarm', enabled: false, trigger: { uri: 'homey:manager:flow' }, actions: [{ uri: `homey:device:${ID}`, args: {} }] },
  f3: { id: 'f3', name: 'Other', enabled: true, trigger: { uri: 'homey:device:other', args: { device: { id: 'other' } } }, actions: [] },
  f4: { id: 'f4', name: 'Longer id', enabled: true, trigger: { args: { text: `${ID}-extra` } } },
};
const advanced = {
  a1: { id: 'a1', name: 'Advanced', enabled: true, cards: { c1: { type: 'trigger', uri: 'homey:device:x', args: { device: { id: ID } } } } },
};

test('flows that use the device in a trigger, condition or action are found, both kinds', () => {
  assert.deepStrictEqual(flowsUsing(flows, advanced, ID), [
    { name: 'Advanced', enabled: true, kind: 'advanced' },
    { name: 'Hall light', enabled: true, kind: 'flow' },
    { name: 'Alarm', enabled: false, kind: 'flow' },
  ]);
});

test('a flow that only has a similar id, or another device, is not found', () => {
  const names = flowsUsing(flows, advanced, ID).map((f) => f.name);
  assert.ok(!names.includes('Other') && !names.includes('Longer id'));
});

test('arrays work like objects, and bad input gives an empty list', () => {
  assert.strictEqual(flowsUsing(Object.values(flows), Object.values(advanced), ID).length, 3);
  for (const bad of [null, undefined, '', 5, {}]) assert.deepStrictEqual(flowsUsing(flows, advanced, bad), []);
  assert.deepStrictEqual(flowsUsing(null, undefined, ID), []);
  assert.deepStrictEqual(flowsUsing([null, 5, 'x'], [], ID), []);
});

test('only the name, the state and the kind are given on, and a long list is cut', () => {
  const [one] = flowsUsing({ f: { ...flows.f1, secret: 'x', name: 'N'.repeat(500) } }, {}, ID);
  assert.deepStrictEqual(Object.keys(one).sort(), ['enabled', 'kind', 'name']);
  assert.strictEqual(one.name.length, 80);
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}`, { ...flows.f1, name: `F${i}` }]));
  assert.strictEqual(flowsUsing(many, {}, ID).length, MAX_FLOWS);
  const deep = { name: 'deep', trigger: {} };
  let cursor = deep.trigger;
  for (let i = 0; i < 100; i += 1) { cursor.next = {}; cursor = cursor.next; }
  cursor.id = ID;
  assert.deepStrictEqual(flowsUsing({ d: deep }, {}, ID), [], 'a very deep flow is not followed to the end');
});
