import { useState } from 'react';

const KNOWN = ['answered', 'no_answer', 'no_token', 'missing_scope', 'invalid', 'busy', 'error'];

/** One ping to one Z-Wave node, only when the button is pressed. */
export default function NodePing({ api, node, t }) {
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState(null);

  if (node.protocol !== 'zwave' || node.role === 'coordinator') return null;
  if (node.sleepy) return <p className="mt-2 text-xs text-slate-500">{t('ui.ping.sleepy')}</p>;

  const run = async () => {
    setBusy(true);
    setReply(null);
    try {
      setReply(await api('POST', '/ping', { nodeId: node.id }));
    } catch (err) {
      setReply({ result: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const key = reply && (KNOWN.includes(reply.result) ? reply.result : 'error');
  const tone = key === 'answered' ? 'text-green-700' : 'text-red-600';
  return (
    <div className="mt-2">
      <button type="button" disabled={busy} onClick={run} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
        {busy ? t('ui.ping.busy') : t('ui.ping.show')}
      </button>
      <p className="mt-1 text-xs text-slate-500">{t('ui.ping.note')}</p>
      {key && <p className={`mt-1 ${tone}`}>{t(`ui.ping.${key === 'busy' ? 'wait' : key}`, { ms: reply.ms })}</p>}
    </div>
  );
}
