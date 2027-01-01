import { useState } from 'react';
import { daysUntil, holidayCheck } from '../../../lib/holiday.mjs';

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inDays = (count) => {
  const d = new Date();
  d.setDate(d.getDate() + count);
  return isoDate(d);
};

/** The batteries to look at before a trip. The user gives the day of the return. */
export default function Holiday({
  snapshot, forecast, config, onSelect, t,
}) {
  const [date, setDate] = useState(() => inDays(14));
  if (!snapshot.nodes.some((n) => n.battery && n.role !== 'coordinator')) return null;

  const days = daysUntil(date);
  const found = days && holidayCheck(snapshot, forecast, {
    days,
    percent: config?.batteryPercent ?? 20,
    ignored: [
      ...(config?.ignored ?? []),
      ...Object.entries(config?.ignoredTypes ?? {}).filter(([, types]) => types.includes('low_battery')).map(([id]) => id),
    ],
  });
  const list = (title, nodes) => nodes.length > 0 && (
    <div className="mt-2">
      <p className="font-medium">{`${title} (${nodes.length})`}</p>
      <ul className="divide-y divide-slate-100">
        {nodes.map((n) => (
          <li key={n.id} className="py-1">
            <button type="button" onClick={() => onSelect(n.id)} className="text-left text-blue-600">{n.name}</button>
            <span className="text-slate-500">
              {[
                n.level !== null && `${n.level} %`,
                n.left !== null && t('ui.holiday.left', { days: Math.round(n.left) }),
                n.types.join(', '),
              ].filter(Boolean).map((text) => ` · ${text}`).join('')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.holiday.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.holiday.help')}</p>
      <label className="flex items-center gap-2">
        {t('ui.holiday.home')}
        <input type="date" value={date} min={inDays(1)} onChange={(e) => setDate(e.target.value)} className="rounded border border-slate-300 bg-transparent px-2 py-1" />
      </label>
      {found && (
        <>
          {list(t('ui.holiday.runsOut'), found.runsOut)}
          {list(t('ui.holiday.low'), found.low)}
          {found.runsOut.length + found.low.length === 0 && <p className="mt-2">{t('ui.holiday.none')}</p>}
          {found.unknown > 0 && <p className="mt-2 text-slate-500">{t('ui.holiday.unknown', { count: found.unknown })}</p>}
        </>
      )}
    </details>
  );
}
