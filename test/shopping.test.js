'use strict';

const test = require('node:test');
const assert = require('node:assert');

const node = (id, battery, extra = {}) => ({ id, name: id.toUpperCase(), role: 'endDevice', battery, ...extra });
const battery = (level, types, alarm = false) => ({ level, alarm, updatedAt: 1, types });

test('batteries to buy are counted per type, each battery of a node once', async () => {
  const { shoppingList } = await import('../lib/shopping.mjs');
  const snapshot = {
    nodes: [
      node('a', battery(10, ['AAA', 'AAA'])),
      node('b', battery(90, ['CR2032'])), // forecast says soon
      node('c', battery(15, ['CR2032'])),
      node('d', battery(80, ['AA'])), // fine
      node('e', battery(null, ['AA'], true)), // alarm
      node('f', battery(5, ['INTERNAL'])), // nothing to buy
      node('g', battery(5, [])), // type not known
      node('h', battery(5, ['AA']), { role: 'coordinator' }),
      node('i', battery(5, ['AA'])), // ignored
      node('j', null),
    ],
  };
  const result = shoppingList(snapshot, { 'zigbee:b': 10, b: 10, d: 300 }, { ignored: ['i'] });
  assert.deepStrictEqual(result.items.map((i) => [i.type, i.count]), [['AAA', 2], ['CR2032', 2], ['AA', 1]]);
  assert.deepStrictEqual(result.items[1].nodes.map((n) => n.id), ['b', 'c']);
  assert.deepStrictEqual(result.items[0].nodes.map((n) => n.id), ['a'], 'one node, two batteries: listed once');
  assert.deepStrictEqual(result.unknown.map((n) => n.id), ['g']);
  assert.strictEqual(result.nodes, 6); // a, b, c, e, f, g
});

test('an old scan without battery types, and no snapshot nodes, give an empty list', async () => {
  const { shoppingList } = await import('../lib/shopping.mjs');
  const old = { nodes: [node('a', { level: 5, alarm: false, updatedAt: 1 })] };
  assert.deepStrictEqual(shoppingList(old).unknown.map((n) => n.id), ['a']);
  assert.deepStrictEqual(shoppingList({}), { items: [], unknown: [], nodes: 0 });
});

test('a forecast of exactly 30 days counts, 31 does not', async () => {
  const { shoppingList } = await import('../lib/shopping.mjs');
  const snapshot = { nodes: [node('a', battery(90, ['AA'])), node('b', battery(90, ['AA']))] };
  assert.strictEqual(shoppingList(snapshot, { a: 30, b: 31 }).items[0].count, 1);
});
