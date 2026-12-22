import { useState } from 'react';

/**
 * Tools below the graph: shapes and borders for people who cannot tell the
 * colours apart, and a button that saves the graph as a picture. The picture
 * has no names unless the user asks for them, since it is often shared.
 */
export default function GraphTools({
  graphRef, patterns, onPatterns, rings, onRings, zones, onZones, dark, t,
}) {
  const [names, setNames] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = () => {
    const cy = graphRef.current;
    setFailed(false);
    if (!cy) { setFailed(true); return; }
    try {
      if (!names) cy.nodes().style('label', '');
      const url = cy.png({
        full: true, scale: 2, bg: dark ? '#0f172a' : '#ffffff', output: 'base64uri',
      });
      // Put the names back on the screen.
      cy.nodes().removeStyle('label');
      const link = document.createElement('a');
      link.href = url;
      link.download = `mesh-${new Date().toISOString().slice(0, 10)}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setFailed(true);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={patterns} onChange={(e) => onPatterns(e.target.checked)} />
        {t('ui.graphTools.patterns')}
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={rings} onChange={(e) => onRings(e.target.checked)} />
        {t('ui.graphTools.rings')}
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={zones} onChange={(e) => onZones(e.target.checked)} />
        {t('ui.graphTools.zones')}
      </label>
      <button type="button" onClick={save} className="rounded-md border border-slate-300 px-3 py-1">{t('ui.graphTools.save')}</button>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
        {t('ui.graphTools.names')}
      </label>
      {failed && <span className="text-red-600">{t('ui.graphTools.failed')}</span>}
    </div>
  );
}
