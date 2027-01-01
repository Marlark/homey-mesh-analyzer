import { networkName, radioName } from './radio.js';
import { linkOf } from '../../lib/linkGrade.mjs';

const HOUR = 60 * 60 * 1000;

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/**
 * A short text about one node to paste in a forum when asking for help. It holds
 * no names: not of the node, the parent, the zone or the Homey. Only the model,
 * the radio, the role, counts and times.
 *
 * @param {object} info The answer of nodeDetails
 * @param {number} now The time of the scan that is shown
 * @param {{points: [number, number|null][]}|null} latency The measured answer times of the node, if any
 * @param {(key: string, tokens?: object) => string} t
 * @param {{versions?: {appVersion?: string, homeyVersion?: string}|null, path?: {steps: object[], complete: boolean}|null}} [more]
 * @returns {string}
 */
export default function nodeText(info, now, latency, t, { versions = null, path = null } = {}) {
  const {
    node, parent, children, failureRate, anomalies,
  } = info;
  const model = [node.manufacturer, node.model].filter(Boolean).join(' ') || '–';
  const lines = [
    ...(versions ? [`Mesh Analyzer ${versions.appVersion ?? '–'} · Homey ${versions.homeyVersion ?? '–'}`] : []),
    `${t('ui.nodeText.model')}: ${model}`,
    `${t('ui.nodeText.radio')}: ${radioName(node.protocol)}, ${t(`ui.roles.${node.role}`)}`,
  ];
  if (node.app) lines.push(`${t('ui.app')}: ${node.app}`);
  if (node.firmware) lines.push(`${t('ui.firmware')}: ${node.firmware}`);
  if (node.network) lines.push(`${t('ui.network')}: ${networkName(node.network)}`);
  lines.push(`${t('ui.power')}: ${t(node.sleepy ? 'ui.sleepy' : 'ui.awake')}`);
  if (parent) {
    const parentModel = [parent.manufacturer, parent.model].filter(Boolean).join(' ');
    lines.push(`${t('ui.nodeText.parent')}: ${t(`ui.roles.${parent.role}`)}${parentModel ? ` (${parentModel})` : ''}`);
  } else {
    lines.push(`${t('ui.nodeText.parent')}: ${t('ui.nodeText.noParent')}`);
  }
  if (children !== null && node.role !== 'endDevice') lines.push(`${t('ui.nodeText.children')}: ${children}`);
  if (failureRate !== null) lines.push(`${t('ui.nodeText.failed')}: ${Math.round(failureRate * 100)} %`);
  const link = linkOf(node);
  if (link) {
    lines.push(`${t('ui.linkRow')}: ${t('ui.links.value', {
      level: t(`ui.links.level.${link.level}`), percent: link.percent, failed: link.failed, sent: link.sent,
    })}`);
  }
  // The way to Homey by role and model, never by name.
  if (path?.steps.length) {
    const kind = (n) => {
      if (n.role === 'coordinator') return 'Homey';
      const own = [n.manufacturer, n.model].filter(Boolean).join(' ');
      return `${t(`ui.roles.${n.role}`)}${own ? ` (${own})` : ''}`;
    };
    const way = path.steps.reduce((text, step) => `${text} →${step.link ? ` ${step.link.percent} %` : ''} ${kind(step.to)}`, kind(path.steps[0].from));
    lines.push(`${t('ui.path.title')}: ${way}${path.complete ? '' : `. ${t('ui.path.unknown')}`}`);
  }
  // Only Zigbee keeps the time of the last report. For the others it is the last change of a value.
  if (node.protocol === 'zigbee' && typeof node.lastSeen === 'number') {
    lines.push(`${t('ui.nodeText.lastReport')}: ${t('ui.nodeText.hoursAgo', { hours: Math.max(0, Math.round((now - node.lastSeen) / HOUR)) })}`);
  }
  if (node.battery && typeof node.battery.level === 'number') lines.push(`${t('ui.nodeText.battery')}: ${node.battery.level} %`);
  const values = (latency?.points ?? []).map((p) => p[1]).filter((v) => typeof v === 'number');
  if (values.length > 0) {
    lines.push(`${t('ui.nodeText.latency')}: ${t('ui.nodeText.latencyValue', { last: values.at(-1), median: median(values) })}`);
  }
  const changes = anomalies.find((a) => a.type === 'route_flapping' && !a.ignored)?.details?.changes;
  if (changes) lines.push(`${t('ui.nodeText.routeChanges')}: ${changes}`);
  const problems = anomalies.filter((a) => !a.ignored).map((a) => t(`ui.scoreExplain.type.${a.type}`).toLowerCase());
  lines.push(`${t('ui.nodeText.problems')}: ${problems.length ? problems.join(', ') : t('notification.none')}`);
  return lines.join('\n');
}
