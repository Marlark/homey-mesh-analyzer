import { useEffect, useState } from 'react';

const KEY = 'gettingStartedHidden'; // '1' = the user closed the list, one choice per browser

function hiddenBefore() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * A short list for a new user: what to set so that the app works well. Each
 * step shows if it is done. The list is shown until every step is done or the
 * user closes it. Nothing is changed from here, the buttons only open the settings.
 */
export default function GettingStarted({
  api, snapshot, config, onOpenSettings, t,
}) {
  const [hidden, setHidden] = useState(hiddenBefore);
  const [routes, setRoutes] = useState(null);
  const hasZwave = Boolean(snapshot?.radios?.zwave);

  useEffect(() => {
    if (hidden || !hasZwave) return;
    api('GET', '/routes-token').then(setRoutes, () => setRoutes(null));
  }, [api, hidden, hasZwave]);

  if (hidden || !config || !snapshot) return null;
  const steps = [
    { key: 'scan', done: true },
    { key: 'notify', done: config.notify, settings: true },
    { key: 'quiet', done: config.quietFrom !== config.quietTo, settings: true },
    { key: 'wifi', done: config.wifiChannel > 0, settings: true },
    ...(hasZwave ? [{ key: 'zwaveKey', done: Boolean(routes && routes.saved), settings: true }] : []),
    { key: 'important', done: config.important.length > 0, settings: false },
  ];
  const left = steps.filter((s) => !s.done);
  if (left.length === 0) return null;

  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, '1');
    } catch { /* it comes back at the next visit */ }
  };

  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex justify-between gap-3">
        <h2 className="font-semibold">{t('ui.start.title', { done: steps.length - left.length, total: steps.length })}</h2>
        <button type="button" onClick={close} className="text-blue-600">{t('ui.start.close')}</button>
      </div>
      <p className="text-slate-500">{t('ui.start.help')}</p>
      <ul className="mt-1 space-y-1">
        {steps.map((step) => (
          <li key={step.key} className="flex items-start justify-between gap-3">
            <span className={step.done ? 'text-slate-500' : ''}>
              <span aria-hidden="true">{step.done ? '✓ ' : '○ '}</span>
              <span className="sr-only">{t(step.done ? 'ui.start.done' : 'ui.start.todo')}</span>
              {t(`ui.start.steps.${step.key}`)}
            </span>
            {!step.done && step.settings && (
              <button type="button" onClick={onOpenSettings} className="shrink-0 text-blue-600">{t('ui.start.open')}</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
