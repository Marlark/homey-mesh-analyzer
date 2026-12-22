import { useState } from 'react';

const TYPES = ['silent_node', 'low_battery', 'overloaded_router', 'route_flapping', 'tx_failure'];
const ANSWERS = ['sent', 'busy', 'error'];

/**
 * Sends a made-up alarm to the flow cards "A problem was found" and "A problem
 * of a chosen kind was found", and one notice. It is for trying out flows. The
 * flows really run, so nothing is sent before the user has confirmed.
 */
export default function TestAlarm({ api, t }) {
  const [type, setType] = useState(TYPES[0]);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);

  const send = async () => {
    setAsking(false);
    setBusy(true);
    setAnswer(null);
    try {
      const reply = await api('POST', '/test-alarm', { type, confirm: true });
      setAnswer(ANSWERS.includes(reply.result) ? reply.result : 'error');
    } catch (err) {
      setAnswer('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.testAlarm.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.testAlarm.help')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="test-alarm-type" className="text-slate-500">{t('ui.testAlarm.type')}</label>
        <select
          id="test-alarm-type"
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-md border border-slate-300 px-2 py-1"
        >
          {TYPES.map((value) => <option key={value} value={value}>{t(`ui.testAlarm.types.${value}`)}</option>)}
        </select>
        {!asking && (
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
            {t('ui.testAlarm.send')}
          </button>
        )}
      </div>
      {asking && (
        <div className="mt-2 rounded-md border border-amber-300 bg-amber-100 p-2">
          <p className="text-xs text-slate-800">{t('ui.testAlarm.confirm')}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={send} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.testAlarm.yes')}</button>
            <button type="button" onClick={() => setAsking(false)} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.heal.cancel')}</button>
          </div>
        </div>
      )}
      {answer && <p className={`mt-1 ${answer === 'sent' ? 'text-green-700' : 'text-red-600'}`}>{t(`ui.testAlarm.${answer}`)}</p>}
    </details>
  );
}
