import { firmwareMix } from '../firmware.js';

/** Models whose nodes run different firmware versions. */
export default function FirmwareMix({ snapshot, onSelect, t }) {
  const groups = firmwareMix(snapshot.nodes);
  if (groups.length === 0) return null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.firmwareMix.title')} (${groups.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.firmwareMix.help')}</p>
      <div className="space-y-2">
        {groups.map((g) => (
          <div key={`${g.manufacturer}|${g.model}`}>
            <p className="font-medium">{g.manufacturer ? `${g.manufacturer} ${g.model}` : g.model}</p>
            <ul>
              {g.versions.map((v) => (
                <li key={v.version}>
                  <span className="text-slate-500">{`${v.version}: `}</span>
                  {v.nodes.map((n, i) => (
                    <span key={n.id}>
                      {i > 0 && ', '}
                      <button type="button" className="text-blue-600" onClick={() => onSelect && onSelect(n.id)}>{n.name}</button>
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
