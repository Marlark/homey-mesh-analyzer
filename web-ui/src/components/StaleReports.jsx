import { staleReporters } from '../../../lib/staleReports.mjs';

/** Nodes that answer but report no values. Nothing is shown when there are none. */
export default function StaleReports({ snapshot, config, onSelect, t }) {
  const list = staleReporters(snapshot, config?.staleReportDays ?? 3);
  if (list.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.stale.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.stale.help', { days: config?.staleReportDays ?? 3 })}</p>
      <ul className="divide-y divide-slate-100">
        {list.map((n) => (
          <li key={n.id} className="flex justify-between gap-3 py-1">
            <button type="button" onClick={() => onSelect(n.id)} className="text-left text-blue-600">
              {n.zone ? `${n.name} · ${n.zone}` : n.name}
            </button>
            <span className="text-slate-500">{t('ui.stale.days', { count: n.days })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
