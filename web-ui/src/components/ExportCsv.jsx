import { useState } from 'react';

const KINDS = ['health', 'problems', 'batteries'];
// The text box shows this many lines. Download and copy use the whole table.
const PREVIEW_LINES = 50;
// A byte order mark, so that a spreadsheet reads å, ä and ö as UTF-8.
const BOM = '\uFEFF';

const lines = (text) => text.split('\r\n').length - 1;
const preview = (text) => (lines(text) > PREVIEW_LINES ? `${text.split('\r\n').slice(0, PREVIEW_LINES).join('\r\n')}\r\n` : text);

/** Health, problems and battery levels over time as CSV, for a spreadsheet. */
export default function ExportCsv({ api, t }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [semicolon, setSemicolon] = useState(false);
  const [kind, setKind] = useState(null);

  const load = async (which, useSemicolon = semicolon) => {
    setError(false);
    setCopied(false);
    setKind(which);
    try {
      setFile(await api('GET', `/export-csv?kind=${which}${useSemicolon ? '&delimiter=semicolon' : ''}`));
    } catch {
      setFile(null);
      setError(true);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([BOM, file.csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  // The app's web view may block both downloads and the clipboard API.
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(file.csv);
      setCopied(true);
    } catch {
      // The text box shows only the first lines, so the whole table goes in a hidden one.
      const field = document.createElement('textarea');
      field.value = file.csv;
      document.body.appendChild(field);
      field.select();
      setCopied(document.execCommand('copy'));
      field.remove();
    }
  };

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t('ui.exportCsv.title')}</summary>
      <p className="my-1 text-slate-500">{t('ui.exportCsv.help')}</p>
      <div className="mb-2 flex flex-wrap gap-2">
        {KINDS.map((name) => (
          <button key={name} type="button" onClick={() => load(name)} className="rounded-md border border-slate-300 px-3 py-1">
            {t(`ui.exportCsv.${name}`)}
          </button>
        ))}
      </div>
      <label className="mb-2 flex items-center gap-2">
        <input
          type="checkbox"
          checked={semicolon}
          onChange={(event) => {
            setSemicolon(event.target.checked);
            if (kind) load(kind, event.target.checked);
          }}
        />
        {t('ui.exportCsv.semicolon')}
      </label>
      {error && <p role="alert" className="text-red-600">{t('ui.exportCsv.error')}</p>}
      {file && (
        <>
          <div className="mb-2 flex gap-2">
            <button type="button" onClick={download} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.download')}</button>
            <button type="button" onClick={copy} className="rounded-md border border-slate-300 px-3 py-1">{copied ? t('ui.copied') : t('ui.copy')}</button>
          </div>
          <textarea readOnly value={preview(file.csv)} rows={6} aria-label={file.filename} className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs" />
          {lines(file.csv) > PREVIEW_LINES && (
            <p className="mt-1 text-slate-500">{t('ui.exportCsv.preview', { shown: PREVIEW_LINES, total: lines(file.csv) })}</p>
          )}
        </>
      )}
    </details>
  );
}
