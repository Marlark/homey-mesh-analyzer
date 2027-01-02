import { useEffect, useState } from 'react';

/** The summary of this month and the one before. Shown only when it is turned on. */
export default function MonthNet({
  api, enabled, newest, t,
}) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let stale = false;
    if (!enabled) return undefined;
    api('GET', '/month')
      .then((found) => { if (!stale) setData(found); })
      .catch(() => {}); // The rest of the page works without it.
    return () => { stale = true; };
  }, [api, enabled, newest]);

  if (!enabled || !data) return null;
  const language = t('ui.whatsNew.language');
  const monthName = (month) => new Date(`${month}-01T00:00:00Z`)
    .toLocaleDateString(language, { timeZone: 'UTC', month: 'long', year: 'numeric' });

  const part = (summary, heading) => (
    <div className="mt-2">
      <h3 className="font-medium">{heading}</h3>
      {summary.health && <p>{t('ui.month.health', summary.health)}</p>}
      {summary.counted === 0 && <p className="text-slate-500">{t('ui.month.few')}</p>}
      {summary.best && <p>{t('ui.month.best', { name: summary.best.name })}</p>}
      {summary.worst && (
        <p>
          {t('ui.month.worst', {
            name: summary.worst.name,
            answered: summary.worst.answered,
            failed: summary.worst.failed ? t('ui.month.failed', { failed: summary.worst.failed }) : '',
          })}
        </p>
      )}
      {summary.counted > 0 && !summary.worst && <p className="text-slate-500">{t('ui.month.fine')}</p>}
    </div>
  );

  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      <h2 className="font-semibold">{t('ui.month.title')}</h2>
      {data.previous && part(data.previous, monthName(data.previous.month))}
      {data.current
        ? part(data.current, t('ui.month.soFar'))
        : <p className="text-slate-500">{t('ui.month.few')}</p>}
    </section>
  );
}
