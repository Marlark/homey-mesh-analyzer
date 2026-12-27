import { useEffect, useState } from 'react';
import { summarize } from '../summary.js';

const names = (list) => [...new Set(list.map((a) => a.nodeName))].slice(0, 5).join(', ');

/**
 * The newest scan compared with the oldest one from the last 24 hours. It does
 * not follow the time slider. A problem that came and went in between is not seen.
 */
export default function Summary({
  api, oldest, newest, ignored, ignoredTypes, replaced, t,
}) {
  const [result, setResult] = useState(null);
  const skip = (ignored || []).join(',');
  const skipTypes = JSON.stringify(ignoredTypes || {});

  useEffect(() => {
    let stale = false;
    setResult(null);
    if (oldest === undefined || oldest === newest) return undefined;
    Promise.all([api('GET', `/history?at=${oldest}`), api('GET', `/history?at=${newest}`)])
      .then(([older, newer]) => {
        if (!stale && older && newer) setResult(summarize(older, newer, skip ? skip.split(',') : [], JSON.parse(skipTypes)));
      })
      .catch(() => {}); // The rest of the page works without the summary.
    return () => { stale = true; };
  }, [api, oldest, newest, skip, skipTypes]);

  if (!result) return null;
  // Batteries that were changed since the older scan.
  const batteries = Object.values(replaced || {}).filter((r) => r && r.at >= result.since).length;
  const parts = [
    result.added > 0 && t('ui.summary.added', { count: result.added }),
    result.removed > 0 && t('ui.summary.removed', { count: result.removed }),
    result.routes > 0 && t('ui.summary.routes', { count: result.routes }),
    batteries > 0 && t('ui.summary.batteries', { count: batteries }),
  ].filter(Boolean);
  const quiet = !result.appeared.length && !result.cleared.length && parts.length === 0;
  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      <h2 className="font-semibold">{t('ui.summary.title')}</h2>
      <p className="text-xs text-slate-500">{t('ui.summary.since', { time: new Date(result.since).toLocaleString() })}</p>
      {result.from !== null && result.to !== null && <p>{t('ui.summary.health', { from: result.from, to: result.to })}</p>}
      {result.appeared.length > 0 && <p className="text-red-600">{t('ui.summary.appeared', { count: result.appeared.length, names: names(result.appeared) })}</p>}
      {result.cleared.length > 0 && <p>{t('ui.summary.cleared', { count: result.cleared.length, names: names(result.cleared) })}</p>}
      {parts.length > 0 && <p>{parts.join(' · ')}</p>}
      {quiet && <p className="text-slate-500">{t('ui.summary.quiet')}</p>}
    </section>
  );
}
