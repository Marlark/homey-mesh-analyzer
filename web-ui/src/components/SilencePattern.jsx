import { useEffect, useState } from 'react';
import { silencePatterns } from '../silencePattern.js';

const clock = (hour) => `${String(hour).padStart(2, '0')}:00`;

/** Tells when nodes become silent at the same time of day on several days. Nothing is shown without such a pattern. */
export default function SilencePattern({ api, scannedAt, onSelect, t }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    // The other parts of the page still work when this fails.
    api('GET', '/silence-times').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  const patterns = data ? silencePatterns(data.events, data.since, Date.now()) : [];
  if (patterns.length === 0) return null;

  return (
    <section className="space-y-2 text-sm">
      <h2 className="font-semibold">{t('ui.silencePattern.title')}</h2>
      <p className="text-slate-500">{t('ui.silencePattern.help')}</p>
      <ul className="divide-y divide-slate-100">
        {patterns.map((p) => (
          <li key={p.from} className="py-1">
            <p className="font-medium">
              {t('ui.silencePattern.row', {
                from: clock(p.from), to: clock(p.to), days: p.days, observed: p.observedDays,
              })}
            </p>
            <p className="flex flex-wrap gap-x-3">
              {p.nodes.map((n) => (
                <button key={n.id} type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{`${n.name} (${n.days})`}</button>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
