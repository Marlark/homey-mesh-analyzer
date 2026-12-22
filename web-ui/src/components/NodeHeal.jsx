import { useEffect, useState } from 'react';

const POLL_MS = 4000;
const RESULT_TRIES = 15; // about a minute
const KNOWN = ['done', 'timeout', 'no_token', 'missing_scope', 'invalid', 'busy', 'error'];

/** One line about a route. A route that is not known says so. */
function routeText(t, key, route) {
  if (!route) return t(`${key}Unknown`);
  return t(key, { parent: route.parentName, hops: route.hops === null ? '–' : route.hops });
}

// The texts about the API key are the same as for the ping.
const textKey = (key) => {
  if (key === 'busy') return 'ui.heal.wait';
  return ['no_token', 'missing_scope', 'invalid'].includes(key) ? `ui.ping.${key}` : `ui.heal.${key}`;
};

/**
 * Asks Homey to rebuild the routes of one Z-Wave node. Nothing is sent before
 * the user has pressed the button and then confirmed. The heal runs in the
 * app and can take minutes, so this page only starts it and asks how it goes.
 */
export default function NodeHeal({ api, node, t }) {
  const [status, setStatus] = useState({ running: null, last: null });
  const [asking, setAsking] = useState(false);
  const [refusal, setRefusal] = useState(null);
  const [result, setResult] = useState(null);

  const running = status.running;
  useEffect(() => {
    let live = true;
    let timer = null;
    const look = async () => {
      try {
        const next = await api('GET', '/heal');
        if (!live) return;
        setStatus(next);
        if (next.running) timer = setTimeout(look, POLL_MS);
      } catch (err) {
        if (live) timer = setTimeout(look, POLL_MS);
      }
    };
    look();
    return () => { live = false; clearTimeout(timer); };
  }, [api, node.id, Boolean(running)]);

  // The route before and after the latest heal of this node, when it has finished.
  const finishedAt = status.last && status.last.nodeId === node.id && !running ? status.last.at : null;
  // The app saves the result after it has read the routes again, so it can be a little late.
  useEffect(() => {
    let live = true;
    let timer = null;
    setResult(null);
    if (finishedAt === null) return undefined;
    let tries = 0;
    const look = async () => {
      tries += 1;
      try {
        const found = (await api('GET', '/heals')).find((h) => h.nodeId === node.id && h.at === finishedAt);
        if (!live) return;
        if (found) { setResult(found); return; }
      } catch (err) { /* try again */ }
      if (live && tries < RESULT_TRIES) timer = setTimeout(look, POLL_MS);
    };
    look();
    return () => { live = false; clearTimeout(timer); };
  }, [api, node.id, finishedAt]);

  if (node.protocol !== 'zwave' || node.role === 'coordinator' || node.sleepy) return null;

  const start = async () => {
    setAsking(false);
    setRefusal(null);
    try {
      const reply = await api('POST', '/heal', { nodeId: node.id, confirm: true });
      if (reply.result === 'started') setStatus(await api('GET', '/heal'));
      else setRefusal(KNOWN.includes(reply.result) ? reply.result : 'error');
    } catch (err) {
      setRefusal('error');
    }
  };

  const here = running && running.nodeId === node.id;
  const elsewhere = running && !here;
  const last = status.last && status.last.nodeId === node.id && !running ? status.last : null;
  const key = refusal || (last && (KNOWN.includes(last.result) ? last.result : 'error'));
  const tone = key === 'done' ? 'text-green-700' : 'text-red-600';
  return (
    <div className="mt-2">
      {!asking && (
        <button type="button" disabled={Boolean(running)} onClick={() => setAsking(true)} className="rounded-md border border-slate-300 px-3 py-1 disabled:opacity-50">
          {t('ui.heal.show')}
        </button>
      )}
      {asking && (
        <div className="rounded-md border border-amber-300 bg-amber-100 p-2">
          <p className="text-xs text-slate-800">{t('ui.heal.confirm')}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={start} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.heal.yes')}</button>
            <button type="button" onClick={() => setAsking(false)} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.heal.cancel')}</button>
          </div>
        </div>
      )}
      {!asking && <p className="mt-1 text-xs text-slate-500">{t('ui.heal.note')}</p>}
      {here && <p className="mt-1 text-slate-800">{t('ui.heal.running')}</p>}
      {elsewhere && <p className="mt-1 text-xs text-slate-500">{t('ui.heal.elsewhere')}</p>}
      {key && <p className={`mt-1 ${tone}`}>{t(textKey(key))}</p>}
      {result && !refusal && (
        <div className="mt-1 text-xs text-slate-500">
          <p>{routeText(t, 'ui.healResult.before', result.before)}</p>
          <p>{routeText(t, 'ui.healResult.after', result.after)}</p>
          <p className="text-slate-800">
            {result.before && result.after ? t(result.changed ? 'ui.healResult.changed' : 'ui.healResult.same') : t('ui.healResult.unknown')}
          </p>
          {result.latency.before !== null && result.latency.after !== null
            ? <p>{t('ui.healResult.latency', { before: result.latency.before, after: result.latency.after })}</p>
            : <p>{t('ui.healResult.noLatency')}</p>}
        </div>
      )}
    </div>
  );
}
