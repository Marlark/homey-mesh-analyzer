import { useEffect, useState } from 'react';

/**
 * The Z-Wave nodes to look at first, with the signs that their routes are bad.
 * It is advice only. The rebuild of the routes of a node is started in the
 * details of that node, and it always asks first.
 */
export default function RepairOrder({
  api, scannedAt, onSelect, t,
}) {
  const [list, setList] = useState([]);

  useEffect(() => {
    let live = true;
    api('GET', '/repair-order').then((reply) => { if (live) setList(reply); }, () => { if (live) setList([]); });
    return () => { live = false; };
  }, [api, scannedAt]);

  if (list.length === 0) return null;
  const reason = (r) => t(`ui.repair.reason.${r.type}`, r);
  return (
    <details className="text-sm" open>
      <summary className="cursor-pointer font-semibold">{`${t('ui.repair.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.repair.help')}</p>
      <ol className="divide-y divide-slate-100">
        {list.map((n, i) => (
          <li key={n.nodeId} className="flex flex-wrap items-center justify-between gap-2 py-1">
            <span>
              <span className="mr-2 text-slate-500">{i + 1}.</span>
              <span className="font-medium">{n.name}</span>
              <span className="ml-2 text-slate-500">{n.reasons.map(reason).join(', ')}</span>
            </span>
            <button type="button" onClick={() => onSelect(n.nodeId)} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.repair.open')}</button>
          </li>
        ))}
      </ol>
    </details>
  );
}
