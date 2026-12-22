'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { routeMoves, allowMoves, COOLDOWN_MS } = require('../lib/routeMoves');

const scan = (parents, extra = {}) => ({
  nodes: [
    { id: 'hub', name: 'Hub', role: 'coordinator' },
    { id: 'r1', name: 'R1', role: 'router' },
    { id: 'r2', name: 'R2', role: 'router' },
    { id: 'n', name: 'N', zone: 'Kök', role: 'endDevice' },
  ],
  edges: Object.entries(parents).map(([source, target]) => ({ source, target, routeKnown: true })),
  ...extra,
});

test('a node with a new parent is a move', () => {
  const before = scan({ r1: 'hub', r2: 'hub', n: 'r1' });
  const after = scan({ r1: 'hub', r2: 'hub', n: 'r2' });
  assert.deepStrictEqual(routeMoves(before, after), [{ nodeId: 'n', name: 'N', zone: 'Kök', from: 'R1', to: 'R2' }]);
  assert.deepStrictEqual(routeMoves(before, before), []);
  assert.deepStrictEqual(routeMoves(null, after), []);
});

test('an unknown route, a healed node and a placeholder route are not moves', () => {
  const before = scan({ r1: 'hub', r2: 'hub', n: 'r1' });
  assert.deepStrictEqual(routeMoves(before, scan({ r1: 'hub', r2: 'hub' })), [], 'no route in the new scan');
  assert.deepStrictEqual(routeMoves(scan({ r1: 'hub', r2: 'hub' }), scan({ r1: 'hub', r2: 'hub', n: 'r2' })), [], 'no route before');
  assert.deepStrictEqual(routeMoves(before, scan({ r1: 'hub', r2: 'hub', n: 'r2' }, { healed: ['n'] })), []);
  const placeholder = scan({ r1: 'hub', r2: 'hub', n: 'r2' });
  placeholder.edges.find((e) => e.source === 'n').routeKnown = false;
  assert.deepStrictEqual(routeMoves(before, placeholder), []);
});

test('the same node is told once per hour, and an ignored node never', () => {
  const moves = [{ nodeId: 'a' }, { nodeId: 'b' }, { nodeId: 'c' }];
  const now = 10 * COOLDOWN_MS;
  const first = allowMoves(moves, {}, { now, ignored: ['c'] });
  assert.deepStrictEqual(first.send.map((m) => m.nodeId), ['a', 'b']);
  const soon = allowMoves(moves, first.told, { now: now + 1000, ignored: [] });
  assert.deepStrictEqual(soon.send.map((m) => m.nodeId), ['c'], 'a and b wait');
  const later = allowMoves(moves, first.told, { now: now + COOLDOWN_MS + 1, ignored: [] });
  assert.deepStrictEqual(later.send.map((m) => m.nodeId), ['a', 'b', 'c']);
  assert.deepStrictEqual(Object.keys(later.told).sort(), ['a', 'b', 'c']);
});
