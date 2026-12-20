import { useEffect, useState } from 'react';
import { lineSegments } from '../series.js';

const W = 600;
const H = 140;
const LEFT = 30;
const PAD = 8;

/** Health (0-100) over the last 7 days. One series, so no legend. */
export default function HealthChart({
  api, newest, onSelect, t,
}) {
  const [points, setPoints] = useState([]);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    api('GET', '/metrics?hours=168').then(setPoints, () => setPoints([]));
  }, [api, newest]);

  const scored = points.filter((p) => p.score !== null);
  if (scored.length < 2) return null;

  const first = scored[0].timestamp;
  const span = scored.at(-1).timestamp - first || 1;
  const x = (p) => LEFT + ((p.timestamp - first) / span) * (W - LEFT - PAD);
  const y = (score) => PAD + (1 - score / 100) * (H - 2 * PAD);
  const time = (value) => new Date(value).toLocaleString();

  const nearest = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    return scored.reduce((best, p) => (Math.abs(x(p) - px) < Math.abs(x(best) - px) ? p : best));
  };

  return (
    <section className="text-sm">
      <h2 className="flex justify-between font-semibold">
        <span>{t('ui.healthChart')}</span>
        <span className="font-normal text-slate-500">
          {hover ? `${hover.score} % · ${time(hover.timestamp)}` : `${time(first)} – ${time(scored.at(-1).timestamp)}`}
        </span>
      </h2>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-pointer text-blue-600"
        role="img"
        aria-label={t('ui.healthChart')}
        onPointerMove={(e) => setHover(nearest(e))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onSelect(nearest(e).timestamp)}
      >
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - PAD} y1={y(v)} y2={y(v)} className="stroke-slate-200" />
            <text x={LEFT - 6} y={y(v) + 3} textAnchor="end" fontSize="10" className="fill-slate-500">{v}</text>
          </g>
        ))}
        {lineSegments(points).map((line) => (line.length === 1
          ? <circle key={line[0].timestamp} cx={x(line[0])} cy={y(line[0].score)} r="2" fill="currentColor" />
          : (
            <polyline
              key={line[0].timestamp}
              points={line.map((p) => `${x(p)},${y(p.score)}`).join(' ')}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )))}
        {hover && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={PAD} y2={H - PAD} className="stroke-slate-300" />
            <circle cx={x(hover)} cy={y(hover.score)} r="4" fill="currentColor" />
          </>
        )}
      </svg>
      <details>
        <summary className="cursor-pointer text-slate-500">{t('ui.asTable')}</summary>
        <table className="mt-1 w-full">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="font-normal">{t('ui.time')}</th>
              <th className="font-normal">{t('ui.health')}</th>
              <th className="font-normal">{t('ui.anomalies')}</th>
            </tr>
          </thead>
          <tbody>
            {scored.slice(-20).reverse().map((p) => (
              <tr key={p.timestamp}>
                <td>{time(p.timestamp)}</td>
                <td>{`${p.score} %`}</td>
                <td>{p.anomalies}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
