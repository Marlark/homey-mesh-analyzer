import { useState } from 'react';
import SendHistory from './SendHistory.jsx';

const time = (at) => new Date(at).toLocaleString();

/** Silent periods and route changes of one node. Fetched on request. */
export default function NodeHistory({ api, nodeId, t }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      setHistory(await api('GET', `/node-history?id=${encodeURIComponent(nodeId)}`));
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2">
      <button type="button" disabled={busy} onClick={load} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
        {t('ui.nodeHistory.show')}
      </button>
      {error && <p className="mt-2 text-red-600">{t('ui.error', { message: error })}</p>}
      {history && (
        <>
          <p className="mt-2 text-xs text-slate-500">
            {history.since
              ? t('ui.nodeHistory.covers', { since: time(history.since), count: history.scans })
              : t('ui.nodeHistory.empty')}
          </p>
          {history.since && history.events.length === 0 && <p>{t('ui.nodeHistory.quiet')}</p>}
          {history.routeChanges != null && <p>{t('ui.nodeHistory.changes', { count: history.routeChanges })}</p>}
          <ul className="max-h-48 overflow-y-auto">
            {history.events.map((e) => (
              <li key={`${e.at}-${e.type}`}>
                <span className="text-slate-500">{time(e.at)}</span>
                {' '}
                {t(`ui.nodeHistory.${e.type}`, { from: e.from, to: e.to })}
              </li>
            ))}
          </ul>
          <SendHistory sends={history.sends} t={t} />
        </>
      )}
    </div>
  );
}
