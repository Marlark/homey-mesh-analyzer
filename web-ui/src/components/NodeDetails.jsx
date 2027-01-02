import { adviceKey } from '../../../lib/advice.mjs';
import batteryText from '../battery.js';
import forecastText from '../forecast.js';
import replacedText from '../replaced.js';
import placementText from '../placementText.js';
import Help from './Help.jsx';
import { ROW_TERM } from '../glossary.js';
import { checkPlacement } from '../../../lib/newDevice.mjs';
import describe from '../describe.js';
import NodeHistory from './NodeHistory.jsx';
import Troubleshoot from './Troubleshoot.jsx';
import MoveChoices from './MoveChoices.jsx';
import NodeClear from './NodeClear.jsx';
import NodeSilent from './NodeSilent.jsx';
import NodePlanned from './NodePlanned.jsx';
import NodePing from './NodePing.jsx';
import NodeHeal from './NodeHeal.jsx';
import NodeNote from './NodeNote.jsx';
import NodeFlows from './NodeFlows.jsx';
import NodeCopy from './NodeCopy.jsx';
import { gradeReasons } from './NodeGrades.jsx';
import { nodeGrades } from '../../../lib/nodeGrade.mjs';
import MoveGuide from './MoveGuide.jsx';
import Why from './Why.jsx';
import PathHome from './PathHome.jsx';
import { linkText } from './LinkGrades.jsx';
import { linkOf } from '../../../lib/linkGrade.mjs';
import { orphans } from '../../../lib/orphans.mjs';
import { networkName, radioName } from '../radio.js';
import { dependents } from '../graphFilter.js';
import { nodeDetails } from '../nodeInfo.js';

