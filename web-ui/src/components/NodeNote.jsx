import { useState } from 'react';

export const MAX_NOTE = 300;

/** A free note about one node, for example where it sits. Kept in the app, never sent anywhere. */
export default function NodeNote({ api, nodeId, note, onSaved, t }) {
  const [text, setText] = useState(note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const changed = text.trim() !== (note || '');

  const save = async () => {
    setBusy(true);
    setError(false);
    try {
      onSaved(await api('PUT', '/node-note', { nodeId, note: text }));
    } catch (err) {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2">
      <label htmlFor={`note-${nodeId}`} className="text-slate-500">{t('ui.nodeNote.label')}</label>
      <textarea
        id={`note-${nodeId}`}
        value={text}
        maxLength={MAX_NOTE}
        rows={2}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('ui.nodeNote.placeholder')}
        className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1"
      />
      <div className="flex items-center gap-3">
        <button type="button" disabled={busy || !changed} onClick={save} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
          {t('ui.nodeNote.save')}
        </button>
        {error && <span className="text-red-600">{t('ui.nodeNote.error')}</span>}
        <span className="text-xs text-slate-500">{`${text.length} / ${MAX_NOTE}`}</span>
      </div>
    </div>
  );
}
