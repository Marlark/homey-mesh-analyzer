import { useState } from 'react';
import weekdayName from '../weekdays.js';

const PROBLEM_TYPES = ['silent_node', 'low_battery', 'overloaded_router', 'route_flapping', 'tx_failure'];

/** "1, 4 7" gives [1, 4, 7]. Anything that is not a Wi-Fi channel is left out. */
export function parseChannels(text) {
  const list = String(text).split(/[^0-9]+/).filter(Boolean).map(Number).filter((c) => c >= 1 && c <= 13);
  return [...new Set(list)].sort((a, b) => a - b).slice(0, 6);
}

/** A part of the settings that opens and closes. */
function Section({ title, children }) {
  return (
    <details className="rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <div className="mt-2 space-y-2">{children}</div>
    </details>
  );
}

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
  config, nodes, onSave, onUnignore, onUnignoreType, paused = {}, onEndPause, zonePaused = {}, onEndZonePause, onUnimportant, onRemovePlanned, onRemovePeriod, onRemoveNote, onResetSilent, onReport, busy, t,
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
  const typed = Object.entries(config.ignoredTypes ?? {}).flatMap(([id, types]) => types.map((type) => [id, type]));
  const resting = Object.entries(paused).filter(([, until]) => until > Date.now());
  const restingZones = Object.entries(zonePaused).filter(([, until]) => until > Date.now());
  const hour = (h) => String(h).padStart(2, '0');
  // The choices that are one row per node: [heading, rows of [id, text], button, action].
  const choices = [
    ['ui.choices.important', (config.important ?? []).map((id) => [id, null]), 'ui.important.off', onUnimportant],
    ['ui.choices.planned', Object.entries(config.plannedSilence ?? {}).map(([id, w]) => [id, `${hour(w.from)}–${hour(w.to)}${w.days ? `, ${w.days.map(weekdayName).join(' ')}` : ''}`]), 'ui.planned.remove', onRemovePlanned],
    ['ui.choices.periods', Object.entries(config.plannedPeriods ?? {}).map(([id, p]) => [id, `${p.start} – ${p.end}`]), 'ui.planned.remove', onRemovePeriod],
    ['ui.choices.notes', Object.entries(config.nodeNotes ?? {}), 'ui.choices.removeNote', onRemoveNote],
  ].filter(([, rows]) => rows.length > 0);

  const submit = async (event) => {
    event.preventDefault();
    const { wifiText, ...rest } = edits;
    const changes = Object.fromEntries(Object.entries(rest)
      .map(([key, v]) => [key, typeof v === 'boolean' || Array.isArray(v) ? v : Number(v)]));
    if (wifiText !== undefined) changes.wifiChannels = parseChannels(wifiText);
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

  const muted = value('mutedTypes');
  const toggleType = (type, notice) => setEdits({
    ...edits,
    mutedTypes: notice ? muted.filter((m) => m !== type) : [...muted, type],
  });
  const checkbox = (key) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={value(key)} onChange={(e) => setEdits({ ...edits, [key]: e.target.checked })} />
      {t(`ui.config.${key}`)}
    </label>
  );
  const hint = (key) => <p className="text-slate-500">{t(key)}</p>;

  return (
    <div className="space-y-3 text-sm">
      <form onSubmit={submit} className="space-y-3">
        <Section title={t('ui.section.limits')}>
          {FIELDS.slice(0, 6).map(numberField)}
          {numberField(['staleReportDays', 0, 30])}
          {numberField(['slowAnswerMs', 0, 5000])}
          {hint('ui.slowHint')}
        </Section>
        <Section title={t('ui.section.notices')}>
          {checkbox('notify')}
          {checkbox('dailySummary')}
          {checkbox('timeline')}
          {hint('ui.timelineHint')}
          {hint('ui.dailyHint')}
          <fieldset className="rounded-md border border-slate-200 p-2">
            <legend className="px-1 text-slate-500">{t('ui.mute.title')}</legend>
            {PROBLEM_TYPES.map((type) => (
              <label key={type} className="flex items-center gap-2">
                <input type="checkbox" checked={!muted.includes(type)} onChange={(e) => toggleType(type, e.target.checked)} />
                {t(`ui.testAlarm.types.${type}`)}
              </label>
            ))}
            <p className="mt-1 text-slate-500">{t('ui.mute.hint')}</p>
          </fieldset>
          {FIELDS.slice(6).map(numberField)}
          {hint('ui.quietHint')}
          {numberField(['startupGraceMinutes', 0, 120])}
          {hint('ui.startupGraceHint')}
          {numberField(['outageNodes', 0, 50])}
          {hint('ui.outageHint')}
          {numberField(['zoneOutageNodes', 0, 20])}
          {hint('ui.zoneOutageHint')}
          {numberField(['reminderDays', 0, 30])}
          {hint('ui.reminderHint')}
        </Section>
        <Section title={t('ui.section.reports')}>
          {checkbox('monthlyReport')}
          {hint('ui.monthHint')}
          {checkbox('weeklyReport')}
          <div className="flex items-center gap-3">
            <button type="button" onClick={sendReport} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.sendReport')}</button>
            {report && <span className="text-slate-500">{t(`ui.${report}`)}</span>}
          </div>
        </Section>
        <Section title={t('ui.section.network')}>
          <label className="flex items-center justify-between gap-3">
            <span>{t('ui.config.wifiChannel')}</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="1, 6, 11"
              value={edits.wifiText ?? (config.wifiChannels || []).join(', ')}
              onChange={(e) => setEdits({ ...edits, wifiText: e.target.value })}
              className="w-28 rounded-md border border-slate-300 px-2 py-1"
            />
          </label>
          {hint('ui.wifiHint')}
        </Section>
        <button type="submit" disabled={busy || Object.keys(edits).length === 0} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {t('ui.save')}
        </button>
      </form>
      {(config.ignored.length > 0 || Object.keys(config.silentHoursByNode).length > 0 || typed.length > 0 || resting.length > 0 || restingZones.length > 0 || choices.length > 0) && (
        <Section title={t('ui.section.nodes')}>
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
        {typed.length > 0 && (
          <div className="mt-3">
            <h3 className="font-medium">{t('ui.ignoreType.heading')}</h3>
            <ul>
              {typed.map(([id, type]) => (
                <li key={`${id}|${type}`} className="flex justify-between gap-3 py-1">
                  <span>{`${names.get(id) ?? id}: ${t(`ui.scoreExplain.type.${type}`)}`}</span>
                  <button type="button" disabled={busy} onClick={() => onUnignoreType(id, type)} className="text-blue-600">{t('ui.unignore')}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {resting.length > 0 && (
          <div className="mt-3">
            <h3 className="font-medium">{t('ui.pauseNode.heading')}</h3>
            <ul>
              {resting.map(([id, until]) => (
                <li key={id} className="flex justify-between gap-3 py-1">
                  <span>{`${names.get(id) ?? id}: ${t('ui.pauseNode.until', { time: new Date(until).toLocaleString() })}`}</span>
                  <button type="button" disabled={busy} onClick={() => onEndPause(id)} className="text-blue-600">{t('ui.pauseNode.end')}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {restingZones.length > 0 && (
          <div className="mt-3">
            <h3 className="font-medium">{t('ui.pauseNode.zones')}</h3>
            <ul>
              {restingZones.map(([zone, until]) => (
                <li key={zone} className="flex justify-between gap-3 py-1">
                  <span>{`${zone}: ${t('ui.pauseNode.until', { time: new Date(until).toLocaleString() })}`}</span>
                  <button type="button" disabled={busy} onClick={() => onEndZonePause(zone)} className="text-blue-600">{t('ui.pauseNode.end')}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {choices.map(([heading, rows, button, act]) => (
          <div key={heading} className="mt-3">
            <h3 className="font-medium">{t(heading)}</h3>
            <ul>
              {rows.map(([id, text]) => (
                <li key={id} className="flex justify-between gap-3 py-1">
                  <span className="min-w-0 break-words">{text === null ? (names.get(id) ?? id) : `${names.get(id) ?? id}: ${text}`}</span>
                  <button type="button" disabled={busy} onClick={() => act(id)} className="shrink-0 text-blue-600">{t(button)}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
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
  
        </Section>
      )}
    </div>
  );
}
