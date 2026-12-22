import { adviceKey } from '../../../lib/advice.mjs';
import { priorities } from '../../../lib/priorities.mjs';
import describe from '../describe.js';
import { dependents } from '../graphFilter.js';

export default function PriorityList({ snapshot, important = [], onSelect, t }) {
  const list = priorities(snapshot, dependents(snapshot), important).slice(0, 3);
  const nodes = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const behind = ({ dependents: count }) => (count === null
    ? t('ui.priority.behindUnknown')
    : t('ui.priority.behind', { count }));

  return (
    <section className="rounded-lg border border-slate-300 p-3 text-sm">
      <h2 className="font-semibold">{t('ui.priority.title')}</h2>
      <p className="my-1 text-slate-500">{list.length ? t('ui.priority.help') : t('ui.priority.none')}</p>
      <ol className="list-decimal space-y-2 pl-5">
        {list.map((item) => (
          <li key={item.nodeId}>
            <button type="button" onClick={() => onSelect(item.nodeId)} className="text-left font-medium text-blue-600">
              {important.includes(item.nodeId) ? `★ ${item.nodeName}` : item.nodeName}
            </button>
            {item.problems.map((a) => <p key={a.type} className="text-red-600">{describe(a, t)}</p>)}
            <p>{t(`ui.advice.${adviceKey(item.problems[0], nodes.get(item.nodeId))}`)}</p>
            <p className="text-slate-500">
              {`${item.points ? t('ui.priority.points', { points: item.points }) : t('ui.priority.noPoints')} · ${behind(item)}`}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
