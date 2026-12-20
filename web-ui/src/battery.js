/** The last battery reading with its date. Null if the node has none. */
export default function batteryText(node, t) {
  const battery = node?.battery;
  if (!battery) return null;
  let value = t(battery.alarm ? 'ui.batteryLow' : 'ui.batteryOk');
  if (battery.level !== null) value = `${battery.level} %`;
  // An old reading says little, so the date is always shown.
  return battery.updatedAt
    ? t('ui.batteryMeasured', { value, date: new Date(battery.updatedAt).toLocaleDateString() })
    : value;
}
