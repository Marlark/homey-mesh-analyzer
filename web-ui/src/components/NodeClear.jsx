import { useState } from 'react';

/** Removes the history of one node, after a second press. */
export default function NodeClear({ api, nodeId, t }) {
  const [state, setState] = useState('idle');

  const clear = async () => {
    setState('busy');
    try {
      await api('POST', '/clear-history', { confirm: true, nodeId });
      setState('done');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {state === 'idle' && <button type="button" onClick={() => setState('asking')} className="text-blue-600">{t('ui.historyTools.clearNode')}</button>}
      {(state === 'asking' || state === 'busy') && (
        <>
          <p className="w-full">{t('ui.historyTools.confirmNode')}</p>
          <button type="button" disabled={state === 'busy'} onClick={clear} className="rounded-md bg-red-600 px-3 py-1 text-white disabled:opacity-50">{t('ui.historyTools.yes')}</button>
          <button type="button" disabled={state === 'busy'} onClick={() => setState('idle')} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.historyTools.no')}</button>
        </>
      )}
      {state === 'done' && <p className="text-slate-500">{t('ui.historyTools.cleared')}</p>}
      {state === 'failed' && <p className="text-red-600">{t('ui.historyTools.failed')}</p>}
    </div>
  );
}
