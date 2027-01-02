import { useEffect, useState } from 'react';

const SHOWN = 20;

/** The problems that have been solved (nr 164), and the nodes where they come back. */
export default function SolvedLog({
  api, newest, onSelect, t,
}) {
  const [list, setList] = useState([]);

  useEffect(() => {
    let stale = false;
    api('GET', '/solved')
      .then((found) => { if (!stale) setList(found); })
      .catch(() => {});
    return () => { stale = true; };
  }, [api, newest]);

  const counts = new Map();
  for (const e of list) {
    const key = `${e.type}|${e.nodeId}`;
    counts.set(key, { ...e, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  const repeated = [...counts.values()].filter((e) => e.count > 1).sort((a, b) => b.count - a.count || b.at - a.at);
  const name = (e) => (
    <button type="button" onClick={() => onSelect(e.nodeId)} className="font-medium text-blue-600">{e.name}</button>
  );
  const time = (at) => new Date(at).toLocaleString();

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.solved.title')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.solved.help')}</p>
      {repeated.length > 0 && (
        <>
          <h3 className="font-medium">{t('ui.solved.repeated')}</h3>
          <ul className="mb-2">
            {repeated.map((e) => (
              <li key={`${e.type}|${e.nodeId}`}>
                {name(e)}
                {` ${t(`ui.scoreExplain.type.${e.type}`)}: ${t('ui.solved.times', { count: e.count })}`}
              </li>
            ))}
          </ul>
        </>
      )}
      <ul className="divide-y divide-slate-100">
        {list.slice(-SHOWN).reverse().map((e) => (
          <li key={`${e.at}|${e.type}|${e.nodeId}`} className="py-1">
            {name(e)}
            {` ${t(`ui.scoreExplain.type.${e.type}`)}`}
            <span className="block text-xs text-slate-500">
              {e.since ? t('ui.solved.span', { from: time(e.since), to: time(e.at) }) : time(e.at)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
