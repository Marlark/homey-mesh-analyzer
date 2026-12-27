'use strict';

/**
 * Shared data structures. This file only holds JSDoc typedefs.
 *
 * Only the fields listed here may be copied from the radio state. The raw
 * Zigbee and Z-Wave state contains network keys, which must never be stored,
 * logged or returned by the API.
 */

/** @typedef {'zigbee'|'zwave'|'matter'} Protocol */

/**
 * @typedef {object} MeshNode
 * @property {string} id             'zigbee:<ieee address>', 'zwave:<node id>' or 'matter:<Homey device id>'
 * @property {Protocol} protocol
 * @property {number} address        Zigbee network address or Z-Wave node id
 * @property {string} name
 * @property {string|null} zone      Zone name
 * @property {string|null} deviceId  Homey device id, null if no device exists
 * @property {'coordinator'|'router'|'endDevice'|'unknown'} role
 * @property {number|null} [neighbors] Z-Wave: nodes within radio range
 * @property {string[]|null} [neighborIds] Z-Wave: the ids of those nodes
 * @property {{level: number|null, alarm: boolean, updatedAt: number|null, types?: string[]}|null} [battery]
 *                                   Last reading of the Homey device. types: the battery types
 *                                   of the driver, such as ['AAA', 'AAA']. Missing in old scans.
 * @property {{updatedAt: number}|null} [report] When a measured value (not the battery) was last
 *                                   reported by the Homey device. Null without such a value.
 * @property {string|null} [firmware] Zigbee: the firmware version of the node (swBuildId)
 * @property {string|null} [manufacturer] From the Homey device, Zigbee and Matter
 * @property {string|null} [model]   Model, or the name of the Homey driver
 * @property {string|null} [app]     The Homey app that runs the device
 * @property {'thread'|'wifi'|'ethernet'|string|null} [network] Matter: the network of the node
 * @property {boolean} sleepy        Battery node that sleeps between reports
 * @property {boolean} unreachable   The radio reports that the node does not answer
 * @property {number|null} lastSeen  Epoch milliseconds
 * @property {{tx: number, txError: number, rx?: number}|null} stats   Totals since radio start. rx (Zigbee) is missing in old scans
 * @property {{tx: number, txError: number, since: number}|null} [recent]
 *                                   Counted since an earlier snapshot
 */

/**
 * @typedef {object} MeshEdge
 * @property {string} source      Child node id
 * @property {string} target      Parent node id (next hop towards the controller)
 * @property {Protocol} protocol
 * @property {boolean} routeKnown false: the radio does not report this route,
 *                                the edge is only a placeholder to the controller
 */

/**
 * @typedef {object} RadioResult
 * @property {boolean} available
 * @property {MeshNode[]} nodes
 * @property {MeshEdge[]} edges
 * @property {boolean} [routesRead] Z-Wave only
 * @property {number|null} [channel] Zigbee only, 11 to 26
 */

/**
 * @typedef {object} MeshSnapshot
 * @property {number} timestamp
 * @property {{zigbee: boolean, zwave: boolean, matter?: boolean}} radios
 * @property {boolean} [zwaveRoutes] true: Z-Wave routes were read
 * @property {number|null} [zigbeeChannel] The Zigbee channel, 11 to 26. Missing in old scans.
 * @property {boolean} [devicesKnown] false: the device list could not be read
 * @property {string[]} [healed] Nodes whose routes a heal was changing when this scan ran
 * @property {boolean} [settling] true: the scan ran in the guard after the start of the app
 * @property {MeshNode[]} nodes
 * @property {MeshEdge[]} edges
 * @property {AnomalyReport[]} [anomalies]
 * @property {HealthMetrics} [metrics]
 */

/**
 * @typedef {object} AnomalyReport
 * @property {'overloaded_router'|'route_flapping'|'silent_node'|'tx_failure'|'low_battery'} type
 * @property {'warning'|'critical'} severity
 * @property {string} nodeId
 * @property {string} nodeName
 * @property {number} timestamp
 * @property {boolean} [ignored]  The user ignores this node, or this type for the node
 * @property {boolean} [ignoredType]  Only this type is ignored for the node
 * @property {object} details  overloaded_router: {children}; route_flapping:
 *                             {changes}; silent_node: {reason, hoursSilent};
 *                             tx_failure: {failed, sent, since}
 */

/**
 * @typedef {object} HealthMetrics
 * @property {number|null} score  0-100, null when no radio could be read
 * @property {number} zigbeeNodes
 * @property {number} zwaveNodes
 * @property {number} [matterNodes]
 * @property {number} anomalies
 */

module.exports = {};
