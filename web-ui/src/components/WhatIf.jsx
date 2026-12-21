import { useState } from 'react';
import { removable, whatIf } from '../../../lib/paths.mjs';
import { dependents } from '../graphFilter.js';
import { radioName } from '../radio.js';

export default function WhatIf({ snapshot, onSelect, t }) {
  const [id, setId] = useState('');
  const via = dependents(snapshot);
  const choices = removable(snapshot, via);
  if (choices.length === 0) return null;
  // The chosen node can be missing in an older scan.
  const chosen = choices.some((n) => n.id === id) ? id : '';
  const result = chosen && whatIf(snapshot, chosen, via);

  return (
    <section className="text-sm">
      <h2 className="font-semibold">{t('ui.whatIf.title')}</h2>
      <p className="my-1 text-slate-500">{t('ui.whatIf.help')}</p>
      <label className="flex flex-wrap items-center gap-2">
        <span>{t('ui.whatIf.label')}</span>
        <select value={chosen} onChange={(e) => setId(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1">
          <option value="">{t('ui.whatIf.pick')}</option>
          {choices.map((n) => <option key={n.id} value={n.id}>{`${n.name} (${radioName(n.protocol)})`}</option>)}
        </select>
      </label>
      {result && Object.values(result).every((list) => list.length === 0) && <p className="mt-2">{t('ui.whatIf.nothing')}</p>}
      {result && ['none', 'unknown', 'other'].filter((key) => result[key].length).map((key) => (
        <div key={key} className="mt-2">
          <p className={key === 'none' ? 'font-medium text-red-600' : 'font-medium'}>
            {t(`ui.whatIf.${key}`, { count: result[key].length })}
          </p>
          <p className="flex flex-wrap gap-x-3">
            {result[key].map((n) => (
              <button key={n.id} type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{n.name}</button>
            ))}
          </p>
        </div>
      ))}
    </section>
  );
}
