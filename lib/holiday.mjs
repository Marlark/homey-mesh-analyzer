/**
 * Which batteries need a look before a trip (nr 157). A battery is about to run
 * out when the forecast is within the days until home. One that is low already,
 * but not forecast to run out, is listed apart. Without a forecast nothing can
 * be told about a battery that is not low, so those are counted.
 */

const DAY = 24 * 60 * 60 * 1000;

/** Whole calendar days from now to a date as 2027-01-31. Null if it is not after today. */
export function daysUntil(date, now = Date.now()) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!parts) return null;
  const today = new Date(now);
  // Counted in UTC, so a change to daylight saving time does not move a day.
  const days = Math.round((Date.UTC(parts[1], parts[2] - 1, parts[3])
    - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY);
  return days > 0 ? days : null;
}

export function holidayCheck(snapshot, forecast = {}, { days, percent = 20, ignored = [] }) {
  const skip = new Set(ignored);
  const runsOut = [];
  const low = [];
  let unknown = 0;
  let fine = 0;
  for (const node of snapshot.nodes || []) {
    const { battery } = node;
    if (!battery || node.role === 'coordinator' || skip.has(node.id)) continue;
    const left = typeof forecast[node.id] === 'number' ? forecast[node.id] : null;
    const entry = {
      id: node.id, name: node.name, level: battery.level ?? null, left, types: battery.types || [],
    };
    if (left !== null && left <= days) runsOut.push(entry);
    else if (battery.alarm || (typeof battery.level === 'number' && battery.level <= percent)) low.push(entry);
    else if (left === null) unknown += 1;
    else fine += 1;
  }
  runsOut.sort((a, b) => a.left - b.left || a.name.localeCompare(b.name));
  low.sort((a, b) => (a.level ?? -1) - (b.level ?? -1) || a.name.localeCompare(b.name));
  return {
    runsOut, low, unknown, fine,
  };
}
