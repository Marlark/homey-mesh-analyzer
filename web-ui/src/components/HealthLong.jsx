import { useEffect, useState } from 'react';
import { dailyHealth, trendOf } from '../longHealth.js';

const W = 600;
const H = 120;
const LEFT = 30;
const PAD = 8;

/** The health per day for up to 90 days: the average and the lowest hour. */
export default function HealthLong({ api, scannedAt, t }) {
  const [days, setDays] = useState([]);

  useEffect(() => {
    let current = true;
    api('GET', '/health-long').then((data) => current && setDays(dailyHealth(data.hours)), () => {});
    return () => { current = false; };
  }, [api, scannedAt]);

  if (days.length < 2) return null;
  const x = (i) => LEFT + (i / (days.length - 1)) * (W - LEFT - PAD);
  const y = (score) => PAD + (1 - score / 100) * (H - 2 * PAD);
  const line = (key) => days.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ');
  const trend = trendOf(days);
  const date = (value) => new Date(value).toLocaleDateString();

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.longHealth.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.longHealth.help', { from: date(days[0].day), to: date(days.at(-1).day) })}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('ui.longHealth.title')}>
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - PAD} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
            <text x={LEFT - 4} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#64748b">{v}</text>
          </g>
        ))}
        <path d={line('lowest')} fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={line('average')} fill="none" stroke="#2563eb" strokeWidth="2" />
      </svg>
      <p className="text-slate-500">
        <span className="text-blue-600">{`— ${t('ui.longHealth.average')}`}</span>
        {'   '}
        <span className="text-amber-600">{`- - ${t('ui.longHealth.lowest')}`}</span>
      </p>
      {trend && <p>{t('ui.longHealth.trend', trend)}</p>}
    </details>
  );
}
