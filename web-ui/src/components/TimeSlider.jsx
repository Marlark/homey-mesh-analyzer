import { useEffect, useRef, useState } from 'react';
import { SPEEDS, nextTimestamp, startOf } from '../playback.js';

// The pause between two scans while it plays. The next scan is asked for only
// after the one before has been shown.
const STEP_MS = 700;

export default function TimeSlider({
  timestamps, selected, onSelect, t,
}) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(SPEEDS[0]);
  // The page makes a new onSelect at every render. The timer must not start again for that.
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!playing) return undefined;
    const next = nextTimestamp(timestamps, selected, speed);
    if (next === null) {
      setPlaying(false);
      return undefined;
    }
    const id = setTimeout(() => select.current(next), STEP_MS);
    return () => clearTimeout(id);
  }, [playing, speed, selected, timestamps]);

  if (timestamps.length < 2) return null;
  const found = timestamps.indexOf(selected);
  const index = found === -1 ? timestamps.length - 1 : found;

  const toggle = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    setPlaying(true);
    const from = startOf(timestamps, selected);
    if (from !== selected) onSelect(from);
  };
  // A choice with the slider stops the play.
  const choose = (value) => {
    setPlaying(false);
    onSelect(value);
  };

  return (
    <div className="space-y-1 text-sm">
      <label className="block">
        <span className="flex justify-between text-slate-600">
          <span>{t('ui.history')}</span>
          <span>
            {new Date(selected).toLocaleString()}
            {index === timestamps.length - 1 && ` (${t('ui.latest')})`}
          </span>
        </span>
        <input
          // Uncontrolled while dragging. A new selection resets the position.
          key={`${selected}-${timestamps.length}`}
          type="range"
          min="0"
          max={timestamps.length - 1}
          defaultValue={index}
          onPointerUp={(e) => choose(timestamps[Number(e.currentTarget.value)])}
          onKeyUp={(e) => choose(timestamps[Number(e.currentTarget.value)])}
          className="w-full"
        />
      </label>
      <div className="flex items-center gap-2">
        <button type="button" onClick={toggle} aria-pressed={playing} className="rounded-md border border-slate-300 px-3 py-1">
          {playing ? t('ui.play.pause') : t('ui.play.play')}
        </button>
        <label className="flex items-center gap-1 text-slate-600">
          <span>{t('ui.play.speed')}</span>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-md border border-slate-300 px-1 py-0.5">
            {SPEEDS.map((s) => <option key={s} value={s}>{`${s}×`}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}
