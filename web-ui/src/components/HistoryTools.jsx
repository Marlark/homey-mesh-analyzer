import { useState } from 'react';

const PARTS = ['health', 'batteries', 'replaced', 'latency', 'heals', 'marks'];
const BUTTON = 'rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50';

/**
 * Save the long history as text and read it back, and remove it. Reading back
 * merges with what is there, one part at a time.
 */
export default function HistoryTools({ api, onCleared, t }) {
  const [text, setText] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const run = async (action) => {
    setMessage(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setMessage(t('ui.error', { message: err.message || String(err) }));
    } finally {
      setBusy(false);
    }
  };
  const show = () => run(async () => setText(JSON.stringify(await api('GET', '/history-export'))));
  const copy = (event) => {
    const field = event.currentTarget.closest('details').querySelector('textarea');
    field.select();
    run(async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        if (!document.execCommand('copy')) return;
      }
      setMessage(t('ui.backup.copied'));
    });
  };
  const load = () => run(async () => {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      setMessage(t('ui.backup.notJson'));
      return;
    }
    if (data?.kind !== 'history') {
      setMessage(t('ui.historyTools.notHistory'));
      return;
    }
    for (const part of PARTS) {
      if (data[part] !== undefined) await api('POST', '/history-import', { part, value: data[part], devices: data.devices });
    }
    setMessage(t('ui.historyTools.merged'));
  });
  const clear = () => run(async () => {
    await api('POST', '/clear-history', { confirm: true });
    setAsking(false);
    setMessage(t('ui.historyTools.cleared'));
    await onCleared();
  });

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.historyTools.title')}</summary>
      <p className="my-2 text-slate-600">{t('ui.historyTools.help')}</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        aria-label={t('ui.historyTools.title')}
        className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={show} className={BUTTON}>{t('ui.backup.show')}</button>
        <button type="button" disabled={busy || !text} onClick={copy} className={BUTTON}>{t('ui.backup.copy')}</button>
        <button type="button" disabled={busy || !text} onClick={load} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">{t('ui.backup.load')}</button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!asking && <button type="button" disabled={busy} onClick={() => setAsking(true)} className={BUTTON}>{t('ui.historyTools.clear')}</button>}
        {asking && (
          <>
            <p className="w-full">{t('ui.historyTools.confirm')}</p>
            <button type="button" disabled={busy} onClick={clear} className="rounded-md bg-red-600 px-3 py-1 text-white disabled:opacity-50">{t('ui.historyTools.yes')}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={BUTTON}>{t('ui.historyTools.no')}</button>
          </>
        )}
      </div>
      {message && <p className="mt-2">{message}</p>}
    </details>
  );
}
