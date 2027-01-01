import { useEffect, useState } from 'react';
import nodeText from '../nodeText.js';
import { pathHome } from '../../../lib/linkGrade.mjs';

/**
 * A button that puts a short text about the node on the clipboard, for a forum
 * post. The text has no names. The answer times are read only when the node is followed.
 */
export default function NodeCopy({
  api, info, snapshot, t,
}) {
  const [versions, setVersions] = useState(null);
  // Read before the click, so the clipboard is written right after it.
  useEffect(() => {
    api('GET', '/diagnostics').then(setVersions, () => {});
  }, [api]);
  const [text, setText] = useState(null);
  const [state, setState] = useState(null); // 'copied' or 'manual'

  const copy = async () => {
    let latency = null;
    if (info.node.protocol === 'zwave') {
      try {
        latency = (await api('GET', '/latency')).nodes.find((n) => n.id === info.node.id) ?? null;
      } catch { /* the text is made without answer times */ }
    }
    const next = nodeText(info, snapshot.timestamp, latency, t, { versions, path: pathHome(snapshot, info.node.id) });
    setText(next);
    try {
      await navigator.clipboard.writeText(next);
      setState('copied');
    } catch {
      setState('manual'); // The clipboard can be blocked. The user copies by hand.
    }
  };

  return (
    <div className="space-y-1">
      <button type="button" onClick={copy} className="rounded-md border border-slate-300 px-3 py-1 text-sm">{t('ui.nodeCopy.button')}</button>
      {state === 'copied' && <span className="ml-2 text-xs text-slate-500">{t('ui.nodeCopy.copied')}</span>}
      {state === 'manual' && <p className="text-xs text-slate-500">{t('ui.nodeCopy.manual')}</p>}
      {text && (
        <textarea
          readOnly
          value={text}
          rows={Math.min(10, text.split('\n').length + 1)}
          onFocus={(e) => e.target.select()}
          className="w-full rounded border border-slate-300 bg-transparent p-2 font-mono text-xs"
        />
      )}
    </div>
  );
}
