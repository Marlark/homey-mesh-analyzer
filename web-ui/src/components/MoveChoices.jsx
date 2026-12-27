import { useEffect, useState } from 'react';

/** Takes over the choices of a node that is gone, for a device that was added again. */
export default function MoveChoices({
  api, nodeId, onMoved, t,
}) {
  const [gone, setGone] = useState([]);
  const [from, setFrom] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    api('GET', '/gone-choices').then((list) => { if (!stale) setGone(list); }, () => {});
    return () => { stale = true; };
  }, [api, nodeId]);

  if (gone.length === 0 && !message) return null;

  const move = async () => {
    setBusy(true);
    try {
      const result = await api('POST', '/move-choices', { from, to: nodeId });
      setGone((list) => list.filter((g) => g.id !== from || result.kept.length > 0));
      setMessage(t(result.kept.length > 0 ? 'ui.moveChoices.partly' : 'ui.moveChoices.done'));
      setFrom('');
      await onMoved(result);
    } catch (err) {
      setMessage(t('ui.error', { message: err.message || String(err) }));
    } finally {
      setBusy(false);
    }
  };

  const label = (g) => [g.name ?? g.id, g.note].filter(Boolean).join(' – ');

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {gone.length > 0 && (
        <>
          <span>{t('ui.moveChoices.label')}</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)} className="max-w-full rounded-md border border-slate-300 px-2 py-1">
            <option value="">–</option>
            {gone.map((g) => <option key={g.id} value={g.id}>{label(g)}</option>)}
          </select>
          <button type="button" disabled={busy || !from} onClick={move} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">{t('ui.moveChoices.button')}</button>
        </>
      )}
      {message && <p className="w-full text-slate-500">{message}</p>}
    </div>
  );
}
