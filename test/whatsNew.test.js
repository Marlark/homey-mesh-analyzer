'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { unseen, compare } = require('../lib/whatsNew');

const texts = Object.fromEntries(['0.3.8', '0.3.9', '0.3.10', '0.3.11', '0.3.12', '0.4.0'].map((v) => [v, { en: v }]));
const versions = (current, seen) => unseen(current, seen, texts).map((e) => e.version);

test('versions are compared as numbers', () => {
  assert.ok(compare('0.3.10', '0.3.9') > 0);
});

test('the texts that were not seen, the newest first and at most three', () => {
  assert.deepStrictEqual(versions('0.3.10', '0.3.8'), ['0.3.10', '0.3.9']);
  assert.deepStrictEqual(versions('0.3.12', '0.3.8'), ['0.3.12', '0.3.11', '0.3.10']);
  assert.deepStrictEqual(versions('0.3.12', '0.3.12'), []);
  assert.deepStrictEqual(versions('0.3.12', null), ['0.3.12']);
});

test('the copy of the store texts in the app is the same as the original', () => {
  assert.deepStrictEqual(require('../lib/changelog.json'), require('../.homeychangelog.json'));
});
