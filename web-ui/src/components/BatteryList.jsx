import { batteryNodes } from '../batteries.js';
import batteryText from '../battery.js';
import forecastText from '../forecast.js';
import replacedText from '../replaced.js';

/** Every battery node in the three radios, the lowest level first. */
export default function BatteryList({ snapshot, forecast, replaced = {}, onSelect, t }) {
  const nodes = batteryNodes(snapshot.nodes);
  const low = new Set((snapshot.anomalies || []).filter((a) => a.type === 'low_battery').map((a) => a.nodeId));

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.batteries.title')} (${nodes.length})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.batteries.help')}</p>
      <p className="my-1 text-slate-500">{t('ui.forecast.help')}</p>
      <p className="my-1 text-slate-500">{t('ui.replaced.help')}</p>
      {nodes.length === 0 && <p className="text-slate-500">{t('ui.batteries.none')}</p>}
      <ul className="divide-y divide-slate-100">
        {nodes.map((node) => (
          <li key={node.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
            <button type="button" onClick={() => onSelect(node.id)} className="text-left text-blue-600">
              {node.zone ? `${node.name} · ${node.zone}` : node.name}
            </button>
            <span className={low.has(node.id) ? 'font-medium text-red-600' : ''}>{batteryText(node, t)}</span>
            {forecast[node.id] !== undefined && (
              <span className="w-full text-right text-slate-500">{forecastText(forecast[node.id], t)}</span>
            )}
            {replaced[node.id] && (
              <span className="w-full text-right text-slate-500">{`${t('ui.batteryReplaced')}: ${replacedText(replaced[node.id], t)}`}</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
