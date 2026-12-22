import { useState } from 'react';
import { readDemo, writeDemo } from '../demo.js';

/** Shows invented data instead of the home. The page reloads so that every part starts fresh. */
export default function DemoMode({ t }) {
  const [blocked, setBlocked] = useState(false);
  const on = readDemo();

  const change = (event) => {
    if (writeDemo(event.target.checked)) window.location.reload();
    else setBlocked(true);
  };

  return (
    <section className="rounded-lg border border-slate-200 p-3 text-sm">
      <h2 className="font-semibold">{t('ui.demo.title')}</h2>
      <p className="my-2 text-slate-600">{t('ui.demo.hint')}</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={on} onChange={change} />
        {t('ui.demo.toggle')}
      </label>
      {blocked && <p className="mt-2 text-red-600">{t('ui.demo.blocked')}</p>}
    </section>
  );
}
