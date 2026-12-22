import { useState } from 'react';

const FIELDS = [
  ['maxChildren', 1, 100],
  ['silentHours', 1, 720],
  ['silentHoursSleepy', 1, 720],
  ['flapChanges', 1, 20],
  ['txErrorPercent', 1, 99],
  ['batteryPercent', 1, 90],
  ['quietFrom', 0, 23],
  ['quietTo', 0, 23],
];

/** Thresholds, notifications and the ignored nodes. */
export default function SettingsForm({
  config, nodes, onSave, onUnignore, onResetSilent, onReport, busy, t,
}) {
  const [report, setReport] = useState(null);
  const sendReport = async () => {
    try {
      setReport((await onReport()).sent ? 'reportSent' : 'reportEmpty');
    } catch {
      setReport('reportFailed');
    }
  };
  // Only what the user has typed. Everything else shows the stored value.
  const [edits, setEdits] = useState({});
  const value = (key) => edits[key] ?? config[key];
  const names = new Map(nodes.map((n) => [n.id, n.name]));

  const submit = async (event) => {
    event.preventDefault();
    const changes = Object.fromEntries(Object.entries(edits)
      .map(([key, v]) => [key, typeof v === 'boolean' ? v : Number(v)]));
    await onSave(changes);
    setEdits({});
  };

  const numberField = ([key, min, max]) => (
    <label key={key} className="flex items-center justify-between gap-3">
      <span>{t(`ui.config.${key}`)}</span>
      <input
        type="number"
        required
        min={min}
        max={max}
        value={value(key)}
        onChange={(e) => setEdits({ ...edits, [key]: e.target.value })}
        className="w-20 rounded-md border border-slate-300 px-2 py-1"
      />
    </label>
  );

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.settings')}</summary>
      <form onSubmit={submit} className="mt-2 space-y-2">
        {FIELDS.map(numberField)}
        <p className="text-slate-500">{t('ui.quietHint')}</p>
        {numberField(['startupGraceMinutes', 0, 120])}
        <p className="text-slate-500">{t('ui.startupGraceHint')}</p>
        {numberField(['outageNodes', 0, 50])}
        <p className="text-slate-500">{t('ui.outageHint')}</p>
        {numberField(['staleReportDays', 0, 30])}
        {numberField(['reminderDays', 0, 30])}
        <p className="text-slate-500">{t('ui.reminderHint')}</p>
        {numberField(['wifiChannel', 0, 13])}
        <p className="text-slate-500">{t('ui.wifiHint')}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={value('notify')} onChange={(e) => setEdits({ ...edits, notify: e.target.checked })} />
          {t('ui.config.notify')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={value('weeklyReport')} onChange={(e) => setEdits({ ...edits, weeklyReport: e.target.checked })} />
          {t('ui.config.weeklyReport')}
        </label>
        <button type="submit" disabled={busy || Object.keys(edits).length === 0} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {t('ui.save')}
        </button>
      </form>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={sendReport} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.sendReport')}</button>
        {report && <span className="text-slate-500">{t(`ui.${report}`)}</span>}
      </div>
      {config.ignored.length > 0 && (
        <div className="mt-3">
          <h3 className="font-medium">{t('ui.ignoredNodes')}</h3>
          <ul>
            {config.ignored.map((id) => (
              <li key={id} className="flex justify-between gap-3 py-1">
                <span>{names.get(id) ?? id}</span>
                <button type="button" disabled={busy} onClick={() => onUnignore(id)} className="text-blue-600">{t('ui.unignore')}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {Object.keys(config.silentHoursByNode).length > 0 && (
        <div className="mt-3">
          <h3 className="font-medium">{t('ui.ownSilent')}</h3>
          <ul>
            {Object.entries(config.silentHoursByNode).map(([id, hours]) => (
              <li key={id} className="flex justify-between gap-3 py-1">
                <span>{`${names.get(id) ?? id}: ${hours} h`}</span>
                <button type="button" disabled={busy} onClick={() => onResetSilent(id)} className="text-blue-600">{t('ui.nodeSilent.resetShort')}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
