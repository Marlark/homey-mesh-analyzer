import { zoneHealth } from '../../../lib/zones.mjs';

export default function ZoneList({ snapshot, onSelect, t }) {
  const list = zoneHealth(snapshot);
  if (list.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.zones.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.zones.help')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map((z) => (
          <li key={z.zone ?? ''} className="py-1">
            <p className="flex justify-between gap-3">
              <span className="font-medium">{z.zone ?? t('ui.noZone')}</span>
              <span className="text-slate-500">{`${z.share} % · ${t('ui.zones.row', { ok: z.ok, nodes: z.nodes })}`}</span>
            </p>
            {z.problems.length > 0 && (
              <p className="flex flex-wrap gap-x-3">
                {z.problems.map((p) => (
                  <button key={p.nodeId} type="button" onClick={() => onSelect(p.nodeId)} className="text-blue-600">{p.name}</button>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
