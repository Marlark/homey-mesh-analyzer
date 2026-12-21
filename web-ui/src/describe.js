export default function describe({ type, details }, t) {
  if (type === 'overloaded_router') return t('ui.overloaded_router', { children: details.children });
  if (type === 'route_flapping') return t('ui.route_flapping', { changes: details.changes });
  if (type === 'low_battery') {
    return details.level === null ? t('ui.low_battery_alarm') : t('ui.low_battery', { level: details.level });
  }
  if (type === 'tx_failure') {
    const { failed, sent, since } = details;
    // Scans saved by an earlier version have totals and no start time.
    return since
      ? t('ui.tx_failure_since', { failed, sent, since: new Date(since).toLocaleString() })
      : t('ui.tx_failure', { failed, sent });
  }
  return details.reason === 'no_ack'
    ? t('ui.silent_no_ack')
    : t('ui.silent_not_seen', { hours: details.hoursSilent });
}
