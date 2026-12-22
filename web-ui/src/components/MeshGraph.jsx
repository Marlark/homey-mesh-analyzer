import { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';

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
  { selector: 'node:selected', style: { 'border-width': 4, 'border-color': '#f59e0b' } },
  { selector: 'edge', style: { width: 1.5, 'line-color': '#94a3b8', 'curve-style': 'straight' } },
  { selector: 'edge[!routeKnown]', style: { 'line-style': 'dashed', opacity: 0.5 } },
];

function toElements({ nodes, edges, anomalies = [] }, patterns) {
  const flagged = new Set(anomalies.filter((a) => !a.ignored).map((a) => a.nodeId));
  return [
    ...nodes.map((n) => ({
      data: {
        id: n.id, label: n.name, protocol: n.protocol, role: n.role,
      },
      classes: [flagged.has(n.id) ? 'anomaly' : '', patterns ? 'patterns' : ''].filter(Boolean).join(' '),
    })),
    ...edges.map((e) => ({
      data: {
        id: `${e.source}>${e.target}`, source: e.source, target: e.target, routeKnown: e.routeKnown,
      },
    })),
  ];
}

export default function MeshGraph({
  snapshot, selectedId, focus, onSelect, dark, patterns = false, graphRef = null,
}) {
  const container = useRef(null);
  const graph = useRef(null);
  // Where each node was drawn. A scan with the same nodes keeps them in place, so
  // playing the time line shows the routes change and not the nodes jump around.
  const places = useRef(new Map());

  useEffect(() => {
    const elements = toElements(snapshot, patterns);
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
    cy.on('tap', 'node', (event) => onSelect(event.target.id()));
    cy.on('tap', (event) => {
      if (event.target === cy) onSelect(null);
    });
    graph.current = cy;
    if (graphRef) graphRef.current = cy;
    return () => cy.destroy();
    // onSelect is a state setter and never changes, so the layout stays put.
  }, [snapshot, onSelect, patterns, graphRef]);

  // Highlight without a new layout. Also runs after the graph is redrawn.
  useEffect(() => {
    const cy = graph.current;
    cy.nodes().unselect();
    if (selectedId) cy.getElementById(selectedId).select();
  }, [snapshot, selectedId]);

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

  return <div ref={container} className="h-[28rem] w-full rounded-lg border border-slate-200" />;
}
