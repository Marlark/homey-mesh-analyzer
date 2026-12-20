import { radioName } from '../radio.js';
import { useState } from 'react';
import { NO_ZONE, searchNodes } from '../graphFilter.js';

const FIELD = 'rounded-md border border-slate-300 px-2 py-1';

export default function GraphFilter({
  snapshot, filter, onChange, onPick, t,
}) {
  const [query, setQuery] = useState('');
  const zones = [...new Set(snapshot.nodes.map((n) => n.zone).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'sv'));
  const matches = searchNodes(snapshot.nodes, query);
  const change = (key, value) => onChange({ ...filter, [key]: value });

  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('ui.search')}
          aria-label={t('ui.search')}
          className={`${FIELD} min-w-0 flex-1`}
        />
        <select value={filter.radio} onChange={(e) => change('radio', e.target.value)} className={FIELD} aria-label={t('ui.protocol')}>
          <option value="all">{t('ui.allRadios')}</option>
          <option value="zigbee">Zigbee</option>
          <option value="zwave">Z-Wave</option>
          <option value="matter">Matter</option>
        </select>
        <select value={filter.zone} onChange={(e) => change('zone', e.target.value)} className={FIELD} aria-label={t('ui.zone')}>
          <option value="all">{t('ui.allZones')}</option>
          {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
          <option value={NO_ZONE}>{t('ui.noZone')}</option>
        </select>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={filter.problemsOnly} onChange={(e) => change('problemsOnly', e.target.checked)} />
          {t('ui.problemsOnly')}
        </label>
      </div>
      {query.trim() && (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {matches.length === 0 && <li className="px-2 py-1 text-slate-500">{t('ui.noMatch')}</li>}
          {matches.slice(0, 8).map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  onPick(n.id);
                }}
                className="flex w-full gap-3 px-2 py-1 text-left"
              >
                <span className="font-medium">{n.name}</span>
                <span className="text-slate-500">{n.zone}</span>
                <span className="text-slate-500">{radioName(n.protocol)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
