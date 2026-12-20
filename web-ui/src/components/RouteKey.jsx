import { useEffect, useState } from 'react';

/** Lets the user give the app a key. The page never reads the key back. */
export default function RouteKey({ api, t, onSaved }) {
  const [status, setStatus] = useState(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const send = async (method, body) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api(method, '/routes-token', body);
      setStatus(next);
      return next;
    } catch (err) {
      setError(err.message || String(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    api('GET', '/routes-token').then(setStatus, (err) => setError(err.message || String(err)));
  }, [api]);

  const save = async (event) => {
    event.preventDefault();
    const next = await send('PUT', { token });
    setToken('');
    if (next?.state === 'ok') onSaved();
  };

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.routesTitle')}</summary>
      <p className="my-2 text-slate-600">{t('ui.routesHelp')}</p>
      {status && (
        <p className="mb-2">
          {status.saved && `${t('ui.keySaved')} `}
          {t(`ui.state.${status.state}`)}
        </p>
      )}
      {error && <p className="mb-2 text-red-600">{t('ui.error', { message: error })}</p>}
      <form onSubmit={save} className="flex flex-wrap gap-2">
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          aria-label={t('ui.keyLabel')}
          placeholder={t('ui.keyLabel')}
          className="min-w-48 flex-1 rounded-md border border-slate-300 px-2 py-1"
        />
        <button type="submit" disabled={busy || !token.trim()} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {t('ui.save')}
        </button>
        {status?.saved && (
          <button type="button" disabled={busy} onClick={() => send('DELETE')} className="text-red-600">
            {t('ui.remove')}
          </button>
        )}
      </form>
    </details>
  );
}
