import { radioName } from '../radio.js';
import { placementSuggestions } from '../placement.js';

export default function PlacementList({ snapshot, t }) {
  const list = placementSuggestions(snapshot).slice(0, 5);

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.placement')} (${list.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.placementHint')}</p>
      {list.length === 0 && <p className="text-slate-500">{t('ui.placementNone')}</p>}
      <ol className="list-decimal space-y-2 pl-5">
        {list.map((z) => (
          <li key={`${z.protocol}-${z.zone}`}>
            <span className="font-medium">
              {`${z.zone}: ${t('ui.addRouter', { radio: radioName(z.protocol) })}`}
            </span>
            <ul className="text-slate-600">
              {z.reasons.map(({ key, names }) => (
                <li key={key}>{`${t(`ui.reason.${key}`)}: ${names.join(', ')}`}</li>
              ))}
              <li>{t('ui.mainsInZone', { count: z.mains })}</li>
            </ul>
          </li>
        ))}
      </ol>
    </details>
  );
}
