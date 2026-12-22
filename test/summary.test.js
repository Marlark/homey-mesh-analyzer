'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { summarize } = require('../lib/summary');
const en = require('../locales/en.json');

const tr = (key, tokens = {}) => Object.entries(tokens).reduce(
  (text, [name, value]) => text.replace(`__${name}__`, value),
  key.split('.').reduce((node, part) => node?.[part], en) ?? `MISSING ${key}`,
);
const problem = (type, nodeName, extra = {}) => ({ type, nodeName, nodeId: nodeName, ...extra });

test('the sentence tells the health and each kind of problem', () => {
  const snapshot = {
    metrics: { score: 87 },
    anomalies: [problem('silent_node', 'Hall'), problem('silent_node', 'Garage'), problem('low_battery', 'Door')],
  };
  assert.strictEqual(summarize(snapshot, tr), 'Health is 87. 2 nodes are silent: Hall and Garage. One battery is low: Door.');
});

test('long lists are cut, ignored nodes and doubles are left out', () => {
  const names = ['A', 'B', 'C', 'D', 'E'];
  const snapshot = {
    metrics: { score: 50 },
    anomalies: [...names.map((n) => problem('silent_node', n)), problem('tx_failure', 'A'), problem('tx_failure', 'A'),
      problem('route_flapping', 'Z', { ignored: true })],
  };
  assert.strictEqual(
    summarize(snapshot, tr),
    'Health is 50. 5 nodes are silent: A, B, C and 2 more. One node has failed sends: A.',
  );
});

test('no problems, and a mesh that could not be read', () => {
  assert.strictEqual(summarize({ metrics: { score: 100 }, anomalies: [] }, tr), 'Health is 100. No problems.');
  assert.strictEqual(summarize({ metrics: { score: null }, anomalies: [] }, tr), 'The health is not known.');
  assert.strictEqual(summarize({}, tr), 'The health is not known.');
});

test('every language has all the words of the sentence', () => {
  for (const language of ['sv', 'nl', 'de', 'no', 'da', 'fr', 'es', 'it']) {
    const dictionary = require(`../locales/${language}.json`);
    const text = (key) => key.split('.').reduce((node, part) => node?.[part], dictionary);
    const snapshot = { metrics: { score: 80 }, anomalies: ['overloaded_router', 'silent_node', 'route_flapping', 'tx_failure', 'low_battery']
      .flatMap((type) => [problem(type, 'A'), problem(type, 'B')]) };
    const result = summarize(snapshot, (key, tokens) => text(key)?.replace(/__(\w+)__/g, (_, n) => tokens?.[n]) ?? 'MISSING');
    assert.ok(!result.includes('MISSING') && !result.includes('undefined'), `${language}: ${result}`);
    assert.ok(text('token.summary'));
  }
});
