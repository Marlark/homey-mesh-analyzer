/**
 * Which advice fits a problem. Returns a key under ui.advice.
 * It never advises removing a node: a node without a device can still relay.
 */
export function adviceKey({ type }, node) {
  if (type === 'overloaded_router') return 'addRouter';
  if (type === 'route_flapping') return 'flapping';
  if (type === 'low_battery') return 'replaceBattery';
  const battery = Boolean(node?.sleepy || node?.battery);
  if (type === 'tx_failure') return battery ? 'sendsBattery' : 'sendsMains';
  return battery ? 'battery' : 'power';
}
