import { useCallback, useEffect, useState } from 'react';
import GhostList from './components/GhostList.jsx';
import HealthList from './components/HealthList.jsx';
import MeshGraph from './components/MeshGraph.jsx';
import NodeDetails from './components/NodeDetails.jsx';
import RouteKey from './components/RouteKey.jsx';
import TimeSlider from './components/TimeSlider.jsx';

export default function App({ client }) {
  const { api, t } = client;
  const [snapshot, setSnapshot] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [timestamps, setTimestamps] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(null);

  const run = useCallback(async (task) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const load = useCallback(async (request) => {
    const [next, history] = [await request(), await api('GET', '/history?hours=24')];
    setSnapshot(next);
    setTimestamps(history.timestamps);
  }, [api]);

  useEffect(() => {
    run(() => load(() => api('GET', '/latest')));
  }, [api, load, run]);

  const scan = () => run(() => load(() => api('POST', '/scan-now')));
  const select = (timestamp) => run(async () => {
    const stored = await api('GET', `/history?at=${timestamp}`);
    if (stored) setSnapshot(stored);
  });

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 text-slate-800">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('ui.title')}</h1>
        <button
          type="button"
          onClick={scan}
          disabled={busy}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? t('ui.scanning') : t('ui.scan')}
        </button>
      </header>

      {client.isMock && <p className="rounded-md bg-amber-100 p-2 text-sm">{t('ui.mock')}</p>}
      {error && <p className="rounded-md bg-red-100 p-2 text-sm">{t('ui.error', { message: error })}</p>}
      {!snapshot && !error && (
        <p className="text-sm text-slate-500">{busy ? t('ui.loading') : t('ui.empty')}</p>
      )}

      {snapshot && (
        <>
          <MeshGraph snapshot={snapshot} selectedId={selectedId} onSelect={setSelectedId} />
          <p className="text-xs text-slate-500">{t('ui.legend')}</p>
          {selectedId && (
            <NodeDetails snapshot={snapshot} nodeId={selectedId} onClose={() => setSelectedId(null)} t={t} />
          )}
          <TimeSlider timestamps={timestamps} selected={snapshot.timestamp} onSelect={select} t={t} />
          <HealthList snapshot={snapshot} t={t} />
          <GhostList snapshot={snapshot} onSelect={setSelectedId} t={t} />
        </>
      )}
      <RouteKey api={api} t={t} onSaved={scan} />
    </main>
  );
}
