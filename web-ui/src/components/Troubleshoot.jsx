import { useState } from 'react';
import { answered, troubleshootSteps } from '../../../lib/troubleshoot.mjs';

/** A guide through the steps for a silent node, with a new scan at the end. */
export default function Troubleshoot({
  snapshot, node, onScan, busy, t,
}) {
  // What the node was like when the guide was opened.
  const [before, setBefore] = useState(null);
  const [scanned, setScanned] = useState(false);
  const silent = (snapshot.anomalies || []).some((a) => a.type === 'silent_node' && a.nodeId === node.id);

  if (!silent && !before) return null;
  if (!before) {
    return (
      <button type="button" onClick={() => setBefore({ unreachable: node.unreachable, lastSeen: node.lastSeen })} className="mt-2 rounded-md border border-slate-300 px-3 py-1">
        {t('ui.troubleshoot.start')}
      </button>
    );
  }

  return (
    <div className="mt-2 rounded-md border border-slate-300 p-2">
      <ol className="list-decimal space-y-2 pl-5">
        {troubleshootSteps(snapshot, node.id).map((step) => (
          <li key={step.key}>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" />
              <span>{t(`ui.troubleshoot.${step.key}`, step.tokens)}</span>
            </label>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={async () => { await onScan(); setScanned(true); }} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {t('ui.troubleshoot.again')}
        </button>
        <button type="button" onClick={() => { setBefore(null); setScanned(false); }} className="text-blue-600">{t('ui.close')}</button>
      </div>
      {scanned && (
        <p className="mt-2 font-medium">{t(answered(before, node) ? 'ui.troubleshoot.answers' : 'ui.troubleshoot.notYet')}</p>
      )}
    </div>
  );
}
