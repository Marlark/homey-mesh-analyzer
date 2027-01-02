import { zoneHealth } from '../../../lib/zones.mjs';

export default function ZoneList({
  snapshot, paused = {}, onPause, onSelect, busy, t,
}) {
  const list = zoneHealth(snapshot);
  if (list.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.zones.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.zones.help')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map((z) => (
          <li key={z.zone ?? ''} className="py-1">
            <p className="flex justify-between gap-3">
              <span className="font-medium">{z.zone ?? t('ui.noZone')}</span>
              <span className="text-slate-500">{`${z.share} % · ${t('ui.zones.row', { ok: z.ok, nodes: z.nodes })}`}</span>
            </p>
            {onPause && z.zone && (
              <p className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">{t('ui.pauseNode.zoneTitle')}</span>
                {[[1, 'hour'], [24, 'day'], [168, 'week']].map(([hours, key]) => (
                  <button key={key} type="button" disabled={busy} onClick={() => onPause(z.zone, hours)} className="rounded-md border border-slate-300 px-2 disabled:opacity-50">
                    {t(`ui.pauseNode.${key}`)}
                  </button>
                ))}
                {paused[z.zone] > Date.now() && (
                  <>
                    <span className="font-medium">{t('ui.pauseNode.until', { time: new Date(paused[z.zone]).toLocaleString() })}</span>
                    <button type="button" disabled={busy} onClick={() => onPause(z.zone, 0)} className="text-blue-600">{t('ui.pauseNode.end')}</button>
                  </>
                )}
              </p>
            )}
            {z.problems.length > 0 && (
              <p className="flex flex-wrap gap-x-3">
                {z.problems.map((p) => (
                  <button key={p.nodeId} type="button" onClick={() => onSelect(p.nodeId)} className="text-blue-600">{p.name}</button>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
