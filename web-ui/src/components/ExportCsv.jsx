import { useState } from 'react';

const KINDS = ['health', 'problems', 'batteries'];

/** Health, problems and battery levels over time as CSV, for a spreadsheet. */
export default function ExportCsv({ api, t }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async (kind) => {
    setError(false);
    setCopied(false);
    try {
      setFile(await api('GET', `/export-csv?kind=${kind}`));
    } catch {
      setFile(null);
      setError(true);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([file.csv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  // The app's web view may block both downloads and the clipboard API.
  const copy = async (event) => {
    const field = event.currentTarget.closest('details').querySelector('textarea');
    try {
      await navigator.clipboard.writeText(file.csv);
      setCopied(true);
    } catch {
      field.select();
      setCopied(document.execCommand('copy'));
    }
  };

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.exportCsv.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.exportCsv.help')}</p>
      <div className="mb-2 flex flex-wrap gap-2">
        {KINDS.map((kind) => (
          <button key={kind} type="button" onClick={() => load(kind)} className="rounded-md border border-slate-300 px-3 py-1">
            {t(`ui.exportCsv.${kind}`)}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-red-600">{t('ui.exportCsv.error')}</p>}
      {file && (
        <>
          <div className="mb-2 flex gap-2">
            <button type="button" onClick={download} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.download')}</button>
            <button type="button" onClick={copy} className="rounded-md border border-slate-300 px-3 py-1">{copied ? t('ui.copied') : t('ui.copy')}</button>
          </div>
          <textarea readOnly value={file.csv} rows={6} aria-label={file.filename} className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs" />
        </>
      )}
    </details>
  );
}
