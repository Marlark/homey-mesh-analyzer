import { useEffect, useState } from 'react';

/**
 * Batteries whose level falls much faster than the batteries of the same model.
 * It is a list to look at, not an alarm. The cause can be a sensor that reports
 * often, a weak signal or an old battery.
 */
export default function BatteryDrain({ api, scannedAt, onSelect, t }) {
  const [list, setList] = useState([]);

  useEffect(() => {
    let live = true;
    api('GET', '/battery-drain').then((reply) => { if (live) setList(reply); }, () => { if (live) setList([]); });
    return () => { live = false; };
  }, [api, scannedAt]);

  if (list.length === 0) return null;
  return (
    <details className="text-sm" open>
      <summary className="cursor-pointer font-semibold">{`${t('ui.batteryDrain.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.batteryDrain.help')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map((n) => (
          <li key={n.id} className="flex justify-between gap-3 py-1">
            <button type="button" onClick={() => onSelect(n.id)} className="text-left text-blue-600">{n.name}</button>
            <span className="text-slate-500">{t('ui.batteryDrain.row', { times: n.times, perDay: n.perDay, normal: n.normalPerDay })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
