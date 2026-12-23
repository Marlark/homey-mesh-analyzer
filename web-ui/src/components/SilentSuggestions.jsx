import { useEffect, useState } from 'react';

/** Zigbee nodes that report less often than their silent time. Each suggestion is one click. */
export default function SilentSuggestions({
  api, scannedAt, onAccept, busy, onSelect, t,
}) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    api('GET', '/silent-suggestions').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.nodes.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.suggest.title')} (${data.nodes.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.suggest.help')}</p>
      <ul className="divide-y divide-slate-100">
        {data.nodes.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
            <button type="button" className="text-left text-blue-600" onClick={() => onSelect && onSelect(n.id)}>{n.name}</button>
            <span className="text-slate-500">{t('ui.suggest.now', { limit: n.limit, suggested: n.suggested })}</span>
            {onAccept && (
              <button type="button" disabled={busy} onClick={() => onAccept(n.id, n.suggested)} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
                {t('ui.suggest.use', { hours: n.suggested })}
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
