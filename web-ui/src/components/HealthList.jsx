import describe from '../describe.js';

export default function HealthList({ snapshot, t }) {
  const { metrics, radios } = snapshot;
  const all = snapshot.anomalies || [];
  const anomalies = all.filter((a) => !a.ignored);
  const ignored = all.length - anomalies.length;
  const cards = [
    [t('ui.health'), metrics.score === null ? '–' : `${metrics.score} %`],
    ['Zigbee', radios.zigbee ? `${metrics.zigbeeNodes} ${t('ui.nodes')}` : t('ui.off')],
    ['Z-Wave', radios.zwave ? `${metrics.zwaveNodes} ${t('ui.nodes')}` : t('ui.off')],
  ];

  return (
    <section className="space-y-3">
      <dl className="grid grid-cols-3 gap-2">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-200 p-3">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="font-semibold">
        {t('ui.anomalies')}
        {` (${anomalies.length})`}
      </h2>
      {anomalies.length === 0 && <p className="text-sm text-slate-500">{t('ui.none')}</p>}
      <ul className="divide-y divide-slate-100">
        {anomalies.map((a) => (
          <li key={`${a.type}-${a.nodeId}`} className="flex gap-2 py-2 text-sm">
            <span className={a.severity === 'critical' ? 'text-red-600' : 'text-amber-500'}>●</span>
            <span className="font-medium">{a.nodeName}</span>
            <span className="text-slate-600">{describe(a, t)}</span>
          </li>
        ))}
      </ul>
      {ignored > 0 && <p className="text-xs text-slate-500">{t('ui.ignoredCount', { count: ignored })}</p>}
    </section>
  );
}
