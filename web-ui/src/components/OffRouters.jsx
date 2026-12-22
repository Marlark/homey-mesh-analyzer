import { offRouters } from '../../../lib/offRouters.mjs';
import { dependents } from '../graphFilter.js';

/** Routers that do not answer, with the nodes that use them. Nothing is shown without such a router. */
export default function OffRouters({ snapshot, onSelect, t }) {
  const list = offRouters(snapshot, dependents(snapshot));
  if (list.length === 0) return null;

  return (
    <details className="text-sm" open>
      <summary className="cursor-pointer font-semibold">{`${t('ui.offRouters.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.offRouters.help')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map((r) => (
          <li key={r.id} className="py-1">
            <p className="flex justify-between gap-3">
              <button type="button" onClick={() => onSelect(r.id)} className="text-left font-medium text-blue-600">
                {r.zone ? `${r.name} · ${r.zone}` : r.name}
              </button>
              <span className="text-slate-500">
                {r.hoursSilent === null ? t('ui.offRouters.noAnswer') : t('ui.offRouters.hours', { hours: r.hoursSilent })}
              </span>
            </p>
            {r.behind === null && <p className="text-slate-500">{t('ui.offRouters.unknown')}</p>}
            {r.behind?.length === 0 && <p className="text-slate-500">{t('ui.offRouters.nobody')}</p>}
            {r.behind?.length > 0 && (
              <p className="flex flex-wrap gap-x-3">
                <span className="text-slate-500">{t('ui.offRouters.behind', { count: r.behind.length })}</span>
                {r.behind.map((n) => (
                  <button key={n.id} type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{n.name}</button>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
