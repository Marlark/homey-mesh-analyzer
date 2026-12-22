import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { batteryNodes } from '../batteries.js';
import batteryText from '../battery.js';
import describe from '../describe.js';
import forecastText from '../forecast.js';
import { radioName } from '../radio.js';

/**
 * A page for print or PDF with the health, the problems and the battery plan.
 * It holds names, since it is for the person who looks after the home, for
 * example an installer. It uses plain black and white, also in dark mode.
 * The app does not send it anywhere. The browser prints it.
 */
export default function PrintReport({ snapshot, forecast, t }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  // While the page is open, the print style hides the rest of the settings page.
  useEffect(() => {
    if (!open) return undefined;
    document.body.classList.add('printing');
    return () => document.body.classList.remove('printing');
  }, [open]);

  const print = () => {
    setFailed(false);
    try {
      window.print();
    } catch {
      setFailed(true); // A web view can block printing. The page can still be read.
    }
  };

  if (!open) {
    return (
      <div className="text-sm">
        <button type="button" onClick={() => setOpen(true)} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.print.open')}</button>
        <span className="ml-2 text-slate-500">{t('ui.print.hint')}</span>
      </div>
    );
  }

  const nodes = snapshot.nodes.filter((n) => n.role !== 'coordinator');
  const problems = (snapshot.anomalies || []).filter((a) => !a.ignored);
  const names = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const batteries = batteryNodes(snapshot.nodes);
  const score = snapshot.metrics?.score;
  const radios = ['zigbee', 'zwave', 'matter']
    .map((p) => [p, nodes.filter((n) => n.protocol === p).length])
    .filter(([, count]) => count > 0);

  // Directly under the body, so the print style can hide everything else.
  return createPortal(
    <div className="print-area fixed inset-0 z-50 overflow-auto bg-white p-6 text-sm text-black">
      {/* The outer box has no display class, so the print style can hide it. */}
      <div className="no-print"><div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={print} className="rounded-md border border-gray-400 bg-white px-3 py-1 text-black">{t('ui.print.print')}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-gray-400 bg-white px-3 py-1 text-black">{t('ui.print.close')}</button>
        {failed && <span className="text-red-600">{t('ui.print.failed')}</span>}
      </div></div>
      <h1 className="text-xl font-bold">{t('ui.print.title')}</h1>
      <p className="mb-4 text-gray-600">{new Date(snapshot.timestamp).toLocaleString()}</p>

      <h2 className="mt-4 break-after-avoid text-base font-semibold">{t('ui.print.overview')}</h2>
      <ul className="list-disc pl-5">
        <li>{`${t('ui.health')}: ${typeof score === 'number' ? `${score} %` : '–'}`}</li>
        <li>{radios.map(([p, count]) => `${radioName(p)}: ${t('ui.community.nodes', { count })}`).join(' · ') || '–'}</li>
        <li>{`${t('ui.print.problems')}: ${problems.length}`}</li>
      </ul>

      <h2 className="mt-4 break-after-avoid text-base font-semibold">{`${t('ui.print.problems')} (${problems.length})`}</h2>
      {problems.length === 0 && <p>{t('notification.none')}</p>}
      <table className="w-full border-collapse">
        <tbody>
          {problems.map((a) => {
            const node = names.get(a.nodeId);
            return (
              <tr key={`${a.type}|${a.nodeId}`} className="break-inside-avoid border-b border-gray-300 align-top">
                <td className="py-1 pr-3 font-medium">{node ? node.name : a.nodeName}</td>
                <td className="py-1 pr-3 text-gray-600">{node?.zone || ''}</td>
                <td className="py-1">{describe(a, t)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2 className="mt-4 break-after-avoid text-base font-semibold">{`${t('ui.print.batteries')} (${batteries.length})`}</h2>
      {batteries.length === 0 && <p>{t('ui.batteries.none')}</p>}
      <table className="w-full border-collapse">
        <tbody>
          {batteries.map((n) => (
            <tr key={n.id} className="break-inside-avoid border-b border-gray-300 align-top">
              <td className="py-1 pr-3 font-medium">{n.name}</td>
              <td className="py-1 pr-3 text-gray-600">{n.zone || ''}</td>
              <td className="py-1 pr-3">{batteryText(n, t)}</td>
              <td className="py-1">{forecast[n.id] !== undefined ? forecastText(forecast[n.id], t) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
