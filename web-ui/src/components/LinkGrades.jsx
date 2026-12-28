import { useMemo, useState } from 'react';
import { linkGrades } from '../../../lib/linkGrade.mjs';

const COLORS = {
  good: 'text-green-600', fair: 'text-slate-600', weak: 'text-amber-600', bad: 'text-red-600',
};

/** "Weak (78 %): 10 of 45 sends failed", and since when for the newest sends. */
export function linkText({
  level, percent, failed, sent, since,
}, t) {
  const text = t('ui.links.value', {
    level: t(`ui.links.level.${level}`), percent, failed, sent,
  });
  return since ? `${text} ${t('ui.since', { since: new Date(since).toLocaleString() })}` : text;
}

/** The link of each node, the weakest first. By default the good links are left out. */
export default function LinkGrades({ snapshot, onSelect, t }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => linkGrades(snapshot), [snapshot]);
  const notGood = list.filter((l) => l.level !== 'good');
  const shown = all ? list : notGood;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.links.title')} (${notGood.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.links.help')}</p>
      <label className="mb-1 flex items-center gap-2">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
        {t('ui.links.all', { count: list.length })}
      </label>
      {shown.length === 0 && <p className="text-slate-500">{t(list.length ? 'ui.links.allGood' : 'ui.links.none')}</p>}
      <ul className="divide-y divide-slate-100">
        {shown.map((l) => (
          <li key={l.node.id} className="py-1">
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => onSelect(l.node.id)} className="text-left text-blue-600">
                {`${l.node.name} → ${l.parent ? l.parent.name : t('ui.unknown')}`}
              </button>
              <span className={`shrink-0 font-semibold ${COLORS[l.level]}`}>{`${t(`ui.links.level.${l.level}`)} ${l.percent} %`}</span>
            </div>
            <p className="text-xs text-slate-500">{linkText(l, t)}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
