import { useEffect, useState } from 'react';

/** Nodes that answer now but were silent and came back several times. */
export default function Comebacks({
  api, scannedAt, onSelect, t,
}) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    api('GET', '/comebacks').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.nodes.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.comebacks.title')} (${data.nodes.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.comebacks.help', { since: new Date(data.since).toLocaleDateString() })}</p>
      <ul className="divide-y divide-slate-100">
        {data.nodes.map((n) => (
          <li key={n.id} className="flex justify-between gap-2 py-1">
            <button type="button" className="text-left text-blue-600" onClick={() => onSelect && onSelect(n.id)}>{n.name}</button>
            <span>{t('ui.comebacks.times', { count: n.comebacks, last: new Date(n.last).toLocaleString() })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
