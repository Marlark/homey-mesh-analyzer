import { useEffect, useState } from 'react';
import { latencySummary, skippedKey } from '../latency.js';

const W = 360;
const H = 50;

/** The answer time of the Z-Wave nodes that the user follows. Nothing is shown while no node is followed. */
export default function LatencyChart({
  api, chosen, scannedAt, onSelect, t,
}) {
  const [nodes, setNodes] = useState(null);

  useEffect(() => {
    let current = true;
    // The other parts of the page still work when this fails.
    api('GET', '/latency').then((next) => current && setNodes(next.nodes), () => {});
    return () => { current = false; };
  }, [api, scannedAt, chosen]);

  if (!nodes || nodes.length === 0) return null;

  return (
    <section className="space-y-2 text-sm">
      <h2 className="font-semibold">{t('ui.latency.title')}</h2>
      <p className="text-slate-500">{t('ui.latency.help')}</p>
      {nodes.map((node) => {
        const summary = latencySummary(node.points);
        const top = Math.max(50, ...node.points.map(([, ms]) => ms ?? 0));
        const step = W / Math.max(1, node.points.length);
        return (
          <div key={node.id}>
            <button type="button" onClick={() => onSelect(node.id)} className="font-medium text-blue-600">{node.name}</button>
            {node.skipped && <p className="text-amber-600">{t(`ui.latency.skipped.${skippedKey(node.skipped)}`)}</p>}
            {!summary ? <p className="text-slate-500">{t('ui.latency.waiting')}</p> : (
              <>
                <p className="text-slate-600">
                  {t('ui.latency.summary', {
                    last: summary.last ?? '–', median: summary.median ?? '–', max: summary.max ?? '–',
                    missed: summary.missed, count: summary.count,
                  })}
                </p>
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('ui.latency.title')}>
                  {node.points.map(([at, ms], i) => (ms === null
                    ? <rect key={at} x={i * step} y={0} width={Math.max(1, step - 1)} height={H} fill="#dc2626" />
                    : <rect key={at} x={i * step} y={H - (ms / top) * H} width={Math.max(1, step - 1)} height={(ms / top) * H} fill="#2563eb" />))}
                </svg>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
