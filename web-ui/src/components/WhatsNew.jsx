import { useEffect, useState } from 'react';

/** What is new since the version the user saw last. Shown until it is closed. */
export default function WhatsNew({ api, t }) {
  const [entries, setEntries] = useState([]);
  useEffect(() => {
    api('GET', '/whats-new').then((found) => setEntries(found.entries), () => {});
  }, [api]);
  if (entries.length === 0) return null;

  const language = t('ui.whatsNew.language');
  const close = () => {
    setEntries([]);
    api('PUT', '/whats-new').catch(() => {});
  };

  return (
    <section className="rounded-lg border border-blue-400 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{t('ui.whatsNew.title')}</h2>
        <button type="button" onClick={close} className="text-blue-600">{t('ui.close')}</button>
      </div>
      {entries.map((entry) => (
        <div key={entry.version} className="mt-1">
          <p className="text-slate-500">{entry.version}</p>
          <p>{entry[language] || entry.en}</p>
        </div>
      ))}
    </section>
  );
}
