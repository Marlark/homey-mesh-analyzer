'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Config = require('../lib/Config');

function store(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { settings: { get: (k) => data.get(k), set: (k, v) => data.set(k, v) }, data };
}
const configOf = (initial) => {
  const s = store(initial);
  return Object.assign(new Config(s.settings), { s });
};

test('the export holds the settings and never the route key or other data', () => {
  const config = configOf({
    config: { silentHours: 48, ignored: ['zigbee:a'] },
    routesToken: 'user-id:session:secret-value',
    pausedUntil: 123,
    heldNotices: { problems: [], radios: [] },
  });
  const file = config.exportAll();
  assert.strictEqual(file.app, 'io.github.marlark.mesh.analyzer');
  assert.strictEqual(file.config.silentHours, 48);
  assert.deepStrictEqual(file.config.ignored, ['zigbee:a']);
  const text = JSON.stringify(file);
  for (const secret of ['secret-value', 'routesToken', 'pausedUntil', 'heldNotices']) assert.ok(!text.includes(secret), secret);
  assert.deepStrictEqual(Object.keys(file.config).sort(), Object.keys(new Config(store().settings).get()).sort());
});

test('an export can be read in again on another Homey', () => {
  const source = configOf({ config: {
    silentHours: 48, maxChildren: 20, notify: false, ignored: ['zigbee:a', 'zwave:3'], silentHoursByNode: { 'zigbee:b': 100 },
  } });
  const target = configOf();
  const { config, skipped } = target.importAll(JSON.parse(JSON.stringify(source.exportAll())));
  assert.deepStrictEqual(skipped, []);
  assert.deepStrictEqual(config, source.get());
});

test('values that are not valid or not known are left out and named', () => {
  const target = configOf({ config: { silentHours: 30 } });
  const { config, skipped } = target.importAll({
    app: 'io.github.marlark.mesh.analyzer',
    format: 1,
    config: {
      silentHours: 100000, maxChildren: 'many', flapChanges: 5, notify: 'yes', weeklyReport: false,
      ignored: ['zigbee:a', 5], silentHoursByNode: { a: 24, b: 0 }, routesToken: 'x', pausedUntil: 1, extra: 1,
    },
  });
  assert.deepStrictEqual(skipped.sort(), ['ignored', 'maxChildren', 'notify', 'silentHours', 'silentHoursByNode']);
  assert.strictEqual(config.silentHours, 30, 'the old value stays');
  assert.strictEqual(config.flapChanges, 5);
  assert.strictEqual(config.weeklyReport, false);
  assert.deepStrictEqual(config.silentHoursByNode, { a: 24 });
  assert.deepStrictEqual(config.ignored, []);
  assert.ok(!('routesToken' in config) && !('extra' in config));
  assert.strictEqual(target.s.data.get('routesToken'), undefined);
  assert.strictEqual(target.s.data.get('pausedUntil'), undefined);
});

test('a file from another app, or no file, is refused and changes nothing', () => {
  const target = configOf({ config: { silentHours: 30 } });
  for (const data of [null, 'text', 5, [], {}, { app: 'other', config: {} }, { app: 'io.github.marlark.mesh.analyzer' },
    { app: 'io.github.marlark.mesh.analyzer', config: 'x' }]) {
    assert.throws(() => target.importAll(data), /not a settings file/);
  }
  assert.strictEqual(target.get().silentHours, 30);
});

test('a very long list is refused', () => {
  const target = configOf();
  const ids = Array.from({ length: 2001 }, (_, i) => `zigbee:${i}`);
  const { config, skipped } = target.importAll({ app: 'io.github.marlark.mesh.analyzer', config: { ignored: ids } });
  assert.deepStrictEqual(skipped, ['ignored']);
  assert.deepStrictEqual(config.ignored, []);
});
