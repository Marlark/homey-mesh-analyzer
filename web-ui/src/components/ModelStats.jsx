import { useEffect, useState } from 'react';

/** Which models were silent most often, or lost most sends, in this home. */
export default function ModelStats({ api, scannedAt, t }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let current = true;
    // The other parts of the page still work when this fails.
    api('GET', '/model-stats').then((next) => current && setData(next), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (!data || data.models.length === 0) return null;
  const name = (m) => (m.manufacturer && !m.model.toLowerCase().includes(m.manufacturer.toLowerCase()) ? `${m.manufacturer} ${m.model}` : m.model);

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.models.title')} (${data.models.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.models.help', { since: new Date(data.since).toLocaleDateString() })}</p>
      <table className="w-full">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="font-normal">{t('ui.models.model')}</th>
            <th className="font-normal">{t('ui.models.nodes')}</th>
            <th className="font-normal">{t('ui.models.silent')}</th>
            <th className="font-normal">{t('ui.models.failed')}</th>
          </tr>
        </thead>
        <tbody>
          {data.models.map((m) => (
            <tr key={`${m.manufacturer}|${m.model}`} className="border-t border-slate-100">
              <td>{name(m)}</td>
              <td>{m.nodes}</td>
              <td>{`${m.silentShare} %`}</td>
              <td>{m.failedShare === null ? '–' : `${m.failedShare} %`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
