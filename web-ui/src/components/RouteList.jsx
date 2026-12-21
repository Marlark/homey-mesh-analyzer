import { useEffect, useState } from 'react';

/** How often each node has changed route in the stored scans. */
export default function RouteList({
  api, scannedAt, onSelect, t,
}) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    // The other parts of the page still work when this fails.
    api('GET', '/route-stability').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.since === null) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.routeStability.title')} (${data.nodes.length})`}</summary>
      <p className="my-1 text-slate-500">
        {t('ui.routeStability.help', { since: new Date(data.since).toLocaleString() })}
      </p>
      {data.nodes.length === 0 && <p>{t(`ui.routeStability.${data.known ? 'stable' : 'unknown'}`)}</p>}
      <ul className="divide-y divide-slate-100">
        {data.nodes.map((n) => (
          <li key={n.id} className="flex justify-between gap-3 py-1">
            <button type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{n.name}</button>
            <span className="text-slate-500">{t('ui.routeStability.row', { count: n.changes })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
