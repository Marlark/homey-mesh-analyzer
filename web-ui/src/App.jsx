import {
  useCallback, useEffect, useMemo, useState,
} from 'react';
import CompareView from './components/CompareView.jsx';
import Diagnostics from './components/Diagnostics.jsx';
import Marks from './components/Marks.jsx';
import ExportScan from './components/ExportScan.jsx';
import HealthChart from './components/HealthChart.jsx';
import GraphFilter from './components/GraphFilter.jsx';
import SettingsForm from './components/SettingsForm.jsx';
import PlacementList from './components/PlacementList.jsx';
import VulnerableList from './components/VulnerableList.jsx';
import { filterSnapshot } from './graphFilter.js';
import { useTheme } from './theme.js';
import GhostList from './components/GhostList.jsx';
import HealthList from './components/HealthList.jsx';
import MeshGraph from './components/MeshGraph.jsx';
import NodeDetails from './components/NodeDetails.jsx';
import RouteKey from './components/RouteKey.jsx';
import TimeSlider from './components/TimeSlider.jsx';

const NO_FILTER = { radio: 'all', zone: 'all', problemsOnly: false };

export default function App({ client }) {
  const { api, t } = client;
  const [snapshot, setSnapshot] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [timestamps, setTimestamps] = useState([]);
  const theme = useTheme();
  const [config, setConfig] = useState(null);
  const [filter, setFilter] = useState(NO_FILTER);
  const [focus, setFocus] = useState(null);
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
  useEffect(() => {
    api('GET', '/config').then(setConfig, (err) => setError(err.message || String(err)));
  }, [api]);

  // Save, then scan so the result shows the new settings.
  const change = (path, body) => run(async () => {
    setConfig(await api('PUT', path, body));
    await load(() => api('POST', '/scan-now'));
  });
  const ignore = (nodeId, ignored) => change('/ignore', { nodeId, ignored });
  const silentHours = (nodeId, hours) => change('/silent-hours', { nodeId, hours });
  const view = useMemo(() => snapshot && filterSnapshot(snapshot, filter), [snapshot, filter]);
  // A search result can be hidden by the filter, so the filter is cleared then.
  const pick = (id) => {
    if (!view.nodes.some((n) => n.id === id)) setFilter(NO_FILTER);
    setSelectedId(id);
    setFocus({ id });
  };
  const select = (timestamp) => run(async () => {
    const stored = await api('GET', `/history?at=${timestamp}`);
    if (stored) setSnapshot(stored);
  });

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 text-slate-800">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('ui.title')}</h1>
        <select
          value={theme.choice}
          onChange={(e) => theme.choose(e.target.value)}
          aria-label={t('ui.theme')}
          title={t('ui.theme')}
          className="ml-auto rounded-md border border-slate-300 px-2 py-1 text-sm"
        >
          <option value="auto">{t('ui.themeAuto')}</option>
          <option value="light">{t('ui.themeLight')}</option>
          <option value="dark">{t('ui.themeDark')}</option>
        </select>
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
          <GraphFilter snapshot={snapshot} filter={filter} onChange={setFilter} onPick={pick} t={t} />
          <MeshGraph dark={theme.dark} snapshot={view} selectedId={selectedId} focus={focus} onSelect={setSelectedId} />
          <p className="text-xs text-slate-500">{t('ui.legend')}</p>
          {selectedId && (
            <NodeDetails
              api={api}
              snapshot={snapshot}
              nodeId={selectedId}
              ignored={config?.ignored.includes(selectedId)}
              onIgnore={config ? ignore : null}
              config={config}
              onSilent={config ? silentHours : null}
              busy={busy}
              onClose={() => setSelectedId(null)}
              t={t}
            />
          )}
          <TimeSlider timestamps={timestamps} selected={snapshot.timestamp} onSelect={select} t={t} />
          <HealthList snapshot={snapshot} t={t} />
          <HealthChart api={api} newest={timestamps.at(-1)} onSelect={select} t={t} />
          <VulnerableList snapshot={snapshot} onSelect={pick} t={t} />
          <PlacementList snapshot={snapshot} t={t} />
          <GhostList snapshot={snapshot} onSelect={pick} t={t} />
          <CompareView api={api} snapshot={snapshot} t={t} />
          <Marks api={api} t={t} />
          <ExportScan snapshot={snapshot} t={t} />
        </>
      )}
      {config && (
        <SettingsForm
          config={config}
          nodes={snapshot?.nodes ?? []}
          onSave={(changes) => change('/config', changes)}
          onUnignore={(id) => ignore(id, false)}
          onResetSilent={(id) => silentHours(id, null)}
          onReport={() => api('POST', '/report')}
          busy={busy}
          t={t}
        />
      )}
      <RouteKey api={api} t={t} onSaved={scan} />
      <Diagnostics api={api} t={t} />
    </main>
  );
}
