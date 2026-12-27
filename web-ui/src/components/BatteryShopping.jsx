import { shoppingList } from '../../../lib/shopping.mjs';

const DAYS = 30;

/** The batteries to buy soon, by type. Shown only when some battery is low or about to be empty. */
export default function BatteryShopping({ snapshot, forecast, config, onSelect, t }) {
  const { items, unknown, nodes } = shoppingList(snapshot, forecast, {
    days: DAYS, percent: config?.batteryPercent ?? 20, ignored: [
      ...(config?.ignored ?? []),
      ...Object.entries(config?.ignoredTypes ?? {}).filter(([, types]) => types.includes('low_battery')).map(([id]) => id),
    ],
  });
  if (nodes === 0) return null;
  const link = (n) => (
    <button key={n.id} type="button" onClick={() => onSelect(n.id)} className="text-blue-600">{n.name}</button>
  );

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{`${t('ui.shopping.title')} (${nodes})`}</summary>
      <p className="my-1 text-slate-500">{t('ui.shopping.help', { days: DAYS })}</p>
      <ul className="divide-y divide-slate-100">
        {items.map((item) => (
          <li key={item.type} className="py-1">
            <p className="font-medium">{`${item.count} × ${item.type}`}</p>
            <p className="flex flex-wrap gap-x-3">{item.nodes.map(link)}</p>
          </li>
        ))}
        {unknown.length > 0 && (
          <li className="py-1">
            <p className="font-medium">{t('ui.shopping.unknown', { count: unknown.length })}</p>
            <p className="flex flex-wrap gap-x-3">{unknown.map(link)}</p>
          </li>
        )}
      </ul>
    </details>
  );
}
