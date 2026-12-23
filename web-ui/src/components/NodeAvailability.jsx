import { useEffect, useState } from 'react';

const MAX_SHOWN = 15;

/** How often each node answered in the stored scans. Only nodes that were ever silent are listed. */
export default function NodeAvailability({ api, scannedAt, onSelect, t }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    // The other parts of the page still work when this fails.
    api('GET', '/availability').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.nodes.length === 0) return null;
  const weak = data.nodes.filter((n) => n.percent < 100);

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.avail.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.avail.help', { since: new Date(data.since).toLocaleDateString() })}</p>
      {weak.length === 0 ? (
        <p>{t('ui.avail.allFine', { count: data.nodes.length })}</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {weak.slice(0, MAX_SHOWN).map((n) => (
              <li key={n.id} className="flex justify-between gap-2 py-1">
                <button type="button" className="text-left text-blue-600" onClick={() => onSelect && onSelect(n.id)}>{n.name}</button>
                <span>{`${n.percent} %`}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-slate-500">{t('ui.avail.rest', { fine: data.nodes.length - weak.length, shown: Math.min(weak.length, MAX_SHOWN), count: weak.length })}</p>
        </>
      )}
    </details>
  );
}
