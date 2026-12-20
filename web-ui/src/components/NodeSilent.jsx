import { useState } from 'react';

/** Own silent time for one Zigbee node. */
export default function NodeSilent({
  config, node, busy, onSave, t,
}) {
  const own = config.silentHoursByNode[node.id];
  const standard = node.sleepy ? config.silentHoursSleepy : config.silentHours;
  const [hours, setHours] = useState(null);
  const shown = hours ?? own ?? standard;

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(node.id, Number(shown));
        setHours(null);
      }}
    >
      <label className="flex items-center gap-2">
        <span>{t('ui.nodeSilent.label')}</span>
        <input
          type="number"
          required
          min={1}
          max={720}
          value={shown}
          onChange={(e) => setHours(e.target.value)}
          className="w-20 rounded-md border border-slate-300 px-2 py-1"
        />
      </label>
      <button type="submit" disabled={busy || hours === null} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
        {t('ui.save')}
      </button>
      {own !== undefined && (
        <button type="button" disabled={busy} onClick={() => onSave(node.id, null)} className="text-blue-600">
          {t('ui.nodeSilent.reset', { hours: standard })}
        </button>
      )}
    </form>
  );
}
