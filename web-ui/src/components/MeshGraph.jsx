import { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';
import { silenceOf } from '../../../lib/silence.mjs';
import { nextNode, nodeTable } from '../../../lib/graphTable.mjs';
import { radioName } from '../radio.js';
import { pathHome } from '../../../lib/linkGrade.mjs';

const STYLE = [
  {
    selector: 'node',
    style: {
      label: 'data(label)', 'font-size': 9, width: 18, height: 18, 'text-valign': 'bottom', color: '#334155',
    },
  },
  { selector: 'node[protocol = "zigbee"]', style: { 'background-color': '#2563eb' } },
  { selector: 'node[protocol = "zwave"]', style: { 'background-color': '#0d9488' } },
  { selector: 'node[protocol = "matter"]', style: { 'background-color': '#7c3aed' } },
  { selector: 'node[role = "coordinator"]', style: { width: 30, height: 30, shape: 'diamond' } },
  { selector: 'node[role = "router"]', style: { shape: 'round-rectangle' } },
  { selector: 'node.anomaly', style: { 'background-color': '#dc2626' } },
  // For people who cannot tell the colours apart: a problem is a star, and the border shows the radio.
  { selector: 'node.patterns.anomaly', style: { shape: 'star', width: 26, height: 26 } },
  { selector: 'node.patterns[protocol = "zigbee"]', style: { 'border-width': 0 } },
  { selector: 'node.patterns[protocol = "zwave"]', style: { 'border-width': 4, 'border-style': 'double', 'border-color': '#134e4a' } },
  { selector: 'node.patterns[protocol = "matter"]', style: { 'border-width': 3, 'border-style': 'dashed', 'border-color': '#3b0764' } },
  // The ring of the time since the last report: thicker and warmer with time.
  { selector: 'node.rings[silence = 1]', style: { 'border-width': 3, 'border-color': '#fbbf24' } },
  { selector: 'node.rings[silence = 2]', style: { 'border-width': 4, 'border-color': '#f97316' } },
  { selector: 'node.rings[silence = 3]', style: { 'border-width': 5, 'border-color': '#b91c1c' } },
  // A box around the nodes of one zone.
  {
    selector: 'node:parent',
    style: {
      shape: 'round-rectangle', 'background-color': '#94a3b8', 'background-opacity': 0.12, 'border-width': 1, 'border-color': '#94a3b8',
      'border-opacity': 0.6, padding: '14px', 'text-valign': 'top', 'text-halign': 'center', 'font-size': 11, 'text-margin-y': -2,
    },
  },
  { selector: 'node:selected', style: { 'border-width': 4, 'border-color': '#f59e0b' } },
  { selector: 'edge', style: { width: 1.5, 'line-color': '#94a3b8', 'curve-style': 'straight' } },
  { selector: 'edge[!routeKnown]', style: { 'line-style': 'dashed', opacity: 0.5 } },
  // The way from the chosen node to Homey, coloured by the grade of each link.
  {
    selector: 'edge.path',
    style: {
      width: 5, 'line-color': '#64748b', label: 'data(percent)', 'font-size': 9, 'text-background-color': '#ffffff', 'text-background-opacity': 0.9, 'text-background-padding': '2px', color: '#0f172a',
    },
  },
  { selector: 'edge.path.good', style: { 'line-color': '#16a34a' } },
  { selector: 'edge.path.fair', style: { 'line-color': '#84cc16' } },
  { selector: 'edge.path.weak', style: { 'line-color': '#d97706' } },
  { selector: 'edge.path.bad', style: { 'line-color': '#dc2626' } },
];

function toElements({
  nodes, edges, anomalies = [], timestamp,
}, patterns, rings, zones) {
  const flagged = new Set(anomalies.filter((a) => !a.ignored).map((a) => a.nodeId));
  // Only a zone with two nodes or more gets a box.
  const count = new Map();
  for (const n of nodes) if (n.zone) count.set(n.zone, (count.get(n.zone) || 0) + 1);
  const boxes = zones ? [...count].filter(([, c]) => c >= 2).map(([zone]) => zone) : [];
  return [
    ...boxes.map((zone) => ({ data: { id: `zone:${zone}`, label: zone } })),
    ...nodes.map((n) => ({
      data: {
        id: n.id,
        label: n.name,
        protocol: n.protocol,
        role: n.role,
        silence: silenceOf(n, timestamp),
        ...(boxes.includes(n.zone) ? { parent: `zone:${n.zone}` } : {}),
      },
      classes: [flagged.has(n.id) ? 'anomaly' : '', patterns ? 'patterns' : '', rings ? 'rings' : ''].filter(Boolean).join(' '),
    })),
    ...edges.map((e) => ({
      data: {
        id: `${e.source}>${e.target}`, source: e.source, target: e.target, routeKnown: e.routeKnown,
      },
    })),
  ];
}

export default function MeshGraph({
  snapshot, selectedId, focus, onSelect, dark, patterns = false, rings = false, zones = false, graphRef = null, t = (key) => key,
}) {
  const container = useRef(null);
  const graph = useRef(null);
  // Where each node was drawn. A scan with the same nodes keeps them in place, so
  // playing the time line shows the routes change and not the nodes jump around.
  const places = useRef(new Map());
  // The zoom and pan of the graph that was drawn before, so a new scan does not reset the view.
  const view = useRef(null);

  useEffect(() => {
    const elements = toElements(snapshot, patterns, rings, zones);
    const known = elements.map((e) => (e.data.source ? null : places.current.get(e.data.id)));
    const allKnown = elements.every((e, i) => e.data.source || known[i]);
    const cy = cytoscape({
      container: container.current,
      elements: elements.map((e, i) => (known[i] && allKnown ? { ...e, position: known[i] } : e)),
      style: STYLE,
      layout: allKnown
        ? { name: 'preset', padding: 20 }
        : {
          name: 'cose', animate: false, nodeRepulsion: 8000, idealEdgeLength: 60, padding: 20,
        },
    });
    cy.nodes().forEach((node) => places.current.set(node.id(), { ...node.position() }));
    // The same nodes in the same places: keep the view that the user chose.
    if (allKnown && view.current) cy.viewport(view.current);
    cy.on('tap', 'node', (event) => {
      if (!event.target.isParent()) onSelect(event.target.id());
    });
    cy.on('tap', (event) => {
      if (event.target === cy) onSelect(null);
    });
    graph.current = cy;
    if (graphRef) graphRef.current = cy;
    return () => {
      view.current = { zoom: cy.zoom(), pan: { ...cy.pan() } };
      cy.destroy();
    };
    // onSelect is a state setter and never changes, so the layout stays put.
  }, [snapshot, onSelect, patterns, rings, zones, graphRef]);

  // Highlight without a new layout. Also runs after the graph is redrawn.
  useEffect(() => {
    const cy = graph.current;
    cy.nodes().unselect();
    cy.edges().removeClass('path good fair weak bad').removeData('percent');
    if (!selectedId) return;
    cy.getElementById(selectedId).select();
    for (const { from, to, link } of pathHome(snapshot, selectedId).steps) {
      const edge = cy.getElementById(`${from.id}>${to.id}`);
      edge.data('percent', link ? `${link.percent} %` : '').addClass(link ? `path ${link.level}` : 'path');
    }
  }, [snapshot, selectedId, patterns, rings, zones]);

  // Only a search or a list moves the view, not a click in the graph.
  // Labels follow the theme without a new layout. Also runs after a redraw.
  useEffect(() => {
    graph.current.nodes().style('color', dark ? '#e2e8f0' : '#334155');
  }, [snapshot, dark]);

  // It depends on focus alone: a later filter change shows the whole graph again.
  useEffect(() => {
    if (!focus) return;
    const cy = graph.current;
    const node = cy.getElementById(focus.id);
    cy.fit(node.closedNeighborhood(), 60);
    if (cy.zoom() > 1.5) cy.zoom(1.5);
    cy.center(node);
  }, [focus]);

  // The arrow keys move to the node in that direction, Escape clears the choice.
  const onKeyDown = (event) => {
    const cy = graph.current;
    if (event.key === 'Escape') {
      onSelect(null);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const points = cy.nodes().filter((n) => !n.isParent()).map((n) => ({ id: n.id(), ...n.position() }));
    const id = nextNode(points, selectedId, event.key);
    if (!id) return;
    onSelect(id);
    const at = cy.getElementById(id).renderedPosition();
    if (at.x < 0 || at.y < 0 || at.x > cy.width() || at.y > cy.height()) cy.center(cy.getElementById(id));
  };

  // What a screen reader says when a node is chosen.
  const row = selectedId ? nodeTable(snapshot).find((r) => r.id === selectedId) : null;
  const spoken = row
    ? [row.name, radioName(row.protocol), t(`ui.roles.${row.role}`), ...row.problems.map((p) => t(`ui.testAlarm.types.${p}`))].join(', ')
    : '';

  return (
    <>
      <div
        ref={container}
        role="group"
        tabIndex={0}
        aria-label={t('ui.graphKeys.label')}
        aria-describedby="graph-keys-hint"
        onKeyDown={onKeyDown}
        className="h-[28rem] w-full rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      <p id="graph-keys-hint" className="text-xs text-slate-500">{t('ui.graphKeys.hint')}</p>
      <p className="sr-only" aria-live="polite">{spoken}</p>
    </>
  );
}
