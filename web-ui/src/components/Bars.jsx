import { useState } from 'react';

const W = 600;
const H = 90;

/**
 * A bar per entry. value null means no data and leaves a hole in the base line,
 * so it does not look like zero.
 *
 * @param {{key: number, label: string, value: number|null, text: string}[]} bars
 */
export default function Bars({
  bars, title, from, to, t,
}) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...bars.map((b) => b.value ?? 0));
  const slot = W / bars.length;
  const gap = slot > 6 ? 2 : 0.5;
  const height = (value) => (value / max) * (H - 3);
  // The highest bar is named, since the chart has no scale.
  const peak = bars.find((b) => b.value > 0 && b.value === max);
  const named = hover ?? peak;
  const text = named ? `${named.label}: ${named.text}` : '';

  return (
    <div>
      <p className="flex justify-between gap-3">
        <span className="font-medium">{title}</span>
        <span className="text-right text-slate-500">{!hover && peak ? t('ui.most', { value: text }) : text}</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-blue-600" role="img" aria-label={title} onPointerLeave={() => setHover(null)}>
        {bars.map((b, i) => (
          <g key={b.key} onPointerEnter={() => setHover(b)} onPointerDown={() => setHover(b)}>
            <rect x={i * slot} y="0" width={slot} height={H} fill="transparent" />
            {b.value !== null && <rect x={i * slot} y={H - 1} width={slot} height="1" className="fill-slate-300" />}
            {b.value > 0 && (
              <rect x={i * slot + gap / 2} y={H - 1 - height(b.value)} width={slot - gap} height={height(b.value)} fill="currentColor" />
            )}
          </g>
        ))}
      </svg>
      <p className="flex justify-between text-xs text-slate-500">
        <span>{from}</span>
        <span>{to}</span>
      </p>
    </div>
  );
}
