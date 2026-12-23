import { useState } from 'react';

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** The hours when a node is meant to be silent, for example a lamp that is off at night. */
export default function NodePlanned({
  config, node, busy, onSave, t,
}) {
  const own = config.plannedSilence?.[node.id];
  const [edit, setEdit] = useState(null);
  const shown = edit ?? own ?? { from: 23, to: 6 };
  const choose = (key) => (
    <select
      value={shown[key]}
      onChange={(e) => setEdit({ ...shown, [key]: Number(e.target.value) })}
      className="rounded-md border border-slate-300 px-2 py-1"
    >
      {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}</option>)}
    </select>
  );

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(node.id, shown.from, shown.to);
        setEdit(null);
      }}
    >
      <span>{t('ui.planned.label')}</span>
      {choose('from')}
      <span>{t('ui.planned.to')}</span>
      {choose('to')}
      <button type="submit" disabled={busy || (own && edit === null) || shown.from === shown.to} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
        {t('ui.save')}
      </button>
      {own && (
        <button type="button" disabled={busy} onClick={() => onSave(node.id, null, null)} className="text-blue-600">
          {t('ui.planned.remove')}
        </button>
      )}
    </form>
  );
}
