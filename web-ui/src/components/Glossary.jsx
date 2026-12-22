import { TERMS } from '../glossary.js';

/** Short explanations of the words of the mesh. */
export default function Glossary({ t }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.glossary.title')}</summary>
      <dl className="mt-1 space-y-2">
        {TERMS.map((term) => (
          <div key={term}>
            <dt className="font-medium">{t(`ui.glossary.${term}.word`)}</dt>
            <dd className="text-slate-600">{t(`ui.glossary.${term}.text`)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
