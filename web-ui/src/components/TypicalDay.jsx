import { useEffect, useState } from 'react';
import { compareWithTypical } from '../typical.js';

/** The health now against the same time of day on the other days. Only text on the page, no notice. */
export default function TypicalDay({ api, newest, t }) {
  const [points, setPoints] = useState([]);

  useEffect(() => {
    api('GET', '/metrics?hours=168').then(setPoints, () => setPoints([]));
  }, [api, newest]);

  const result = compareWithTypical(points);
  if (!result) return null;

  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      <h2 className="font-semibold">{t('ui.typical.title')}</h2>
      {result.verdict === 'tooLittle' ? (
        <p className="text-slate-500">{t('ui.typical.tooLittle', { days: result.days, needed: result.needed })}</p>
      ) : (
        <>
          <p className={result.verdict === 'lower' ? 'text-amber-600' : ''}>
            {t(`ui.typical.${result.verdict}`, {
              now: result.now, typical: result.typical, low: result.low, high: result.high,
            })}
          </p>
          <p className="text-slate-500">{t('ui.typical.help', { days: result.days })}</p>
        </>
      )}
    </section>
  );
}
