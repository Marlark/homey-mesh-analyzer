import { useEffect, useState } from 'react';
import Bars from './Bars.jsx';
import { byTimeOfDay } from '../timeOfDay.js';

const clock = (hour) => `${String(hour).padStart(2, '0')}:00`;

/** Whether problems and failed sends come at certain hours. */
export default function TimeOfDay({ api, scannedAt, t }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    // The other parts of the page still work when this fails.
    api('GET', '/timeline').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.since === null) return null;
  const hours = byTimeOfDay(data.hours);
  const problems = hours.some((h) => h.problems > 0);
  const sends = hours.some((h) => h.share !== null);
  const bars = (value, text) => hours.map((h) => ({
    key: h.hour, label: clock(h.hour), value: value(h), text: value(h) === null ? '–' : text(h),
  }));

  return (
    <section className="space-y-2 text-sm">
      <h2 className="font-semibold">{t('ui.timeOfDay.title')}</h2>
      {data.hours.length === 0 ? <p>{t('ui.timeOfDay.empty')}</p> : (
        <>
          <p className="text-slate-500">{t('ui.timeOfDay.help', { since: new Date(data.since).toLocaleString() })}</p>
          {problems
            ? <Bars t={t} title={t('ui.timeOfDay.problems')} bars={bars((h) => h.problems, (h) => h.problems)} from="00:00" to="23:00" />
            : <p>{t('ui.timeOfDay.noProblems')}</p>}
          {sends
            ? <Bars t={t} title={t('ui.timeOfDay.failed')} bars={bars((h) => h.share, (h) => `${h.share} % (${h.failed} / ${h.tx})`)} from="00:00" to="23:00" />
            : <p>{t('ui.timeOfDay.noSends')}</p>}
          <details>
            <summary className="cursor-pointer text-slate-500">{t('ui.asTable')}</summary>
            <table className="mt-1 w-full">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="font-normal">{t('ui.timeOfDay.hour')}</th>
                  <th className="font-normal">{t('ui.timeOfDay.count')}</th>
                  <th className="font-normal">{t('ui.timeOfDay.share')}</th>
                </tr>
              </thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.hour}>
                    <td>{clock(h.hour)}</td>
                    <td>{h.problems ?? '–'}</td>
                    <td>{h.share === null ? '–' : `${h.share} %`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
