import { useState } from 'react';
import communityText from '../communityText.js';

const time = (at) => new Date(at).toLocaleString();

/** 1536 gives "1.5 KB". */
export function size(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  return `${Math.round(bytes / (102.4 * 1024)) / 10} MB`;
}

/** The report as plain text, so it can be pasted into a message. */
function asText(data, t) {
  const { lastScan, lastError, radios } = data;
  const radio = (name, r) => `${name}: ${r.available === null ? '–' : t(r.available ? 'ui.diag.read' : 'ui.diag.notRead')}, ${t('ui.diag.nodes', { count: r.nodes })}`;
  return [
    `${t('ui.diag.versions')}: ${data.appVersion ?? '–'} / Homey ${data.homeyVersion ?? '–'} / Node ${data.nodeVersion ?? '–'}`,
    lastScan
      ? `${t('ui.diag.lastScan')}: ${time(lastScan.at)}, ${lastScan.ms} ms, ${lastScan.ok ? 'OK' : lastScan.error}`
      : `${t('ui.diag.lastScan')}: ${t('ui.diag.noScan')}`,
    radio('Zigbee', radios.zigbee),
    radio('Z-Wave', radios.zwave),
    ...(radios.matter?.available ? [radio('Matter', radios.matter)] : []),
    `${t('ui.diag.routeKey')}: ${t(`ui.state.${data.routes.state}`)}`,
    ...(data.zwaveRouteFields ? [`Z-Wave route fields: ${['entry', 'props', 'base'].map((k) => `${k} [${(data.zwaveRouteFields[k] || []).join(', ')}]`).join('; ')}`] : []),
    ...(data.zigbeeFields ? [`Zigbee node fields [${data.zigbeeFields.node.join(', ')}]; stats [${data.zigbeeFields.stats.join(', ')}]`] : []),
    `${t('ui.diag.history')}: ${data.history.count}${data.history.count ? ` (${time(data.history.oldest)} – ${time(data.history.newest)})` : ''}`,
    ...(data.storage ? [`${t('ui.diag.storage')}: ${t('ui.diag.storageValue', {
      count: data.storage.snapshots.count,
      scans: size(data.storage.snapshots.bytes),
      other: size(data.storage.bytes - data.storage.snapshots.bytes),
      notes: size(data.storage.notesBytes),
      total: size(data.storage.bytes),
    })}`] : []),
    `${t('ui.diag.lastError')}: ${lastError ? `${time(lastError.at)} ${lastError.text}` : t('notification.none')}`,
    '',
    ...data.log.map((e) => `${time(e.at)} ${e.level} ${e.text}`),
  ].join('\n');
}

/** Shows how the app itself is doing. Fetched when opened, works without a scan. */
export default function Diagnostics({ api, t }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [short, setShort] = useState(false);

  const load = async (withoutNames = anonymous, asShort = short) => {
    setAnonymous(withoutNames);
    setShort(withoutNames && asShort);
    setText('');
    setError(null);
    setCopied(false);
    try {
      if (!withoutNames) {
        setText(asText(await api('GET', '/diagnostics'), t));
      } else {
        const report = await api('GET', '/report-anonymous');
        setText(asShort ? communityText(report, t) : JSON.stringify(report, null, 2));
      }
    } catch (err) {
      setError(err.message || String(err));
    }
  };

  const copy = async (event) => {
    const area = event.target.closest('details').querySelector('textarea');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      area.select(); // The clipboard can be blocked. The user copies by hand.
    }
  };

  return (
    <details className="rounded-lg border border-slate-200 p-3 text-sm" onToggle={(e) => e.target.open && load()}>
      <summary className="cursor-pointer font-semibold">{t('ui.diag.title')}</summary>
      <p className="my-2 text-slate-600">{t('ui.diag.help')}</p>
      <label className="mb-2 flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={anonymous} onChange={(e) => load(e.target.checked)} />
        <span>{t('ui.diag.anonymous')}</span>
      </label>
      {anonymous && (
        <label className="mb-2 ml-6 flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={short} onChange={(e) => load(true, e.target.checked)} />
          <span>{t('ui.diag.community')}</span>
        </label>
      )}
      {error && <p className="mb-2 text-red-600">{t('ui.error', { message: error })}</p>}
      <textarea
        readOnly
        value={text}
        rows={12}
        aria-label={t('ui.diag.title')}
        className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
      />
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => load()} className="rounded-md border border-slate-300 px-3 py-1">
          {t('ui.diag.refresh')}
        </button>
        <button type="button" onClick={copy} disabled={!text} className="rounded-md bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {t(copied ? 'ui.diag.copied' : 'ui.diag.copy')}
        </button>
      </div>
    </details>
  );
}
