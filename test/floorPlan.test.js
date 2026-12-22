'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { cleanPlan, MAX_FLOORS } = require('../lib/floorPlan');

const PIC = 'data:image/png;base64,iVBORw0KGgo=';

test('a floor plan keeps only known fields and clamps the places', () => {
  const plan = cleanPlan({
    floors: [{ id: 'a', name: ' Plan 1 ', image: PIC, extra: 1 }, { id: 'b', name: 'Källare' }],
    positions: { 'zigbee:1': { floor: 'a', x: 2, y: -1, z: 5 }, 'zigbee:2': { floor: 'nope', x: 0.5, y: 0.5 } },
  });
  assert.deepStrictEqual(plan.floors, [{ id: 'a', name: 'Plan 1', image: PIC }, { id: 'b', name: 'Källare', image: null }]);
  assert.deepStrictEqual(plan.positions, { 'zigbee:1': { floor: 'a', x: 1, y: 0 } });
});

test('a picture that is not an image address is dropped, and a missing picture field keeps the saved one', () => {
  const stored = { floors: [{ id: 'a', name: 'A', image: PIC }] };
  const kept = cleanPlan({ floors: [{ id: 'a', name: 'A' }] }, stored);
  assert.strictEqual(kept.floors[0].image, PIC);
  const bad = cleanPlan({ floors: [{ id: 'a', name: 'A', image: 'https://example.com/x.png' }] }, stored);
  assert.strictEqual(bad.floors[0].image, null);
  const html = cleanPlan({ floors: [{ id: 'a', name: 'A', image: 'data:image/svg+xml;base64,AAAA' }] });
  assert.strictEqual(html.floors[0].image, null, 'svg can hold scripts, so it is not allowed');
  const big = cleanPlan({ floors: [{ id: 'a', name: 'A', image: `data:image/png;base64,${'A'.repeat(400000)}` }] });
  assert.strictEqual(big.floors[0].image, null);
  const removed = cleanPlan({ floors: [{ id: 'a', name: 'A', image: null }] }, stored);
  assert.strictEqual(removed.floors[0].image, null);
});

test('the number of floors is limited, and nonsense is left out', () => {
  const floors = Array.from({ length: 9 }, (_, i) => ({ id: `f${i}`, name: `F${i}` }));
  assert.strictEqual(cleanPlan({ floors }).floors.length, MAX_FLOORS);
  assert.deepStrictEqual(cleanPlan({ floors: [{ id: 'a', name: '' }, { id: 'a', name: 'x' }, { id: 'a', name: 'y' }, null] }).floors.map((f) => f.name), ['x']);
  assert.deepStrictEqual(cleanPlan(null), { floors: [], positions: {} });
  assert.deepStrictEqual(cleanPlan({ floors: 'x', positions: 5 }), { floors: [], positions: {} });
});

test('nodes without a place get the middle of their room on this floor', async () => {
  const { default: suggest } = await import('../lib/floorSuggest.mjs');
  const nodes = [
    { id: 'a', zone: 'Kök' }, { id: 'b', zone: 'Kök' }, { id: 'c', zone: 'Kök' },
    { id: 'd', zone: 'Hall' }, { id: 'e' },
  ];
  const positions = { a: { floor: 'f1', x: 0.2, y: 0.2 }, b: { floor: 'f1', x: 0.4, y: 0.4 }, d: { floor: 'f2', x: 0.9, y: 0.9 } };
  const added = suggest(nodes, positions, 'f1');
  assert.deepStrictEqual(Object.keys(added), ['c'], 'only the node of a room that has a place on this floor');
  assert.strictEqual(added.c.floor, 'f1');
  assert.ok(Math.abs(added.c.x - 0.26) < 0.05 && added.c.x >= 0 && added.c.y <= 1);
});

test('the floor plan is saved, and a save without pictures keeps the pictures', async (t) => {
  const fs = require('node:fs/promises');
  const os = require('node:os');
  const path = require('node:path');
  const StorageManager = require('../lib/engine/StorageManager');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'plan-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storage = new StorageManager({ dir });
  assert.deepStrictEqual(await storage.floorPlan(), { floors: [], positions: {} });
  await storage.saveFloorPlan({ floors: [{ id: 'a', name: 'A', image: PIC }], positions: {} });
  await storage.saveFloorPlan({ floors: [{ id: 'a', name: 'A' }], positions: { n: { floor: 'a', x: 0.5, y: 0.5 } } });
  const again = await new StorageManager({ dir }).floorPlan();
  assert.strictEqual(again.floors[0].image, PIC);
  assert.deepStrictEqual(again.positions, { n: { floor: 'a', x: 0.5, y: 0.5 } });
});
