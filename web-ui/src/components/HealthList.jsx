import { adviceKey } from '../../../lib/advice.mjs';
import batteryText from '../battery.js';
import describe from '../describe.js';
import Why from './Why.jsx';
import { wifiOverlap, wifiConflicts, range } from '../zigbeeChannel.js';

export default function HealthList({
  snapshot, config, acks = [], onAck, busy, t,
}) {
  const { metrics, radios } = snapshot;
  const all = snapshot.anomalies || [];
  const important = config?.important ?? [];
  const anomalies = all.filter((a) => !a.ignored)
    .sort((a, b) => Number(important.includes(b.nodeId)) - Number(important.includes(a.nodeId)));
  const ignored = all.length - anomalies.length;
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const hint = (a) => {
    const node = nodes.get(a.nodeId);
    const battery = a.type === 'silent_node' && batteryText(node, t);
    const advice = t(`ui.advice.${adviceKey(a, node)}`);
    return battery ? `${t('ui.battery')}: ${battery}. ${advice}` : advice;
  };
  // Old scans have no score for each radio.
  const radioScores = metrics.radioScores || {};
  const cards = [
    [t('ui.health'), metrics.score === null ? '–' : `${metrics.score} %`],
    ['Zigbee', radios.zigbee ? `${metrics.zigbeeNodes} ${t('ui.nodes')}` : t('ui.off'), radioScores.zigbee],
    ['Z-Wave', radios.zwave ? `${metrics.zwaveNodes} ${t('ui.nodes')}` : t('ui.off'), radioScores.zwave],
    // Matter is only shown when the home has Matter devices.
    ...(radios.matter ? [['Matter', `${metrics.matterNodes} ${t('ui.nodes')}`, radioScores.matter]] : []),
  ];

  // Old scans have no channel.
  const wifi = wifiOverlap(snapshot.zigbeeChannel);
  const overlap = wifi && range(wifi.overlaps);
  const channelText = wifi && (
    wifi.clear
      ? t(overlap ? 'ui.channel.clear' : 'ui.channel.free', { channel: snapshot.zigbeeChannel, range: overlap })
      : t('ui.channel.overlap', { channel: snapshot.zigbeeChannel, range: overlap })
  );

  // The Wi-Fi channel that the user gave, if any.
  const channels = wifiConflicts(snapshot.zigbeeChannel, config?.wifiChannels ?? (config?.wifiChannel ? [config.wifiChannel] : []));
  const conflict = channels ? channels.overlapping.length > 0 : null;
  const yours = channels && (conflict
    ? t('ui.channel.yours.overlap', { wifi: channels.overlapping.join(', '), channel: snapshot.zigbeeChannel })
    : t('ui.channel.yours.clear', { wifi: channels.given.join(', '), channel: snapshot.zigbeeChannel }));

  return (
    <section className="space-y-3">
      <dl className={`grid gap-2 ${cards.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
        {cards.map(([label, value, score]) => (
          <div key={label} className="rounded-lg border border-slate-200 p-3">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-lg font-semibold">{value}</dd>
            {typeof score === 'number' && <dd className="text-xs text-slate-500">{t('ui.radioHealth', { score })}</dd>}
          </div>
        ))}
      </dl>
      {channelText && <p className="text-xs text-slate-500">{channelText}</p>}
      {yours && <p className={`text-sm ${conflict ? 'text-amber-600' : 'text-slate-500'}`}>{yours}</p>}
      <h2 className="font-semibold">
        {t('ui.anomalies')}
        {` (${anomalies.length})`}
      </h2>
      {anomalies.length === 0 && <p className="text-sm text-slate-500">{t('ui.none')}</p>}
      <ul className="divide-y divide-slate-100">
        {anomalies.map((a) => (
          <li key={`${a.type}-${a.nodeId}`} className="flex flex-wrap gap-x-2 py-2 text-sm">
            <span className={a.severity === 'critical' ? 'text-red-600' : 'text-amber-500'}>●</span>
            <span className="font-medium">{important.includes(a.nodeId) ? `★ ${a.nodeName}` : a.nodeName}</span>
            <span className="text-slate-600">{describe(a, t)}</span>
            {nodes.has(a.nodeId) && (
              <span className="w-full pl-5 text-slate-500"><Why anomaly={a} node={nodes.get(a.nodeId)} config={config} t={t} /></span>
            )}
            <span className="w-full pl-5 text-xs text-slate-500">{hint(a)}</span>
            {onAck && (
              <span className="flex w-full flex-wrap gap-x-2 pl-5 text-xs">
                {acks.includes(`${a.type}|${a.nodeId}`) ? (
                  <>
                    <span className="text-slate-500">{t('ui.ack.done')}</span>
                    <button type="button" disabled={busy} onClick={() => onAck(a.nodeId, a.type, false)} className="text-blue-600">{t('ui.ack.undo')}</button>
                  </>
                ) : (
                  <button type="button" disabled={busy} onClick={() => onAck(a.nodeId, a.type, true)} className="text-blue-600" title={t('ui.ack.help')}>{t('ui.ack.button')}</button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {ignored > 0 && <p className="text-xs text-slate-500">{t('ui.ignoredCount', { count: ignored })}</p>}
    </section>
  );
}
