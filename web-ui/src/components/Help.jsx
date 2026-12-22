import { useState } from 'react';

/** A small question mark that opens a short explanation of a word. */
export default function Help({ term, t }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={t('ui.glossary.about', { word: t(`ui.glossary.${term}.word`) })}
        className="ml-1 rounded-full border border-slate-300 px-1 text-xs text-slate-500"
      >
        ?
      </button>
      {open && <span className="block text-xs text-slate-500">{t(`ui.glossary.${term}.text`)}</span>}
    </>
  );
}