export default function NodeDetails({
  api, snapshot, nodeId, forecast, replaced, ignored, onIgnore, important, onImportant, latency, latencyFull, onLatency, ignoredTypes = [], onIgnoreType, pausedUntil, zonePausedUntil, onPause, config, note, onNoteSaved, onSilent, onPlanned, onPeriod, onScan, onMoved, busy, onClose, t,
}) {
  const info = nodeDetails(snapshot, nodeId);
  const grade = info ? nodeGrades(snapshot).get(nodeId) : null;

  const link = info && info.node.role !== 'coordinator' ? linkOf(info.node) : null;

  const share = ({ txError, tx }, rate) => `${txError} / ${tx} (${Math.round(rate * 100)} %)`;
  const recentText = ({ node, recentRate }) => {
    if (!node.recent) return t('ui.noRecent');
    const since = new Date(node.recent.since).toLocaleString();
    return recentRate === null
      ? t('ui.noSends', { since })
      : `${share(node.recent, recentRate)} ${t('ui.since', { since })}`;
  };

  const dependentNames = () => {
    const ids = dependents(snapshot).get(nodeId);
    if (!ids) return null;
    const names = new Map(snapshot.nodes.map((n) => [n.id, n.name]));
    return `${ids.length}: ${ids.map((id) => names.get(id)).join(', ')}`;
  };

  const rows = () => {
    const {
      node, parent, children, failureRate,
    } = info;
    const recent = node.stats ? recentText(info) : '–';
    return [
      ['zone', node.zone || '–'],
      ['protocol', radioName(node.protocol)],
      ...(node.network ? [['network', networkName(node.network)]] : []),
      ['address', node.address],
      ['manufacturer', node.manufacturer || '–'],
      ['model', node.model || '–'],
      ...(node.firmware ? [['firmware', node.firmware]] : []),
      ['app', node.app || '–'],
      ['role', t(`ui.roles.${node.role}`)],
      ['parent', node.role === 'coordinator' ? '–' : (parent?.name ?? t('ui.unknown'))],
      ['children', children ?? t('ui.unknown')],
      ['dependents', dependentNames() || '–'],
      ['neighbors', node.neighbors ?? '–'],
      ['lastSeen', node.lastSeen ? new Date(node.lastSeen).toLocaleString() : t('ui.unknown')],
      ['recent', recent],
      ['sends', failureRate === null ? '–' : share(node.stats, failureRate)],
      ...(link ? [['linkRow', linkText(link, t)]] : []),
      ['device', node.deviceId ? t('ui.hasDevice') : t('ui.noDevice')],
      ['power', node.sleepy ? t('ui.sleepy') : t('ui.awake')],
      ['battery', batteryText(node, t) ?? '–'],
      ...(node.battery && forecast !== undefined ? [['batteryLeft', forecastText(forecast, t)]] : []),
      ...(node.battery && replaced ? [['batteryReplaced', replacedText(replaced, t)]] : []),
      ...(node.role === 'coordinator' ? [] : [['placementCheck', placementText(checkPlacement(snapshot, nodeId), t)]]),
      ['reachable', node.unreachable ? t('ui.noAnswer') : t('ui.ok')],
      ...(grade ? [['gradeRow', grade.reasons.length ? `${grade.grade} (${grade.score}): ${gradeReasons(grade.reasons, t)}` : `${grade.grade} (${grade.score})`]] : []),
    ];
  };

  return (
    <section className="rounded-lg border border-slate-300 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{info ? info.node.name : t('ui.details')}</h2>
        <button type="button" onClick={onClose} className="text-blue-600">{t('ui.close')}</button>
      </div>
      {!info && <p className="text-slate-500">{t('ui.gone')}</p>}
      {info && (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            {rows().map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-slate-500">
                  {t(`ui.${key}`)}
                  {ROW_TERM[key] && <Help term={ROW_TERM[key]} t={t} />}
                </dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {info.node.role !== 'coordinator' && <PathHome snapshot={snapshot} nodeId={nodeId} t={t} />}
          {orphans(snapshot).filter((o) => o.id === nodeId).map((o) => (
            <p key="orphan" className="mt-2 text-red-600">
              {o.reason === 'gone'
                ? t('ui.orphans.gone', { parent: o.parentName })
                : t(o.hoursSilent === null ? 'ui.orphans.silentNoHours' : 'ui.orphans.silent', { parent: o.parentName, hours: o.hoursSilent })}
            </p>
          ))}
          {info.node.role !== 'coordinator' && <NodeFlows key={`flows-${nodeId}`} api={api} nodeId={nodeId} t={t} />}
          {info.node.role !== 'coordinator' && <MoveGuide api={api} nodeId={nodeId} t={t} />}
          {info.node.role !== 'coordinator' && <NodeCopy key={`copy-${nodeId}`} api={api} info={info} snapshot={snapshot} t={t} />}
          {onNoteSaved && <NodeNote key={`note-${nodeId}`} api={api} nodeId={nodeId} note={note} onSaved={onNoteSaved} t={t} />}
          {info.anomalies.map((a) => (
            <div key={a.type} className="mt-2">
              <p className="text-red-600">{describe(a, t)}</p>
              <div className="text-slate-500"><Why anomaly={a} node={info.node} config={config} t={t} /></div>
              <p>{t(`ui.advice.${adviceKey(a, info.node)}`)}</p>
              {onIgnoreType && !ignored && !ignoredTypes.includes(a.type) && (
                <button type="button" disabled={busy} onClick={() => onIgnoreType(nodeId, a.type, true)} className="text-blue-600 disabled:opacity-50">
                  {t('ui.ignoreType.button')}
                </button>
              )}
            </div>
          ))}
          {onScan && info.node.role !== 'coordinator' && (
            <Troubleshoot key={`trouble-${nodeId}`} snapshot={snapshot} node={info.node} onScan={onScan} busy={busy} t={t} />
          )}
          {onMoved && info.node.role !== 'coordinator' && (
            <MoveChoices key={`move-${nodeId}`} api={api} nodeId={nodeId} onMoved={onMoved} t={t} />
          )}
          {onIgnore && info.node.role !== 'coordinator' && (
            <div className="mt-2">
              <button type="button" disabled={busy} onClick={() => onIgnore(nodeId, !ignored)} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
                {ignored ? t('ui.unignore') : t('ui.ignore')}
              </button>
              {ignored && <span className="ml-2 text-slate-500">{t('ui.isIgnored')}</span>}
            </div>
          )}
          {onIgnoreType && !ignored && ignoredTypes.length > 0 && (
            <div className="mt-2">
              <p className="text-slate-500">{t('ui.ignoreType.list')}</p>
              <ul>
                {ignoredTypes.map((type) => (
                  <li key={type} className="flex justify-between gap-3 py-1">
                    <span>{t(`ui.scoreExplain.type.${type}`)}</span>
                    <button type="button" disabled={busy} onClick={() => onIgnoreType(nodeId, type, false)} className="text-blue-600">{t('ui.unignore')}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {onPause && info.node.role !== 'coordinator' && !ignored && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span>{t('ui.pauseNode.title')}</span>
              {[[1, 'hour'], [24, 'day'], [168, 'week']].map(([hours, key]) => (
                <button key={key} type="button" disabled={busy} onClick={() => onPause(nodeId, hours)} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
                  {t(`ui.pauseNode.${key}`)}
                </button>
              ))}
              {pausedUntil > Date.now() && (
                <>
                  <span className="font-medium">{t('ui.pauseNode.until', { time: new Date(pausedUntil).toLocaleString() })}</span>
                  <button type="button" disabled={busy} onClick={() => onPause(nodeId, 0)} className="text-blue-600">{t('ui.pauseNode.end')}</button>
                </>
              )}
              {zonePausedUntil > Date.now() && (
                <p className="w-full font-medium">{t('ui.pauseNode.zone', { time: new Date(zonePausedUntil).toLocaleString() })}</p>
              )}
              <p className="w-full text-xs text-slate-500">{t('ui.pauseNode.hint')}</p>
            </div>
          )}
          {onImportant && info.node.role !== 'coordinator' && !ignored && (
            <div className="mt-2">
              <button type="button" disabled={busy} onClick={() => onImportant(nodeId, !important)} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
                {important ? t('ui.important.off') : t('ui.important.on')}
              </button>
              <span className="ml-2 text-slate-500">{t('ui.important.hint')}</span>
            </div>
          )}
          {onSilent && info.node.protocol === 'zigbee' && info.node.role !== 'coordinator' && (
            <NodeSilent key={`silent-${nodeId}`} config={config} node={info.node} busy={busy} onSave={onSilent} t={t} />
          )}
          {onPlanned && info.node.role !== 'coordinator' && (
            <NodePlanned key={`planned-${nodeId}`} config={config} node={info.node} busy={busy} onSave={onPlanned} onPeriod={onPeriod} t={t} />
          )}
          <NodePing key={`ping-${nodeId}`} api={api} node={info.node} t={t} />
          <NodeHeal key={`heal-${nodeId}`} api={api} node={info.node} t={t} />
          {onLatency && info.node.protocol === 'zwave' && info.node.role !== 'coordinator' && !info.node.sleepy && (
            <div className="mt-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(latency)}
                  disabled={busy || (!latency && latencyFull)}
                  onChange={(e) => onLatency(nodeId, e.target.checked)}
                />
                {t('ui.latency.measure')}
              </label>
              <p className="text-xs text-slate-500">{!latency && latencyFull ? t('ui.latency.full') : t('ui.latency.hint')}</p>
            </div>
          )}
          <NodeHistory key={`history-${nodeId}`} api={api} nodeId={nodeId} t={t} />
          {info.node.role !== 'coordinator' && <NodeClear key={`clear-${nodeId}`} api={api} nodeId={nodeId} t={t} />}
          {info.node.protocol === 'matter' && info.node.role !== 'coordinator' && <p className="mt-2 text-xs text-slate-500">{t('ui.matterNote')}</p>}
          {info.failureRate !== null && <p className="mt-2 text-xs text-slate-500">{t('ui.sendsNote')}</p>}
        </>
      )}
    </section>
  );
}
