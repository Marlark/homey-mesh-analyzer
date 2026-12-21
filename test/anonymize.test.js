'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { anonymousReport, letters } = require('../lib/anonymize');

test('a shared report has letters instead of names, zones and addresses', () => {
  const uuid = '0b6e2f4a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
  const ieee = '00:11:22:33:44:55:66:77';
  const report = anonymousReport({
    diagnostics: {
      appVersion: '1',
      routes: { saved: true, state: 'ok' },
      lastScan: { ok: false, error: `Annas lampa at 192.168.1.20 failed` },
      lastError: { text: `ANNAS LAMPA ${uuid} mail anna@example.com` },
      log: [{ text: `Sovrum: Gamla fläkten and ${ieee}` }],
    },
    snapshot: {
      timestamp: 1,
      nodes: [
        { id: 'zigbee:hub', protocol: 'zigbee', name: 'Homey', role: 'coordinator' },
        {
          id: `zigbee:${ieee}`, protocol: 'zigbee', name: 'Annas lampa', zone: 'Sovrum', deviceId: uuid, role: 'router', secretField: 'x',
        },
      ],
      edges: [{ source: `zigbee:${ieee}`, target: 'zigbee:hub', protocol: 'zigbee', routeKnown: true }],
      anomalies: [{ type: 'silent_node', nodeId: `zigbee:${ieee}`, nodeName: 'Annas lampa', details: { hoursSilent: 30 } }],
    },
    oldNames: ['Gamla fläkten'],
    words: { node: 'Nod', zone: 'Zon' },
  });
  const text = JSON.stringify(report);
  for (const secret of ['Annas', 'ANNAS', 'Sovrum', 'fläkten', uuid, ieee, '192.168', 'anna@', 'secretField']) {
    assert.ok(!text.includes(secret), secret);
  }
  assert.strictEqual(report.scan.nodes[1].id, 'Nod B');
  assert.strictEqual(report.scan.nodes[1].zone, 'Zon A');
  assert.deepStrictEqual(report.scan.edges[0], { source: 'Nod B', target: 'Nod A', protocol: 'zigbee', routeKnown: true });
  assert.strictEqual(report.scan.anomalies[0].details.hoursSilent, 30);
  assert.ok(report.lastScan.error.startsWith('Nod B at ***'));
});

test('letters go on after Z', () => {
  assert.deepStrictEqual([0, 25, 26, 27].map(letters), ['A', 'Z', 'AA', 'AB']);
});
