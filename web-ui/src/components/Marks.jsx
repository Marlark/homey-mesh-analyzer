import { useCallback, useEffect, useState } from 'react';

const time = (at) => new Date(at).toLocaleString();
const value = (n, unit = '') => (n === null ? '–' : `${n}${unit}`);

/** Marks a moment, for example a moved router, and compares before and after. */
export default function Marks({ api, t }) {
  const [marks, setMarks] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const send = useCallback(async (method, path, body) => {
    setBusy(true);
    setError(null);
    try {
      setMarks(await api(method, path, body));
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  }, [api]);

  useEffect(() => { send('GET', '/marks'); }, [send]);

  const add = async (event) => {
    event.preventDefault();
    await send('POST', '/marks', { note });
    setNote('');
  };

  const rows = (m) => [
    [t('ui.marks.health'), value(m.before.score, ' %'), value(m.after.score, ' %')],
    [t('ui.marks.problems'), value(m.before.anomalies), value(m.after.anomalies)],
    [t('ui.marks.scans'), m.before.scans, m.after.scans],
  ];

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.marks.title')}</summary>
      <p className="my-2 text-slate-600">{t('ui.marks.help')}</p>
      {error && <p className="mb-2 text-red-600">{t('ui.error', { message: error })}</p>}
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          aria-label={t('ui.marks.note')}
          placeholder={t('ui.marks.note')}
          className="min-w-48 flex-1 rounded-md border border-slate-300 px-2 py-1"
        />
        <button type="submit" disabled={busy || !note.trim()} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {t('ui.marks.add')}
        </button>
      </form>
      {marks?.length === 0 && <p className="mt-2 text-slate-500">{t('ui.marks.none')}</p>}
      <ul className="mt-2 space-y-3">
        {(marks || []).map((m) => (
          <li key={m.at} className="rounded-md border border-slate-200 p-2">
            <div className="flex justify-between gap-2">
              <span>
                <span className="font-medium">{m.kind ? t(`ui.marks.auto.${m.kind}`, { from: m.from, to: m.to, node: m.node, count: m.count }) : m.note}</span>
                {' '}
                <span className="text-slate-500">{time(m.at)}</span>
              </span>
              {!m.kind && (
                <button type="button" disabled={busy} onClick={() => send('DELETE', `/marks?at=${m.at}`)} className="text-red-600">
                  {t('ui.marks.remove')}
                </button>
              )}
            </div>
            <table className="mt-1 w-full text-left">
              <thead>
                <tr className="text-slate-500">
                  <th className="font-normal" />
                  <th className="font-normal">{t('ui.marks.before')}</th>
                  <th className="font-normal">{t('ui.marks.after')}</th>
                </tr>
              </thead>
              <tbody>
                {rows(m).map(([label, before, after]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>{before}</td>
                    <td>{after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-slate-500">
              {m.complete ? t('ui.marks.complete') : t('ui.marks.partial', { hours: m.afterHours })}
              {m.before.scans === 0 && ` ${t('ui.marks.noBefore')}`}
            </p>
            {m.problems && (m.problems.appeared.length > 0 || m.problems.cleared.length > 0) && (
              <p className="mt-1">
                {m.problems.cleared.length > 0 && `${t('ui.marks.cleared')}: ${m.problems.cleared.join(', ')}. `}
                {m.problems.appeared.length > 0 && `${t('ui.marks.appeared')}: ${m.problems.appeared.join(', ')}.`}
              </p>
            )}
            <p className="mt-1 text-xs text-slate-500">{t('ui.marks.caution')}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
