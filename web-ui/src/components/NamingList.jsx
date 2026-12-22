import { namingIssues } from '../../../lib/naming.mjs';

/** Nodes with no zone or a name that says nothing. A list the user can fix in Homey. */
export default function NamingList({ snapshot, onSelect, t }) {
  const { noZone, defaultName } = namingIssues(snapshot);
  const count = new Set([...noZone, ...defaultName].map((n) => n.id)).size;
  const group = (title, list) => list.length > 0 && (
    <div className="mt-1">
      <p className="font-medium">{`${title} (${list.length})`}</p>
      <p className="flex flex-wrap gap-x-3">
        {list.map((n) => (
          <button key={n.id} type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{n.name || n.id}</button>
        ))}
      </p>
    </div>
  );

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.naming.title')} (${count})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.naming.help')}</p>
      {count === 0 && <p className="text-slate-500">{t('ui.naming.none')}</p>}
      {group(t('ui.naming.noZone'), noZone)}
      {group(t('ui.naming.defaultName'), defaultName)}
    </details>
  );
}
