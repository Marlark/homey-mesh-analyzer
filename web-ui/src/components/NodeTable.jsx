import { nodeTable } from '../../../lib/graphTable.mjs';
import { radioName } from '../radio.js';

/** The nodes as a table, for people who cannot use the graph. Choosing a node shows its details. */
export default function NodeTable({ snapshot, selectedId, onSelect, t }) {
  const rows = nodeTable(snapshot);
  if (rows.length === 0) return <p className="text-sm text-slate-500">{t('ui.nodeTable.none')}</p>;

  return (
    <div className="max-h-[28rem] overflow-auto rounded-lg border border-slate-200">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t('ui.nodeTable.caption')}</caption>
        <thead className="sticky top-0 bg-slate-100 text-slate-600">
          <tr>
            {['name', 'zone', 'radio', 'role', 'route', 'status'].map((key) => (
              <th key={key} scope="col" className="px-2 py-1 font-medium">{t(`ui.nodeTable.${key}`)}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} aria-selected={r.id === selectedId} className={r.id === selectedId ? 'bg-amber-50' : ''}>
              <th scope="row" className="px-2 py-1 text-left font-medium">
                <button type="button" onClick={() => onSelect(r.id)} aria-current={r.id === selectedId ? 'true' : undefined} className="text-left text-blue-600">
                  {r.name}
                </button>
              </th>
              <td className="px-2 py-1">{r.zone ?? '–'}</td>
              <td className="px-2 py-1">{radioName(r.protocol)}</td>
              <td className="px-2 py-1">{t(`ui.roles.${r.role}`)}</td>
              <td className="px-2 py-1">{r.role === 'coordinator' ? '–' : (r.parentName ?? '–')}</td>
              <td className={`px-2 py-1 ${r.problems.length ? 'text-red-600' : 'text-slate-500'}`}>
                {r.problems.length ? r.problems.map((p) => t(`ui.testAlarm.types.${p}`)).join(', ') : t('ui.nodeTable.ok')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
