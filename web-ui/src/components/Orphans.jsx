import { orphans } from '../../../lib/orphans.mjs';

/** Nodes whose route points at a parent that is silent or gone. Nothing is shown without such a node. */
export default function Orphans({ snapshot, onSelect, t }) {
  const list = orphans(snapshot);
  if (list.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.orphans.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.orphans.help')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map((o) => (
          <li key={o.id} className="py-1">
            <p className="flex justify-between gap-3">
              <button type="button" onClick={() => onSelect(o.id)} className="text-left font-medium text-blue-600">
                {o.zone ? `${o.name} · ${o.zone}` : o.name}
              </button>
              {o.selfSilent && <span className="text-red-600">{t('ui.orphans.selfSilent')}</span>}
            </p>
            <p className="text-slate-500">
              {o.reason === 'gone'
                ? t('ui.orphans.gone', { parent: o.parentName })
                : t(o.hoursSilent === null ? 'ui.orphans.silentNoHours' : 'ui.orphans.silent', { parent: o.parentName, hours: o.hoursSilent })}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}
