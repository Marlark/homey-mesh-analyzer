'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const { zoneBelow, zoneChoices } = require('../lib/flow');

const node = (id, zone, extra = {}) => ({ id, name: id, zone, role: 'router', ...extra });
const latest = {
  nodes: [
    node('zigbee:0', 'Hall', { role: 'coordinator' }),
    node('zigbee:a', 'Hall'), node('zigbee:b', 'Hall'), node('zigbee:c', 'Hall'), node('zigbee:d', 'Hall'),
    node('zigbee:e', 'Attic'), node('zigbee:f', null),
  ],
  anomalies: [
    { type: 'silent_node', nodeId: 'zigbee:a' },
    { type: 'low_battery', nodeId: 'zigbee:b' }, // does not count
    { type: 'tx_failure', nodeId: 'zigbee:e' },
    { type: 'silent_node', nodeId: 'zigbee:c', ignored: true }, // does not count
  ],
};

test('a zone is below the limit when its share of nodes without a problem is lower', async () => {
  assert.strictEqual(await zoneBelow(latest, 'Hall', 67), true); // 2 of 3 = 66 %, the ignored node is left out
  assert.strictEqual(await zoneBelow(latest, 'Hall', 66), false);
  assert.strictEqual(await zoneBelow(latest, 'Attic', 0), false); // 0 % is not below 0
  assert.strictEqual(await zoneBelow(latest, 'Attic', 100), true);
});

test('a missing zone, a missing scan or a missing limit is never below', async () => {
  assert.strictEqual(await zoneBelow(latest, 'Cellar', 100), false);
  assert.strictEqual(await zoneBelow(null, 'Hall', 100), false);
  assert.strictEqual(await zoneBelow(latest, undefined, 100), false);
  assert.strictEqual(await zoneBelow(latest, 'Hall', undefined), false);
});

test('the choices are the zones with nodes, filtered by the typed text', () => {
  assert.deepStrictEqual(zoneChoices(latest).map((z) => z.id), ['Attic', 'Hall']);
  assert.deepStrictEqual(zoneChoices(latest, 'hal').map((z) => z.id), ['Hall']);
  assert.deepStrictEqual(zoneChoices(null), []);
});

test('the flow card is declared with a zone, a limit and a hint in every language', () => {
  const card = JSON.parse(fs.readFileSync('.homeycompose/flow/conditions/zone_health_below.json', 'utf8'));
  assert.deepStrictEqual(card.args.map((a) => a.name), ['zone', 'threshold']);
  for (const language of ['en', 'sv', 'nl', 'de', 'no', 'da', 'fr', 'es', 'it']) {
    for (const part of ['title', 'titleFormatted', 'hint']) assert.ok(card[part][language], `${part} ${language}`);
    assert.ok(card.titleFormatted[language].includes('[[zone]]') && card.titleFormatted[language].includes('[[threshold]]'));
  }
});
