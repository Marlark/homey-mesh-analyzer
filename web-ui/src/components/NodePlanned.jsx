import { useState } from 'react';
import weekdayName from '../weekdays.js';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const WEEK = [1, 2, 3, 4, 5, 6, 7];
const BUTTON = 'rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50';
const FIELD = 'rounded-md border border-slate-300 px-2 py-1';

/**
 * When a node is meant to be silent: hours, every day or on chosen weekdays (a
 * lamp that is off at night), and a period of dates (a holiday).
 */
export default function NodePlanned({
  config, node, busy, onSave, onPeriod, t,
}) {
  const own = config.plannedSilence?.[node.id];
  const period = config.plannedPeriods?.[node.id];
  const [edit, setEdit] = useState(null);
  const [dates, setDates] = useState(null);
  const shown = edit ?? (own ? { ...own, days: own.days ?? WEEK } : { from: 23, to: 6, days: WEEK });
  const range = dates ?? period ?? { start: '', end: '' };
  // The same hour twice is the whole day, which needs chosen weekdays.
  const valid = shown.days.length > 0 && (shown.from !== shown.to || shown.days.length < 7);

  const choose = (key) => (
    <select value={shown[key]} onChange={(e) => setEdit({ ...shown, [key]: Number(e.target.value) })} className={FIELD}>
      {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}</option>)}
    </select>
  );
  const toggle = (day, on) => setEdit({ ...shown, days: WEEK.filter((d) => (d === day ? on : shown.days.includes(d))) });
  const date = (key) => (
    <input
      type="date"
      aria-label={t(`ui.period.${key}`)}
      value={range[key]}
      onChange={(e) => setDates({ ...range, [key]: e.target.value })}
      className={FIELD}
    />
  );

  return (
    <>
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(node.id, shown.from, shown.to, shown.days);
          setEdit(null);
        }}
      >
        <span>{t('ui.planned.label')}</span>
        {choose('from')}
        <span>{t('ui.planned.to')}</span>
        {choose('to')}
        <span className="flex w-full flex-wrap gap-x-3">
          {WEEK.map((day) => (
            <label key={day} className="flex items-center gap-1">
              <input type="checkbox" checked={shown.days.includes(day)} onChange={(e) => toggle(day, e.target.checked)} />
              {weekdayName(day)}
            </label>
          ))}
        </span>
        <p className="w-full text-xs text-slate-500">{t('ui.planned.wholeDay')}</p>
        <button type="submit" disabled={busy || (own && edit === null) || !valid} className={BUTTON}>{t('ui.save')}</button>
        {own && (
          <button type="button" disabled={busy} onClick={() => { setEdit(null); onSave(node.id, null, null); }} className="text-blue-600">
            {t('ui.planned.remove')}
          </button>
        )}
      </form>
      {onPeriod && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onPeriod(node.id, range.start, range.end);
            setDates(null);
          }}
        >
          <span>{t('ui.period.label')}</span>
          {date('start')}
          <span>{t('ui.planned.to')}</span>
          {date('end')}
          <button type="submit" disabled={busy || dates === null || !range.start || !range.end || range.start > range.end} className={BUTTON}>{t('ui.save')}</button>
          {period && (
            <button type="button" disabled={busy} onClick={() => { setDates(null); onPeriod(node.id, null, null); }} className="text-blue-600">
              {t('ui.planned.remove')}
            </button>
          )}
        </form>
      )}
    </>
  );
}
