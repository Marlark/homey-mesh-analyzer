const RADIOS = [['zigbee', 'Zigbee'], ['zwave', 'Z-Wave'], ['matter', 'Matter']];
const TYPES = ['overloaded_router', 'silent_node', 'route_flapping', 'tx_failure', 'low_battery'];

/**
 * A short text about the mesh to paste in a forum when asking for help. It is
 * made from the anonymous report, so it holds no names of nodes or zones: only
 * counts, the channel and the kinds of problems.
 *
 * @param {object} report The answer of /report-anonymous
 * @param {(key: string, tokens?: object) => string} t
 * @returns {string}
 */
export default function communityText(report, t) {
  const scan = report?.scan;
  const lines = [`Mesh Analyzer ${report?.appVersion ?? '–'} · Homey ${report?.homeyVersion ?? '–'} · Node ${report?.nodeVersion ?? '–'}`];
  if (!scan) return [...lines, t('ui.community.noScan')].join('\n');

  const nodes = (scan.nodes ?? []).filter((n) => n.role !== 'coordinator');
  const score = scan.metrics?.score;
  lines.push(`${t('ui.health')}: ${typeof score === 'number' ? `${score} %` : '–'}`);

  for (const [protocol, name] of RADIOS) {
    if (!scan.radios?.[protocol]) continue;
    const own = nodes.filter((n) => n.protocol === protocol);
    const count = (role) => own.filter((n) => n.role === role).length;
    const parts = [t('ui.community.nodes', { count: own.length })];
    if (protocol !== 'matter') parts.push(t('ui.community.roles', { routers: count('router'), others: own.length - count('router') }));
    if (protocol === 'zigbee' && scan.zigbeeChannel) parts.push(t('ui.community.channel', { channel: scan.zigbeeChannel }));
    if (protocol === 'zwave') parts.push(t(scan.zwaveRoutes ? 'ui.community.routesRead' : 'ui.community.routesNotRead'));
    lines.push(`${name}: ${parts.join(', ')}`);
  }

  const active = (scan.anomalies ?? []).filter((a) => !a.ignored);
  const problems = TYPES
    .map((type) => [type, active.filter((a) => a.type === type).length])
    .filter(([, count]) => count > 0)
    .map(([type, count]) => `${count} × ${t(`ui.scoreExplain.type.${type}`).toLowerCase()}`);
  lines.push(`${t('ui.community.problems')}: ${problems.length ? problems.join(', ') : t('notification.none')}`);

  const batteries = nodes.filter((n) => n.battery);
  if (batteries.length) {
    lines.push(`${t('ui.battery')}: ${t('ui.community.batteries', { count: batteries.length })}`);
  }
  const silent = nodes.filter((n) => n.unreachable).length;
  if (silent > 0) lines.push(t('ui.community.unreachable', { count: silent }));
  return lines.join('\n');
}
