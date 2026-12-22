import { scoreBreakdown } from '../../../lib/scoreBreakdown.mjs';

/** Why the health is what it is, with the points that each kind of problem takes. */
export default function ScoreExplain({ snapshot, t }) {
  const { score, items, floor } = scoreBreakdown(snapshot);
  if (score === null) {
    return (
      <section className="rounded-lg border border-slate-200 p-3 text-sm">
        <p className="text-slate-500">{t('ui.scoreExplain.noRadio')}</p>
      </section>
    );
  }
  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      <h2 className="font-semibold">{t('ui.scoreExplain.title', { score })}</h2>
      <p className="my-1 text-slate-600">{t('ui.scoreExplain.help')}</p>
      {items.length === 0 && <p>{t('ui.scoreExplain.none')}</p>}
      {items.length > 0 && (
        <ul>
          {items.map((item) => {
            const type = t(`ui.scoreExplain.type.${item.type}`);
            const numbers = {
              type, count: item.count, points: item.points, total: item.count * item.points, max: item.max, loss: item.loss,
            };
            let text = t('ui.scoreExplain.row', numbers);
            if (item.points === 0) text = t('ui.scoreExplain.noPoints', numbers);
            else if (item.capped) text = t('ui.scoreExplain.capped', numbers);
            return <li key={item.type} className="py-0.5">{text}</li>;
          })}
        </ul>
      )}
      {floor && <p className="text-slate-500">{t('ui.scoreExplain.floor')}</p>}
    </section>
  );
}
