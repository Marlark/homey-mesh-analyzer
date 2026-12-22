'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { anonymousReport } = require('../lib/anonymize');

const en = require('../locales/en.json');

const tr = (key, tokens = {}) => Object.entries(tokens).reduce(
  (text, [name, value]) => text.replace(`__${name}__`, value),
  key.split('.').reduce((node, part) => node?.[part], en) ?? `MISSING ${key}`,
);

const snapshot = {
  timestamp: 1, radios: { zigbee: true, zwave: true, matter: false }, zigbeeChannel: 25, zwaveRoutes: false,
  metrics: { score: 80 },
  nodes: [
    { id: 'zigbee:0', name: 'Homey', zone: null, role: 'coordinator', protocol: 'zigbee' },
    { id: 'zigbee:a', name: 'Kitchen lamp', zone: 'Kitchen', role: 'router', protocol: 'zigbee', deviceId: 'x' },
    { id: 'zigbee:b', name: 'Door sensor', zone: 'Hall', role: 'endDevice', protocol: 'zigbee', deviceId: 'y', battery: { level: 10 } },
    { id: 'zwave:3', name: 'Garage door', zone: 'Garage', role: 'router', protocol: 'zwave', deviceId: 'z', unreachable: true },
  ],
  edges: [],
  anomalies: [
    { type: 'silent_node', severity: 'critical', nodeId: 'zwave:3', nodeName: 'Garage door', details: {} },
    { type: 'low_battery', severity: 'warning', nodeId: 'zigbee:b', nodeName: 'Door sensor', details: {} },
    { type: 'tx_failure', severity: 'warning', nodeId: 'zigbee:a', nodeName: 'Kitchen lamp', details: {}, ignored: true },
  ],
};

test('the forum text has counts, channel and kinds of problems, and no names', async () => {
  const { default: communityText } = await import('../web-ui/src/communityText.js');
  const report = anonymousReport({
    diagnostics: { appVersion: '1.0.0', homeyVersion: '12.4.0', radios: {}, routes: {}, history: {}, log: [] },
    snapshot,
    oldNames: [],
    words: { node: 'Node', zone: 'Zone' },
  });
  const text = communityText(report, tr);
  assert.ok(!text.includes('MISSING'), text);
  assert.match(text, /Mesh Analyzer 1\.0\.0 · Homey 12\.4\.0/);
  assert.match(text, /Health: 80 %/);
  assert.match(text, /Zigbee: 2 nodes, 1 routers, 1 others, channel 25/);
  assert.match(text, /Z-Wave: 1 nodes, 1 routers, 0 others, routes not read/);
  assert.match(text, /Problems: 1 × silent nodes, 1 × low battery/);
  assert.match(text, /1 nodes do not answer the radio/);
  for (const name of ['Kitchen', 'Door sensor', 'Garage', 'Hall', 'lamp']) assert.ok(!text.includes(name), name);
});

test('without a scan the text says so, and every language has the words', async () => {
  const { default: communityText } = await import('../web-ui/src/communityText.js');
  assert.match(communityText({ appVersion: '1' }, tr), /No scan has been made yet/);
  for (const language of ['sv', 'nl', 'de', 'no', 'da', 'fr', 'es', 'it']) {
    const { ui } = require(`../locales/${language}.json`);
    for (const key of ['nodes', 'roles', 'channel', 'routesRead', 'routesNotRead', 'problems', 'batteries', 'unreachable', 'noScan']) {
      assert.ok(ui.community[key], `${language}: ${key}`);
    }
    assert.ok(ui.diag.community, language);
  }
});
