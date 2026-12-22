import { useEffect, useState } from 'react';

/**
 * Buttons to pause the alarms for an hour or a day, and a note with a button to
 * end the pause. The server holds the pause, so it also lasts over a restart.
 */
export default function PauseAlarms({ api, t }) {
  const [until, setUntil] = useState(null);
  const [failed, setFailed] = useState(null);

  useEffect(() => {
    api('GET', '/pause').then((status) => setUntil(status.until), () => setUntil(null));
  }, [api]);

  const pause = async (minutes) => {
    setFailed(null);
    try {
      setUntil((await api('PUT', '/pause', { minutes })).until);
    } catch (err) {
      setFailed(err.message || String(err));
    }
  };

  const active = until !== null && until > Date.now();
  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      {active ? (
        <p className="flex flex-wrap items-center gap-2">
          <span>{t('ui.pause.active', { time: new Date(until).toLocaleString() })}</span>
          <button type="button" onClick={() => pause(0)} className="rounded-md border border-slate-300 px-2 py-0.5">
            {t('ui.pause.resume')}
          </button>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => pause(60)} className="rounded-md border border-slate-300 px-2 py-0.5">
            {t('ui.pause.hour')}
          </button>
          <button type="button" onClick={() => pause(1440)} className="rounded-md border border-slate-300 px-2 py-0.5">
            {t('ui.pause.day')}
          </button>
        </div>
      )}
      <p className="mt-2 text-slate-500">{t('ui.pause.hint')}</p>
      {failed && <p className="mt-1 text-red-600">{t('ui.error', { message: failed })}</p>}
    </section>
  );
}
