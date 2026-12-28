import { pathHome } from '../../../lib/linkGrade.mjs';

/** The way from a node to Homey as text, one line for each link. */
export default function PathHome({ snapshot, nodeId, t }) {
  const { steps, complete } = pathHome(snapshot, nodeId);
  return (
    <div className="mt-2">
      <p className="font-semibold">{t('ui.path.title')}</p>
      <ol className="list-decimal pl-5">
        {steps.map(({ from, to, link }) => (
          <li key={from.id}>
            {`${from.name} → ${to.name}: `}
            {link ? `${t(`ui.links.level.${link.level}`)} ${link.percent} %` : t('ui.path.noGrade')}
          </li>
        ))}
      </ol>
      {!complete && <p className="text-slate-500">{t('ui.path.unknown')}</p>}
    </div>
  );
}
