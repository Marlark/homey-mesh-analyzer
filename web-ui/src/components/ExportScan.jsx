import { useState } from 'react';

/** The shown scan as JSON. A snapshot never holds keys (see lib/types.js). */
export default function ExportScan({ snapshot, t }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const json = open ? JSON.stringify(snapshot, null, 2) : '';

  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `mesh-scan-${snapshot.timestamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // The app's web view may block both downloads and the clipboard API.
  const copy = async (event) => {
    const field = event.currentTarget.closest('details').querySelector('textarea');
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
    } catch {
      field.select();
      setCopied(document.execCommand('copy'));
    }
  };

  return (
    <details
      className="text-sm"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        setCopied(false);
      }}
    >
      <summary className="cursor-pointer font-semibold">{t('ui.export')}</summary>
      <p className="my-1 text-slate-500">{t('ui.exportHint')}</p>
      <div className="mb-2 flex gap-2">
        <button type="button" onClick={download} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.download')}</button>
        <button type="button" onClick={copy} className="rounded-md border border-slate-300 px-3 py-1">{copied ? t('ui.copied') : t('ui.copy')}</button>
      </div>
      <textarea readOnly value={json} rows={6} aria-label={t('ui.export')} className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs" />
    </details>
  );
}
