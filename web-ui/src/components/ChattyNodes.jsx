import { useEffect, useState } from 'react';

/** The Zigbee nodes that send the most messages to Homey per hour. */
export default function ChattyNodes({ api, scannedAt, onSelect, t }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    api('GET', '/chatty-nodes').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.nodes.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.chatty.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.chatty.help')}</p>
      <ul className="divide-y divide-slate-100">
        {data.nodes.map((n) => (
          <li key={n.id} className="flex justify-between gap-2 py-1">
            <button type="button" className="text-left text-blue-600" onClick={() => onSelect && onSelect(n.id)}>{n.name}</button>
            <span>{t('ui.chatty.rate', { count: n.perHour })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
