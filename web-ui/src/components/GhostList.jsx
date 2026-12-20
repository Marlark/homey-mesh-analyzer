import { radioName } from '../radio.js';
import { nodesWithoutDevice } from '../nodeInfo.js';

export default function GhostList({ snapshot, onSelect, t }) {
  const nodes = nodesWithoutDevice(snapshot);
  if (nodes.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">
        {`${t('ui.ghosts')} (${nodes.length})`}
      </summary>
      <p className="my-1 text-slate-500">{t('ui.ghostsHint')}</p>
      <ul className="divide-y divide-slate-100">
        {nodes.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => onSelect(n.id)} className="flex w-full gap-3 py-1 text-left">
              <span className="w-16">{radioName(n.protocol)}</span>
              <span className="font-medium">{n.name}</span>
              <span className="text-slate-500">{t(`ui.roles.${n.role}`)}</span>
              {n.unreachable && <span className="text-red-600">{t('ui.noAnswer')}</span>}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
