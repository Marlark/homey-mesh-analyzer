import { useRef } from 'react';

/**
 * A row of tabs. Left and right arrows, Home and End move between them.
 * The panels are drawn by the caller, with `tabId` and `panelId` as their ids.
 */
export const tabId = (id) => `tab-${id}`;
export const panelId = (id) => `panel-${id}`;

export default function Tabs({
  tabs, active, onChange, label,
}) {
  const refs = useRef({});

  const move = (event) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    const target = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onChange(tabs[target].id);
    refs.current[tabs[target].id]?.focus();
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={move} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200">
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={(element) => { refs.current[tab.id] = element; }}
            type="button"
            role="tab"
            id={tabId(tab.id)}
            aria-selected={selected}
            aria-controls={panelId(tab.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-2.5 py-2 text-sm font-medium ${selected ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500'}`}
          >
            {tab.label}
            {tab.badge > 0 && <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 text-xs text-slate-800">{tab.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
