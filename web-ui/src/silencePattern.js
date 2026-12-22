const WINDOW_HOURS = 2;
const MIN_DAYS = 3;
const MIN_SHARE = 0.5;
const DAY = 24 * 60 * 60 * 1000;

/**
 * Looks for a time of day at which nodes became silent on several days. A
 * microwave oven or a Wi-Fi schedule can disturb the radio at the same time each
 * day. The time of day is in the time zone of the viewer.
 *
 * A pattern is a window of two hours with silence on at least 3 days, and on at
 * least half of the days that the stored scans cover. Windows that overlap are
 * merged into the one with most days.
 *
 * @param {{id: string, name: string, at: number}[]} events when nodes became silent
 * @param {number|null} since the time of the oldest stored scan
 * @param {number} now
 * @param {(at: number) => {day: string, hour: number}} localTime
 * @returns {{from: number, to: number, days: number, observedDays: number,
 *            nodes: {id: string, name: string, days: number}[]}[]} The most days first
 */
export function silencePatterns(events, since, now, localTime = defaultLocalTime) {
  if (!events.length || since === null) return [];
  const observedDays = Math.max(1, Math.round((now - since) / DAY));
  const found = [];
  for (let from = 0; from < 24; from += 1) {
    const hours = Array.from({ length: WINDOW_HOURS }, (_, i) => (from + i) % 24);
    const inside = events
      .map((e) => ({ ...e, ...localTime(e.at) }))
      .filter((e) => hours.includes(e.hour));
    const days = new Set(inside.map((e) => e.day));
    if (days.size < MIN_DAYS || days.size / observedDays < MIN_SHARE) continue;
    const perNode = new Map();
    for (const e of inside) {
      if (!perNode.has(e.id)) perNode.set(e.id, { id: e.id, name: e.name, days: new Set() });
      perNode.get(e.id).days.add(e.day);
    }
    found.push({
      from,
      to: (from + WINDOW_HOURS) % 24,
      days: days.size,
      observedDays,
      nodes: [...perNode.values()].map((n) => ({ id: n.id, name: n.name, days: n.days.size }))
        .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
    });
  }
  // The best window first, then the others that do not touch one that was taken.
  found.sort((a, b) => b.days - a.days || b.nodes.length - a.nodes.length || a.from - b.from);
  const taken = new Set();
  return found.filter((p) => {
    const hours = Array.from({ length: WINDOW_HOURS }, (_, i) => (p.from + i) % 24);
    if (hours.some((h) => taken.has(h))) return false;
    hours.forEach((h) => taken.add(h));
    return true;
  });
}

function defaultLocalTime(at) {
  const date = new Date(at);
  return { day: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`, hour: date.getHours() };
}
