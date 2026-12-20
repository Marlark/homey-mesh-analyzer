import { dependents } from '../graphFilter.js';

export default function VulnerableList({ snapshot, onSelect, t }) {
  const names = new Map(snapshot.nodes.map((n) => [n.id, n.name]));
  const list = [...dependents(snapshot)].sort((a, b) => b[1].length - a[1].length);
  if (list.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.vulnerable')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.vulnerableHint')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map(([id, ids]) => (
          <li key={id}>
            <button type="button" onClick={() => onSelect(id)} className="flex w-full justify-between gap-3 py-1 text-left">
              <span className="font-medium">{names.get(id)}</span>
              <span className="text-slate-500">{t('ui.via', { count: ids.length })}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
