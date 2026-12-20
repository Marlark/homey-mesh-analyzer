import { radioName } from '../radio.js';
import { useState } from 'react';
import { diffSnapshots } from '../../../lib/compare.mjs';
import describe from '../describe.js';

/** Compares the shown snapshot with a stored one from the last 7 days. */
export default function CompareView({ api, snapshot, t }) {
  const [timestamps, setTimestamps] = useState([]);
  const [other, setOther] = useState(null);
  const [error, setError] = useState(null);

  const guard = async (task) => {
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err.message || String(err));
    }
  };
  const open = (event) => {
    if (!event.currentTarget.open) return;
    guard(async () => setTimestamps((await api('GET', '/history?hours=168')).timestamps));
  };
  const pick = (value) => guard(async () => setOther(value ? await api('GET', `/history?at=${value}`) : null));

  const diff = other && other.timestamp !== snapshot.timestamp ? diffSnapshots(other, snapshot) : null;
  const time = (value) => new Date(value).toLocaleString();
  const sections = diff && [
    ['changedRoutes', diff.routes.map((r) => [r.id, `${r.name}: ${r.from} → ${r.to}`])],
    ['newNodes', diff.added.map((n) => [n.id, n.name])],
    ['goneNodes', diff.removed.map((n) => [n.id, n.name])],
    ['newProblems', diff.appeared.map((a) => [`${a.type}${a.nodeId}`, `${a.nodeName}: ${describe(a, t)}`])],
    ['solvedProblems', diff.cleared.map((a) => [`${a.type}${a.nodeId}`, `${a.nodeName}: ${describe(a, t)}`])],
  ].filter(([, rows]) => rows.length > 0);

  return (
    <details onToggle={open} className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.compare')}</summary>
      <p className="my-1 text-slate-500">{t('ui.compareHint', { time: time(snapshot.timestamp) })}</p>
      <select onChange={(e) => pick(e.target.value)} defaultValue="" className="rounded-md border border-slate-300 px-2 py-1" aria-label={t('ui.compare')}>
        <option value="">{t('ui.pickScan')}</option>
        {[...timestamps].reverse().filter((v) => v !== snapshot.timestamp).map((v) => (
          <option key={v} value={v}>{time(v)}</option>
        ))}
      </select>
      {error && <p className="text-red-600">{t('ui.error', { message: error })}</p>}
      {diff && (
        <div className="mt-2 space-y-2">
          <p className="font-medium">{`${time(diff.older)} → ${time(diff.newer)}`}</p>
          {diff.skipped.map((p) => (
            <p key={p} className="text-slate-500">{t('ui.notCompared', { radio: radioName(p) })}</p>
          ))}
          {diff.routesSkipped && <p className="text-slate-500">{t('ui.routesNotCompared')}</p>}
          {sections.length === 0 && <p className="text-slate-500">{t('ui.noChanges')}</p>}
          {sections.map(([key, rows]) => (
            <div key={key}>
              <h3 className="font-medium">{`${t(`ui.${key}`)} (${rows.length})`}</h3>
              <ul className="list-disc pl-5">
                {rows.map(([id, text]) => <li key={id}>{text}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </details>
  );
}
