import { useMemo, useState } from 'react';
import { nodeGrades } from '../../../lib/nodeGrade.mjs';

/** The points of one grade, as text: "Silent: −40, Route changes: −18". */
export function gradeReasons(reasons, t) {
  return reasons.map((r) => `${t(`ui.grades.reason.${r.type}`, { changes: r.changes })}: −${r.points}`).join(', ');
}

/**
 * A grade A to E for each node, the worst first. By default only nodes below A
 * are listed. The points that each grade lost are shown, so the grade can be checked.
 */
export default function NodeGrades({ snapshot, onSelect, t }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => {
    const names = new Map(snapshot.nodes.map((n) => [n.id, n]));
    return [...nodeGrades(snapshot)]
      .map(([id, g]) => ({ id, node: names.get(id), ...g }))
      .sort((a, b) => a.score - b.score || a.node.name.localeCompare(b.node.name));
  }, [snapshot]);

  const shown = all ? list : list.filter((g) => g.grade !== 'A');
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.grades.title')} (${list.filter((g) => g.grade !== 'A').length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.grades.help')}</p>
      <label className="mb-1 flex items-center gap-2">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
        {t('ui.grades.all', { count: list.length })}
      </label>
      {shown.length === 0 && <p className="text-slate-500">{t('ui.grades.allA')}</p>}
      <ul className="divide-y divide-slate-100">
        {shown.map((g) => (
          <li key={g.id} className="py-1">
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => onSelect(g.id)} className="text-left text-blue-600">
                {g.node.zone ? `${g.node.name} · ${g.node.zone}` : g.node.name}
              </button>
              <span className="font-semibold">{`${g.grade} (${g.score})`}</span>
            </div>
            {g.reasons.length > 0 && <p className="text-xs text-slate-500">{gradeReasons(g.reasons, t)}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}
