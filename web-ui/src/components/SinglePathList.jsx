import { singlePaths } from '../../../lib/paths.mjs';

export default function SinglePathList({ snapshot, onSelect, t }) {
  const { total, known, nodes } = singlePaths(snapshot);
  if (total === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">
        {known ? `${t('ui.singlePath.title')} (${nodes.length})` : t('ui.singlePath.title')}
      </summary>
      <p className="my-1 text-slate-500">{t('ui.singlePath.help')}</p>
      {nodes.length === 0 && <p>{t(`ui.singlePath.${known ? 'none' : 'unknown'}`)}</p>}
      <ul className="divide-y divide-slate-100">
        {nodes.map((n) => (
          <li key={n.id} className="flex justify-between gap-3 py-1">
            <button type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{n.name}</button>
            <span className="text-slate-500">
              {n.neighbor && t('ui.singlePath.only', { name: n.neighbor })}
              {n.count === 0 && t('ui.singlePath.nobody')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
