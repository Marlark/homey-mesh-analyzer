import { useEffect, useState } from 'react';

const months = (days) => Math.round((days / 30.4) * 10) / 10;

/**
 * How long the batteries have lasted per model, from the changes that the app
 * has seen. It shows nothing until a battery has been changed twice.
 */
export default function BatteryLife({ api, scannedAt, t }) {
  const [list, setList] = useState([]);

  useEffect(() => {
    let live = true;
    api('GET', '/battery-lifetimes').then((reply) => { if (live) setList(reply); }, () => { if (live) setList([]); });
    return () => { live = false; };
  }, [api, scannedAt]);

  if (list.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.batteryLife.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.batteryLife.help')}</p>
      <table className="w-full text-left">
        <thead>
          <tr className="text-slate-500">
            <th className="font-normal">{t('ui.batteryLife.model')}</th>
            <th className="font-normal">{t('ui.batteryLife.average')}</th>
            <th className="font-normal">{t('ui.batteryLife.range')}</th>
            <th className="font-normal">{t('ui.batteryLife.count')}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((m) => (
            <tr key={`${m.manufacturer}|${m.model}`}>
              <td>{m.manufacturer ? `${m.manufacturer} ${m.model}` : m.model}</td>
              <td>{t('ui.batteryLife.months', { months: months(m.averageDays) })}</td>
              <td>{`${months(m.shortestDays)}–${months(m.longestDays)}`}</td>
              <td>{m.batteries}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
