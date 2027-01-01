'use strict';

const test = require('node:test');
const assert = require('node:assert');

const load = async () => ({
  nodeText: (await import('../web-ui/src/nodeText.js')).default,
  nodeDetails: (await import('../web-ui/src/nodeInfo.js')).nodeDetails,
  pathHome: (await import('../lib/linkGrade.mjs')).pathHome,
});

test('the text about a node holds the versions and the way to Homey, and no names', async () => {
  const { nodeText, nodeDetails, pathHome } = await load();
  const node = (id, role, extra = {}) => ({ id, protocol: 'zigbee', name: `Secret ${id}`, zone: 'Secret zone', role, stats: null, ...extra });
  const snapshot = {
    nodes: [
      node('zigbee:hub', 'coordinator'),
      node('zigbee:a', 'router', { manufacturer: 'Acme', model: 'Plug', stats: { tx: 100, txError: 20 } }),
      node('zigbee:b', 'endDevice', { sleepy: true, app: 'Acme app', firmware: '1.2' }),
    ],
    edges: [{ source: 'zigbee:a', target: 'zigbee:hub', routeKnown: true }, { source: 'zigbee:b', target: 'zigbee:a', routeKnown: true }],
  };
  const text = nodeText(nodeDetails(snapshot, 'zigbee:b'), 0, null, (key) => key, {
    versions: { appVersion: '1.0', homeyVersion: '13' }, path: pathHome(snapshot, 'zigbee:b'),
  });
  assert.doesNotMatch(text, /Secret/);
  assert.match(text, /^Mesh Analyzer 1\.0 · Homey 13\n/);
  assert.match(text, /ui\.app: Acme app\nui\.firmware: 1\.2/);
  assert.match(text, /ui\.roles\.endDevice → ui\.roles\.router \(Acme Plug\) → 80 % Homey/);
});
