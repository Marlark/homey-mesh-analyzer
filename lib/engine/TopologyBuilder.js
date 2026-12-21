'use strict';

/**
 * Merges the radio results into one graph.
 * Edges that point to a node that does not exist are dropped.
 *
 * @param {object} radios
 * @param {import('../types').RadioResult} radios.zigbee
 * @param {import('../types').RadioResult} radios.zwave
 * @param {import('../types').RadioResult} [radios.matter]
 * @returns {import('../types').MeshSnapshot}
 */
function buildSnapshot({ zigbee, zwave, matter = { available: false, nodes: [], edges: [] } }, timestamp = Date.now()) {
  const nodes = new Map();
  for (const node of [...zigbee.nodes, ...zwave.nodes, ...matter.nodes]) nodes.set(node.id, node);

  const edges = [...zigbee.edges, ...zwave.edges, ...matter.edges]
    .filter((edge) => nodes.has(edge.source) && nodes.has(edge.target));

  return {
    timestamp,
    radios: { zigbee: zigbee.available, zwave: zwave.available, matter: matter.available },
    zwaveRoutes: Boolean(zwave.routesRead),
    zigbeeChannel: Number.isInteger(zigbee.channel) ? zigbee.channel : null,
    nodes: [...nodes.values()],
    edges,
  };
}

module.exports = { buildSnapshot };
