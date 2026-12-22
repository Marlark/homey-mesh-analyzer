import { checkPlacement } from '../../../lib/newDevice.mjs';
import placementText from '../placementText.js';

/** The devices that were added in the last days, each with a short check of its place in the mesh. */
export default function NewDevices({ snapshot, added, onSelect, t }) {
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const list = added.filter(({ id }) => nodes.has(id)).sort((a, b) => b.addedAt - a.addedAt);
  if (list.length === 0) return null;

  return (
    <details className="text-sm" open>
      <summary className="cursor-pointer font-semibold">{`${t('ui.newDevices.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.newDevices.help')}</p>
      <ul className="divide-y divide-slate-100">
        {list.map(({ id, addedAt }) => {
          const check = checkPlacement(snapshot, id);
          return (
            <li key={id} className="py-1">
              <p className="flex justify-between gap-3">
                <button type="button" onClick={() => onSelect(id)} className="text-left font-medium text-blue-600">{nodes.get(id).name}</button>
                <span className="text-slate-500">{new Date(addedAt).toLocaleDateString()}</span>
              </p>
              <p className={check?.verdict === 'good' ? '' : 'text-amber-600'}>{placementText(check, t)}</p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
