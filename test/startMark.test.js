'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');

const load = Module._load;
Module._load = function fake(request, ...rest) {
  if (request === 'homey') return { App: class {} };
  if (request === 'homey-api') return { HomeyAPI: {} };
  return load.call(this, request, ...rest);
};
const App = require('../app');
Module._load = load;
const Marks = require('../lib/Marks');

function start(settingsData, version) {
  const data = new Map(Object.entries(settingsData));
  const settings = { get: (k) => data.get(k), set: (k, v) => data.set(k, v), unset: (k) => data.delete(k) };
  const errors = [];
  const self = { homey: { version, settings }, marksStore: new Marks(settings), error: (...a) => errors.push(a) };
  App.prototype.noteStart.call(self);
  return { data, marks: self.marksStore.listAuto(), errors };
}

test('the first start is noted as a start and the Homey version is remembered', () => {
  const { data, marks } = start({}, '13.6.0');
  assert.deepStrictEqual(marks.map((m) => m.kind), ['app_start']);
  assert.strictEqual(data.get('homeyVersionSeen'), '13.6.0');
});

test('a changed Homey version is noted as an update, not as a start', () => {
  const { data, marks } = start({ homeyVersionSeen: '13.5.2' }, '13.6.0');
  assert.deepStrictEqual(marks.map((m) => [m.kind, m.from, m.to]), [['homey_update', '13.5.2', '13.6.0']]);
  assert.strictEqual(data.get('homeyVersionSeen'), '13.6.0');
});

test('the same version gives a start, and a Homey without a version string does not crash', () => {
  assert.deepStrictEqual(start({ homeyVersionSeen: '13.6.0' }, '13.6.0').marks.map((m) => m.kind), ['app_start']);
  const none = start({}, undefined);
  assert.deepStrictEqual(none.marks.map((m) => m.kind), ['app_start']);
  assert.deepStrictEqual(none.errors, []);
});

test('a settings store that fails does not stop the app from starting', () => {
  const settings = { get: () => { throw new Error('boom'); }, set() {} };
  const errors = [];
  assert.doesNotThrow(() => App.prototype.noteStart.call({
    homey: { version: '1', settings }, marksStore: new Marks(settings), error: (...a) => errors.push(a),
  }));
  assert.strictEqual(errors.length, 1);
});
