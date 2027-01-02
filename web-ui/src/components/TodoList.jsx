import { useEffect, useState } from 'react';

/** What waits to be done (nr 162). Ticking a row off changes no alarm. */
export default function TodoList({
  api, newest, changed, onSelect, t,
}) {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let stale = false;
    api('GET', '/todo')
      .then((found) => { if (!stale) setRows(found); })
      .catch(() => {}); // The rest of the page works without it.
    return () => { stale = true; };
  }, [api, newest, changed]);

  if (rows.length === 0) return null;
  const toggle = (row) => api('PUT', '/todo', { key: row.key, done: !row.done }).then(setRows, () => {});
  const text = (row) => {
    if (row.type !== 'battery') return t(`ui.scoreExplain.type.${row.type}`);
    const facts = [
      typeof row.level === 'number' && `${row.level} %`,
      row.batteries.join(', '),
    ].filter(Boolean).join(', ');
    return facts ? `${t('ui.todo.battery')} (${facts})` : t('ui.todo.battery');
  };

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.todo.title')} (${rows.filter((r) => !r.done).length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.todo.help')}</p>
      <ul className="divide-y divide-slate-100">
        {rows.map((row) => (
          <li key={row.key} className="flex items-start gap-2 py-1">
            <input type="checkbox" checked={row.done} onChange={() => toggle(row)} aria-label={`${row.name}: ${text(row)}`} className="mt-1" />
            <span className={`min-w-0 break-words ${row.done ? 'text-slate-500 line-through' : ''}`}>
              <button type="button" onClick={() => onSelect(row.nodeId)} className="font-medium text-blue-600">{row.name}</button>
              {` ${text(row)}${row.zone ? ` · ${row.zone}` : ''}`}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
