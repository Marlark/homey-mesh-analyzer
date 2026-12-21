import Bars from './Bars.jsx';

const HOUR = 60 * 60 * 1000;
const time = (at) => new Date(at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });

/** When the sends of one node have failed. Nodes without counters give nothing. */
export default function SendHistory({ sends, t }) {
  if (!sends?.length) return null;
  const total = sends.reduce((sum, h) => ({ tx: sum.tx + h.tx, failed: sum.failed + h.failed }), { tx: 0, failed: 0 });
  const heading = <p className="mt-3 font-semibold">{t('ui.sendHistory.title')}</p>;
  if (total.failed === 0) {
    return (
      <>
        {heading}
        <p>{total.tx ? t('ui.sendHistory.none', { sends: total.tx }) : t('ui.sendHistory.noSends')}</p>
      </>
    );
  }

  const first = sends[0].at;
  const byHour = new Map(sends.map((h) => [h.at, h]));
  const bars = Array.from({ length: (sends.at(-1).at - first) / HOUR + 1 }, (_, i) => {
    const at = first + i * HOUR;
    const hour = byHour.get(at);
    return {
      key: at, label: time(at), value: hour ? hour.failed : null, text: hour ? `${hour.failed} / ${hour.tx}` : '–',
    };
  });

  return (
    <>
      {heading}
      <Bars t={t} bars={bars} title={t('ui.sendHistory.total', { failed: total.failed, sends: total.tx })} from={time(first)} to={time(sends.at(-1).at)} />
      <details>
        <summary className="cursor-pointer text-slate-500">{t('ui.asTable')}</summary>
        <table className="mt-1 w-full">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="font-normal">{t('ui.sendHistory.time')}</th>
              <th className="font-normal">{t('ui.sendHistory.failed')}</th>
              <th className="font-normal">{t('ui.sendHistory.sent')}</th>
            </tr>
          </thead>
          <tbody>
            {sends.filter((h) => h.failed > 0).reverse().map((h) => (
              <tr key={h.at}>
                <td>{time(h.at)}</td>
                <td>{h.failed}</td>
                <td>{h.tx}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
