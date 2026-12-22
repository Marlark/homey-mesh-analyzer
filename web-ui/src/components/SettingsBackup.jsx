import { useState } from 'react';

/**
 * Save the settings as text and read them back, for a new Homey or a test. The
 * text holds the thresholds, the choices, the ignored nodes and the own silent
 * times. It never holds the key for the route check.
 */
export default function SettingsBackup({ api, onImported, t }) {
  const [text, setText] = useState('');
  const [message, setMessage] = useState(null);

  const show = async () => {
    setMessage(null);
    try {
      setText(JSON.stringify(await api('GET', '/config-export'), null, 2));
    } catch (err) {
      setMessage(t('ui.error', { message: err.message || String(err) }));
    }
  };

  const copy = async (event) => {
    const field = event.currentTarget.closest('details').querySelector('textarea');
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t('ui.backup.copied'));
    } catch {
      field.select();
      setMessage(document.execCommand('copy') ? t('ui.backup.copied') : null);
    }
  };

  const load = async () => {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      setMessage(t('ui.backup.notJson'));
      return;
    }
    try {
      const { skipped } = await api('POST', '/config-import', { data });
      await onImported();
      setMessage(skipped.length > 0 ? t('ui.backup.doneSkipped', { list: skipped.join(', ') }) : t('ui.backup.done'));
    } catch (err) {
      setMessage(t('ui.error', { message: err.message || String(err) }));
    }
  };

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.backup.title')}</summary>
      <p className="my-2 text-slate-600">{t('ui.backup.help')}</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        aria-label={t('ui.backup.title')}
        className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={show} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.backup.show')}</button>
        <button type="button" onClick={copy} disabled={!text} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">{t('ui.backup.copy')}</button>
        <button type="button" onClick={load} disabled={!text} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">{t('ui.backup.load')}</button>
      </div>
      {message && <p className="mt-2">{message}</p>}
    </details>
  );
}
