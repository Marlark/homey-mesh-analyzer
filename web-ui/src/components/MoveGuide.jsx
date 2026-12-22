import { useCallback, useEffect, useState } from 'react';

const POLL_MS = 60 * 1000;

const routeLine = (t, key, route) => (route
  ? t(key, { parent: route.parentName, hops: route.hops === null ? '–' : route.hops })
  : t(`${key}Unknown`));

/**
 * A guide for moving a node. It notes the route, you move the node, and half an
 * hour later the app compares. It sends nothing to the radio and changes nothing.
 */
export default function MoveGuide({ api, nodeId, t }) {
  const [guide, setGuide] = useState(undefined);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api('GET', '/move-guide').then(setGuide, () => setGuide(null)), [api]);
  useEffect(() => { load(); }, [load, nodeId]);

  // While it waits, the page asks now and then. The scan that ends it runs every 15 minutes.
  const watching = guide && guide.status === 'watching';
  useEffect(() => {
    if (!watching) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [watching, load]);

  const send = async (method) => {
    setBusy(true);
    try {
      setGuide(await api(method, '/move-guide', method === 'POST' ? { nodeId } : undefined));
    } catch (err) {
      setGuide(null);
    } finally {
      setBusy(false);
    }
  };

  const mine = guide && guide.nodeId === nodeId;
  const elsewhere = guide && !mine;
  return (
    <div className="mt-2">
      {!mine && (
        <>
          <button type="button" disabled={busy} onClick={() => send('POST')} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
            {t('ui.moveGuide.start')}
          </button>
          <p className="mt-1 text-xs text-slate-500">{t('ui.moveGuide.note')}</p>
          {elsewhere && <p className="text-xs text-slate-500">{t('ui.moveGuide.elsewhere')}</p>}
        </>
      )}
      {mine && guide.status === 'watching' && (
        <div className="rounded-md border border-slate-200 p-2">
          <p>{t('ui.moveGuide.watching', { time: new Date(guide.readyAt).toLocaleTimeString() })}</p>
          <p className="text-xs text-slate-500">{routeLine(t, 'ui.healResult.before', guide.before)}</p>
          <button type="button" disabled={busy} onClick={() => send('DELETE')} className="mt-1 text-blue-600">{t('ui.moveGuide.stop')}</button>
        </div>
      )}
      {mine && guide.status !== 'watching' && (
        <div className="rounded-md border border-slate-200 p-2">
          {guide.status === 'done' && (
            <>
              <p className="font-medium">{t('ui.moveGuide.done')}</p>
              <p className="text-xs text-slate-500">{routeLine(t, 'ui.healResult.before', guide.before)}</p>
              <p className="text-xs text-slate-500">{routeLine(t, 'ui.healResult.after', guide.after)}</p>
              <p>
                {guide.hopsChange === null || guide.hopsChange === undefined
                  ? t('ui.healResult.unknown')
                  : t(guide.hopsChange < 0 ? 'ui.moveGuide.shorter' : guide.hopsChange > 0 ? 'ui.moveGuide.longer' : 'ui.moveGuide.sameLength')}
              </p>
              {guide.latency && guide.latency.before !== null && guide.latency.after !== null
                ? <p>{t('ui.healResult.latency', { before: guide.latency.before, after: guide.latency.after })}</p>
                : <p className="text-xs text-slate-500">{t('ui.healResult.noLatency')}</p>}
            </>
          )}
          {guide.status === 'not_seen' && <p className="text-red-600">{t('ui.moveGuide.notSeen')}</p>}
          {guide.status === 'gone' && <p className="text-red-600">{t('ui.moveGuide.gone')}</p>}
          <button type="button" disabled={busy} onClick={() => send('DELETE')} className="mt-1 text-blue-600">{t('ui.moveGuide.close')}</button>
        </div>
      )}
    </div>
  );
}
