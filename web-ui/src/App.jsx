import {
  lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import CompareView from './components/CompareView.jsx';
import Diagnostics from './components/Diagnostics.jsx';
import Marks from './components/Marks.jsx';
import ExportScan from './components/ExportScan.jsx';
import HealthChart from './components/HealthChart.jsx';
import MonthNet from './components/MonthNet.jsx';
import TodoList from './components/TodoList.jsx';
import SolvedLog from './components/SolvedLog.jsx';
import GraphFilter from './components/GraphFilter.jsx';
import SettingsForm from './components/SettingsForm.jsx';
import DemoMode from './components/DemoMode.jsx';
import { writeDemo } from './demo.js';
import PlacementList from './components/PlacementList.jsx';
import VulnerableList from './components/VulnerableList.jsx';
import { filterSnapshot } from './graphFilter.js';
import { useTheme } from './theme.js';
import { usePatterns, useRings, useZoneBoxes } from './patterns.js';
import GraphTools from './components/GraphTools.jsx';
import FloorPlan from './components/FloorPlan.jsx';
import GettingStarted from './components/GettingStarted.jsx';
import WhatsNew from './components/WhatsNew.jsx';
import BatteryLife from './components/BatteryLife.jsx';
import BatteryDrain from './components/BatteryDrain.jsx';
import RepairOrder from './components/RepairOrder.jsx';
import PrintReport from './components/PrintReport.jsx';
import NodeGrades from './components/NodeGrades.jsx';
import LinkGrades from './components/LinkGrades.jsx';
import GhostList from './components/GhostList.jsx';
import HealthList from './components/HealthList.jsx';
// Cytoscape is large, so the graph loads when the map is shown.
const MeshGraph = lazy(() => import('./components/MeshGraph.jsx'));
import NodeDetails from './components/NodeDetails.jsx';
import RouteKey from './components/RouteKey.jsx';
import TimeSlider from './components/TimeSlider.jsx';
import Tabs, { tabId, panelId } from './components/Tabs.jsx';
import BatteryList from './components/BatteryList.jsx';
import Summary from './components/Summary.jsx';
import ScoreExplain from './components/ScoreExplain.jsx';
import NamingList from './components/NamingList.jsx';
import OffRouters from './components/OffRouters.jsx';
import Orphans from './components/Orphans.jsx';
import BatteryShopping from './components/BatteryShopping.jsx';
import Holiday from './components/Holiday.jsx';
import SettingsBackup from './components/SettingsBackup.jsx';
import TestAlarm from './components/TestAlarm.jsx';
import StaleReports from './components/StaleReports.jsx';
import NewDevices from './components/NewDevices.jsx';
import SilencePattern from './components/SilencePattern.jsx';
import Glossary from './components/Glossary.jsx';
import ModelStats from './components/ModelStats.jsx';
import NodeAvailability from './components/NodeAvailability.jsx';
import ChattyNodes from './components/ChattyNodes.jsx';
import SilentSuggestions from './components/SilentSuggestions.jsx';
import Comebacks from './components/Comebacks.jsx';
import FirmwareMix from './components/FirmwareMix.jsx';
import HealthLong from './components/HealthLong.jsx';
import NodeTable from './components/NodeTable.jsx';
import ExportCsv from './components/ExportCsv.jsx';
import ProblemDurations from './components/ProblemDurations.jsx';
import TypicalDay from './components/TypicalDay.jsx';
import HistoryTools from './components/HistoryTools.jsx';
import LatencyChart from './components/LatencyChart.jsx';
import PauseAlarms from './components/PauseAlarms.jsx';
import PriorityList from './components/PriorityList.jsx';
import ZoneList from './components/ZoneList.jsx';
import RouteList from './components/RouteList.jsx';
import SinglePathList from './components/SinglePathList.jsx';
import WhatIf from './components/WhatIf.jsx';
import TimeOfDay from './components/TimeOfDay.jsx';

const NO_FILTER = { radio: 'all', zone: 'all', problemsOnly: false };
const TABS = ['health', 'network', 'batteries', 'analysis', 'settings'];
const TAB_KEY = 'tab'; // one choice per browser

/** Storage can be blocked in a web view. The choice then lasts for this visit. */
function storedTab() {
  try {
    const tab = localStorage.getItem(TAB_KEY);
    return TABS.includes(tab) ? tab : TABS[0];
  } catch {
    return TABS[0];
  }
}

export default function App({ client }) {
  const { api, t } = client;
  const [snapshot, setSnapshot] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [timestamps, setTimestamps] = useState([]);
  const theme = useTheme();
  const [patterns, setPatterns] = usePatterns();
  const [rings, setRings] = useRings();
  const [zoneBoxes, setZoneBoxes] = useZoneBoxes();
  const [mapView, setMapView] = useState('graph'); // 'graph', 'table' or 'plan'
  const graphRef = useRef(null);
  const [config, setConfig] = useState(null);
  const [paused, setPaused] = useState({});
  const [zonePaused, setZonePaused] = useState({});
  const [acks, setAcks] = useState([]);
  const [forecast, setForecast] = useState({});
  const [replaced, setReplaced] = useState({});
  const [added, setAdded] = useState([]);
  const [filter, setFilter] = useState(NO_FILTER);
  const [focus, setFocus] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTabState] = useState(storedTab);
  const setTab = (next) => {
    setTabState(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch { /* see storedTab() */ }
  };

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
    const [next, history] = [await request(), await api('GET', '/history?hours=24')]; // in order: the list must include a new scan
    setSnapshot(next);
    setTimestamps(history.timestamps);
  }, [api]);

  useEffect(() => {
    run(() => load(() => api('GET', '/latest')));
  }, [api, load, run]);

  const scan = () => run(() => load(() => api('POST', '/scan-now')));
  const newest = timestamps.at(-1);
  // A solved problem loses its acknowledgement at the next scan.
  useEffect(() => {
    api('GET', '/ack').then(setAcks, () => {});
  }, [api, newest]);
  useEffect(() => {
    // Without a forecast the lists still show the levels, so no error is shown.
    api('GET', '/battery-forecast').then(setForecast, () => setForecast({}));
    api('GET', '/battery-replaced').then(setReplaced, () => setReplaced({}));
    api('GET', '/new-devices').then(setAdded, () => setAdded([]));
  }, [api, newest]);
  useEffect(() => {
    api('GET', '/config').then(setConfig, (err) => setError(err.message || String(err)));
    api('GET', '/node-pause').then(setPaused, () => {});
    api('GET', '/zone-pause').then(setZonePaused, () => {});
  }, [api]);

  // Save, then find the problems of the latest scan again, so the result shows the new settings.
  const change = (path, body) => run(async () => {
    setConfig(await api('PUT', path, body));
    await load(() => api('POST', '/rescore'));
  });
  const ignore = (nodeId, ignored) => change('/ignore', { nodeId, ignored });
  const ignoreType = (nodeId, type, ignored) => change('/ignore-type', { nodeId, type, ignored });
  // A pause holds only the alarms, so no new look at the problems is needed.
  const pauseNode = (nodeId, hours) => run(async () => setPaused(await api('PUT', '/node-pause', { nodeId, hours })));
  const pauseZone = (zone, hours) => run(async () => setZonePaused(await api('PUT', '/zone-pause', { zone, hours })));
  const ack = (nodeId, type, acked) => run(async () => setAcks(await api('PUT', '/ack', { nodeId, type, acked })));
  const followLatency = (nodeId, on) => change('/latency-nodes', { nodeId, on });
  const markImportant = (nodeId, important) => change('/important', { nodeId, important });
  const silentHours = (nodeId, hours) => change('/silent-hours', { nodeId, hours });
  const plannedSilence = (nodeId, from, to, days) => change('/planned-silence', {
    nodeId, from, to, days,
  });
  const plannedPeriod = (nodeId, start, end) => change('/planned-period', { nodeId, start, end });
  // The forecast is about now, so it is not shown beside an older scan.
  const shownForecast = snapshot && snapshot.timestamp === newest ? forecast : {};
  const view = useMemo(() => snapshot && filterSnapshot(snapshot, filter), [snapshot, filter]);
  // A search result can be hidden by the filter, so the filter is cleared then.
  const pick = (id) => {
    if (!view.nodes.some((n) => n.id === id)) setFilter(NO_FILTER);
    setTab('network'); // the graph and the details are on that tab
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
      {client.isDemo && (
        <p className="flex flex-wrap items-center gap-2 rounded-md bg-amber-100 p-2 text-sm">
          <span>{t('ui.demo.banner')}</span>
          <button
            type="button"
            onClick={() => writeDemo(false) && window.location.reload()}
            className="rounded-md border border-amber-400 px-2 py-0.5"
          >
            {t('ui.demo.off')}
          </button>
        </p>
      )}
      <WhatsNew api={api} t={t} />
      <PauseAlarms api={api} t={t} />
      {error && <p className="rounded-md bg-red-100 p-2 text-sm">{t('ui.error', { message: error })}</p>}
      {!snapshot && !error && (
        <p className="text-sm text-slate-500">{busy ? t('ui.loading') : t('ui.empty')}</p>
      )}

      <Tabs
        label={t('ui.tabs.label')}
        active={tab}
        onChange={setTab}
        tabs={TABS.map((id) => ({
          id,
          label: t(`ui.tabs.${id}`),
          badge: id === 'health' ? (snapshot?.anomalies || []).filter((a) => !a.ignored).length : 0,
        }))}
      />

      {/* The time slider chooses the scan that every tab but the last one shows. */}
      {snapshot && tab !== 'settings' && (
        <TimeSlider timestamps={timestamps} selected={snapshot.timestamp} onSelect={select} t={t} />
      )}

      {/* All panels stay in the page and are only hidden, so what you typed is kept. The graph is drawn only when it is seen. */}
      <div role="tabpanel" id={panelId('network')} aria-labelledby={tabId('network')} hidden={tab !== 'network'} className="space-y-4">
        {snapshot && (
          <>
            <GraphFilter snapshot={snapshot} filter={filter} onChange={setFilter} onPick={pick} t={t} />
            <div role="group" aria-label={t('ui.floor.view')} className="flex gap-2 text-sm">
              {['graph', 'table', 'plan'].map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={mapView === v}
                  onClick={() => setMapView(v)}
                  className={`rounded border border-slate-300 px-3 py-1 ${mapView === v ? 'bg-slate-200 font-medium' : ''}`}
                >
                  {t(`ui.floor.view_${v}`)}
                </button>
              ))}
            </div>
            {tab === 'network' && mapView === 'graph' && (
              <Suspense fallback={<p className="text-xs text-slate-500">…</p>}>
                <MeshGraph dark={theme.dark} snapshot={view} selectedId={selectedId} focus={focus} onSelect={setSelectedId} patterns={patterns} rings={rings} zones={zoneBoxes} graphRef={graphRef} t={t} />
              </Suspense>
            )}
            {mapView === 'graph' && <p className="text-xs text-slate-500">{t('ui.legend')}</p>}
            {mapView === 'graph' && patterns && <p className="text-xs text-slate-500">{t('ui.graphTools.legend')}</p>}
            {mapView === 'graph' && rings && <p className="text-xs text-slate-500">{t('ui.graphTools.ringsLegend')}</p>}
            {mapView === 'graph' && <GraphTools graphRef={graphRef} patterns={patterns} onPatterns={setPatterns} rings={rings} onRings={setRings} zones={zoneBoxes} onZones={setZoneBoxes} dark={theme.dark} t={t} />}
            {tab === 'network' && mapView === 'table' && (
              <NodeTable snapshot={view} selectedId={selectedId} onSelect={setSelectedId} t={t} />
            )}
            {tab === 'network' && mapView === 'plan' && (
              <FloorPlan api={api} snapshot={snapshot} selectedId={selectedId} onSelect={setSelectedId} t={t} />
            )}
            {selectedId && (
              <NodeDetails
                api={api}
                snapshot={snapshot}
                nodeId={selectedId}
                forecast={shownForecast[selectedId]}
                replaced={replaced[selectedId]}
                ignored={config?.ignored.includes(selectedId)}
                onIgnore={config ? ignore : null}
                ignoredTypes={config?.ignoredTypes?.[selectedId]}
                onIgnoreType={config ? ignoreType : null}
                pausedUntil={paused[selectedId]}
                zonePausedUntil={zonePaused[snapshot.nodes.find((n) => n.id === selectedId)?.zone]}
                onPause={config ? pauseNode : null}
                important={config?.important.includes(selectedId)}
                onImportant={config ? markImportant : null}
                latency={config?.latencyNodes.includes(selectedId)}
                latencyFull={(config?.latencyNodes.length ?? 0) >= 3}
                onLatency={config ? followLatency : null}
                config={config}
                note={config?.nodeNotes?.[selectedId] ?? ''}
                onNoteSaved={config ? setConfig : null}
                onSilent={config ? silentHours : null}
                onPlanned={config ? plannedSilence : null}
                onPeriod={config ? plannedPeriod : null}
                onScan={snapshot.timestamp === newest ? scan : null}
                onMoved={config ? async (result) => {
                  setConfig(result.config);
                  setPaused(result.paused);
                  await load(() => api('POST', '/rescore'));
                } : null}
                busy={busy}
                onClose={() => setSelectedId(null)}
                t={t}
              />
            )}
            <LinkGrades snapshot={snapshot} onSelect={pick} t={t} />
            <NodeGrades snapshot={snapshot} onSelect={pick} t={t} />
            <RepairOrder api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <RouteList api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <VulnerableList snapshot={snapshot} onSelect={pick} t={t} />
            <SinglePathList snapshot={snapshot} onSelect={pick} t={t} />
            <ZoneList snapshot={snapshot} paused={zonePaused} onPause={config ? pauseZone : null} busy={busy} onSelect={pick} t={t} />
          </>
        )}
      </div>

      <div role="tabpanel" id={panelId('health')} aria-labelledby={tabId('health')} hidden={tab !== 'health'} className="space-y-4">
        {snapshot && (
          <>
            <GettingStarted api={api} snapshot={snapshot} config={config} onOpenSettings={() => setTab('settings')} t={t} />
            <TodoList api={api} newest={timestamps.at(-1)} changed={config} onSelect={pick} t={t} />
            <HealthList
              snapshot={snapshot}
              config={config}
              acks={acks}
              // Only the newest scan: an older one can show problems that are solved.
              onAck={snapshot.timestamp === newest ? ack : null}
              busy={busy}
              t={t}
            />
            <Summary api={api} oldest={timestamps[0]} newest={timestamps.at(-1)} ignored={config?.ignored} ignoredTypes={config?.ignoredTypes} replaced={replaced} t={t} />
            <TypicalDay api={api} newest={timestamps.at(-1)} t={t} />
            <PriorityList snapshot={snapshot} important={config?.important} onSelect={pick} t={t} />
            <NewDevices snapshot={snapshot} added={added} onSelect={pick} t={t} />
            <OffRouters snapshot={snapshot} onSelect={pick} t={t} />
            <Orphans snapshot={snapshot} onSelect={pick} t={t} />
            <ScoreExplain snapshot={snapshot} t={t} />
            <MonthNet api={api} enabled={config?.monthlyReport} newest={timestamps.at(-1)} t={t} />
            <HealthChart api={api} newest={timestamps.at(-1)} onSelect={select} t={t} />
            <details className="space-y-4">
              <summary className="cursor-pointer font-semibold">{t('ui.group.maintenance')}</summary>
              <NamingList snapshot={snapshot} onSelect={pick} t={t} />
              <StaleReports snapshot={snapshot} config={config} onSelect={pick} t={t} />
              <Marks api={api} t={t} />
              <Glossary t={t} />
            </details>
          </>
        )}
      </div>

      <div role="tabpanel" id={panelId('batteries')} aria-labelledby={tabId('batteries')} hidden={tab !== 'batteries'} className="space-y-4">
        {snapshot && (
          <>
            <BatteryList snapshot={snapshot} forecast={shownForecast} replaced={replaced} onSelect={pick} t={t} />
            <BatteryShopping snapshot={snapshot} forecast={shownForecast} config={config} onSelect={pick} t={t} />
            <Holiday snapshot={snapshot} forecast={shownForecast} config={config} onSelect={pick} t={t} />
            <BatteryDrain api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <BatteryLife api={api} scannedAt={timestamps.at(-1)} t={t} />
          </>
        )}
      </div>

      <div role="tabpanel" id={panelId('analysis')} aria-labelledby={tabId('analysis')} hidden={tab !== 'analysis'} className="space-y-4">
        {snapshot && (
          <>
            <WhatIf snapshot={snapshot} onSelect={pick} t={t} />
            <SolvedLog api={api} newest={timestamps.at(-1)} onSelect={pick} t={t} />
            <TimeOfDay api={api} scannedAt={timestamps.at(-1)} t={t} />
            <LatencyChart api={api} chosen={(config?.latencyNodes ?? []).join(',')} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <NodeAvailability api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <HealthLong api={api} scannedAt={timestamps.at(-1)} t={t} />
            <FirmwareMix snapshot={snapshot} onSelect={pick} t={t} />
            <Comebacks api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <ProblemDurations api={api} scannedAt={timestamps.at(-1)} t={t} />
            <SilentSuggestions api={api} scannedAt={timestamps.at(-1)} onAccept={config ? silentHours : null} busy={busy} onSelect={pick} t={t} />
            <ChattyNodes api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <ModelStats api={api} scannedAt={timestamps.at(-1)} t={t} />
            <SilencePattern api={api} scannedAt={timestamps.at(-1)} onSelect={pick} t={t} />
            <PlacementList snapshot={snapshot} t={t} />
            <GhostList snapshot={snapshot} onSelect={pick} t={t} />
            <CompareView api={api} snapshot={snapshot} t={t} />
            <PrintReport snapshot={snapshot} forecast={shownForecast} t={t} />
            <ExportScan snapshot={snapshot} t={t} />
            <ExportCsv api={api} t={t} />
          </>
        )}
      </div>

      <div role="tabpanel" id={panelId('settings')} aria-labelledby={tabId('settings')} hidden={tab !== 'settings'} className="space-y-4">
        <h2 className="pt-2 font-semibold">{t('ui.group.settings')}</h2>
        {config && (
          <SettingsForm
            config={config}
            nodes={snapshot?.nodes ?? []}
            onSave={(changes) => change('/config', changes)}
            onUnignore={(id) => ignore(id, false)}
            onUnignoreType={(id, type) => ignoreType(id, type, false)}
            paused={paused}
            onEndPause={(id) => pauseNode(id, 0)}
            zonePaused={zonePaused}
            onEndZonePause={(zone) => pauseZone(zone, 0)}
            onUnimportant={(id) => markImportant(id, false)}
            onRemovePlanned={(id) => plannedSilence(id, null, null)}
            onRemovePeriod={(id) => plannedPeriod(id, null, null)}
            onRemoveNote={(id) => run(async () => setConfig(await api('PUT', '/node-note', { nodeId: id, note: '' })))}
            onResetSilent={(id) => silentHours(id, null)}
            onReport={() => api('POST', '/report')}
            busy={busy}
            t={t}
          />
        )}
        <h2 className="pt-2 font-semibold">{t('ui.group.backup')}</h2>
        <SettingsBackup api={api} t={t} onImported={() => api('GET', '/config').then(setConfig)} />
        <HistoryTools api={api} onCleared={scan} t={t} />
        <h2 className="pt-2 font-semibold">{t('ui.group.troubleshoot')}</h2>
        <TestAlarm api={api} t={t} />
        <RouteKey api={api} t={t} onSaved={scan} />
        <Diagnostics api={api} t={t} />
        {!client.isMock && <DemoMode t={t} />}
      </div>
    </main>
  );
}
