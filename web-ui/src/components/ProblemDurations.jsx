import { useEffect, useState } from 'react';

const BUCKETS = ['short', 'hours', 'day', 'long'];

/** How long problems lasted before they were gone, for each type. */
export default function ProblemDurations({ api, scannedAt, t }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    api('GET', '/problem-durations').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.types.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.durations.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.durations.help', { since: new Date(data.since).toLocaleDateString() })}</p>
      <div className="space-y-3">
        {data.types.map((row) => {
          const most = Math.max(...row.buckets, 1);
          return (
            <div key={row.type}>
              <p className="font-medium">{`${t(`ui.testAlarm.types.${row.type}`)}: ${t('ui.durations.summary', { count: row.count, median: row.median, longest: row.longest })}`}</p>
              <ul>
                {BUCKETS.map((bucket, i) => (
                  <li key={bucket} className="flex items-center gap-2">
                    <span className="w-24 shrink-0 text-slate-500">{t(`ui.durations.${bucket}`)}</span>
                    <span className="h-3 rounded bg-blue-500" style={{ width: `${(row.buckets[i] / most) * 60}%`, minWidth: row.buckets[i] ? 4 : 0 }} />
                    <span>{row.buckets[i]}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </details>
  );
}
